import { act, render } from "@testing-library/react-native";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Appearance, AppState, type AppStateStatus } from "react-native";
import { startupPresentation } from "@/infrastructure/startup-presentation";
import { AppTabs as NativeAppTabs } from "./app-tabs.native";
import { AppTabs as JavaScriptAppTabs } from "./app-tabs-js";
import { calendarTabIconSource } from "./calendar-tab-icon";
import { requestCalendarTodayOnPress } from "./active-month";
import { requestAnalysisCurrentPeriodOnReselect } from "./analysis-period-navigation";

jest.mock("@/navigation/active-month", () => ({
  useActiveMonthCoordinator: () => ({}),
  requestCalendarTodayOnPress: jest.fn(),
}));
jest.mock("./analysis-period-navigation", () => ({
  requestAnalysisCurrentPeriodOnReselect: jest.fn(),
}));
let mockDark = false;
let mockDutyNotice = false;
jest.mock("./use-special-duty-tab-notice", () => ({
  useSpecialDutyTabNotice: () => mockDutyNotice,
}));
jest.mock("@/theme/palette", () => ({
  usePalette: () => ({
    dark: mockDark,
    accent: "#FFEB3B",
    primary: "#007AFF",
    textMuted: "#808080",
  }),
}));
jest.mock("expo-router/unstable-native-tabs", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View, Text } = jest.requireActual<typeof import("react-native")>("react-native");
  const Root = ({ children, ...props }: { children?: import("react").ReactNode }) =>
    React.createElement(View, { ...props, testID: "native-tabs" }, children);
  const Trigger = (props: Record<string, unknown>) =>
    React.createElement(View, { ...props, testID: `tab-${props.name}` });
  const Icon = (props: Record<string, unknown>) =>
    React.createElement(View, {
      ...props,
      testID:
        props.src && typeof props.src === "object" && "props" in props.src
          ? "icon-" + (props.src as { props: { name: string } }).props.name
          : "calendar-icon",
    });
  const Label = ({ children }: { children?: import("react").ReactNode }) =>
    React.createElement(Text, null, children);
  const NativeTabs = Object.assign(Root, {
    Trigger: Object.assign(Trigger, { Label, Icon, Badge: Label, VectorIcon: () => null }),
  });
  return { NativeTabs };
});
jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  const Root = ({ children }: { children?: import("react").ReactNode }) =>
    React.createElement(View, null, children);
  const Screen = (props: Record<string, unknown>) =>
    React.createElement(View, { ...props, testID: `tab-${props.name}` });
  return { Tabs: Object.assign(Root, { Screen }) };
});

const originalState = AppState.currentState;
let changeState: (state: AppStateStatus) => void;
const removeListener = jest.fn();

beforeEach(() => {
  mockDark = false;
  mockDutyNotice = false;
  startupPresentation.complete();
  startupPresentation.finishSplash();
  jest.clearAllMocks();
  jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask"] });
  jest.setSystemTime(new Date(2026, 9, 8, 12));
  AppState.currentState = "active";
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    changeState = listener as (state: AppStateStatus) => void;
    return { remove: removeListener };
  });
});
afterEach(() => {
  startupPresentation.complete();
  startupPresentation.finishSplash();
  AppState.currentState = originalState;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("current calendar day in the tab bar", () => {
  it("badges only Calendar and Analysis while there are open duties", async () => {
    mockDutyNotice = true;
    const screen = await render(<NativeAppTabs />);
    expect(screen.getAllByText("!")).toHaveLength(2);
    expect(screen.getByTestId("tab-(analysis)").props.accessibilityLabel).toContain(
      "offene Dienstangaben",
    );
    mockDutyNotice = false;
    await screen.rerender(<NativeAppTabs />);
    expect(screen.queryByText("!")).toBeNull();
  });
  it.each([false, true])(
    "uses LUNA dark=%s before the splash ends, even with the opposite system mode",
    async (dark) => {
      mockDark = dark;
      jest.spyOn(Appearance, "getColorScheme").mockReturnValue(dark ? "light" : "dark");
      startupPresentation.begin();
      const screen = await render(<NativeAppTabs />);
      const expected = { colorScheme: dark ? "dark" : "light" };
      expect(screen.getByTestId("native-tabs").props.unstable_nativeProps).toEqual(expected);
      await act(async () => {
        startupPresentation.complete();
        startupPresentation.finishSplash();
      });
      await screen.rerender(<NativeAppTabs />);
      expect(screen.getByTestId("native-tabs").props.unstable_nativeProps).toEqual(expected);
    },
  );
  it.each([NativeAppTabs, JavaScriptAppTabs])(
    "forwards calendar focus so only an active-tab reselect can request Today",
    async (Tabs) => {
      const screen = await render(<Tabs />);
      for (const focused of [false, true]) {
        screen
          .getByTestId("tab-(calendar)")
          .props.listeners({ navigation: { isFocused: () => focused } })
          .tabPress();
        expect(requestCalendarTodayOnPress).toHaveBeenLastCalledWith({}, focused);
      }
      expect(requestAnalysisCurrentPeriodOnReselect).not.toHaveBeenCalled();
    },
  );

  it.each([NativeAppTabs, JavaScriptAppTabs])(
    "forwards analysis focus to its own period-reset handler",
    async (Tabs) => {
      const screen = await render(<Tabs />);
      for (const focused of [false, true]) {
        screen
          .getByTestId("tab-(analysis)")
          .props.listeners({ navigation: { isFocused: () => focused } })
          .tabPress();
        expect(requestAnalysisCurrentPeriodOnReselect).toHaveBeenLastCalledWith({}, focused);
      }
      expect(requestCalendarTodayOnPress).not.toHaveBeenCalled();
    },
  );
  it("keeps every native footer icon as an outline without an iOS SF override", async () => {
    const screen = await render(<NativeAppTabs />);
    for (const name of [
      "bar-chart-outline",
      "documents-outline",
      "ellipsis-horizontal-circle-outline",
    ]) {
      const icon = screen.getByTestId("icon-" + name);
      expect(icon.props.sf).toBeUndefined();
      expect(icon.props.renderingMode).toBe("template");
      expect(icon.props.src.props.name).toBe(name);
    }
  });

  it("uses today's local day in the tinted native icon and VoiceOver label", async () => {
    const screen = await render(<NativeAppTabs />);
    expect(screen.getByTestId("calendar-icon").props.src).toEqual(calendarTabIconSource(8));
    expect(screen.getByTestId("calendar-icon").props.renderingMode).toBe("template");
    expect(screen.getByTestId("tab-(calendar)").props.accessibilityLabel).toContain(
      "8. Oktober 2026",
    );
    expect(jest.getTimerCount()).toBe(1);
  });

  it("shares the day and label with the JavaScript fallback while preserving icon tint", async () => {
    const screen = await render(<JavaScriptAppTabs />);
    const options = screen.getByTestId("tab-(calendar)").props.options;
    expect(options.title).toBe("Kalender");
    expect(options.tabBarAccessibilityLabel).toContain("8. Oktober 2026");
    const icon = options.tabBarIcon({ color: "#808080", size: 27, focused: true });
    const image = await render(icon);
    expect(image.getByTestId("calendar-tab-day-icon", { includeHiddenElements: true })).toHaveProp(
      "source",
      calendarTabIconSource(8),
    );
    expect(image.getByTestId("calendar-tab-day-icon", { includeHiddenElements: true })).toHaveStyle(
      {
        width: 27,
        height: 27,
        tintColor: "#FFEB3B",
      },
    );
  });

  it.each([
    [2026, 9, 8, 9],
    [2026, 9, 31, 1],
    [2026, 11, 31, 1],
    [2028, 1, 28, 29],
    [2028, 1, 29, 1],
  ])("updates across the local midnight %s-%s-%s", async (year, month, day, nextDay) => {
    jest.setSystemTime(new Date(year, month, day, 23, 59, 59, 950));
    const screen = await render(<NativeAppTabs />);
    await act(async () => jest.advanceTimersByTime(101));
    expect(screen.getByTestId("calendar-icon").props.src).toEqual(calendarTabIconSource(nextDay));
    expect(jest.getTimerCount()).toBe(1);
  });

  it("suspends in the background and immediately updates after resuming on another day", async () => {
    const screen = await render(<NativeAppTabs />);
    await act(async () => changeState("background"));
    expect(jest.getTimerCount()).toBe(0);
    jest.setSystemTime(new Date(2026, 10, 2, 8));
    await act(async () => changeState("active"));
    expect(screen.getByTestId("calendar-icon").props.src).toEqual(calendarTabIconSource(2));
    expect(screen.getByTestId("tab-(calendar)").props.accessibilityLabel).toContain(
      "2. November 2026",
    );
    expect(jest.getTimerCount()).toBe(1);
  });

  it("starts without background polling and refreshes when the app becomes active", async () => {
    AppState.currentState = "background";
    const screen = await render(<NativeAppTabs />);
    expect(jest.getTimerCount()).toBe(0);
    jest.setSystemTime(new Date(2026, 9, 9, 8));
    await act(async () => changeState("active"));
    expect(screen.getByTestId("calendar-icon").props.src).toEqual(calendarTabIconSource(9));
    expect(jest.getTimerCount()).toBe(1);
  });

  it("catches a system clock correction within a minute while foregrounded", async () => {
    const screen = await render(<NativeAppTabs />);
    jest.setSystemTime(new Date(2026, 9, 7, 12));
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(screen.getByTestId("calendar-icon").props.src).toEqual(calendarTabIconSource(7));
  });

  it("never accumulates timers during repeated resumes and cleans up on unmount", async () => {
    const screen = await render(<NativeAppTabs />);
    for (let i = 0; i < 3; i++) {
      await act(async () => changeState("inactive"));
      expect(jest.getTimerCount()).toBe(0);
      await act(async () => changeState("active"));
      expect(jest.getTimerCount()).toBe(1);
    }
    await screen.unmount();
    expect(jest.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalled();
  });
});
