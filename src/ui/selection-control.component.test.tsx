import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { getAnimatedStyle } from "react-native-reanimated";
import { State, type PanGesture } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { act, fireEvent, render, within } from "@testing-library/react-native";

import { DARK_PALETTE, LIGHT_PALETTE } from "@/theme/palette-values";
import { SelectionControl } from "@/ui/selection-control";
import { SelectionChip, SelectionRow } from "@/ui/selection-option";

let mockSelectionPalette = LIGHT_PALETTE;
jest.mock("@/theme/palette", () => ({ usePalette: () => mockSelectionPalette }));

const items = [
  { value: "tariff", label: "Nach Tarif" },
  { value: "manual", label: "Eigenes Brutto" },
] as const;
const nativeModule = jest.requireActual<typeof import("react-native")>("react-native");

describe("shared selection family", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockSelectionPalette = LIGHT_PALETTE;
    jest
      .spyOn(nativeModule, "useWindowDimensions")
      .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
  });

  it("announces a setting as a radio choice and reflects the controlled value after one callback", async () => {
    const onChange = jest.fn();
    const screen = await render(
      <SelectionControl
        items={items}
        value="tariff"
        onChange={onChange}
        accessibilityLabel="Gehaltsgrundlage"
      />,
    );
    expect(screen.getByRole("radio", { name: "Nach Tarif", checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Eigenes Brutto" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("manual");
    await screen.rerender(
      <SelectionControl
        items={items}
        value="manual"
        onChange={onChange}
        accessibilityLabel="Gehaltsgrundlage"
      />,
    );
    expect(screen.getByRole("radio", { name: "Eigenes Brutto", checked: true })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Nach Tarif", checked: false })).toBeTruthy();
  });

  it("keeps disabled settings, chips and rows from invoking their actions", async () => {
    const onPress = jest.fn();
    const screen = await render(
      <>
        <SelectionControl items={items} value="tariff" onChange={onPress} disabled />
        <SelectionChip label="Nacht" selected onPress={onPress} disabled />
        <SelectionRow label="Zum Dienstbeginn" selected onPress={onPress} disabled />
      </>,
    );
    for (const name of ["Eigenes Brutto", "Nacht", "Zum Dienstbeginn"]) {
      const choice = screen.getByRole("radio", { name, disabled: true });
      await fireEvent.press(choice);
    }
    expect(onPress).not.toHaveBeenCalled();
  });

  it("stretches across the gap and commits a drag once on release", async () => {
    jest.useFakeTimers();
    const onChange = jest.fn();
    try {
      const screen = await render(
        <SelectionControl
          items={items}
          value="tariff"
          onChange={onChange}
          centered
          highContrast
          density="compact"
          testID="salary"
        />,
      );
      await fireEvent(screen.getByTestId("salary"), "layout", {
        nativeEvent: { layout: { width: 216, height: 44, x: 0, y: 0 } },
      });
      const pill = screen.getByTestId("salary:active-surface");
      const labels = within(pill).getByText("Nach Tarif", { includeHiddenElements: true }).parent
        ?.parent;
      if (!labels) throw new Error("Missing active label row");
      const expectCenteredLabels = () => {
        const { top, bottom } = getAnimatedStyle(pill);
        const row = getAnimatedStyle(labels);
        expect(Number.isInteger(Number(top) * nativeModule.PixelRatio.get())).toBe(true);
        expect(row.top).toBeCloseTo(-Number(top));
        expect(row.bottom).toBeCloseTo(-Number(bottom));
      };
      expect(getAnimatedStyle(pill)).toMatchObject({ width: 102, top: 6 });
      expectCenteredLabels();
      await act(async () => {
        jest.advanceTimersByTime(32);
        fireGestureHandler<PanGesture>(getByGestureTestId("salary:pan"), [
          { state: State.BEGAN, x: 55, translationX: 0 },
          { state: State.ACTIVE, x: 118, translationX: 63 },
          { state: State.END, x: 125, translationX: 70 },
        ]);
        jest.runAllTicks();
      });
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith("manual");
      await act(async () => {
        jest.advanceTimersByTime(64);
      });
      expect(getAnimatedStyle(pill).width).toBeGreaterThan(102);
      expectCenteredLabels();
      await act(async () => {
        jest.advanceTimersByTime(1200);
      });
      expect(getAnimatedStyle(pill)).toMatchObject({
        width: 102,
        top: 6,
        transform: [{ translateX: 106 }],
      });
      expectCenteredLabels();
    } finally {
      jest.useRealTimers();
    }
  });
  it.each([
    { left: "Stündlich", right: "Monatlich", compact: true, height: 44, inset: 6 },
    { left: "Ganztägig", right: "Zeitfenster", compact: true, height: 44, inset: 6 },
    { left: "%", right: "€/Std.", compact: true, height: 44, inset: 6 },
    { left: "Nach Tarif", right: "Eigenes Brutto", compact: false, height: 48, inset: 4 },
  ])(
    "aligns both labels in the $left / $right control",
    async ({ left, right, compact, height, inset }) => {
      const options = [
        { value: "left", label: left },
        { value: "right", label: right },
      ];
      const screen = await render(
        <SelectionControl
          items={options}
          value="right"
          onChange={jest.fn()}
          centered={compact}
          density={compact ? "compact" : "regular"}
          highContrast={compact}
          testID="aligned"
        />,
      );
      await fireEvent(screen.getByTestId("aligned"), "layout", {
        nativeEvent: { layout: { width: compact ? 216 : 320, height, x: 0, y: 0 } },
      });
      const pill = screen.getByTestId("aligned:active-surface");
      expect(getAnimatedStyle(pill)).toMatchObject({ top: inset, bottom: inset });
      for (const name of [left, right]) {
        expect(screen.getByRole("radio", { name })).toHaveStyle({ minHeight: height });
        const active = within(pill).getByText(name, { includeHiddenElements: true });
        expect(active.parent?.parent).toHaveStyle({ top: -inset, bottom: -inset });
      }
    },
  );

  it("gives compact centered settings equal segments and a 44-point tap target", async () => {
    const screen = await render(
      <SelectionControl
        centered
        density="compact"
        highContrast
        items={items}
        value="tariff"
        onChange={jest.fn()}
        testID="compact-selection"
      />,
    );
    expect(screen.getByTestId("compact-selection")).toHaveStyle({
      alignSelf: "center",
      width: 216,
    });
    for (const { label } of items) {
      expect(screen.getByRole("radio", { name: label })).toHaveStyle({
        flexBasis: 0,
        flexGrow: 1,
        minHeight: 44,
        minWidth: 44,
      });
    }
    expect(screen.getByTestId("compact-selection:active-surface")).toHaveStyle({
      top: 6,
      bottom: 6,
      backgroundColor: LIGHT_PALETTE.selectionContrastSurface,
    });
  });

  it.each(["ios", "android"] as const)(
    "keeps large %s selection labels and touch targets separate",
    async (os) => {
      jest.replaceProperty(nativeModule.Platform, "OS", os);
      jest
        .spyOn(nativeModule, "useWindowDimensions")
        .mockReturnValue({ width: 320, height: 640, scale: 2, fontScale: 2 });
      const screen = await render(
        <SelectionControl
          items={items}
          value="tariff"
          onChange={jest.fn()}
          testID="large-selection"
        />,
      );
      expect(screen.getByTestId("large-selection")).toHaveStyle(
        os === "ios" ? { flexDirection: "row" } : { flexDirection: "column", borderRadius: 24 },
      );
      for (const item of items) {
        const option = screen.getByRole("radio", { name: item.label });
        expect(option).toHaveStyle({ minHeight: 48, borderRadius: 999 });
        expect(option.props.hitSlop).toBeUndefined();
        const text = screen.getByText(item.label);
        expect(text.props.numberOfLines).toBeUndefined();
        expect(text.props.maxFontSizeMultiplier).toBe(0);
        expect(text.props.adjustsFontSizeToFit).not.toBe(true);
      }
    },
  );

  it.each([LIGHT_PALETTE, DARK_PALETTE])(
    "uses semantic selection colors for dark=$dark",
    async (palette) => {
      mockSelectionPalette = palette;
      const screen = await render(
        <SelectionControl
          items={items}
          value="tariff"
          onChange={jest.fn()}
          testID="mode-selection"
        />,
      );
      expect(screen.getByTestId("mode-selection:track")).toHaveStyle({
        backgroundColor: palette.selectionTrack,
        borderRadius: 999,
        borderCurve: "continuous",
      });
      expect(screen.getByTestId("mode-selection:active-surface")).toHaveStyle({
        borderRadius: 999,
        borderCurve: "continuous",
      });
      expect(screen.getByText("Nach Tarif")).toHaveStyle({ color: palette.text });
      expect(screen.getByRole("radio", { name: "Nach Tarif", checked: true })).toBeTruthy();
    },
  );

  it("preserves actions and selected state in long rows and filter chips", async () => {
    const onPress = jest.fn();
    const screen = await render(
      <>
        <SelectionChip label="Nacht" caption="120,00 €" selected onPress={onPress} />
        <SelectionRow label="Benutzerdefiniert" selected={false} onPress={onPress} navigation />
      </>,
    );
    expect(screen.getByRole("radio", { name: "Nacht", checked: true })).toHaveStyle({
      borderRadius: 999,
    });
    expect(screen.getByText("120,00 €")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Benutzerdefiniert", checked: false }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
