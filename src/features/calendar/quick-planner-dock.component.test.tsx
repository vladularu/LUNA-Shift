import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { AnimationCallback, SharedValue, WithTimingConfig } from "react-native-reanimated";

import type { ShiftTemplate } from "@/domain/types";
import { buildQuickEntryActions } from "@/features/calendar/quick-entry-actions";
import { QUICK_PLANNER_METRICS } from "@/features/calendar/quick-planner-appearance";
import {
  QuickPlannerDock,
  quickPlannerTransitionDuration,
} from "@/features/calendar/quick-planner-dock";
import {
  quickPlannerControlMotion,
  quickPlannerDockMotion,
  plannerGridOffset,
  plannerProfileOpacity,
} from "@/features/calendar/quick-planner-control-motion";
import { MOTION } from "@/theme/motion";
import { CALENDAR_METRICS } from "@/theme/tokens";
import { DARK_PALETTE, LIGHT_PALETTE } from "@/theme/palette-values";
import {
  colorContrastRatio,
  MINIMUM_TEXT_CONTRAST,
  MINIMUM_UI_CONTRAST,
} from "@/theme/color-contrast";

let mockReducedMotion = false;
let mockTimingValue: number | undefined;
let mockCloseCompletion: AnimationCallback | undefined;
const mockCancel = jest.fn();
const mockNativeScrollStates: { x: number }[] = [];
const mockTiming = jest.fn(
  (target: number, _config?: WithTimingConfig, complete?: AnimationCallback) => {
    if (complete) mockCloseCompletion = complete;
    return mockTimingValue ?? target;
  },
);
jest.mock("react-native", () => {
  const native = jest.requireActual<typeof import("react-native")>("react-native");
  const React = jest.requireActual<typeof import("react")>("react");
  const mocked = Object.create(null, Object.getOwnPropertyDescriptors(native));
  Object.defineProperty(mocked, "useWindowDimensions", {
    enumerable: true,
    configurable: true,
    get: () => native.useWindowDimensions,
  });
  Object.defineProperty(mocked, "useColorScheme", {
    enumerable: true,
    configurable: true,
    get: () => native.useColorScheme,
  });
  Object.defineProperty(mocked, "ScrollView", {
    enumerable: true,
    configurable: true,
    value: React.forwardRef(function ScrollView(
      props: import("react-native").ScrollViewProps,
      ref,
    ) {
      const state = React.useRef({ x: 0 });
      React.useImperativeHandle(ref, () => ({
        scrollTo: ({ x = 0 }: { x?: number }) => {
          state.current.x = x;
        },
      }));
      React.useLayoutEffect(() => {
        mockNativeScrollStates.push(state.current);
      }, []);
      const nativeProps = {
        ...props,
        onScroll: (
          event: import("react-native").NativeSyntheticEvent<
            import("react-native").NativeScrollEvent
          >,
        ) => {
          state.current.x = event.nativeEvent.contentOffset.x;
          props.onScroll?.(event);
        },
      };
      return <native.View {...nativeProps}>{props.children}</native.View>;
    }),
  });
  return mocked;
});
// Controlled UI runtime: timing calls are recorded, closing completes only when the test says so.
jest.mock("react-native-reanimated", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    ...jest.requireActual<typeof import("react-native-reanimated")>("react-native-reanimated"),
    useSharedValue: (initial: number) =>
      React.useRef({
        value: initial,
        get() {
          return this.value;
        },
        set(next: number) {
          this.value = next;
        },
      }).current,
    useAnimatedStyle: (compute: () => object) => compute(),
    useReducedMotion: () => mockReducedMotion,
    withTiming: (target: number, config?: WithTimingConfig, complete?: AnimationCallback) =>
      mockTiming(target, config, complete),
    cancelAnimation: (value: unknown) => mockCancel(value),
    runOnJS: (callback: () => void) => callback,
  };
});

jest.mock("@/ui/icon", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return function Icon({ name }: { name: string }) {
    return <Text>{name}</Text>;
  };
});

const TEMPLATE: ShiftTemplate = {
  id: "early",
  name: "Früh",
  type: "EARLY",
  startTime: "06:00",
  endTime: "14:12",
  breakMinutes: 30,
  color: "#62B94C",
  symbol: "F",
  sortOrder: 10,
  deletedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  revision: 1,
};

async function renderDock({
  onClose = jest.fn(),
  onOpen = jest.fn(),
  open = true,
  busy = false,
  activeKey = "template:early",
  bottomInset = 34,
  template = TEMPLATE,
  templates = [template],
}: {
  onClose?: jest.Mock;
  onOpen?: jest.Mock;
  open?: boolean;
  busy?: boolean;
  activeKey?: string | null;
  bottomInset?: number;
  template?: ShiftTemplate;
  templates?: readonly ShiftTemplate[];
} = {}) {
  let selectedKey = activeKey;
  const transitionProgress = {
    value: open ? 1 : 0,
    get() {
      return this.value;
    },
  } as SharedValue<number>;
  const tree = (nextOpen: boolean, active = true) => (
    <SafeAreaProvider
      initialMetrics={{
        frame: { height: 932, width: 430, x: 0, y: 0 },
        insets: { bottom: bottomInset, left: 0, right: 0, top: 59 },
      }}
    >
      <QuickPlannerDock
        active={active}
        transitionProgress={transitionProgress}
        actions={buildQuickEntryActions(templates).filter((action) => action.kind === "TEMPLATE")}
        activeKey={selectedKey}
        busy={busy}
        onOpen={onOpen}
        onClose={onClose}
        onSelectAction={jest.fn()}
        open={nextOpen}
      />
    </SafeAreaProvider>
  );
  const screen = await render(tree(open));
  return {
    ...screen,
    setOpen: (nextOpen: boolean) => screen.rerender(tree(nextOpen)),
    setActive: (active: boolean) => screen.rerender(tree(open, active)),
    setActiveKey: (key: string | null) => {
      selectedKey = key;
      return screen.rerender(tree(open));
    },
  };
}

describe("QuickPlannerDock", () => {
  it.each([false, true])(
    "starts again with the first five saved services only after closing and reopening (reduced=%s)",
    async (reduced) => {
      mockReducedMotion = reduced;
      const templates = Array.from({ length: 13 }, (_, index) => ({
        ...TEMPLATE,
        id: String(index),
        name: `Dienst ${index}`,
        sortOrder: 12 - index,
      }));
      const screen = await renderDock({ activeKey: null, templates });
      const firstFive = () =>
        within(screen.getByTestId("quick-planner-strip"))
          .getAllByRole("button")
          .slice(0, 5)
          .map((button) => button.props.accessibilityLabel);
      const expected = [12, 11, 10, 9, 8].map((index) => `Dienst ${index} auswählen`);
      expect(firstFive()).toEqual(expected);
      const slot = StyleSheet.flatten(
        screen.getByTestId("quick-planner-template-template:12").props.style,
      ).width as number;
      const position = slot * 2;
      const view = screen.getByTestId("quick-planner-strip");
      await fireEvent(view, "scrollBeginDrag");
      await fireEvent(view, "scroll", { nativeEvent: { contentOffset: { x: position, y: 0 } } });
      await fireEvent(view, "momentumScrollEnd", {
        nativeEvent: { contentOffset: { x: position, y: 0 } },
      });
      expect(mockNativeScrollStates.at(-1)?.x).toBe(position);
      await screen.setActiveKey(null);
      expect(mockNativeScrollStates.at(-1)?.x).toBe(position);
      await screen.setActive(false);
      await screen.setActive(true);
      expect(mockNativeScrollStates.at(-1)?.x).toBe(position);
      await screen.setOpen(false);
      await screen.setOpen(true);
      expect(mockNativeScrollStates.at(-1)?.x).toBe(0);
      expect(firstFive()).toEqual(expected);
    },
  );

  it("reverses selection smoothly while keeping the time column mounted for the return", async () => {
    const screen = await renderDock({ activeKey: null });
    const options = { includeHiddenElements: true };
    const detail = screen.getByTestId("quick-planner-detail-template:early", options);
    expect(screen.queryByText("06:00")).toBeNull();
    mockTiming.mockClear();
    await screen.setActiveKey("template:early");
    expect(mockTiming).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ duration: MOTION.duration.normal }),
      undefined,
    );
    expect(screen.getByText("06:00")).toBeTruthy();
    expect(screen.getByTestId("quick-planner-detail-template:early")).toBe(detail);
    await screen.setActiveKey(null);
    expect(mockTiming).toHaveBeenLastCalledWith(
      0,
      expect.objectContaining({ duration: MOTION.duration.normal }),
      undefined,
    );
    expect(screen.getByTestId("quick-planner-detail-template:early", options)).toBe(detail);
    expect(screen.queryByText("06:00")).toBeNull();
    expect(screen.getByRole("button", { name: "Früh auswählen" })).toHaveProp(
      "accessibilityState",
      { disabled: false, selected: false },
    );
    await screen.setActiveKey("template:early");
    expect(screen.getByTestId("quick-planner-detail-template:early")).toBe(detail);
  });

  it.each([false, true])(
    "respects reduced motion for the selected template (reduced=%s)",
    async (reduced) => {
      mockReducedMotion = reduced;
      const screen = await renderDock();
      expect(screen.getByTestId("quick-planner-template-template:early")).toHaveStyle({
        transform: [{ translateY: reduced ? 0 : -4 }],
      });
      const tile = screen.getByRole("button", { name: "Früh auswählen" });
      expect(StyleSheet.flatten(tile.props.style).transform).toBeUndefined();
      expect(tile.props.onPressIn).toBeUndefined();
      expect(tile.props.onPressOut).toBeUndefined();
      mockTiming.mockClear();
      await screen.setActiveKey(null);
      if (reduced) expect(mockTiming).not.toHaveBeenCalled();
    },
  );

  it("gives enlarged labels and template times wider slots and enough dock height", async () => {
    const native = jest.requireActual<typeof import("react-native")>("react-native");
    jest.replaceProperty(native.Platform, "OS", "android");
    jest.spyOn(native, "useWindowDimensions").mockReturnValue({
      width: 393,
      height: 852,
      scale: 3,
      fontScale: 3.2,
    });
    const screen = await renderDock({
      templates: [TEMPLATE, { ...TEMPLATE, id: "vacation", name: "Urlaub" }],
    });
    const earlyTile = screen.getByTestId("quick-planner-template-template:early");
    const dock = screen.getByTestId("quick-planner-dock");
    expect(earlyTile).toHaveStyle({ width: 188.5 });
    expect(screen.getByText("Urlaub")).toHaveProp("maxFontSizeMultiplier", 0);
    expect(screen.getByText("06:00")).toHaveProp("maxFontSizeMultiplier", 0);
    const closedPosition = screen.getByTestId("quick-planner-pencil-anchor", {
      includeHiddenElements: true,
    }).props.style;
    await fireEvent(earlyTile, "layout", { nativeEvent: { layout: { height: 130 } } });
    expect(dock).toHaveStyle({ height: 146 });
    expect(
      screen.getByTestId("quick-planner-pencil-anchor", { includeHiddenElements: true }).props
        .style,
    ).toEqual(closedPosition);
  });

  it("shows the actual start and end only for the active template", async () => {
    const screen = await renderDock();
    expect(screen.getByText("06:00")).toBeTruthy();
    expect(screen.getByText("14:12")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Früh auswählen" })).toHaveProp(
      "accessibilityValue",
      { text: "06:00 bis 14:12" },
    );
    await screen.unmount();
    const inactive = await renderDock({ activeKey: null });
    expect(inactive.queryByText("06:00")).toBeNull();
    expect(inactive.queryByText("14:12")).toBeNull();
  });

  it.each([
    [{ ...TEMPLATE, allDay: true, startTime: null, endTime: null }, "Ganztägig"],
    [{ ...TEMPLATE, allDay: false, startTime: null, endTime: null }, "Ohne Zeit"],
  ])("does not invent times for a template without a time range", async (template, label) => {
    const screen = await renderDock({ template });
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText("06:00")).toBeNull();
  });

  it("keeps the saved end time when a night shift crosses midnight", async () => {
    const screen = await renderDock({
      template: { ...TEMPLATE, startTime: "21:00", endTime: "06:00" },
    });
    expect(screen.getByText("21:00")).toBeTruthy();
    expect(screen.getByText("06:00")).toBeTruthy();
  });

  it.each([false, true])("does not add an opaque safe-area cover (open=%s)", async (open) => {
    const screen = await renderDock({ open });
    expect(
      screen.queryByTestId("quick-planner-navigation-cover", {
        includeHiddenElements: true,
      }),
    ).toBeNull();
  });

  it("keeps Plus mounted beneath the editor and reveals it immediately without another enter animation", async () => {
    const screen = await renderDock({ open: false });
    const reveal = screen.getByTestId("quick-planner-mount-reveal");
    expect(reveal.props.entering).toBeUndefined();
    mockTiming.mockClear();
    await screen.setActive(false);
    expect(screen.getByTestId("quick-planner-mount-reveal", { includeHiddenElements: true })).toBe(
      reveal,
    );
    expect(reveal).toHaveStyle({ opacity: 0 });
    expect(reveal).toHaveProp("pointerEvents", "none");
    expect(screen.queryByRole("button", { name: "Dienstplan bearbeiten" })).toBeNull();
    await screen.setActive(true);
    expect(screen.getByTestId("quick-planner-mount-reveal")).toBe(reveal);
    expect(reveal).toHaveStyle({ opacity: 1 });
    expect(screen.getByRole("button", { name: "Dienstplan bearbeiten" })).toBeTruthy();
    expect(mockTiming).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    mockNativeScrollStates.length = 0;
    mockReducedMotion = false;
    mockTimingValue = undefined;
    mockCloseCompletion = undefined;
    mockTiming.mockClear();
    mockCancel.mockClear();
    jest
      .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
      .mockReturnValue("light");
    jest
      .spyOn(
        jest.requireActual<typeof import("react-native")>("react-native"),
        "useWindowDimensions",
      )
      .mockReturnValue({ width: 430, height: 932, scale: 3, fontScale: 1 });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([false, true])(
    "inverts open controls and inactive text against the calendar (dark=%s)",
    async (dark) => {
      jest
        .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
        .mockReturnValue(dark ? "dark" : "light");
      const inverse = dark ? LIGHT_PALETTE : DARK_PALETTE;
      const screen = await renderDock({ activeKey: null });
      expect(screen.getByTestId("quick-planner-dock", { includeHiddenElements: true })).toHaveStyle(
        {
          backgroundColor: inverse.surface,
        },
      );
      expect(
        screen.getByTestId("quick-planner-close-visual", { includeHiddenElements: true }),
      ).toHaveStyle({
        backgroundColor: inverse.surface,
      });
      expect(screen.getByText("Früh")).toHaveStyle({ color: inverse.text });
    },
  );
  it("keeps the pencil, dock and close action in one persistent synchronized control", async () => {
    const screen = await renderDock();
    const mountReveal = screen.getByTestId("quick-planner-mount-reveal", {
      includeHiddenElements: true,
    });
    const stack = screen.getByTestId("quick-planner-stack", { includeHiddenElements: true });
    const closeRow = screen.getByTestId("quick-planner-close-row", { includeHiddenElements: true });
    const closeTarget = screen.getByTestId("quick-planner-close-hit-target", {
      includeHiddenElements: true,
    });
    const closeVisual = screen.getByTestId("quick-planner-close-visual", {
      includeHiddenElements: true,
    });
    const dock = screen.getByTestId("quick-planner-dock", { includeHiddenElements: true });
    const pencil = screen.getByTestId("quick-planner-pencil-anchor", {
      includeHiddenElements: true,
    });
    const stackStyle = StyleSheet.flatten(stack.props.style);
    const closeRowStyle = StyleSheet.flatten(closeRow.props.style);
    const closeTargetStyle = StyleSheet.flatten(closeTarget.props.style);
    const closeVisualStyle = StyleSheet.flatten(closeVisual.props.style);
    const dockStyle = StyleSheet.flatten(dock.props.style);

    expect(stackStyle.position).toBe("absolute");
    expect(mountReveal).toContainElement(stack);
    expect(stackStyle.bottom).toBe(-28);
    expect(stackStyle.left).toBe(8);
    expect(stackStyle.right).toBe(8);
    expect(stack).toContainElement(pencil);
    expect(stack).toContainElement(closeRow);
    expect(stack).toContainElement(dock);
    expect(closeRowStyle.position).toBe("absolute");
    const pencilStyle = StyleSheet.flatten(pencil.props.style);
    expect(closeRowStyle.right + closeRowStyle.width / 2).toBe(
      pencilStyle.right + pencilStyle.width / 2,
    );
    expect(closeRowStyle.bottom + closeRowStyle.height / 2).toBe(
      pencilStyle.bottom + pencilStyle.height / 2,
    );
    expect(closeTargetStyle.width).toBe(QUICK_PLANNER_METRICS.closeTargetSize);
    expect(closeTargetStyle.height).toBe(QUICK_PLANNER_METRICS.closeTargetSize);
    expect(closeVisualStyle.width).toBe(QUICK_PLANNER_METRICS.closeVisualSize);
    expect(closeVisualStyle.height).toBe(QUICK_PLANNER_METRICS.closeVisualSize);
    expect(
      closeRowStyle.bottom + (closeTargetStyle.height - closeVisualStyle.height) / 2,
    ).toBeGreaterThanOrEqual(QUICK_PLANNER_METRICS.dockHeight);
    expect(dockStyle.height).toBe(QUICK_PLANNER_METRICS.dockHeight);
    expect(dockStyle.borderRadius).toBe(QUICK_PLANNER_METRICS.dockHeight / 2);
    expect(dockStyle.backgroundColor).toBe(DARK_PALETTE.surface);
    expect(closeVisualStyle.backgroundColor).toBe(DARK_PALETTE.surface);
    expect(screen.queryByTestId("quick-planner-dock-shell")).toBeNull();
    expect(screen.queryByText("Fertig")).toBeNull();
  });

  it.each([0, 20, 34])(
    "keeps add and close at the same resting center with bottom inset %s",
    async (bottomInset) => {
      const centers: { x: number; y: number }[] = [];
      for (const open of [false, true]) {
        const screen = await renderDock({ open, bottomInset });
        const stack = StyleSheet.flatten(screen.getByTestId("quick-planner-stack").props.style);
        const anchor = StyleSheet.flatten(
          screen.getByTestId(open ? "quick-planner-close-row" : "quick-planner-pencil-anchor").props
            .style,
        );
        centers.push({
          x: stack.right + anchor.right + anchor.width / 2,
          y: stack.bottom + anchor.bottom + anchor.height / 2,
        });
        const visualSize = open
          ? QUICK_PLANNER_METRICS.closeVisualSize
          : CALENDAR_METRICS.floatingActionSize;
        expect(anchor.bottom + anchor.height / 2 - visualSize / 2).toBeGreaterThanOrEqual(
          QUICK_PLANNER_METRICS.dockHeight + QUICK_PLANNER_METRICS.closeVisualGap,
        );
        expect(anchor.transform).toEqual([{ translateY: 0 }]);
        const target = screen.getByRole("button", {
          name: open ? "Planung beenden" : "Dienstplan bearbeiten",
        });
        expect(StyleSheet.flatten(target.props.style).width).toBeGreaterThanOrEqual(44);
        expect(StyleSheet.flatten(target.props.style).height).toBeGreaterThanOrEqual(44);
        await screen.unmount();
      }
      expect(centers[1]).toEqual(centers[0]);
    },
  );

  it.each([false, true])(
    "exposes only the current control to VoiceOver (open=%s)",
    async (open) => {
      const screen = await renderDock({ open });
      expect(screen.queryByRole("button", { name: "Planung beenden" }) !== null).toBe(open);
      expect(screen.queryByRole("button", { name: "Dienstplan bearbeiten" }) !== null).toBe(!open);
      expect(screen.queryByRole("button", { name: "Früh auswählen" }) !== null).toBe(open);
    },
  );

  it.each([false, true])(
    "keeps the active template label and ring readable on the inverse dock (dark=%s)",
    async (dark) => {
      jest
        .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
        .mockReturnValue(dark ? "dark" : "light");
      const screen = await renderDock();
      const surface = StyleSheet.flatten(screen.getByTestId("quick-planner-dock").props.style);
      const badge = screen.getByTestId("quick-planner-badge-template:early");
      const ring = StyleSheet.flatten(badge.props.style);
      const label = screen.getByText("Früh");
      const text = StyleSheet.flatten(label.props.style);
      expect(colorContrastRatio(text.color, surface.backgroundColor)).toBeGreaterThanOrEqual(
        MINIMUM_TEXT_CONTRAST,
      );
      expect(colorContrastRatio(ring.borderColor, surface.backgroundColor)).toBeGreaterThanOrEqual(
        MINIMUM_UI_CONTRAST,
      );
      expect(ring.borderWidth).toBe(2);
      expect(label).toHaveStyle({ fontWeight: "600" });
      expect(screen.getByRole("button", { name: "Früh auswählen", selected: true })).toBeTruthy();
    },
  );

  it("starts the reverse morph before ending planning mode", async () => {
    const onClose = jest.fn();
    const screen = await renderDock({ onClose });

    await fireEvent.press(screen.getByRole("button", { name: "Planung beenden" }));
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(
        screen.getByTestId("quick-planner-close-row", { includeHiddenElements: true }).props
          .pointerEvents,
      ).toBe("none");
      expect(
        screen.getByTestId("quick-planner-dock", { includeHiddenElements: true }).props
          .pointerEvents,
      ).toBe("none");
      expect(
        screen.getByTestId("quick-planner-pencil-anchor", { includeHiddenElements: true }).props
          .pointerEvents,
      ).toBe("none");
    });
  });

  it("keeps the calendar timing and finishes closing with the softer controls without replay", async () => {
    const timing = mockTiming;
    const onClose = jest.fn();
    const screen = await renderDock({ open: false, onClose });
    const legs = (duration: number) =>
      timing.mock.calls.filter(([, config]) => config?.duration === duration);
    expect(timing).not.toHaveBeenCalled();
    timing.mockClear();
    await screen.setOpen(true);
    expect(legs(310).map(([target]) => target)).toEqual([1]);
    expect(legs(410).map(([target]) => target)).toEqual([1]);
    const clockCurve = legs(310)[0][1]?.easing as (progress: number) => number;
    expect(clockCurve(0.3)).toBeCloseTo(0.3);
    timing.mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "Planung beenden" }));
    expect(legs(270).map(([target]) => target)).toEqual([0]);
    expect(legs(360).map(([target]) => target)).toEqual([0]);
    expect(legs(360)[0][2]).toBe(mockCloseCompletion);
    expect(onClose).not.toHaveBeenCalled();
    timing.mockClear();
    await act(async () => {
      mockCloseCompletion?.(true);
      await screen.setOpen(false);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(timing).not.toHaveBeenCalled();
  });

  it("reverses an interrupted opening directly without first moving further down", async () => {
    const screen = await renderDock({ open: false });
    mockTimingValue = 0.25;
    await screen.setOpen(true);
    mockTiming.mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "Planung beenden" }));
    const legs = mockTiming.mock.calls.filter(([target]) => target === 0);
    expect(legs.map(([, config]) => config?.duration)).toEqual(expect.arrayContaining([67.5, 90]));
    expect(mockCancel).toHaveBeenCalled();
  });

  it("uses one short opacity-only transition when reduced motion is enabled", async () => {
    mockReducedMotion = true;
    const screen = await renderDock({ open: false });
    mockTiming.mockClear();
    await screen.setOpen(true);
    expect(mockTiming.mock.calls.some(([target]) => target === 0.5)).toBe(false);
    expect(
      mockTiming.mock.calls.some(
        ([target, config]) => target === 1 && config?.duration === MOTION.duration.instant,
      ),
    ).toBe(true);
    expect(
      StyleSheet.flatten(screen.getByTestId("quick-planner-close-row").props.style).transform,
    ).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Planung beenden" }));
    expect(
      mockTiming.mock.calls.some(
        ([target, config]) => target === 0 && config?.duration === MOTION.duration.instant,
      ),
    ).toBe(true);
  });

  it("glides without overshoot and skips intermediate grid positions for reduced motion", () => {
    expect(plannerProfileOpacity(0)).toBe(1);
    expect(plannerProfileOpacity(0.49)).toBe(0);
    expect(plannerGridOffset(0, 46, false)).toBe(0);
    expect(plannerGridOffset(0.5375, 46, false)).toBeCloseTo(-23);
    expect(plannerGridOffset(1, 46, false)).toBe(-46);
    expect(plannerGridOffset(1, 0, false)).toBe(0);
    expect(plannerGridOffset(0.4, 46, true)).toBe(0);
    expect(plannerGridOffset(0.6, 46, true)).toBe(-46);
    expect(quickPlannerDockMotion(0, false, 104, true).transform).toEqual([{ translateY: 74 }]);
    expect(quickPlannerDockMotion(1, false, 104, true).transform).toEqual([{ translateY: 0 }]);
    expect(quickPlannerDockMotion(0.5, true, 104, true).transform).toEqual([]);
    for (const control of ["add", "close"] as const) {
      expect(quickPlannerControlMotion(0.5, control, true, true).transform).toEqual([]);
    }
  });

  it("drops the plus as the tray rises and keeps the close button attached in both directions", () => {
    const add = (phase: number) => quickPlannerControlMotion(phase, "add", false, true);
    const close = (phase: number) => quickPlannerControlMotion(phase, "close", false, true);
    const tray = (phase: number) => quickPlannerDockMotion(phase, false, 104, true);
    expect(add(0.215).transform[0].translateY).toBeCloseTo(26);
    expect(add(0.43)).toEqual({ opacity: 0, transform: [{ translateY: 52 }] });
    expect(tray(0.215).opacity).toBeGreaterThan(0);
    expect(tray(0.5675).transform[0].translateY).toBeCloseTo(37);
    expect(close(0.38).opacity).toBe(0);
    expect(close(0.635).opacity).toBe(1);
    for (const phase of [0, 0.2, 0.36, 0.55, 0.8, 1, 0.6, 0.4, 0.1, 0]) {
      expect(close(phase).transform).toEqual(tray(phase).transform);
      expect(add(phase).opacity * close(phase).opacity).toBe(0);
    }
  });

  it("uses responsive scene timings and an instant reduced-motion fallback", () => {
    expect(quickPlannerTransitionDuration(true, false, true)).toBe(310);
    expect(quickPlannerTransitionDuration(false, false, true)).toBe(270);
    expect(quickPlannerTransitionDuration(true, true, true)).toBe(MOTION.duration.instant);
    expect(quickPlannerTransitionDuration(true, false)).toBe(480);
    expect(quickPlannerTransitionDuration(false, false)).toBe(360);
    expect(quickPlannerTransitionDuration(true, true)).toBe(MOTION.duration.instant);
  });

  it("opens from the persistent pencil target", async () => {
    const onOpen = jest.fn();
    const screen = await renderDock({ onOpen, open: false });
    expect(
      screen.getByText("add", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(
      screen.queryByText("pencil", {
        includeHiddenElements: true,
      }),
    ).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Dienstplan bearbeiten" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("quick-planner-dock", { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.getByTestId("quick-planner-close-hit-target", { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it("keeps the dock visually stable while an entry is being saved", async () => {
    const screen = await renderDock({ busy: true });
    const action = screen.getByRole("button", { name: "Früh auswählen" });

    expect(StyleSheet.flatten(action.props.style).opacity).not.toBe(0.42);
    expect(screen.getByTestId("quick-planner-dock", { includeHiddenElements: true })).toHaveStyle({
      backgroundColor: DARK_PALETTE.surface,
    });
  });
});

describe("quick planner control travel", () => {
  const frame = (progress: number, reduceMotion = false) => ({
    add: quickPlannerControlMotion(progress, "add", reduceMotion),
    close: quickPlannerControlMotion(progress, "close", reduceMotion),
    dock: quickPlannerDockMotion(
      progress,
      reduceMotion,
      QUICK_PLANNER_METRICS.dockHeight + MOTION.distance.scene,
    ),
  });

  it("slides add down before close rises from the same lower point", () => {
    const start = frame(0);
    const leaving = frame(0.15);
    const changeover = frame(0.3);
    const arriving = frame(0.55);
    const end = frame(1);
    expect(start.add).toEqual({ opacity: 1, transform: [{ translateY: 0 }] });
    expect(leaving.add.opacity).toBeGreaterThan(0);
    expect(leaving.add.opacity).toBeLessThan(1);
    expect(leaving.add.transform[0].translateY).toBeGreaterThan(0);
    expect(leaving.close.opacity).toBe(0);
    expect(leaving.dock.opacity).toBe(0);
    expect(changeover.add).toEqual({
      opacity: 0,
      transform: [{ translateY: MOTION.distance.scene }],
    });
    expect(changeover.close).toEqual(changeover.add);
    expect(arriving.add.opacity).toBe(0);
    expect(arriving.close.opacity).toBeGreaterThan(0);
    expect(arriving.close.opacity).toBeLessThan(1);
    expect(arriving.close.transform[0].translateY).toBeLessThan(MOTION.distance.scene);
    expect(end.close).toEqual(start.add);
  });

  it("reverses the path on closing and interrupted direction changes without overlap", () => {
    const values = [1, 0.9, 0.75, 0.5, 0.25, 0, 0.25, 0.75, 0.25, 0];
    const frames = values.map((value) => frame(value));
    for (const state of frames) {
      expect(state.add.opacity * state.close.opacity).toBe(0);
      expect(state.add.opacity * state.dock.opacity).toBe(0);
      expect(state.close.opacity).toBe(state.dock.opacity);
      expect(state.add.transform[0].translateY).toBeGreaterThanOrEqual(0);
      expect(state.close.transform[0].translateY).toBeGreaterThanOrEqual(0);
    }
    expect(frames[2].close.transform[0].translateY).toBeGreaterThan(
      frames[1].close.transform[0].translateY,
    );
    expect(frames[4].add.transform[0].translateY).toBeLessThan(
      frames[3].add.transform[0].translateY,
    );
    expect(frames[4]).toEqual(frames[6]);
    expect(frames[6]).toEqual(frames[8]);
    expect(frames.at(-1)?.add.opacity).toBe(1);
  });

  it("settles the drawer and close together without overshoot or a reversal on arrival", () => {
    const landed = frame(5 / 6);
    expect(landed.dock.transform).toEqual([{ translateY: 0 }]);
    expect(landed.close.transform).toEqual([{ translateY: 0 }]);
    const values = Array.from({ length: 101 }, (_, index) => index / 100);
    const frames = values.map((value) => frame(value));
    for (const [index, state] of frames.entries()) {
      const dockY = state.dock.transform[0].translateY;
      const closeY = state.close.transform[0].translateY;
      expect(dockY).toBeGreaterThanOrEqual(0);
      expect(closeY).toBeGreaterThanOrEqual(0);
      if (index > 0) {
        expect(dockY).toBeLessThanOrEqual(frames[index - 1].dock.transform[0].translateY);
        expect(closeY).toBeLessThanOrEqual(frames[index - 1].close.transform[0].translateY);
      }
      if (values[index] >= 5 / 6) {
        expect(state.close.transform).toEqual([{ translateY: 0 }]);
        expect(state.dock.transform).toEqual([{ translateY: 0 }]);
        expect(state.close.opacity).toBe(1);
        expect(state.add.opacity).toBe(0);
      }
    }
    expect(frames.at(-1)?.dock.transform).toEqual([{ translateY: 0 }]);
    expect(
      values
        .slice()
        .reverse()
        .map((value) => frame(value)),
    ).toEqual(frames.slice().reverse());
  });

  it("uses opacity only with reduced motion and preserves both settled states", () => {
    for (const value of [0, 0.25, 0.5, 0.75, 1]) {
      const reduced = frame(value, true);
      const normal = frame(value);
      expect(reduced.add.transform).toEqual([]);
      expect(reduced.close.transform).toEqual([]);
      expect(reduced.dock.transform).toEqual([]);
      expect(reduced.add.opacity).toBe(normal.add.opacity);
      expect(reduced.close.opacity).toBe(normal.close.opacity);
    }
    expect(frame(0, true).add.opacity).toBe(1);
    expect(frame(1, true).close.opacity).toBe(1);
  });
});
