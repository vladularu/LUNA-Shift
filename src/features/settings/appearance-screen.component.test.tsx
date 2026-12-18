import { getAnimatedStyle } from "react-native-reanimated";
import { State, type PanGesture } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { act, fireEvent, render, within } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as ReactNative from "react-native";
import { AppearanceContext, type AppearanceValue } from "@/theme/appearance-context";
import { resolvePalette } from "@/theme/theme-catalog";
import { CalendarDesignAppearance } from "./calendar-design-appearance";
import { AppearanceScreen } from "./appearance-screen";
import { CalendarBackgroundContext } from "./calendar-background-context";
import type { ShiftEntry } from "@/domain/types";
import { calendarChipPalette } from "@/theme/color-contrast";
import type { CalendarImageStrength } from "@/theme/calendar-image";
import { CALENDAR_WIDGET_PREVIEW_METRICS, SCREEN_LAYOUT } from "@/theme/tokens";
import { ReportScrollHeader, ReportScrollHeaderProvider } from "@/ui/report-scroll-header";

const nativeModule = jest.requireActual<typeof import("react-native")>("react-native");
const mockRegisterReportScroll = jest.fn();
const mockReportProvider = ({ children }: React.PropsWithChildren) => children;
let mockReportScrollEdge = false;
jest.mock("@/ui/native-scroll-edge", () => ({
  get nativeScrollEdge() {
    return mockReportScrollEdge
      ? {
          ScrollEdgeEffectProvider: mockReportProvider,
          ScrollEdgeEffect: jest.requireActual<typeof import("react-native")>("react-native").View,
          useScrollEdgeEffectRef: () => mockRegisterReportScroll,
        }
      : null;
  },
}));

const preferences: AppearanceValue = {
  themeId: "mint",
  mode: "system",
  ready: true,
  saving: false,
  error: null,
  setTheme: jest.fn(),
  setMode: jest.fn(),
  retry: jest.fn(),
  reset: jest.fn(),
};

const mockDisplay = {
  labelMode: "SHORT",
  ready: true,
  saving: false,
  error: null as string | null,
  retry: jest.fn(),
  resetDisplay: jest.fn(),
  setShowShifts: jest.fn(),
  setShowAppointments: jest.fn(),
  setShowHolidays: jest.fn(),
  setHolidayColor: jest.fn(),
  holidayColor: "ORANGE",
  pastelColors: false,
  setPastelColors: jest.fn(),
  setLabelMode: jest.fn(),
  setTimeDisplay: jest.fn(),
  setShowShiftTimes: jest.fn(),
  setShowShiftDuration: jest.fn(),
  showShiftTimes: false,
  showShiftDuration: false,
  showAppointments: true,
  showShifts: true,
  showHolidays: true,
};
const mockEntries: ShiftEntry[] = [
  {
    kind: "SHIFT",
    id: "own",
    date: "2026-10-06",
    templateId: null,
    title: "Früh",
    type: "EARLY",
    startTime: "06:00",
    endTime: "14:00",
    breakMinutes: 30,
    color: "#7E57C2",
    symbol: "F",
    note: "",
    overtimeMinutes: 0,
    holidayPremiumMode: "WITH_TIME_OFF",
    revision: 1,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    deletedAt: null,
  },
];
jest.mock("@/navigation/active-month", () => ({ useActiveMonth: () => "2026-10" }));
jest.mock("@/features/calendar/calendar-preferences", () => ({
  useCalendarPreferences: () => ({ ...mockDisplay }),
}));
jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftEntries: () => ({ entries: mockEntries }),
  usePflegeShiftTemplates: () => ({ templates: [] }),
  usePflegeShiftProfile: () => ({
    profile: { federalState: "HE", holidayRegion: "NONE", timeZone: "Europe/Berlin" },
  }),
}));
const setStrength = jest
  .fn<(_strength: CalendarImageStrength) => Promise<void>>()
  .mockResolvedValue();
const background = {
  uri: null as string | null,
  strength: "medium" as CalendarImageStrength,
  setStrength,
  ready: true,
  busy: false,
  error: null as string | null,
  supported: true,
  choose: jest.fn<() => Promise<void>>().mockResolvedValue(),
  remove: jest.fn<() => Promise<void>>().mockResolvedValue(),
  undoRemove: jest.fn<() => Promise<void>>().mockResolvedValue(),
  reset: jest.fn<() => Promise<boolean>>().mockResolvedValue(true),
  canUndoRemoval: false,
  retry: jest.fn(),
};
function screenWith(
  overrides: Partial<AppearanceValue> = {},
  image: Partial<typeof background> = {},
) {
  return (
    <CalendarBackgroundContext value={{ ...background, ...image }}>
      <AppearanceContext value={{ ...preferences, ...overrides }}>
        <AppearanceScreen />
      </AppearanceContext>
    </CalendarBackgroundContext>
  );
}
function pictureScreen() {
  return screenWith({}, { uri: "file:///photo.jpg" });
}

describe("appearance controls", () => {
  beforeEach(() => {
    mockDisplay.ready = true;
    mockDisplay.error = null;
    mockDisplay.saving = false;
    mockDisplay.showShifts = true;
    mockDisplay.showAppointments = true;
    mockDisplay.showHolidays = true;
    mockDisplay.holidayColor = "ORANGE";
    mockDisplay.pastelColors = false;
    mockDisplay.labelMode = "SHORT";
    mockDisplay.showShiftTimes = false;
    mockDisplay.showShiftDuration = false;
    jest.spyOn(nativeModule, "useWindowDimensions").mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 1,
    });
  });

  it("offers persistent preset color modes with accessible rows and disabled loading state", async () => {
    const screen = await render(screenWith());
    const group = within(screen.getByLabelText("Farbschema für Dienste"));
    expect(group.getByRole("radio", { name: "Kräftige Farben", checked: true })).toHaveStyle({
      minHeight: 44,
    });
    expect(screen.queryByText("Eigene Farben bleiben erhalten.")).toBeNull();
    for (const mode of ["vivid", "pastel"]) {
      expect(screen.getByTestId(`shift-color-scheme-${mode}-swatches`).children).toHaveLength(3);
      expect(screen.getByTestId(`shift-color-scheme-${mode}-indicator`)).toBeTruthy();
    }
    expect(group.getByRole("radio", { name: "Kräftige Farben" })).toHaveStyle({
      backgroundColor: "transparent",
    });
    await fireEvent.press(group.getByRole("radio", { name: "Kräftige Farben" }));
    expect(mockDisplay.setPastelColors).not.toHaveBeenCalled();
    await fireEvent.press(group.getByRole("radio", { name: "Pastellfarben" }));
    expect(mockDisplay.setPastelColors).toHaveBeenCalledWith(true);
    mockDisplay.pastelColors = true;
    await screen.rerender(screenWith());
    expect(screen.getByRole("radio", { name: "Pastellfarben", checked: true })).toBeTruthy();
    expect(group.getByRole("radio", { name: "Pastellfarben" })).toHaveStyle({
      backgroundColor: "transparent",
    });
    await fireEvent.press(screen.getByRole("radio", { name: "Kräftige Farben" }));
    expect(mockDisplay.setPastelColors).toHaveBeenLastCalledWith(false);
    mockDisplay.ready = false;
    await screen.rerender(screenWith());
    expect(screen.getByRole("radio", { name: "Pastellfarben", disabled: true })).toBeTruthy();
  });

  it.each(["light", "dark"] as const)(
    "updates the live preview from legacy, current and custom colors in %s",
    async (mode) => {
      const original = mockEntries[0];
      try {
        mockEntries[0] = { ...original, color: "#4FCB68" };
        const screen = await render(screenWith({ mode }));

        const title = () => within(screen.getByLabelText("2026-10-06, Früh")).getByText("F");
        expect(title().parent).toHaveStyle({ backgroundColor: "#4FCB68" });
        mockDisplay.pastelColors = true;
        await screen.rerender(screenWith({ mode }));
        expect(title().parent).toHaveStyle({ backgroundColor: "#DDF4E2" });
        expect(mockEntries[0].color).toBe("#4FCB68");
        mockEntries[0] = { ...original, color: "#123456" };
        await screen.rerender(screenWith({ mode }));
        expect(title().parent).toHaveStyle({ backgroundColor: "#E1E6EA" });
        expect(mockEntries[0].color).toBe("#123456");
        mockEntries[0] = { ...original, color: "#E74C55" };
        await screen.rerender(screenWith({ mode }));
        expect(title().parent).toHaveStyle({ backgroundColor: "#F8D8DA" });
        mockDisplay.pastelColors = false;
        await screen.rerender(screenWith({ mode }));
        expect(title().parent).toHaveStyle({ backgroundColor: "#E74C55" });
      } finally {
        mockEntries[0] = original;
      }
    },
  );

  it("keeps the appearance mode and offers a custom calendar image without extra themes", async () => {
    const screen = await render(screenWith());
    expect(screen.getByRole("radio", { name: "System", checked: true })).toBeTruthy();
    for (const name of ["Minzbrise", "Lavendelruhe", "Rosenleinen", "Meeresluft"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.getByRole("button", { name: "Foto auswählen" })).toBeTruthy();
    expect(screen.queryByLabelText("Bildsichtbarkeit")).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "Dunkel" }));
    expect(preferences.setMode).toHaveBeenCalledWith("dark");
    expect(preferences.setTheme).not.toHaveBeenCalled();
  });

  it("offers held ten-percent adjustments instead of the three preset buttons", async () => {
    const screen = await render(pictureScreen());
    expect(screen.queryByRole("radio", { name: "Mittel" })).toBeNull();
    const slider = screen.getByRole("adjustable", { name: "Deckkraft des Kalenderfotos" });
    expect(slider).toHaveProp("accessibilityValue", {
      min: 0,
      max: 100,
      now: 25,
      text: "25 Prozent",
    });
    await fireEvent(slider, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(setStrength).toHaveBeenCalledWith(30);
    expect(screen.queryByText("0 %")).toBeNull();
    expect(screen.queryByText("100 %")).toBeNull();
    expect(
      screen.getByTestId("calendar-image-opacity-value", { includeHiddenElements: true }),
    ).toHaveTextContent("25 %");
    expect(
      screen.getByTestId("calendar-image-opacity-value", { includeHiddenElements: true }),
    ).toHaveStyle({ textAlign: "center" });
  });
  it("keeps an adjustable 44-point slider when text is large", async () => {
    jest
      .spyOn(nativeModule, "useWindowDimensions")
      .mockReturnValue({ width: 320, height: 640, scale: 2, fontScale: 2 });
    const screen = await render(pictureScreen());
    expect(screen.getByRole("adjustable", { name: "Deckkraft des Kalenderfotos" })).toHaveStyle({
      minHeight: 44,
    });
    expect(screen.getByRole("button", { name: "Foto ändern" })).toBeEnabled();
  });
  it("does not write again when the selected mode is pressed", async () => {
    const screen = await render(screenWith());
    await fireEvent.press(screen.getByRole("radio", { name: "System" }));
    expect(preferences.setMode).not.toHaveBeenCalled();
    expect(preferences.setTheme).not.toHaveBeenCalled();
  });
  it.each([
    { mode: "light", start: 54, end: 160, expected: "dark" },
    { mode: "light", start: 54, end: 390, expected: "system" },
    { mode: "system", start: 254, end: -50, expected: "light" },
    { mode: "light", start: 96, end: 130, expected: null },
    { mode: "light", start: 54, end: -50, expected: null },
  ] as const)(
    "snaps a drag from $start to $end once, keeping the grab point",
    async ({ mode, start, end, expected }) => {
      const screen = await render(screenWith({ mode }));
      await fireEvent(screen.getByTestId("appearance-mode-track"), "layout", {
        nativeEvent: { layout: { width: 308, height: 52, x: 0, y: 0 } },
      });
      const pan = getByGestureTestId("appearance-mode-pan");
      expect(pan.config).toMatchObject({
        activeOffsetXStart: -6,
        activeOffsetXEnd: 6,
        failOffsetYStart: -8,
        failOffsetYEnd: 8,
      });
      await act(async () => {
        fireGestureHandler<PanGesture>(pan, [
          { state: State.BEGAN, x: start, translationX: 0 },
          { state: State.ACTIVE, x: start + 10, translationX: 10 },
          { state: State.ACTIVE, x: 220, translationX: 220 - start },
          { state: State.END, x: end, translationX: end - start },
        ]);
      });
      expect(preferences.setMode).toHaveBeenCalledTimes(expected ? 1 : 0);
      if (expected) expect(preferences.setMode).toHaveBeenCalledWith(expected);
    },
  );

  it("discards a cancelled drag and disables dragging while preferences load", async () => {
    const screen = await render(screenWith({ mode: "system" }));
    expect(getByGestureTestId("appearance-mode-pan").config.enabled).toBe(false);
    await fireEvent(screen.getByTestId("appearance-mode-track"), "layout", {
      nativeEvent: { layout: { width: 308, height: 52, x: 0, y: 0 } },
    });
    const pan = getByGestureTestId("appearance-mode-pan");
    expect(pan.config.enabled).toBe(true);
    await act(async () => {
      fireGestureHandler<PanGesture>(pan, [
        { state: State.BEGAN, x: 254, translationX: 0 },
        { state: State.ACTIVE, x: 54, translationX: -200 },
        { state: State.CANCELLED, x: 54, translationX: -200 },
      ]);
    });
    expect(preferences.setMode).not.toHaveBeenCalled();
    await screen.rerender(screenWith({ ready: false }));
    expect(getByGestureTestId("appearance-mode-pan").config.enabled).toBe(false);
  });

  it("keeps the mode choices in one row with usable touch targets at large text sizes", async () => {
    jest.spyOn(nativeModule, "useWindowDimensions").mockReturnValue({
      width: 320,
      height: 640,
      scale: 2,
      fontScale: 2,
    });
    const screen = await render(screenWith({ mode: "light" }));
    expect(screen.getByLabelText("Erscheinungsbild")).toHaveStyle({
      flexDirection: "row",
    });
    for (const name of ["Hell", "Dunkel", "System"]) {
      expect(screen.getByRole("radio", { name })).toHaveStyle({ minHeight: 48 });
    }
  });

  it("keeps the three mode choices horizontal at medium text sizes", async () => {
    jest.spyOn(nativeModule, "useWindowDimensions").mockReturnValue({
      width: 375,
      height: 812,
      scale: 3,
      fontScale: 1.3,
    });
    const screen = await render(screenWith());
    expect(screen.getByLabelText("Erscheinungsbild")).toHaveStyle({ flexDirection: "row" });
  });

  it("starts the pill before a controlled mode change has rendered", async () => {
    jest.useFakeTimers();
    try {
      const screen = await render(screenWith({ mode: "light" }));
      await fireEvent(screen.getByTestId("appearance-mode-track"), "layout", {
        nativeEvent: { layout: { width: 308, height: 52, x: 0, y: 0 } },
      });
      await fireEvent.press(screen.getByRole("radio", { name: "Dunkel" }));
      await act(async () => {
        jest.advanceTimersByTime(96);
      });
      expect(
        getAnimatedStyle(screen.getByTestId("appearance-mode-active-surface")).width,
      ).toBeGreaterThan(115);
      expect(screen.getByRole("radio", { name: "Hell", checked: true })).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
  it("changes the local palette immediately and commits only the final choice after the fade", async () => {
    jest.useFakeTimers();
    const setMode = jest.fn();
    try {
      const screen = await render(
        <CalendarBackgroundContext value={background}>
          <AppearanceContext value={{ ...preferences, mode: "system", setMode }}>
            <CalendarDesignAppearance>
              <AppearanceScreen />
            </CalendarDesignAppearance>
          </AppearanceContext>
        </CalendarBackgroundContext>,
      );
      await fireEvent.press(screen.getByRole("radio", { name: "Dunkel" }));
      expect(screen.getByTestId("calendar-design-surface")).toHaveStyle({
        backgroundColor: resolvePalette("mint", true).groupedBackground,
      });
      await act(async () => {
        jest.advanceTimersByTime(180);
      });
      await fireEvent.press(screen.getByRole("radio", { name: "Hell" }));
      expect(screen.getByTestId("calendar-design-surface")).toHaveStyle({
        backgroundColor: resolvePalette("mint", false).groupedBackground,
      });
      await act(async () => {
        jest.advanceTimersByTime(319);
      });
      expect(setMode).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(setMode).toHaveBeenCalledTimes(1);
      expect(setMode).toHaveBeenCalledWith("light");
    } finally {
      jest.useRealTimers();
    }
  });
  it("cancels a reversal, honours System immediately and flushes on exit", async () => {
    jest.useFakeTimers();
    const setMode = jest.fn();
    try {
      const screen = await render(
        <CalendarBackgroundContext value={background}>
          <AppearanceContext value={{ ...preferences, mode: "dark", setMode }}>
            <CalendarDesignAppearance>
              <AppearanceScreen />
            </CalendarDesignAppearance>
          </AppearanceContext>
        </CalendarBackgroundContext>,
      );
      const press = (name: string) => fireEvent.press(screen.getByRole("radio", { name }));
      await press("Hell");
      await press("Dunkel");
      await act(async () => {
        jest.advanceTimersByTime(400);
      });
      expect(setMode).not.toHaveBeenCalled();
      await press("System");
      expect(setMode).toHaveBeenCalledWith("system");
      await press("Hell");
      await screen.unmount();
      await act(async () => {
        jest.advanceTimersByTime(400);
      });
      expect(setMode).toHaveBeenCalledTimes(2);
      expect(setMode).toHaveBeenLastCalledWith("light");
    } finally {
      jest.useRealTimers();
    }
  });

  it("stretches in flight, then settles at the new mode without remounting the controls", async () => {
    jest.useFakeTimers();
    try {
      const screen = await render(screenWith({ mode: "light" }));
      const track = screen.getByTestId("appearance-mode-track");
      await fireEvent(track, "layout", {
        nativeEvent: { layout: { width: 308, height: 52, x: 0, y: 0 } },
      });
      const pill = screen.getByTestId("appearance-mode-active-surface");
      await screen.rerender(screenWith({ mode: "dark" }));
      await act(async () => {
        jest.advanceTimersByTime(96);
      });
      const during = getAnimatedStyle(pill);
      expect(during.width).toBeGreaterThan(115);
      expect(during.top).toBeGreaterThan(4);
      expect(during.width).toBeLessThanOrEqual(152);
      await act(async () => {
        jest.advanceTimersByTime(1152);
      });
      expect(getAnimatedStyle(pill)).toMatchObject({
        width: 100,
        transform: [{ translateX: 100 }],
      });
      for (const id of [
        "calendar-design-surface",
        "calendar-photo-actions",
        "appearance-calendar-preview",
        "appearance-mode-active-surface",
      ]) {
        expect(getAnimatedStyle(screen.getByTestId(id))).toMatchObject({
          transitionProperty: "backgroundColor",
          transitionDuration: 320,
        });
      }
      expect(getAnimatedStyle(screen.getByText("Aussehen"))).toMatchObject({
        transitionProperty: "color",
        transitionDuration: 320,
      });
      expect(screen.getByTestId("appearance-mode-track")).toBe(track);
      expect(screen.getByTestId("calendar-design-controls")).toHaveStyle({
        backgroundColor: "transparent",
      });
      expect(screen.getByTestId("calendar-design-surface")).toHaveStyle({
        backgroundColor: resolvePalette("mint", true).groupedBackground,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps one sliding surface with contrasting mode icons in light and dark appearance", async () => {
    const screen = await render(screenWith({ mode: "light" }));
    for (const mode of ["light", "dark"] as const) {
      await screen.rerender(screenWith({ mode }));
      await fireEvent(screen.getByTestId("appearance-mode-track"), "layout", {
        nativeEvent: { layout: { width: 308, height: 52, x: 0, y: 0 } },
      });
      const palette = resolvePalette("mint", mode === "dark");
      expect(screen.getByTestId("appearance-mode-track").children[0]).toHaveStyle({
        backgroundColor: palette.selectionTrack,
      });
      expect(screen.getAllByTestId("appearance-mode-active-surface")).toHaveLength(1);
      expect(screen.getByTestId("appearance-mode-active-surface")).toHaveStyle({
        width: 100,
        backgroundColor: palette.primary,
      });
      const group = within(screen.getByLabelText("Erscheinungsbild"));
      const foreground = within(screen.getByTestId("appearance-mode-active-surface"));
      expect(
        foreground.getByText(mode === "light" ? "Hell" : "Dunkel", { includeHiddenElements: true }),
      ).toHaveStyle({
        color: palette.onPrimary,
      });
      expect(group.getAllByRole("radio")).toHaveLength(3);
      expect(group.getAllByRole("radio", { checked: true })).toHaveLength(1);
      expect(
        group.getByRole("radio", { name: mode === "light" ? "Hell" : "Dunkel", checked: true }),
      ).toBeTruthy();
      expect(group.getByRole("radio", { name: "System" })).toHaveProp(
        "accessibilityHint",
        "Folgt der Darstellung deines Geräts",
      );
    }
  });

  it("keeps saving feedback, retry and resetting available", async () => {
    const screen = await render(screenWith({ saving: true }));
    expect(screen.getByText("Wird gespeichert …")).toBeTruthy();
    await screen.rerender(screenWith({ error: "Darstellung konnte nicht gespeichert werden." }));
    expect(screen.getByText("Nicht alle Änderungen wurden gespeichert.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Modus erneut speichern" }));
    expect(preferences.retry).toHaveBeenCalled();
    const alert = jest.spyOn(ReactNative.Alert, "alert");
    await fireEvent.press(screen.getByRole("button", { name: "Kalenderoptionen zurücksetzen" }));
    expect(preferences.reset).not.toHaveBeenCalled();
    await alert.mock.calls[0][2]?.find((button) => button.text === "Zurücksetzen")?.onPress?.();
    expect(background.reset).toHaveBeenCalled();
    expect(mockDisplay.resetDisplay).toHaveBeenCalled();
    expect(preferences.reset).not.toHaveBeenCalled();
  });
  it("renders calendar examples, stored shift colors and date markers above settings", async () => {
    const screen = await render(pictureScreen());

    const preview = screen.getByTestId("appearance-calendar-preview");
    expect(within(preview).queryByText("Oktober 2026")).toBeNull();
    expect(within(preview).getByLabelText("2026-10-06, Früh")).toBeTruthy();
    const chip = within(within(preview).getByLabelText("2026-10-06, Früh")).getByText("F");
    expect(chip.parent).toHaveStyle({
      backgroundColor: calendarChipPalette("#7E57C2", false).main,
    });
    expect(
      within(preview).getByTestId("calendar-date-marker-2026-10-06", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    const root = screen.toJSON();
    expect(JSON.stringify(root).indexOf("appearance-calendar-preview")).toBeLessThan(
      JSON.stringify(root).indexOf("appearance-settings"),
    );
  });
  it("keeps only the rounded live preview floating above the scrolling sections without a fade", async () => {
    const screen = await render(pictureScreen());

    const preview = screen.getByTestId("appearance-calendar-preview");
    const controls = screen.getByTestId("calendar-design-controls");
    const serialized = JSON.stringify(screen.toJSON());
    const sections = [
      "appearance-settings",
      "calendar-background-settings",
      "calendar-shift-colors-settings",
      "calendar-label-settings",
      "calendar-time-settings",
      "calendar-content-settings",
      "calendar-holiday-color-settings",
      "Kalenderoptionen zurücksetzen",
    ];
    const positions = sections.map((id) => serialized.indexOf(id));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(screen.getAllByTestId(/^appearance-preview-week-/)).toHaveLength(2);
    for (const week of screen.getAllByTestId(/^appearance-preview-week-/)) {
      expect(within(week).getAllByTestId(/^calendar-combined-day-/)).toHaveLength(7);
    }
    expect(within(preview).queryByText("Oktober 2026")).toBeNull();

    expect(within(controls).queryByTestId("appearance-calendar-preview")).toBeNull();
    expect(
      screen.queryByTestId("calendar-design-scroll-fade", { includeHiddenElements: true }),
    ).toBeNull();
    const frame = screen.getByTestId("calendar-design-preview-frame");
    expect(frame).toHaveProp("pointerEvents", "box-none");
    expect(frame).toHaveStyle({ position: "absolute", zIndex: 1 });
    expect(frame.props.style.backgroundColor).toBeUndefined();
    expect(within(frame).getByTestId("appearance-calendar-preview")).toBe(preview);
    expect(controls).toHaveProp("contentInsetAdjustmentBehavior", "never");
    for (const name of [
      "Aussehen",
      "Eigenes Hintergrundbild",
      "Kalenderinhalt",
      "Dienstbezeichnung",
      "Zeitangabe",
    ])
      expect(within(controls).getByText(name)).toBeTruthy();
    for (const name of ["Dienste & Abwesenheiten", "Termine", "Feiertage"])
      expect(within(controls).getByRole("checkbox", { name })).toBeTruthy();
    expect(
      within(controls).getByRole("button", { name: "Kalenderoptionen zurücksetzen" }),
    ).toBeTruthy();
    await fireEvent.scroll(controls, {
      nativeEvent: {
        contentOffset: { x: 0, y: 600 },
        contentSize: { width: 390, height: 1400 },
        layoutMeasurement: { width: 390, height: 350 },
      },
    });
    expect(screen.getByTestId("appearance-calendar-preview")).toBe(preview);
    expect(preview).toBeVisible();
  });
  it("binds the settings to the measured report header while keeping the preview pinned", async () => {
    mockReportScrollEdge = true;
    mockRegisterReportScroll.mockClear();
    try {
      const screen = await render(
        <ReportScrollHeaderProvider>
          <ReportScrollHeader>
            <ReactNative.View />
          </ReportScrollHeader>
          {pictureScreen()}
        </ReportScrollHeaderProvider>,
      );
      expect(screen.queryByTestId("calendar-design-preview-frame")).toBeNull();
      const overlay = screen.getByTestId("report-scroll-header-content");
      const headerGap = SCREEN_LAYOUT.contentTopPadding;
      const rowBottom = 114;
      const previewHeight = CALENDAR_WIDGET_PREVIEW_METRICS.height;
      await fireEvent(overlay, "layout", {
        nativeEvent: { layout: { height: rowBottom + headerGap } },
      });
      const frame = screen.getByTestId("calendar-design-preview-frame");
      const controls = screen.getByTestId("calendar-design-controls");
      const preview = within(frame).getByTestId("appearance-calendar-preview");
      expect(frame).toHaveStyle({ top: rowBottom });
      await fireEvent(controls, "layout", { nativeEvent: { layout: { height: 740 } } });
      expect(mockRegisterReportScroll).toHaveBeenCalledWith(expect.anything());
      expect(ReactNative.StyleSheet.flatten(controls.props.style)?.marginTop).toBeUndefined();
      expect(ReactNative.StyleSheet.flatten(controls.props.contentContainerStyle)).toMatchObject({
        paddingTop: rowBottom + previewHeight + SCREEN_LAYOUT.sectionGap,
      });
      expect(controls.props.scrollIndicatorInsets.top).toBe(rowBottom + previewHeight);
      expect(controls.props.contentOffset).toBeUndefined();

      await fireEvent(overlay, "layout", {
        nativeEvent: { layout: { height: rowBottom + headerGap + 18 } },
      });
      expect(frame).toHaveStyle({ top: rowBottom + 18 });
      expect(within(frame).getByTestId("appearance-calendar-preview")).toBe(preview);
      expect(screen.getByTestId("calendar-design-controls")).toBe(controls);
      expect(controls.props.contentOffset).toBeUndefined();
    } finally {
      mockReportScrollEdge = false;
    }
  });
  it("updates the real preview for each saved strength and mode without replacing its date nodes", async () => {
    const screen = await render(pictureScreen());

    const marker = screen.getByTestId("calendar-date-marker-2026-10-06", {
      includeHiddenElements: true,
    });
    for (const mode of ["light", "dark"] as const) {
      for (const [strength, opacity] of [
        ["subtle", 0.9],
        ["medium", 0.75],
        ["strong", 0.6],
        [0, 1],
        [100, 0],
      ] as const) {
        await screen.rerender(screenWith({ mode }, { uri: "file:///photo.jpg", strength }));
        expect(
          screen.getByTestId("calendar-custom-background-overlay", { includeHiddenElements: true }),
        ).toHaveStyle({
          opacity,
          backgroundColor: resolvePalette("mint", mode === "dark").calendarBackground,
        });
        expect(
          screen.getByTestId("calendar-date-marker-2026-10-06", { includeHiddenElements: true }),
        ).toBe(marker);
      }
    }
  });
  it.each([null, "file:///photo.jpg"])(
    "shows the selected background once with one direct photo picker (photo=%s)",
    async (uri) => {
      const alert = jest.spyOn(ReactNative.Alert, "alert");
      const screen = await render(screenWith({}, { uri }));
      expect(screen.getByText("Eigenes Hintergrundbild")).toBeTruthy();
      expect(
        within(screen.getByTestId("calendar-photo-actions")).queryAllByRole("radio"),
      ).toHaveLength(0);
      expect(screen.queryByRole("button", { name: /Hintergrund/ })).toBeNull();
      await fireEvent.press(
        screen.getByRole("button", { name: uri ? "Foto ändern" : "Foto auswählen" }),
      );
      expect(background.choose).toHaveBeenCalledTimes(1);
      expect(background.remove).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
    },
  );
  it.each([false, true])(
    "limits the real preview to two accessible weeks (times=%s)",
    async (times) => {
      mockDisplay.showShiftTimes = times;
      const screen = await render(pictureScreen());

      const hidden = { includeHiddenElements: true };
      const dates = screen.getAllByTestId(/^calendar-date-marker-/, hidden);
      const adjacentDates = screen.getAllByTestId(/^calendar-adjacent-\d{4}/, hidden);
      expect(dates.length + adjacentDates.length).toBe(14);
      expect(screen.queryByTestId("calendar-date-marker-2026-10-12", hidden)).toBeNull();
      expect(screen.queryByLabelText(/2026-10-12/, hidden)).toBeNull();
      expect(screen.getByLabelText("2026-10-06, Früh")).toBeTruthy();
      expect(screen.getByTestId("appearance-preview-month").props.style.height).toBeLessThan(300);
    },
  );
  it("keeps preview height and date positions stable when shift details are toggled", async () => {
    const screen = await render(pictureScreen());

    const hidden = { includeHiddenElements: true };
    const height = screen.getByTestId("appearance-preview-month").props.style.height;
    const datePositions = () =>
      screen
        .getAllByTestId(/^calendar-date-marker-/, hidden)
        .map((marker) => ReactNative.StyleSheet.flatten(marker.props.style));
    const positions = datePositions();

    for (const [times, duration] of [
      [true, false],
      [true, true],
      [false, true],
      [false, false],
    ] as const) {
      mockDisplay.showShiftTimes = times;
      mockDisplay.showShiftDuration = duration;
      await screen.rerender(pictureScreen());
      expect(screen.getByTestId("appearance-preview-month")).toHaveStyle({ height });
      expect(datePositions()).toEqual(positions);
      const shift = within(screen.getByTestId("appearance-calendar-preview")).getByLabelText(
        "2026-10-06, Früh",
      );
      expect(within(shift).queryByText(/06:00/) !== null).toBe(times);
    }
  });
  it("uses a red text row for removing only the photo and provides undo", async () => {
    const screen = await render(pictureScreen());
    const hidden = { includeHiddenElements: true };
    const palette = resolvePalette("mint", false);
    expect(screen.getByTestId("appearance-calendar-preview")).toHaveStyle({
      backgroundColor: palette.calendarBackground,
    });
    expect(screen.queryByTestId("appearance-preview-weekend-background", hidden)).toBeNull();
    expect(screen.getByTestId("calendar-combined-day-2026-10-04")).toHaveStyle({
      backgroundColor: palette.text + "14",
    });
    expect(screen.getByText("Foto entfernen")).toHaveStyle({
      color: resolvePalette("mint", false).danger,
    });
    await fireEvent.press(screen.getByRole("button", { name: "Foto entfernen" }));
    expect(background.remove).toHaveBeenCalled();
    expect(preferences.reset).not.toHaveBeenCalled();
    expect(preferences.setMode).not.toHaveBeenCalled();
    expect(setStrength).not.toHaveBeenCalled();
    await screen.rerender(screenWith({}, { canUndoRemoval: true }));
    expect(screen.queryByTestId("calendar-custom-background-image", hidden)).toBeNull();
    expect(screen.getByTestId("appearance-preview-weekend-background", hidden)).toHaveStyle({
      backgroundColor: palette.surfaceRaised,
    });
    expect(screen.getByRole("button", { name: "Foto auswählen" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "LUNA Standard" })).toBeNull();
    expect(screen.queryByLabelText("Bildsichtbarkeit")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Rückgängig" }));
    expect(background.undoRemove).toHaveBeenCalled();
  });
  it("leaves settings and photos unchanged when resetting is canceled", async () => {
    const alert = jest.spyOn(ReactNative.Alert, "alert");
    const screen = await render(pictureScreen());
    await fireEvent.press(screen.getByRole("button", { name: "Kalenderoptionen zurücksetzen" }));
    await alert.mock.calls[0][2]?.find((button) => button.text === "Abbrechen")?.onPress?.();
    expect(preferences.reset).not.toHaveBeenCalled();
    expect(background.reset).not.toHaveBeenCalled();
  });
  it("keeps the mode when the confirmed background reset cannot be saved", async () => {
    background.reset.mockResolvedValueOnce(false);
    const alert = jest.spyOn(ReactNative.Alert, "alert");
    const screen = await render(pictureScreen());
    await fireEvent.press(screen.getByRole("button", { name: "Kalenderoptionen zurücksetzen" }));
    await alert.mock.calls[0][2]?.find((button) => button.text === "Zurücksetzen")?.onPress?.();
    expect(preferences.reset).not.toHaveBeenCalled();
  });
  it("keeps mode and photo rows operable with large type on a small iPhone", async () => {
    jest
      .spyOn(nativeModule, "useWindowDimensions")
      .mockReturnValue({ width: 320, height: 568, scale: 2, fontScale: 3 });
    const screen = await render(pictureScreen());
    for (const name of ["Hell", "Dunkel", "System"])
      expect(screen.getByRole("radio", { name })).toHaveStyle({ minHeight: 48 });
    expect(screen.getByRole("adjustable")).toHaveStyle({ minHeight: 44 });
    for (const name of ["Foto ändern", "Foto entfernen"])
      expect(screen.getByRole("button", { name })).toHaveStyle({ minHeight: 56 });
    expect(screen.getByRole("button", { name: "Kalenderoptionen zurücksetzen" })).toHaveStyle({
      minHeight: 40,
    });
    expect(screen.getByText("Änderungen werden automatisch gespeichert.")).toBeTruthy();
  });
  it("offers one photo entry and restores a removed photo through undo", async () => {
    const screen = await render(screenWith());
    expect(screen.getByText("Eigenes Hintergrundbild")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "LUNA Standard" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Eigenes Foto" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Foto auswählen" }));
    expect(background.choose).toHaveBeenCalledTimes(1);
    await screen.rerender(pictureScreen());
    expect(screen.queryByRole("button", { name: "Foto auswählen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Foto ändern" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Foto entfernen" }));
    expect(background.remove).toHaveBeenCalledTimes(1);
    await screen.rerender(screenWith({}, { canUndoRemoval: true }));
    await fireEvent.press(screen.getByRole("button", { name: "Rückgängig" }));
    expect(background.undoRemove).toHaveBeenCalledTimes(1);
    expect(background.choose).toHaveBeenCalledTimes(1);
  });
  it("keeps all three content choices independently checked and separates label and time choices", async () => {
    const screen = await render(screenWith());
    const content = within(screen.getByTestId("calendar-content-settings"));
    const choices = [
      ["Dienste & Abwesenheiten", mockDisplay.setShowShifts, "showShifts"],
      ["Termine", mockDisplay.setShowAppointments, "showAppointments"],
      ["Feiertage", mockDisplay.setShowHolidays, "showHolidays"],
    ] as const;
    expect(content.getAllByRole("checkbox", { checked: true })).toHaveLength(3);
    expect(content.queryAllByRole("switch")).toHaveLength(0);
    expect(content.queryAllByRole("radio")).toHaveLength(0);
    for (const [index, [name, setter, key]] of choices.entries()) {
      await fireEvent.press(content.getByRole("checkbox", { name }));
      expect(setter).toHaveBeenCalledWith(false);
      mockDisplay[key] = false;
      await screen.rerender(screenWith());
      expect(content.getByRole("checkbox", { name, checked: false })).toBeTruthy();
      expect(content.queryAllByRole("checkbox", { checked: true })).toHaveLength(2 - index);
    }
    for (const [index, [name, setter, key]] of choices.entries()) {
      await fireEvent.press(content.getByRole("checkbox", { name }));
      expect(setter).toHaveBeenLastCalledWith(true);
      mockDisplay[key] = true;
      await screen.rerender(screenWith());
      expect(content.getAllByRole("checkbox", { checked: true })).toHaveLength(index + 1);
    }
    const labels = within(screen.getByTestId("calendar-label-settings"));
    const times = within(screen.getByTestId("calendar-time-settings"));
    expect(labels.getAllByRole("radio")).toHaveLength(3);
    expect(times.getAllByRole("radio")).toHaveLength(3);
    expect(labels.queryByRole("radio", { name: "Startzeit" })).toBeNull();
    expect(times.queryByRole("radio", { name: "Name" })).toBeNull();
    await fireEvent.press(labels.getByRole("radio", { name: "Kürzel" }));
    expect(mockDisplay.setLabelMode).not.toHaveBeenCalled();
    await fireEvent.press(labels.getByRole("radio", { name: "Name" }));
    expect(mockDisplay.setLabelMode).toHaveBeenCalledWith("FULL");
    await fireEvent.press(times.getByRole("radio", { name: "Keine", checked: true }));
    expect(mockDisplay.setTimeDisplay).not.toHaveBeenCalled();
    await fireEvent.press(times.getByRole("radio", { name: "Startzeit" }));
    expect(mockDisplay.setTimeDisplay).toHaveBeenLastCalledWith("START");
    await fireEvent.press(times.getByRole("radio", { name: "Gesamtdauer" }));
    expect(mockDisplay.setTimeDisplay).toHaveBeenLastCalledWith("DURATION");
    mockDisplay.showShiftDuration = true;
    await screen.rerender(screenWith());
    expect(times.getByRole("radio", { name: "Gesamtdauer", checked: true })).toBeTruthy();
    await fireEvent.press(times.getByRole("radio", { name: "Keine" }));
    expect(mockDisplay.setTimeDisplay).toHaveBeenLastCalledWith("NONE");
    expect(mockDisplay.setShowShiftTimes).not.toHaveBeenCalled();
    expect(mockDisplay.setShowShiftDuration).not.toHaveBeenCalled();
  });
  it.each<[boolean, boolean, string | null]>([
    [false, false, "Keine"],
    [true, false, "Startzeit"],
    [false, true, "Gesamtdauer"],
    [true, true, null],
  ])(
    "keeps the stored time combination %s/%s until an explicit choice",
    async (times, duration, label) => {
      mockDisplay.showShiftTimes = times;
      mockDisplay.showShiftDuration = duration;
      const screen = await render(screenWith());
      const group = within(screen.getByTestId("calendar-time-settings"));
      if (label) {
        expect(group.getAllByRole("radio", { checked: true })).toHaveLength(1);
        expect(group.getByRole("radio", { name: label, checked: true })).toBeTruthy();
      } else {
        expect(group.queryAllByRole("radio", { checked: true })).toHaveLength(0);
        expect(group.getByText(/Bisher werden Startzeit und Gesamtdauer angezeigt/)).toBeTruthy();
      }
      expect(mockDisplay.setTimeDisplay).not.toHaveBeenCalled();
    },
  );
  it("offers three named color dots with fixed opacity and follows the selection in the live preview", async () => {
    const screen = await render(screenWith());
    const group = within(screen.getByTestId("calendar-holiday-color-settings"));
    expect(group.getAllByRole("radio")).toHaveLength(3);
    expect(group.getByRole("radio", { name: "Orange", checked: true })).toBeTruthy();
    expect(group.queryByRole("adjustable")).toBeNull();
    await fireEvent.press(group.getByRole("radio", { name: "Blau" }));
    expect(mockDisplay.setHolidayColor).toHaveBeenCalledWith("BLUE");
    mockDisplay.holidayColor = "BLUE";
    await screen.rerender(screenWith());
    expect(screen.getByTestId("calendar-combined-day-2026-10-01")).toHaveStyle({
      backgroundColor: "#3B82D040",
    });
    mockDisplay.showHolidays = false;
    await screen.rerender(screenWith());
    expect(group.getByRole("radio", { name: "Blau", checked: true })).toBeDisabled();
    expect(screen.getByTestId("calendar-combined-day-2026-10-01")).toHaveStyle({
      backgroundColor: "transparent",
    });
  });

  it("disables time choices in symbol mode and restores the saved selection in name mode", async () => {
    mockDisplay.showShiftTimes = true;
    mockDisplay.labelMode = "SYMBOL";
    const screen = await render(screenWith());
    const times = within(screen.getByTestId("calendar-time-settings"));
    expect(times.getByRole("radio", { name: "Keine", checked: true })).toBeDisabled();
    for (const name of ["Startzeit", "Gesamtdauer"]) {
      const option = times.getByRole("radio", { name });
      expect(option).toBeDisabled();
      await fireEvent.press(option);
    }
    expect(screen.getAllByTestId("calendar-symbol-badge")[0]).toHaveStyle({
      width: 26,
      height: 26,
    });
    expect(screen.queryByText("06:00")).toBeNull();
    expect(mockDisplay.setTimeDisplay).not.toHaveBeenCalled();

    mockDisplay.labelMode = "FULL";
    await screen.rerender(screenWith());
    expect(times.getByRole("radio", { name: "Startzeit", checked: true })).toBeEnabled();
    expect(within(screen.getByLabelText("2026-10-06, Früh")).getByText("06:00")).toBeTruthy();
  });

  it("retains label and time values while hidden services disable their controls", async () => {
    mockDisplay.showShifts = false;
    mockDisplay.showShiftTimes = true;
    mockDisplay.showShiftDuration = true;
    const screen = await render(screenWith());
    expect(screen.getByRole("radio", { name: "Kürzel", checked: true })).toBeDisabled();
    for (const name of ["Name", "Kürzel", "Symbol"]) {
      await fireEvent.press(screen.getByRole("radio", { name }));
      expect(screen.getByRole("radio", { name })).toBeDisabled();
    }
    for (const name of ["Startzeit", "Gesamtdauer"])
      expect(screen.getByRole("radio", { name })).toBeDisabled();
    expect(screen.getByText(/Aktiviere Dienste/)).toBeTruthy();
    expect(mockDisplay.setLabelMode).not.toHaveBeenCalled();
    expect(mockDisplay.setShowShiftTimes).not.toHaveBeenCalled();
    expect(mockDisplay.setShowShiftDuration).not.toHaveBeenCalled();
    mockDisplay.showShifts = true;
    await screen.rerender(screenWith());
    expect(screen.getByRole("radio", { name: "Kürzel", checked: true })).toBeEnabled();
    expect(screen.getByRole("radio", { name: "Startzeit" })).toBeEnabled();
    expect(screen.getByText(/Bisher werden Startzeit und Gesamtdauer angezeigt/)).toBeTruthy();
    expect(mockDisplay.setTimeDisplay).not.toHaveBeenCalled();
  });
  it("shows a calendar persistence failure and never announces a saved selection", async () => {
    mockDisplay.error = "Kalenderansicht konnte nicht gespeichert werden.";
    const screen = await render(screenWith());
    expect(screen.getByText(mockDisplay.error)).toBeTruthy();
    expect(screen.getByText("Nicht alle Änderungen wurden gespeichert.")).toBeTruthy();
    expect(screen.queryByText("Auswahl gespeichert.")).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: "Kalenderoptionen erneut versuchen" }),
    );
    expect(mockDisplay.retry).toHaveBeenCalled();
  });
  it("does not allow default values to overwrite an unloaded profile's preferences", async () => {
    mockDisplay.ready = false;
    const screen = await render(screenWith());
    for (const name of ["Dienste & Abwesenheiten", "Termine", "Feiertage"])
      expect(screen.getByRole("checkbox", { name })).toBeDisabled();
    for (const name of ["Name", "Kürzel", "Symbol", "Keine", "Startzeit", "Gesamtdauer"]) {
      expect(screen.getByRole("radio", { name })).toBeDisabled();
      await fireEvent.press(screen.getByRole("radio", { name }));
    }
    expect(mockDisplay.setTimeDisplay).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Kalenderoptionen zurücksetzen" })).toBeDisabled();
  });
  it("names the calendar-only reset scope explicitly", async () => {
    const alert = jest.spyOn(ReactNative.Alert, "alert");
    const screen = await render(screenWith({ mode: "dark" }));
    await fireEvent.press(screen.getByRole("button", { name: "Kalenderoptionen zurücksetzen" }));
    expect(alert.mock.calls[0][1]).toMatch(
      /Kalenderfoto wird entfernt und die Kalenderanzeige zurückgesetzt/,
    );
    expect(alert.mock.calls[0][1]).toMatch(
      /Hell-\/Dunkelmodus, Schichtfarben, Profile und Dienste bleiben erhalten/,
    );
    await alert.mock.calls[0][2]?.find((button) => button.text === "Zurücksetzen")?.onPress?.();
    expect(mockDisplay.resetDisplay).toHaveBeenCalledTimes(1);
    expect(preferences.reset).not.toHaveBeenCalled();
    expect(preferences.setMode).not.toHaveBeenCalled();
  });
});
