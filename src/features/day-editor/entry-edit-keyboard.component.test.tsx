import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { useState } from "react";
import { Dimensions, Keyboard, Platform, TextInput } from "react-native";
import type { KeyboardEvent, KeyboardEventName } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { EntryEditOverlayFrame } from "@/features/day-editor/entry-edit-overlay-frame";
import { SPACING } from "@/theme/tokens";

let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual<typeof import("react-native-reanimated")>("react-native-reanimated"),
  useReducedMotion: () => mockReduceMotion,
}));

const keyboardEvent: KeyboardEvent = {
  duration: 250,
  easing: "keyboard",
  endCoordinates: { screenX: 0, screenY: 600, width: 430, height: 332 },
};

async function setup(visible = false, staged = false, expanded = false) {
  jest.spyOn(Keyboard, "isVisible").mockReturnValue(visible);
  const listeners = jest.spyOn(Keyboard, "addListener");
  const scheduleAnimation = jest
    .spyOn(Keyboard, "scheduleLayoutAnimation")
    .mockImplementation(() => {});
  const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
  const onRequestClose = jest.fn(async () => true);
  const onDismiss = jest.fn();
  const overviewStage = staged
    ? {
        expanded,
        compactHeightFraction: 0.68,
        onExpand: jest.fn(),
        onCollapse: jest.fn(),
      }
    : undefined;
  function Harness() {
    const [note, setNote] = useState("Erste Zeile\nZweite Zeile");
    return (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 430, height: 932 },
          insets: { top: 59, right: 0, bottom: 34, left: 0 },
        }}
      >
        <EntryEditOverlayFrame
          busy={false}
          cardContent={
            <TextInput accessibilityLabel="Notiz" multiline value={note} onChangeText={setNote} />
          }
          date="2026-09-20"
          durationMinutes={60}
          error={null}
          headerColor="#C93443"
          nativePresentation={staged ? false : undefined}
          onDismiss={onDismiss}
          onRequestClose={onRequestClose}
          overviewStage={overviewStage}
          testIDPrefix="test-edit"
        />
      </SafeAreaProvider>
    );
  }
  const screen = await render(<Harness />);
  async function emit(name: KeyboardEventName, event = keyboardEvent) {
    await act(() => {
      for (const [eventName, callback] of listeners.mock.calls) {
        if (eventName === name) callback(event);
      }
    });
  }
  return { screen, emit, dismiss, onRequestClose, onDismiss, listeners, scheduleAnimation };
}

afterEach(() => {
  mockReduceMotion = false;
  jest.restoreAllMocks();
});

describe("Entry editor keyboard action", () => {
  it("keeps the header and toolbar outside the bounded form scroller", async () => {
    const { screen } = await setup(true);
    const fields = screen.getByTestId("test-edit-fields");
    expect(screen.getByTestId("test-edit-safe-viewport")).toHaveStyle({
      flex: 1,
      paddingTop: SPACING.sm,
    });
    // An explicit fallback flexGrow: 0 wins over flex: 1 in native Yoga.
    expect(fields).toHaveStyle({ flexGrow: 1, flexShrink: 1, flexBasis: 0 });
    expect(fields).toHaveProp("contentContainerStyle", { paddingBottom: SPACING.md });
    expect(screen.getByTestId("test-edit-card")).toHaveStyle({
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
    });
    expect(fields).toHaveProp("automaticallyAdjustKeyboardInsets", false);
    expect(fields).toHaveProp("contentInsetAdjustmentBehavior", "never");
    expect(within(fields).getByLabelText("Notiz")).toBeTruthy();
    expect(within(fields).queryByTestId("test-edit-drag-handle")).toBeNull();
    expect(within(fields).queryByTestId("test-edit-keyboard-toolbar")).toBeNull();
    expect(screen.getByTestId("test-edit-drag-handle")).toHaveStyle({ flexShrink: 0 });
    expect(screen.getByTestId("test-edit-keyboard-toolbar").parent).toBe(
      screen.getByTestId("test-edit-card"),
    );
  });

  it("keeps the quick sheet header below the safe area with the keyboard open", async () => {
    const { screen } = await setup(true, true);
    expect(screen.getByTestId("test-edit-safe-viewport")).toHaveStyle({ marginTop: 59 });
    expect(screen.getByRole("button", { name: "Fertig, Tastatur schließen" })).toBeEnabled();
  });

  it("reserves the iOS keypad once below the expanded editor and preserves the top inset", async () => {
    const { screen, emit } = await setup(false, true, true);
    const viewport = () => screen.getByTestId("test-edit-safe-viewport");
    await emit("keyboardWillShow");
    expect(viewport()).toHaveStyle({ marginTop: 59, marginBottom: 332 });
    expect(screen.getByTestId("test-edit-sheet").parent).toHaveStyle({ flex: 1 });
    expect(screen.getByTestId("test-edit-keyboard-toolbar").parent).toBe(
      screen.getByTestId("test-edit-card"),
    );
    await emit("keyboardWillChangeFrame", {
      ...keyboardEvent,
      endCoordinates: { ...keyboardEvent.endCoordinates, height: 300, screenY: 632 },
    });
    expect(viewport()).toHaveStyle({ marginTop: 59, marginBottom: 300 });
    await emit("keyboardWillHide");
    expect(viewport()).not.toHaveStyle({ marginBottom: 300 });
    expect(screen.queryByTestId("test-edit-keyboard-toolbar")).toBeNull();
  });
  it("offers only keyboard dismissal while typing and restores the save action afterward", async () => {
    const { screen, emit, onRequestClose } = await setup();
    expect(screen.getByRole("button", { name: "Schließen und speichern" })).toBeTruthy();
    expect(screen.getByTestId("test-edit-close-arrival").props.entering).toBeUndefined();
    expect(screen.getByTestId("test-edit-sheet").parent!.props.entering).toBeUndefined();
    expect(screen.queryByTestId("test-edit-backdrop")).toBeNull();
    await emit("keyboardWillShow");
    expect(screen.queryByRole("button", { name: "Schließen und speichern" })).toBeNull();
    expect(screen.getByRole("button", { name: "Fertig, Tastatur schließen" })).toBeTruthy();
    await emit("keyboardWillHide");
    expect(screen.queryByRole("button", { name: "Fertig, Tastatur schließen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Schließen und speichern" })).toBeTruthy();
    expect(screen.getByTestId("test-edit-close-arrival").props.entering).toBeUndefined();
    expect(screen.getByTestId("test-edit-close-arrival")).toHaveStyle({ paddingBottom: 34 });
    expect(screen.getByTestId("test-edit-card")).toHaveStyle({ borderRadius: 0 });
    expect(screen.getByTestId("test-edit-fields").props.contentContainerStyle).toBeUndefined();
    expect(onRequestClose).not.toHaveBeenCalled();
  });

  it("shows an accessible action only while the keyboard is visible", async () => {
    const { screen, emit } = await setup();
    expect(screen.queryByRole("button", { name: "Fertig, Tastatur schließen" })).toBeNull();
    await emit(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow");
    expect(screen.getByRole("button", { name: "Fertig, Tastatur schließen" })).toHaveStyle({
      minHeight: 44,
      minWidth: 44,
    });
    expect(screen.getByTestId("test-edit-sheet")).toHaveProp("accessibilityViewIsModal", true);
    await emit(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide");
    expect(screen.queryByRole("button", { name: "Fertig, Tastatur schließen" })).toBeNull();
  });

  it("dismisses only the keyboard and preserves the multiline draft without saving", async () => {
    const { screen, emit, dismiss, onRequestClose, onDismiss } = await setup(true);
    await fireEvent.changeText(screen.getByLabelText("Notiz"), "Geändert\nNotiz bleibt");
    await fireEvent.press(screen.getByRole("button", { name: "Fertig, Tastatur schließen" }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    await emit(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide");
    expect(screen.getByDisplayValue("Geändert\nNotiz bleibt")).toBeTruthy();
    expect(screen.getByTestId("test-edit-sheet")).toBeTruthy();
    expect(onRequestClose).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Schließen und speichern" }));
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });

  it("synchronizes the iOS toolbar before hide finishes and supports reopening", async () => {
    const { screen, emit, scheduleAnimation, onRequestClose, onDismiss } = await setup(true);
    expect(Platform.OS).toBe("ios");
    await emit("keyboardWillHide");
    expect(screen.queryByRole("button", { name: "Fertig, Tastatur schließen" })).toBeNull();
    expect(scheduleAnimation).toHaveBeenLastCalledWith(keyboardEvent);
    const scheduled = scheduleAnimation.mock.calls.length;
    await emit("keyboardDidHide");
    expect(scheduleAnimation).toHaveBeenCalledTimes(scheduled);
    await emit("keyboardWillShow");
    expect(screen.getByRole("button", { name: "Fertig, Tastatur schließen" })).toBeTruthy();
    expect(scheduleAnimation).toHaveBeenCalledTimes(scheduled + 1);
    expect(screen.getByDisplayValue("Erste Zeile\nZweite Zeile")).toBeTruthy();
    expect(onRequestClose).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("removes its keyboard listeners when the editor unmounts", async () => {
    const { screen, listeners } = await setup();
    const subscriptions = listeners.mock.results
      .filter((result) => result.type === "return")
      .map((result) => jest.spyOn(result.value as { remove: () => void }, "remove"));
    await screen.unmount();
    expect(subscriptions.length).toBeGreaterThanOrEqual(2);
    for (const remove of subscriptions) expect(remove).toHaveBeenCalled();
  });

  it("starts the footer motion only when the popup finishes opening", async () => {
    const sequence = jest.spyOn(Reanimated, "withSequence");
    const timing = jest.spyOn(Reanimated, "withTiming");
    const { screen, emit } = await setup(false, true);
    timing.mockClear();
    const footer = screen.getByTestId("test-edit-close-arrival");
    expect(footer).toHaveStyle({
      transform: [{ translateY: Dimensions.get("window").height }, { scaleX: 1 }, { scaleY: 1 }],
    });
    expect(sequence).not.toHaveBeenCalled();
    const entering = screen.getByTestId("test-edit-sheet").parent!.props.entering as {
      callbackV?: (finished: boolean) => void;
    };
    expect(entering.callbackV).toEqual(expect.any(Function));
    await act(() => entering.callbackV?.(true));
    expect(sequence).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 100 }));
    await emit("keyboardWillShow");
    await emit("keyboardWillHide");
    expect(screen.getByRole("button", { name: "Schließen und speichern" })).toBeTruthy();
    expect(sequence).toHaveBeenCalledTimes(1);
  });

  it("moves the popup and its footer together as soon as close is pressed", async () => {
    const timing = jest.spyOn(Reanimated, "withTiming").mockImplementation((target) => target);
    const { screen, onDismiss, onRequestClose } = await setup(false, true);
    const popup = screen.getByTestId("test-edit-sheet");
    const footer = screen.getByTestId("test-edit-close-arrival");
    const entering = popup.parent!.props.entering as { callbackV?: (finished: boolean) => void };
    await act(() => entering.callbackV?.(false));
    expect(screen.getByTestId("test-edit-card").parent).toBe(popup);
    expect(footer.parent).toBe(popup);
    timing.mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "Schließen und speichern" }));

    expect(onRequestClose).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledTimes(2);
    const [popupTarget, options, finishPopupExit] = timing.mock.calls[0];
    const viewportHeight = Dimensions.get("window").height;
    expect(Number(popupTarget)).toBeGreaterThan(viewportHeight * 0.68);
    expect(Number(popupTarget)).toBeLessThan(viewportHeight);
    expect(options).toEqual(expect.objectContaining({ duration: 240 }));
    expect(timing.mock.calls[1]).toEqual([0, options]);
    expect(Reanimated.getAnimatedStyle(popup).transform).toEqual([{ translateY: popupTarget }]);
    expect(Reanimated.getAnimatedStyle(footer).transform).toEqual([
      { translateY: 0 },
      { scaleX: 1 },
      { scaleY: 1 },
    ]);
    expect(onDismiss).not.toHaveBeenCalled();
    await act(() => finishPopupExit?.(true));
    await waitFor(() => expect(onDismiss).toHaveBeenCalledTimes(1));
  });

  it("restores the popup with its footer when saving fails", async () => {
    const { screen, onDismiss, onRequestClose } = await setup(false, true);
    onRequestClose.mockResolvedValueOnce(false);
    const timing = jest.spyOn(Reanimated, "withTiming").mockImplementation((target) => target);
    await fireEvent.press(screen.getByRole("button", { name: "Schließen und speichern" }));

    expect(timing.mock.calls.map(([target]) => target)).toEqual([expect.any(Number), 0, 0, 1]);
    expect(screen.getByRole("button", { name: "Schließen und speichern" })).toBeEnabled();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("omits the sheet slide and footer arrival when motion is reduced", async () => {
    mockReduceMotion = true;
    const sequence = jest.spyOn(Reanimated, "withSequence");
    const { screen, onRequestClose } = await setup(false, true);
    expect(sequence).not.toHaveBeenCalled();
    expect(screen.getByTestId("test-edit-sheet").parent!.props.entering).toBeUndefined();
    await fireEvent.press(screen.getByRole("button", { name: "Schließen und speichern" }));
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });
});
