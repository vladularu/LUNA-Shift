import { render } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";
import { Platform, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { FadeIn, FadeOut } from "react-native-reanimated";

import { MINIMUM_TOUCH_TARGET, SCREEN_LAYOUT, SPACING } from "@/theme/tokens";
import { ScreenScrollView, TabScreenHeader } from "@/ui/screen-layout";

const SAFE_AREA_METRICS = {
  frame: { height: 844, width: 390, x: 0, y: 0 },
  insets: { bottom: 34, left: 0, right: 0, top: 47 },
};

describe("screen layout", () => {
  it("uses the native title height for oversized visible and hidden month titles", async () => {
    const platform = jest.replaceProperty(Platform, "OS", "android");
    const dimensions = jest
      .spyOn(
        jest.requireActual<typeof import("react-native")>("react-native"),
        "useWindowDimensions",
      )
      .mockReturnValue({ width: 393, height: 852, scale: 3, fontScale: 3.1 });
    try {
      const props = {
        testID: "month",
        title: "Dezember",
        stableTitle: true,
        titleHeightMode: "content",
      } as const;
      const screen = await render(<TabScreenHeader {...props} />);
      const geometry = { height: undefined, minHeight: undefined, lineHeight: undefined };
      expect(screen.getByRole("header")).toHaveStyle(geometry);
      await screen.rerender(<TabScreenHeader {...props} titleHidden />);
      expect(screen.queryByRole("header")).toBeNull();
      expect(
        screen.getByTestId("month-title-placeholder", { includeHiddenElements: true }),
      ).toHaveStyle({ ...geometry, opacity: 0 });
      await screen.rerender(<TabScreenHeader title="Mehr" />);
      const header = screen.getByRole("header");
      expect(header).toHaveStyle(geometry);
      expect(header.props.numberOfLines).toBeUndefined();
      await screen.rerender(<TabScreenHeader title={"Dienst\u00advorlagen"} />);
      expect(screen.getByRole("header", { name: "Dienstvorlagen" })).toHaveTextContent(
        "Dienst\u00advorlagen",
      );
    } finally {
      platform.restore();
      dimensions.mockRestore();
    }
  });
  it.each([0.8, 1, 1.118, 1.4, 3.1])(
    "keeps calendar title geometry stable at font scale %s",
    async (fontScale) => {
      const dimensions = jest
        .spyOn(
          jest.requireActual<typeof import("react-native")>("react-native"),
          "useWindowDimensions",
        )
        .mockReturnValue({ width: 430, height: 932, scale: 3, fontScale });
      try {
        const screen = await render(
          <TabScreenHeader
            transparent
            stableTitle
            title="September 2027"
            accessory={<Text>Buttons</Text>}
          />,
        );
        const effective = Math.max(1, Math.min(1.12, fontScale));
        const height = Math.ceil(41 * effective);
        expect(screen.getByRole("header")).toHaveStyle({
          fontSize: 34 * effective,
          lineHeight: 41 * effective,
        });
        expect(screen.getByRole("header").props.allowFontScaling).toBe(false);
        expect(screen.getByRole("header", { name: "September 2027" })).toHaveStyle({ height });
        await screen.rerender(
          <TabScreenHeader transparent stableTitle title="2027" accessory={<Text>Buttons</Text>} />,
        );
        expect(screen.getByRole("header", { name: "2027" })).toHaveStyle({ height });
        await screen.rerender(
          <TabScreenHeader testID="month" stableTitle titleHidden title="2027" />,
        );
        expect(
          screen.getByTestId("month-title-placeholder", { includeHiddenElements: true }),
        ).toHaveStyle({ height });
        await screen.unmount();
      } finally {
        dimensions.mockRestore();
      }
    },
  );
  it("applies the shared content rhythm to scroll screens", async () => {
    const screen = await render(
      <ScreenScrollView bottomPadding={64} testID="screen-shell">
        <Text>Inhalt</Text>
      </ScreenScrollView>,
    );

    expect(screen.getByTestId("screen-shell").props.contentContainerStyle).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          gap: SCREEN_LAYOUT.contentGap,
          paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
          paddingTop: SCREEN_LAYOUT.contentTopPadding,
          paddingBottom: 64,
        }),
      ]),
    );
  });

  it("keeps tab titles safe-area aware and Dynamic Type capable", async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <TabScreenHeader
          accessory={<Text>Aktion</Text>}
          surface="groupedBackground"
          testID="tab-screen-header"
          title="Kalender"
          toolbar={
            <View accessibilityRole="toolbar" testID="header-toolbar">
              <Text>Zeitraum</Text>
            </View>
          }
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByTestId("tab-screen-header")).toHaveStyle({
      minHeight: SAFE_AREA_METRICS.insets.top + 68,
      paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
      paddingBottom: SCREEN_LAYOUT.headerBottomPadding,
    });
    expect(screen.getByTestId("tab-screen-header-title-area")).toHaveStyle({
      minHeight: MINIMUM_TOUCH_TARGET,
      justifyContent: "flex-end",
    });
    expect(screen.getByTestId("tab-screen-header-toolbar-area")).toHaveStyle({
      marginTop: SPACING.xs,
    });
    expect(screen.getByRole("header", { name: "Kalender" })).toHaveProp(
      "dynamicTypeRamp",
      "largeTitle",
    );
    expect(screen.getByTestId("header-toolbar")).toHaveTextContent("Zeitraum");
  });

  it("keeps the paused calendar header geometry while raising ordinary page titles", async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <TabScreenHeader testID="page" title="Mehr" />
        <TabScreenHeader transparent testID="calendar" title="November" />
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId("page-title-area")).toHaveStyle({ minHeight: 44 });
    expect(screen.getByTestId("page")).toHaveStyle({ minHeight: 115 });
    expect(screen.getByTestId("calendar-title-area")).toHaveStyle({ minHeight: 60 });
    expect(screen.getByTestId("calendar")).toHaveStyle({ minHeight: 131 });
  });

  it("keeps the title anchor identical with and without a toolbar", async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <TabScreenHeader testID="calendar-header" title="August" />
        <TabScreenHeader
          testID="analysis-header"
          title="Auswertung"
          toolbar={
            <View accessibilityRole="toolbar">
              <Text>Zeitraum</Text>
            </View>
          }
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByTestId("analysis-header-title-area").props.style).toEqual(
      screen.getByTestId("calendar-header-title-area").props.style,
    );
  });

  it("forwards a complete title enter and exit contract", async () => {
    const entering = FadeIn.duration(300);
    const exiting = FadeOut.duration(300);
    const screen = await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <TabScreenHeader
          title="August"
          titleEntering={entering}
          titleExiting={exiting}
          titleKey="2026-08"
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByRole("header", { name: "August" })).toHaveProp("entering", entering);
    expect(screen.getByRole("header", { name: "August" })).toHaveProp("exiting", exiting);
  });
});
