import { act, fireEvent, render } from "@testing-library/react-native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { Text } from "react-native";
import { getAnimatedStyle, withTiming } from "react-native-reanimated";
import { InfoDisclosure, InfoScrollView } from "./info-disclosure";

let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => {
  const actual =
    jest.requireActual<typeof import("react-native-reanimated")>("react-native-reanimated");
  return {
    __esModule: true,
    ...actual,
    withTiming: jest.fn(actual.withTiming),
    useReducedMotion: () => mockReduceMotion,
  };
});

afterEach(() => {
  mockReduceMotion = false;
  jest.useRealTimers();
  jest.clearAllMocks();
});

async function setup(initialOpen = false) {
  jest.useFakeTimers();
  const screen = await render(
    <InfoDisclosure title="Pausen" label={<Text>Pausen</Text>} initialOpen={initialOpen}>
      <Text>Detail</Text>
    </InfoDisclosure>,
  );
  const hidden = { includeHiddenElements: true };
  const viewport = screen.getByTestId("info-viewport-Pausen", hidden);
  const content = screen.getByTestId("info-content-Pausen", hidden);
  const arrow = screen.getByTestId("info-chevron-Pausen");
  const measure = async (height: number) =>
    act(() => {
      content.props.onLayout({ nativeEvent: { layout: { height, width: 335, x: 0, y: 0 } } });
    });
  await measure(200);
  const advance = async (ms: number) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });
  return {
    screen,
    viewport,
    content,
    measure,
    advance,
    toggle: () => fireEvent.press(screen.getByRole("button", { name: "Pausen" })),
    height: () => Number(getAnimatedStyle(viewport).height),
    rotation: () => getAnimatedStyle(arrow).transform,
  };
}

describe("InfoDisclosure", () => {
  it("glides through intermediate heights and reverses the same mounted content", async () => {
    const ui = await setup();
    expect(ui.height()).toBe(0);
    expect(ui.viewport.props.pointerEvents).toBe("none");
    expect(ui.screen.queryByText("Detail")).toBeNull();
    await ui.toggle();
    expect(withTiming).toHaveBeenLastCalledWith(1, expect.objectContaining({ duration: 450 }));
    await ui.advance(160);
    const mid = ui.height();
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(200);
    expect(ui.rotation()).not.toEqual([{ rotate: "0deg" }]);
    expect(ui.rotation()).not.toEqual([{ rotate: "180deg" }]);
    await ui.toggle();
    expect(withTiming).toHaveBeenLastCalledWith(0, expect.objectContaining({ duration: 365 }));
    expect(ui.viewport.props.accessibilityElementsHidden).toBe(true);
    await ui.advance(110);
    expect(ui.height()).toBeGreaterThan(0);
    expect(ui.height()).toBeLessThan(mid);
    await ui.toggle();
    await ui.advance(500);
    expect(ui.height()).toBe(200);
    expect(ui.rotation()).toEqual([{ rotate: "180deg" }]);
    expect(getAnimatedStyle(ui.content)).toMatchObject({ opacity: 1 });
    expect(ui.screen.getByTestId("info-content-Pausen")).toBe(ui.content);
    await ui.measure(340);
    await ui.advance(20);
    expect(ui.height()).toBe(340);
    await ui.toggle();
    await ui.advance(410);
    expect(ui.height()).toBe(0);
    expect(ui.rotation()).toEqual([{ rotate: "0deg" }]);
  });
  it("starts open without an entrance animation and honors reduced motion", async () => {
    mockReduceMotion = true;
    const ui = await setup(true);
    await ui.advance(17);
    expect(ui.height()).toBe(200);
    await ui.toggle();
    await ui.advance(17);
    expect(ui.height()).toBe(0);
    await ui.toggle();
    await ui.advance(17);
    expect(ui.height()).toBe(200);
    expect(withTiming).not.toHaveBeenCalled();
  });
});

it("retains the lower reading edge on collapse and releases it on scroll back", async () => {
  jest.useFakeTimers();
  const view = await render(
    <InfoScrollView testID="scroll">
      <InfoDisclosure title="Pausen" label={<Text>Pausen</Text>} initialOpen>
        <Text>Detail</Text>
      </InfoDisclosure>
    </InfoScrollView>,
  );
  const content = view.getByTestId("info-scroll-content");
  async function scroll(y: number) {
    await fireEvent.scroll(view.getByTestId("scroll"), {
      nativeEvent: {
        contentOffset: { x: 0, y },
        layoutMeasurement: { height: 700, width: 390 },
        contentSize: { height: 1050, width: 390 },
        contentInset: { top: 60, bottom: 20, left: 0, right: 0 },
      },
    });
    await act(async () => {
      jest.advanceTimersByTime(35);
    });
  }
  await scroll(410);
  expect(getAnimatedStyle(content).minHeight).toBe(1050);
  await scroll(250);
  await fireEvent.press(view.getByText("Pausen"));
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
  expect(getAnimatedStyle(content).minHeight).toBe(930);
  await scroll(100);
  expect(getAnimatedStyle(content).minHeight).toBe(780);
  await scroll(-60);
  expect(getAnimatedStyle(content).minHeight).toBe(0);
});
