import { act, fireEvent, render, renderHook, waitFor, within } from "@testing-library/react-native";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Alert, Platform, ScrollView } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { getAnimatedStyle } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

import type { CalendarEntry, ShiftEntry } from "@/domain/types";
import { UserFacingError } from "@/domain/errors";
import { asSickOutage } from "@/domain/sick-outage";
import { QuickEntryPopup } from "@/features/calendar/quick-entry-popup";
import { usePopupEntryDeletion } from "@/features/calendar/use-popup-entry-deletion";
import { deletionFeedback, selectionFeedback } from "@/ui/haptics";
import { DARK_PALETTE, LIGHT_PALETTE } from "@/theme/palette-values";

jest.mock("@/ui/haptics", () => ({ deletionFeedback: jest.fn(), selectionFeedback: jest.fn() }));

let mockSettleSwipeImmediately = false;
jest.mock("react-native-reanimated", () => {
  const actual =
    jest.requireActual<typeof import("react-native-reanimated")>("react-native-reanimated");
  return {
    ...actual,
    __esModule: true,
    withSpring: (...args: Parameters<typeof actual.withSpring>) =>
      mockSettleSwipeImmediately ? args[0] : actual.withSpring(...args),
  };
});

const earlyTemplateAction = {
  kind: "TEMPLATE" as const,
  key: "template:early",
  label: "Früh",
  color: "#7C4DCC",
  symbol: "F",
  template: {
    id: "early",
    name: "Früh",
    type: "EARLY" as const,
    startTime: "06:00",
    endTime: "14:12",
    breakMinutes: 30,
    color: "#7C4DCC",
    symbol: "F",
    sortOrder: 0,
    revision: 1,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    deletedAt: null,
  },
};

const existingShift: ShiftEntry = {
  kind: "SHIFT",
  id: "shift-night",
  date: "2026-08-04",
  templateId: "night",
  title: "Nacht",
  type: "NIGHT",
  startTime: "21:00",
  endTime: "07:30",
  breakMinutes: 60,
  color: "#D94F4F",
  symbol: "N",
  note: null,
  overtimeMinutes: 0,
  holidayPremiumMode: "WITH_TIME_OFF",
  revision: 1,
  createdAt: "2026-08-01T00:00:00.000Z",
  updatedAt: "2026-08-01T00:00:00.000Z",
  deletedAt: null,
};

async function swipeEntry(
  screen: Awaited<ReturnType<typeof renderCompact>>,
  entryKey = "SHIFT:shift-night",
  translationX = -68,
  end: State = State.END,
  releaseX = translationX,
) {
  const testID = `swipe-entry-${entryKey}`;
  await fireEvent(screen.getByTestId(testID), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 374, height: 60 } },
  });
  await act(async () => {
    // Let Reanimated derive the swipe threshold and open offset from the layout
    // before firing the gesture. The Jest worklets mock queues UI work separately.
    await new Promise<void>((resolve) => {
      scheduleOnUI(() => {
        "worklet";
        scheduleOnRN(resolve);
      });
    });
    fireGestureHandler(getByGestureTestId(testID), [
      { state: State.BEGAN, translationX: 0 },
      { state: State.ACTIVE, translationX: translationX / 2 },
      { state: State.ACTIVE, translationX },
      { state: State.ACTIVE, translationX: releaseX },
      { state: end, translationX: releaseX },
    ]);
  });
}

async function renderCompact(
  entries: readonly CalendarEntry[],
  props: Partial<React.ComponentProps<typeof QuickEntryPopup>> = {},
  viewport = { width: 400, height: 800, fontScale: 1 },
  insets = { bottom: 0, left: 0, right: 0, top: 0 },
) {
  jest
    .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useWindowDimensions")
    .mockReturnValue({ ...viewport, scale: 1 });
  const content = (currentEntries: readonly CalendarEntry[]) => (
    <SafeAreaProvider
      initialMetrics={{
        frame: { height: viewport.height, width: viewport.width, x: 0, y: 0 },
        insets,
      }}
    >
      <QuickEntryPopup
        actions={[
          { kind: "CUSTOM_SHIFT", key: "editor:shift", label: "Dienst" },
          { kind: "APPOINTMENT", key: "editor:appointment", label: "Termin" },
        ]}
        anchor={{ height: 48, width: 48, x: 40, y: 100 }}
        busy={false}
        date="2026-08-04"
        entries={currentEntries}
        animateEntry={false}
        onClose={jest.fn()}
        onOpenEntry={jest.fn()}
        onOpenShiftPicker={jest.fn()}
        onSelectAction={jest.fn()}
        {...props}
      />
    </SafeAreaProvider>
  );
  const screen = await render(content(entries));
  return {
    ...screen,
    updateEntries: (next: readonly CalendarEntry[]) => screen.rerender(content(next)),
  };
}

async function pressAlertButton(label: "Abbrechen" | "Löschen") {
  const button = jest.mocked(Alert.alert).mock.lastCall?.[2]?.find(({ text }) => text === label);
  expect(button?.onPress).toBeDefined();
  await act(async () => button?.onPress?.());
}

async function waitForNightRowOffset(
  screen: Awaited<ReturnType<typeof renderCompact>>,
  offset: number,
) {
  await waitFor(() => {
    const row = screen.getByRole("button", { name: /^Nacht bearbeiten,/ }).parent;
    if (!row) throw new Error("Missing animated calendar row");
    expect(getAnimatedStyle(row).transform).toEqual([{ translateX: -offset }]);
  });
}

describe("QuickEntryPopup", () => {
  beforeEach(() => {
    mockSettleSwipeImmediately = false;
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  it("announces an outage with planned night hours and opens the stored absence for editing", async () => {
    const outage = { ...existingShift, ...asSickOutage(existingShift) };
    const onOpenEntry = jest.fn();
    const screen = await renderCompact([outage], { onOpenEntry });
    expect(screen.queryByText("K")).toBeNull();
    expect(screen.getByText("21:00–07:30")).toBeTruthy();
    expect(screen.getByText("9h 30min")).toBeTruthy();
    await fireEvent.press(
      screen.getByRole("button", { name: /Nacht · Krankheitsausfall bearbeiten, 21:00–07:30/ }),
    );
    expect(onOpenEntry).toHaveBeenCalledWith(outage);
  });

  it("grows to contain six services without a further-entries route", async () => {
    const entries = Array.from({ length: 6 }, (_, index) => ({
      ...existingShift,
      id: `service-${index}`,
      title: `Dienst ${index + 1}`,
    }));
    const onOpenEntry = jest.fn();
    const screen = await renderCompact(entries, { onOpenEntry });
    for (const entry of entries)
      expect(
        screen.getByRole("button", { name: new RegExp(`^${entry.title} bearbeiten,`) }),
      ).toBeTruthy();
    expect(screen.queryByText(/weitere/)).toBeNull();
    expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({ height: 418 });
    expect(screen.getByTestId("quick-entry-scroll")).toHaveProp("scrollEnabled", false);
    await fireEvent.press(screen.getByRole("button", { name: /^Dienst 6 bearbeiten,/ }));
    expect(onOpenEntry).toHaveBeenCalledWith(entries[5]);
  });

  it.each([1, 2])(
    "scrolls all entries within the bounded card at fontScale=%s with fixed controls",
    async (fontScale) => {
      const entries = Array.from({ length: 30 }, (_, index) => ({
        ...existingShift,
        id: `service-${index}`,
        title: `Dienst ${index + 1}`,
      }));
      const onClose = jest.fn();
      const onSelectAction = jest.fn();
      const screen = await renderCompact(
        entries,
        { onClose, onSelectAction },
        { width: 375, height: 667, fontScale },
        { top: 20, bottom: 0, left: 0, right: 0 },
      );
      const popup = screen.getByTestId("quick-entry-popup");
      expect(popup).toHaveStyle({ height: 541 });
      const list = screen.getByTestId("quick-entry-scroll");
      expect(list).toHaveProp("scrollEnabled", true);
      expect(within(list).getByRole("button", { name: /^Dienst 30 bearbeiten,/ })).toBeTruthy();
      expect(within(list).queryByRole("button", { name: "Termin hinzufügen" })).toBeNull();
      expect(within(list).queryByRole("button", { name: "Schnellauswahl schließen" })).toBeNull();
      expect(screen.queryByRole("header")).toBeNull();
      await fireEvent.press(
        within(screen.getByTestId("quick-entry-footer")).getByRole("button", {
          name: "Termin hinzufügen",
        }),
      );
      expect(onSelectAction).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "APPOINTMENT" }),
        "2026-08-04",
      );
      await fireEvent(popup, "accessibilityAction", { nativeEvent: { actionName: "dismiss" } });
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    },
  );

  it.each([
    [0.823, 60, 56, 118],
    [3.2, 68, 63, 133],
  ])(
    "keeps the regular iOS layout at system font scale %s",
    async (fontScale, rowHeight, footerHeight, popupHeight) => {
      jest.replaceProperty(Platform, "OS", "ios");
      const screen = await renderCompact(
        [existingShift],
        {},
        { width: 393, height: 852, fontScale },
      );
      const entry = screen.getByRole("button", { name: /^Nacht bearbeiten,/ });
      const appointment = screen.getByRole("button", { name: "Termin hinzufügen" });
      expect(entry).toHaveStyle({ alignItems: "center", minHeight: rowHeight });
      expect(appointment).toHaveStyle({ flexDirection: "row", minHeight: footerHeight });
      expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({ height: popupHeight });
    },
  );

  it("gives the entry the full text column and measures a compact footer at maximum Android font size", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const screen = await renderCompact(
      [existingShift],
      {},
      { width: 393, height: 852, fontScale: 3.2 },
    );
    const popup = screen.getByTestId("quick-entry-popup");
    const list = screen.getByTestId("quick-entry-scroll");
    const footer = screen.getByTestId("quick-entry-footer");
    const entry = within(list).getByRole("button", { name: /^Nacht bearbeiten,/ });
    expect(entry).toHaveStyle({ alignItems: "flex-start", minHeight: 60 });
    const appointment = within(footer).getByRole("button", { name: "Termin hinzufügen" });
    expect(appointment).toHaveStyle({ flexDirection: "column", minHeight: 56 });
    expect(within(appointment).getByText("Termin")).toHaveProp("maxFontSizeMultiplier", 0);
    await fireEvent(list, "contentSizeChange", 369, 150);
    await fireEvent(footer, "layout", { nativeEvent: { layout: { height: 100 } } });
    expect(popup).toHaveStyle({ height: 252 });
    expect(list).toHaveProp("scrollEnabled", false);
  });

  it("keeps the editor actions in reach within the scroll area when a fixed footer would crowd it out", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const onOpenShiftPicker = jest.fn();
    const screen = await renderCompact(
      [existingShift],
      { onOpenShiftPicker },
      { width: 320, height: 230, fontScale: 3.2 },
    );
    const list = screen.getByTestId("quick-entry-scroll");
    expect(list).toHaveProp("scrollEnabled", true);
    expect(within(list).getByRole("button", { name: /^Nacht bearbeiten,/ })).toBeVisible();
    await fireEvent.press(within(list).getByRole("button", { name: "Dienst hinzufügen" }));
    expect(onOpenShiftPicker).toHaveBeenCalledWith("2026-08-04");
  });

  it("measures taller content and discards its old height when the entries change", async () => {
    const screen = await renderCompact([existingShift]);
    const list = screen.getByTestId("quick-entry-scroll");
    await fireEvent(list, "contentSizeChange", 376, 250);
    expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({ height: 308 });
    await fireEvent(list, "contentSizeChange", 376, 900);
    expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({ height: 694 });
    expect(list).toHaveProp("scrollEnabled", true);
    await screen.updateEntries([]);
    expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({ height: 58 });
    expect(screen.getByTestId("quick-entry-scroll")).toHaveProp("scrollEnabled", false);
  });

  it("keeps shared entries beyond the former limit in the same read-only list", async () => {
    const sharedEntries = Array.from({ length: 30 }, (_, index) => ({
      calendarId: "shared-calendar",
      calendarName: "Selena",
      calendarColor: "#527D92",
      fetchedAt: "2026-08-04T10:00:00Z",
      when: "07:00–15:00",
      entry: {
        id: `foreign-${index}`,
        title: `Geteilt ${index + 1}`,
        color: "#6B67BE",
        symbol: "sunrise",
        startsAt: "2026-08-04T05:00:00Z",
        endsAt: "2026-08-04T13:00:00Z",
        timeZone: "Europe/Berlin",
        allDay: false,
      },
    }));
    const onOpenSharedEntry = jest.fn();
    const onDeleteEntry = jest.fn(async () => {});
    const screen = await renderCompact([existingShift], {
      sharedEntries,
      onOpenSharedEntry,
      onDeleteEntry,
    });
    const last = screen.getByRole("button", { name: /^Geteilt 30 ansehen,/ });
    expect(last.props.accessibilityActions).toBeUndefined();
    expect(screen.getAllByTestId(/^swipe-entry-/)).toHaveLength(1);
    expect(screen.queryByText(/weitere/)).toBeNull();
    await fireEvent.press(last);
    expect(onOpenSharedEntry).toHaveBeenCalledWith(sharedEntries[29], "2026-08-04");
    expect(onDeleteEntry).not.toHaveBeenCalled();
  });

  it("confirms deletion of a later row from a long list and keeps the popup open", async () => {
    const entries = Array.from({ length: 8 }, (_, index) => ({
      ...existingShift,
      id: `service-${index}`,
      title: `Dienst ${index + 1}`,
    }));
    const onDeleteEntry = jest.fn(async (_entry: CalendarEntry) => {});
    const onClose = jest.fn();
    const screen = await renderCompact(entries, { onDeleteEntry, onClose });
    await swipeEntry(screen, "SHIFT:service-7");
    expect(screen.getByRole("button", { name: "Dienst 8 löschen" })).toBeEnabled();
    await fireEvent(screen.getByTestId("quick-entry-scroll"), "scrollBeginDrag");
    expect(screen.queryByRole("button", { name: "Dienst 8 löschen" })).toBeNull();

    await swipeEntry(screen, "SHIFT:service-7", -330);
    expect(onDeleteEntry).not.toHaveBeenCalled();
    await pressAlertButton("Löschen");
    expect(onDeleteEntry).toHaveBeenCalledTimes(1);
    expect(onDeleteEntry).toHaveBeenCalledWith(entries[7]);
    await screen.updateEntries(entries.slice(0, 7));
    expect(screen.queryByRole("button", { name: /^Dienst 8 bearbeiten,/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Dienst 7 bearbeiten,/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Termin hinzufügen" })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "uses a solid text action against the inverse popup in dark=%s",
    async (dark) => {
      jest
        .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
        .mockReturnValue(dark ? "dark" : "light");
      const palette = dark ? LIGHT_PALETTE : DARK_PALETTE;
      const onDeleteEntry = jest.fn(async () => {});
      const screen = await renderCompact([existingShift], { onDeleteEntry });
      await swipeEntry(screen);

      const swipeDelete = screen.getByRole("button", { name: "Nacht löschen" });
      expect(swipeDelete.parent).toHaveStyle({
        backgroundColor: palette.dangerAction,
        top: 0,
        bottom: 0,
        right: 0,
      });
      expect(within(swipeDelete).getByText("Löschen")).toHaveStyle({ color: palette.onDanger });
      expect(Alert.alert).not.toHaveBeenCalled();
    },
  );

  it("uses the title-only native prompt and the swipe haptic when the delete action is tapped", async () => {
    const onDeleteEntry = jest.fn(async () => {});
    const screen = await renderCompact([existingShift], { onDeleteEntry });
    await swipeEntry(screen);
    await fireEvent.press(screen.getByRole("button", { name: "Nacht löschen" }));
    expect(Alert.alert).toHaveBeenCalledWith("Dienst löschen?", undefined, [
      expect.objectContaining({ text: "Abbrechen", style: "cancel" }),
      expect.objectContaining({ text: "Löschen", style: "destructive" }),
    ]);
    expect(selectionFeedback).toHaveBeenCalledTimes(1);
    expect(onDeleteEntry).not.toHaveBeenCalled();
    expect(screen.queryByTestId("quick-entry-deletion-notice")).toBeNull();
    await pressAlertButton("Abbrechen");
    expect(screen.getByRole("button", { name: /^Nacht bearbeiten,/ })).toBeEnabled();
    expect(onDeleteEntry).not.toHaveBeenCalled();

    await swipeEntry(screen);
    await fireEvent.press(screen.getByRole("button", { name: "Nacht löschen" }));
    await pressAlertButton("Löschen");
    expect(onDeleteEntry).toHaveBeenCalledTimes(1);
    expect(onDeleteEntry).toHaveBeenCalledWith(existingShift);
    expect(deletionFeedback).toHaveBeenCalledTimes(1);
    await screen.updateEntries([]);
    expect(screen.getByRole("button", { name: "Termin hinzufügen" })).toBeEnabled();
    expect(screen.queryByTestId("quick-entry-deletion-notice")).toBeNull();
    expect(screen.queryByText("Rückgängig")).toBeNull();
  });

  it("acknowledges the threshold once and only opens a prompt when released past it", async () => {
    mockSettleSwipeImmediately = true;
    const onDeleteEntry = jest.fn(async () => {});
    const screen = await renderCompact([existingShift], { onDeleteEntry });

    await swipeEntry(screen, "SHIFT:shift-night", -25);
    await fireEvent(screen.getByRole("button", { name: /^Nacht bearbeiten,/ }), "longPress");
    await swipeEntry(screen, "SHIFT:shift-night", -330, State.CANCELLED);
    expect(selectionFeedback).toHaveBeenCalledTimes(1);
    expect(Alert.alert).not.toHaveBeenCalled();
    await waitForNightRowOffset(screen, 0);

    await swipeEntry(screen, "SHIFT:shift-night", -230, State.END, -186);
    expect(selectionFeedback).toHaveBeenCalledTimes(2);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Nacht löschen" })).toBeEnabled();
    await waitForNightRowOffset(screen, 88);
    await swipeEntry(screen, "SHIFT:shift-night", 70);
    expect(screen.queryByRole("button", { name: "Nacht löschen" })).toBeNull();
    expect(onDeleteEntry).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "releasing at half the row opens the native prompt from open=%s",
    async (startOpen) => {
      mockSettleSwipeImmediately = true;
      const onDeleteEntry = jest.fn(async () => {});
      const screen = await renderCompact([existingShift], { onDeleteEntry });
      if (startOpen) {
        await swipeEntry(screen);
        expect(screen.getByRole("button", { name: "Nacht löschen" })).toBeEnabled();
        await waitForNightRowOffset(screen, 88);
      }
      await swipeEntry(screen, "SHIFT:shift-night", startOpen ? -99 : -187);

      expect(Alert.alert).toHaveBeenCalledTimes(1);
      expect(selectionFeedback).toHaveBeenCalledTimes(1);
      expect(onDeleteEntry).not.toHaveBeenCalled();
      await pressAlertButton("Löschen");
      expect(onDeleteEntry).toHaveBeenCalledTimes(1);
      expect(onDeleteEntry).toHaveBeenCalledWith(existingShift);
    },
  );

  it("discards the pending deletion when the revision changes while the system dialog is open", async () => {
    const onDeleteEntry = jest.fn(async () => {});
    const updated = { ...existingShift, revision: 2 };
    const screen = await renderCompact([existingShift], { onDeleteEntry });
    await swipeEntry(screen, "SHIFT:shift-night", -330);
    await screen.updateEntries([updated]);
    await pressAlertButton("Löschen");
    expect(onDeleteEntry).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Nacht bearbeiten,/ })).toBeEnabled();
  });

  it("rejects duplicate requests and ignores confirmation after leaving the popup", async () => {
    const removeEntry = jest.fn(async () => {});
    const hook = await renderHook(
      (active: boolean) =>
        usePopupEntryDeletion({
          entries: [existingShift],
          active,
          date: existingShift.date,
          removeEntry,
        }),
      { initialProps: true },
    );
    await act(async () => {
      hook.result.current.request({ ...existingShift, revision: 0 });
      hook.result.current.request(existingShift);
      hook.result.current.request(existingShift);
    });
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    await hook.rerender(false);
    await pressAlertButton("Löschen");
    await hook.rerender(true);
    expect(removeEntry).not.toHaveBeenCalled();
    expect(hook.result.current.busy).toBe(false);
  });

  it("shows a deletion failure and allows retry through the accessibility action", async () => {
    const onDeleteEntry = jest
      .fn<(entry: CalendarEntry) => Promise<void>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const screen = await renderCompact([existingShift], { onDeleteEntry });
    const requestWithVoiceOver = () =>
      fireEvent(screen.getByRole("button", { name: /^Nacht bearbeiten,/ }), "accessibilityAction", {
        nativeEvent: { actionName: "delete" },
      });

    await requestWithVoiceOver();
    await pressAlertButton("Löschen");
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(deletionFeedback).not.toHaveBeenCalled();
    await requestWithVoiceOver();
    await pressAlertButton("Löschen");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onDeleteEntry).toHaveBeenCalledTimes(2);
  });

  it("keeps multiline feedback and both add actions reachable after a bottom-row swipe fails", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const message =
      "Der Dienst konnte nicht gelöscht werden.\nBitte prüfe die Verbindung.\nVersuche es erneut.";
    const onDeleteEntry = jest
      .fn<(entry: CalendarEntry) => Promise<void>>()
      .mockRejectedValueOnce(new UserFacingError(message))
      .mockResolvedValue(undefined);
    const onOpenShiftPicker = jest.fn();
    const onSelectAction = jest.fn();
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    const otherEntry = { ...existingShift, id: "earlier", title: "Früh" };
    const screen = await renderCompact(
      [otherEntry, existingShift],
      { onDeleteEntry, onOpenShiftPicker, onSelectAction },
      { width: 320, height: 360, fontScale: 2 },
    );
    const list = screen.getByTestId("quick-entry-scroll");
    await fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 120 } } });
    await swipeEntry(screen, "SHIFT:shift-night", -330);
    await pressAlertButton("Löschen");

    const alert = within(list).getByRole("alert");
    expect(alert).toHaveProp("children", message);
    expect(alert.props.numberOfLines).toBeUndefined();
    await fireEvent(alert, "layout", { nativeEvent: { layout: { y: 300, height: 100 } } });
    expect(scrollTo).toHaveBeenCalledWith({ y: 160, animated: false });
    expect(screen.getByTestId("quick-entry-scroll")).toBe(list);
    expect(list).toHaveProp("scrollEnabled", true);
    const footer = within(screen.getByTestId("quick-entry-footer"));
    await fireEvent.press(footer.getByRole("button", { name: "Dienst hinzufügen" }));
    await fireEvent.press(footer.getByRole("button", { name: "Termin hinzufügen" }));
    expect(onOpenShiftPicker).toHaveBeenCalledWith("2026-08-04");
    expect(onSelectAction).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "APPOINTMENT" }),
      "2026-08-04",
    );

    await swipeEntry(screen, "SHIFT:shift-night", -330);
    await pressAlertButton("Löschen");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onDeleteEntry).toHaveBeenCalledTimes(2);
    expect(onDeleteEntry).toHaveBeenLastCalledWith(existingShift);
  });

  it("uses appointment-specific copy and deletes only after native confirmation", async () => {
    const appointment: CalendarEntry = {
      kind: "APPOINTMENT",
      id: "appointment",
      title: "Zahnarzt",
      color: "#527D92",
      date: "2026-08-04",
      startTime: "10:00",
      endTime: "11:00",
      allDay: false,
      note: null,
      revision: 1,
      createdAt: existingShift.createdAt,
      updatedAt: existingShift.updatedAt,
      deletedAt: null,
    };
    const onDeleteEntry = jest.fn(async () => {});
    const screen = await renderCompact([appointment], { onDeleteEntry });
    await swipeEntry(screen, "APPOINTMENT:appointment", -330);
    expect(jest.mocked(Alert.alert).mock.lastCall?.slice(0, 2)).toEqual([
      "Termin löschen?",
      undefined,
    ]);
    expect(onDeleteEntry).not.toHaveBeenCalled();
    await pressAlertButton("Löschen");
    expect(onDeleteEntry).toHaveBeenCalledWith(appointment);
  });

  it("only reveals one row at a time and a tap on an exposed row closes it without editing", async () => {
    const onOpenEntry = jest.fn();
    const screen = await renderCompact(
      [existingShift, { ...existingShift, id: "second", title: "Spät" }],
      {
        onDeleteEntry: jest.fn(async () => {}),
        onOpenEntry,
      },
    );
    await swipeEntry(screen);
    await swipeEntry(screen, "SHIFT:second");
    expect(screen.queryByRole("button", { name: "Nacht löschen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Spät löschen" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Spät bearbeiten,/ }));
    expect(onOpenEntry).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Spät löschen" })).toBeNull();
  });

  it.each([false, true])(
    "shows only compact content and actions (withEntry=%s)",
    async (withEntry) => {
      const screen = await renderCompact(withEntry ? [existingShift] : []);
      expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({
        height: withEntry ? 118 : 58,
      });
      expect(screen.queryByTestId("quick-entry-header")).toBeNull();
      expect(screen.queryByRole("header")).toBeNull();
      expect(screen.queryByText("Di., 4. Aug.")).toBeNull();
      expect(screen.queryByRole("button", { name: "Schnellauswahl schließen" })).toBeNull();
      expect(screen.getByRole("button", { name: "Dienst hinzufügen" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Termin hinzufügen" })).toBeTruthy();
      expect(screen.getByTestId("quick-entry-popup")).toHaveProp("accessibilityActions", [
        { name: "dismiss", label: "Schnellauswahl schließen" },
      ]);
      if (withEntry) expect(screen.getByText("9h 30min")).toBeTruthy();
    },
  );

  it.each([
    {
      date: "2026-10-08",
      type: "LATE" as const,
      startTime: "13:18",
      endTime: "21:30",
      breakMinutes: 30,
      label: "7h 42min",
    },
    {
      date: "2026-10-24",
      type: "NIGHT" as const,
      startTime: "21:00",
      endTime: "07:30",
      breakMinutes: 60,
      label: "10h 30min",
    },
  ])(
    "shows net duration with pauses and the local clock change: $label",
    async ({ label, ...fields }) => {
      const screen = await renderCompact([{ ...existingShift, ...fields }]);
      expect(screen.getByText(label)).toBeTruthy();
    },
  );

  it("supports accessible dismissal and keeps holiday information in the compact card", async () => {
    const onClose = jest.fn();
    const screen = await renderCompact([], { onClose, holidayName: "Tag der Deutschen Einheit" });
    expect(screen.getByText("Tag der Deutschen Einheit")).toBeTruthy();
    expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({ height: 86 });
    await fireEvent(screen.getByTestId("quick-entry-popup"), "accessibilityEscape");
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("measures wrapped holiday text in the bounded scroll area at large text sizes", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const holidayName =
      "Langer regionaler Feiertag mit zusätzlicher Bezeichnung in mehreren Zeilen";
    const screen = await renderCompact(
      [],
      { holidayName },
      { width: 320, height: 360, fontScale: 2 },
    );
    const list = screen.getByTestId("quick-entry-scroll");
    const title = within(list).getByText(holidayName);
    expect(title.props.numberOfLines).toBeUndefined();
    await fireEvent(list, "contentSizeChange", 296, 200);
    expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({ height: 254 });
    expect(list).toHaveProp("scrollEnabled", true);
    expect(
      within(screen.getByTestId("quick-entry-footer")).getByRole("button", {
        name: "Termin hinzufügen",
      }),
    ).toBeEnabled();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each([false, true])(
    "inverts surface and text against the calendar (dark=%s)",
    async (dark) => {
      jest
        .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
        .mockReturnValue(dark ? "dark" : "light");
      const expected = dark ? LIGHT_PALETTE : DARK_PALETTE;
      const screen = await render(
        <SafeAreaProvider
          initialMetrics={{
            frame: { height: 800, width: 400, x: 0, y: 0 },
            insets: { bottom: 0, left: 0, right: 0, top: 0 },
          }}
        >
          <QuickEntryPopup
            actions={[]}
            anchor={{ height: 48, width: 48, x: 40, y: 100 }}
            busy={false}
            date="2026-08-04"
            entries={[existingShift]}
            onClose={jest.fn()}
            onOpenEntry={jest.fn()}
            onOpenShiftPicker={jest.fn()}
            onSelectAction={jest.fn()}
          />
        </SafeAreaProvider>,
      );
      expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({
        backgroundColor: expected.surfaceRaised,
        overflow: "visible",
      });
      expect(
        screen.getByTestId("quick-entry-backdrop", { includeHiddenElements: true }),
      ).toHaveStyle({ backgroundColor: "transparent" });
      expect(screen.getByTestId("quick-entry-clipped-content")).toHaveStyle({ overflow: "hidden" });
      expect(screen.getByTestId("quick-entry-pointer")).toHaveStyle({
        backgroundColor: expected.surfaceRaised,
        top: -8,
      });
      expect(screen.getByText("Nacht")).toHaveStyle({ color: expected.text });
    },
  );

  it("keeps the lower pointer outside the clip when the popup opens above a late day", async () => {
    jest
      .spyOn(
        jest.requireActual<typeof import("react-native")>("react-native"),
        "useWindowDimensions",
      )
      .mockReturnValue({ width: 400, height: 800, scale: 1, fontScale: 1 });
    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { height: 800, width: 400, x: 0, y: 0 },
          insets: { bottom: 0, left: 0, right: 0, top: 0 },
        }}
      >
        <QuickEntryPopup
          actions={[]}
          anchor={{ height: 48, width: 48, x: 180, y: 700 }}
          busy={false}
          date="2026-08-04"
          entries={[existingShift]}
          animateEntry={false}
          onClose={jest.fn()}
          onOpenEntry={jest.fn()}
          onOpenShiftPicker={jest.fn()}
          onSelectAction={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId("quick-entry-pointer")).toHaveStyle({ bottom: -8, left: 184 });
    expect(screen.getByTestId("quick-entry-popup")).toHaveStyle({ overflow: "visible" });
    expect(screen.getByTestId("quick-entry-clipped-content")).toHaveStyle({ overflow: "hidden" });
    expect(screen.getByTestId("quick-entry-pointer")).toHaveProp("pointerEvents", "none");
  });

  it("opens the stacked shift selection from the compact day popup", async () => {
    const onSelectAction = jest.fn();
    const onOpenShiftPicker = jest.fn();
    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { height: 800, width: 400, x: 0, y: 0 },
          insets: { bottom: 0, left: 0, right: 0, top: 0 },
        }}
      >
        <QuickEntryPopup
          actions={[
            earlyTemplateAction,
            { kind: "CUSTOM_SHIFT", key: "editor:shift", label: "Dienst" },
            { kind: "APPOINTMENT", key: "editor:appointment", label: "Termin" },
          ]}
          anchor={{ height: 48, width: 48, x: 40, y: 100 }}
          busy={false}
          animateEntry={false}
          date="2026-08-04"
          entries={[existingShift]}
          onClose={jest.fn()}
          onOpenEntry={jest.fn()}
          onOpenShiftPicker={onOpenShiftPicker}
          onSelectAction={onSelectAction}
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByTestId("quick-entry-popup")).toHaveProp("accessibilityViewIsModal", true);
    expect(screen.getByTestId("quick-entry-overlay")).toBeVisible();
    expect(screen.queryByTestId("quick-entry-native-modal")).toBeNull();
    expect(screen.getByText("Nacht")).toBeVisible();
    expect(screen.getByRole("button", { name: "Dienst hinzufügen" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Termin hinzufügen" })).toBeVisible();
    expect(screen.queryByTestId("shift-selection-panel")).toBeNull();
    expect(screen.queryByText("Früh")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Dienst hinzufügen" }));
    expect(onOpenShiftPicker).toHaveBeenCalledWith("2026-08-04");
    expect(screen.queryByTestId("shift-selection-panel")).toBeNull();
  });

  it("can stay mounted without replaying its entering animation", async () => {
    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { height: 800, width: 400, x: 0, y: 0 },
          insets: { bottom: 0, left: 0, right: 0, top: 0 },
        }}
      >
        <QuickEntryPopup
          actions={[
            earlyTemplateAction,
            { kind: "CUSTOM_SHIFT", key: "editor:shift", label: "Dienst" },
            { kind: "APPOINTMENT", key: "editor:appointment", label: "Termin" },
          ]}
          anchor={{ height: 48, width: 48, x: 40, y: 100 }}
          busy={false}
          date="2026-08-04"
          entries={[existingShift]}
          animateEntry={false}
          onClose={jest.fn()}
          onOpenEntry={jest.fn()}
          onOpenShiftPicker={jest.fn()}
          onSelectAction={jest.fn()}
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByTestId("quick-entry-popup").props.entering).toBeUndefined();
    expect(screen.getByTestId("quick-entry-popup")).toBeVisible();
    expect(screen.getByText("Nacht")).toBeVisible();
  });

  it("releases the touch overlay immediately while its exit finishes", async () => {
    const onClose = jest.fn();
    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { height: 800, width: 400, x: 0, y: 0 },
          insets: { bottom: 0, left: 0, right: 0, top: 0 },
        }}
      >
        <QuickEntryPopup
          actions={[{ kind: "CUSTOM_SHIFT", key: "editor:shift", label: "Dienst" }]}
          anchor={{ height: 48, width: 48, x: 40, y: 100 }}
          busy={false}
          date="2026-08-04"
          entries={[]}
          onClose={onClose}
          onOpenEntry={jest.fn()}
          onOpenShiftPicker={jest.fn()}
          onSelectAction={jest.fn()}
        />
      </SafeAreaProvider>,
    );

    await fireEvent.press(
      screen.getByTestId("quick-entry-backdrop", { includeHiddenElements: true }),
    );

    expect(screen.getByTestId("quick-entry-overlay", { includeHiddenElements: true })).toHaveProp(
      "pointerEvents",
      "none",
    );
    expect(screen.getByTestId("quick-entry-popup", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("quick-entry-overlay", { includeHiddenElements: true })).toHaveProp(
      "accessibilityElementsHidden",
      true,
    );
    // The overlay releases touches immediately; runOnJS completes the animation callback separately.
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
  it("hides a retained iOS popup while another editing screen is focused", async () => {
    const props = {
      actions: [],
      anchor: { height: 48, width: 48, x: 40, y: 100 },
      busy: false,
      date: "2026-08-04",
      entries: [existingShift],
      onClose: jest.fn(),
      onOpenEntry: jest.fn(),
      onOpenShiftPicker: jest.fn(),
      onSelectAction: jest.fn(),
    };
    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { height: 800, width: 400, x: 0, y: 0 },
          insets: { bottom: 0, left: 0, right: 0, top: 0 },
        }}
      >
        <QuickEntryPopup {...props} active={false} />
      </SafeAreaProvider>,
    );
    const overlay = screen.getByTestId("quick-entry-overlay", { includeHiddenElements: true });
    expect(overlay).toHaveStyle({ opacity: 0 });
    expect(overlay).toHaveProp("pointerEvents", "none");
    expect(overlay).toHaveProp("accessibilityElementsHidden", true);
    expect(screen.queryByRole("button", { name: /^Nacht bearbeiten,/ })).toBeNull();
    await screen.rerender(
      <SafeAreaProvider
        initialMetrics={{
          frame: { height: 800, width: 400, x: 0, y: 0 },
          insets: { bottom: 0, left: 0, right: 0, top: 0 },
        }}
      >
        <QuickEntryPopup {...props} active />
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId("quick-entry-overlay")).toBe(overlay);
    expect(screen.getByTestId("quick-entry-overlay")).toHaveStyle({ opacity: 1 });
    expect(screen.getByRole("button", { name: /^Nacht bearbeiten,/ })).toBeTruthy();
  });
});

it("opens own and foreign services from the same normal day tile", async () => {
  const ownOpen = jest.fn();
  const sharedOpen = jest.fn();
  const shared = {
    calendarId: "calendar-shared",
    calendarName: "Selena",
    calendarColor: "#527D92",
    fetchedAt: "2026-08-04T12:00:00Z",
    when: "07:00–15:00",
    entry: {
      id: "shared-early",
      startsAt: "2026-08-04T05:00:00Z",
      endsAt: "2026-08-04T13:00:00Z",
      timeZone: "Europe/Berlin",
      allDay: false,
      title: "Nacht",
      color: "#00AA55",
      symbol: "sunrise",
    },
  };
  const secondLocal = { ...existingShift, id: "shift-night-2", startTime: "22:00" };
  const otherCalendar = { ...shared, calendarId: "calendar-other", calendarName: "Hanna" };
  const screen = await renderCompact([existingShift, secondLocal], {
    sharedEntries: [shared, otherCalendar],
    onDeleteEntry: jest.fn(async () => {}),
    onOpenEntry: ownOpen,
    onOpenSharedEntry: sharedOpen,
  });
  expect(screen.getByText("07:00–15:00 · Selena")).toBeTruthy();
  expect(screen.queryByText("sunrise")).toBeNull();
  expect(screen.getAllByTestId(/^swipe-entry-/)).toHaveLength(2);
  const original = screen.getByRole("button", {
    name: "Nacht bearbeiten, 21:00–07:30, Eigener Kalender, Di., 4. Aug., 9h 30min",
  });
  expect(
    screen.getByRole("button", { name: /^Nacht bearbeiten, 22:00–07:30, Eigener Kalender,/ }),
  ).toBeTruthy();
  const sharedRow = screen.getByRole("button", {
    name: "Nacht ansehen, 07:00–15:00, Selena, Di., 4. Aug.",
  });
  expect(screen.getByRole("button", { name: /^Nacht ansehen, 07:00–15:00, Hanna,/ })).toBeTruthy();
  expect(sharedRow.props.accessibilityActions).toBeUndefined();
  await fireEvent.press(original);
  expect(ownOpen).toHaveBeenCalledWith(existingShift);
  expect(sharedOpen).not.toHaveBeenCalled();
  await fireEvent.press(sharedRow);
  expect(sharedOpen).toHaveBeenCalledWith(shared, "2026-08-04");
  expect(ownOpen).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Dein Tag · geteilte Dienste nur ansehen")).toBeNull();
});
