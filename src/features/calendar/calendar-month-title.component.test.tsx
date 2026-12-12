import { render } from "@testing-library/react-native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { Platform } from "react-native";
import { CONTROL_HEIGHT } from "@/theme/tokens";
import { CalendarMonthTitle } from "./calendar-month-title";

afterEach(() => {
  jest.restoreAllMocks();
});

describe("month page title", () => {
  it("shows the complete target title immediately after a distant jump", async () => {
    const screen = await render(
      <CalendarMonthTitle month="2027-02" referenceMonth="2026-10" accessible />,
    );
    expect(screen.getByRole("header", { name: "Februar 2027" })).toBeVisible();
    const area = screen.getByTestId("calendar-month-header-2027-02-title-area");
    expect(area).toHaveStyle({ minHeight: CONTROL_HEIGHT.compact });
    expect(screen.getByTestId("calendar-month-header-accessory-2027-02")).toHaveStyle({
      height: CONTROL_HEIGHT.compact,
    });
    await screen.rerender(
      <CalendarMonthTitle month="2026-10" referenceMonth="2026-10" accessible />,
    );
    expect(screen.getByRole("header", { name: "Oktober" })).toBeVisible();
    expect(screen.queryByText("Februar 2027")).toBeNull();
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });
  it("keeps neighboring titles drawn but out of VoiceOver", async () => {
    const screen = await render(
      <CalendarMonthTitle month="2027-01" referenceMonth="2026-10" accessible={false} />,
    );
    expect(screen.queryByRole("header")).toBeNull();
    expect(screen.getByText("Januar 2027", { includeHiddenElements: true })).not.toHaveStyle({
      opacity: 0,
    });
  });
  it("releases the toolbar reservation while planning at large Android text sizes", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    jest
      .spyOn(
        jest.requireActual<typeof import("react-native")>("react-native"),
        "useWindowDimensions",
      )
      .mockReturnValue({ width: 393, height: 852, scale: 3, fontScale: 3.2 });
    const screen = await render(
      <CalendarMonthTitle month="2026-12" referenceMonth="2026-10" accessible plannerActive />,
    );
    expect(screen.getByRole("header", { name: "Dezember" })).toBeVisible();
    expect(screen.queryByTestId("calendar-month-header-accessory-2026-12")).toBeNull();
    await screen.rerender(
      <CalendarMonthTitle month="2026-12" referenceMonth="2026-10" accessible />,
    );
    expect(screen.getByTestId("calendar-month-header-accessory-2026-12")).toBeTruthy();
  });

  it.each([
    [0.823, 1],
    [1, 1],
    [1.117647, 1.117647],
    [3.2, 1.12],
  ])(
    "keeps the iOS toolbar at system font scale %s and uses title scale %s",
    async (fontScale, titleScale) => {
      jest.replaceProperty(Platform, "OS", "ios");
      jest
        .spyOn(
          jest.requireActual<typeof import("react-native")>("react-native"),
          "useWindowDimensions",
        )
        .mockReturnValue({ width: 393, height: 852, scale: 3, fontScale });
      const screen = await render(
        <CalendarMonthTitle month="2027-01" referenceMonth="2026-10" accessible plannerActive />,
      );
      const title = screen.getByRole("header", { name: "Januar 2027" });
      expect(title).toHaveProp("allowFontScaling", false);
      expect(title).toHaveStyle({
        fontSize: 34 * titleScale,
        minHeight: Math.ceil(41 * titleScale),
      });
      expect(screen.getByTestId("calendar-month-header-accessory-2027-01")).toHaveStyle({
        height: CONTROL_HEIGHT.compact,
      });
    },
  );

  it.each([0.823, 0.882, 0.941, 1, 1.4, 2])(
    "lets the native large-title line determine its height on Android at font scale %s",
    async (fontScale) => {
      jest.replaceProperty(Platform, "OS", "android");
      jest
        .spyOn(
          jest.requireActual<typeof import("react-native")>("react-native"),
          "useWindowDimensions",
        )
        .mockReturnValue({ width: 393, height: 852, scale: 3, fontScale });
      const screen = await render(
        <CalendarMonthTitle month="2027-01" referenceMonth="2026-10" accessible />,
      );
      const title = screen.getByRole("header", { name: "Januar 2027" });
      expect(title).toHaveStyle({ height: undefined, minHeight: Math.ceil(41 * fontScale) });
      expect(title.props.maxFontSizeMultiplier).toBe(0);
      expect(title.props.numberOfLines).toBe(1);
      expect(title.props.minimumFontScale).toBeGreaterThanOrEqual(0.75);
    },
  );
});
