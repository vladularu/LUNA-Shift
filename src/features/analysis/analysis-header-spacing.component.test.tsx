import { fireEvent, render } from "@testing-library/react-native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { SCREEN_LAYOUT } from "@/theme/tokens";
import { AnalysisMonthHeader } from "./analysis-period-header";

jest.mock("./analysis-view-controls", () => ({ AnalysisViewControls: () => null }));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

describe("compact analysis page header", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    { platform: "ios", fontScale: 0.82, compact: true },
    { platform: "ios", fontScale: 1, compact: true },
    { platform: "ios", fontScale: 1.12, compact: true },
    { platform: "ios", fontScale: 3.53, compact: true },
    { platform: "android", fontScale: 1.2, compact: true },
    { platform: "android", fontScale: 1.6, compact: false },
  ] as const)(
    "keeps complete arrow targets and readable period controls on $platform at font scale $fontScale",
    async ({ platform, fontScale, compact }) => {
      jest.replaceProperty(Platform, "OS", platform);
      jest
        .spyOn(
          jest.requireActual<typeof import("react-native")>("react-native"),
          "useWindowDimensions",
        )
        .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });
      const previous = jest.fn(),
        next = jest.fn();
      const screen = await render(
        <SafeAreaProvider initialMetrics={metrics}>
          <AnalysisMonthHeader
            label="So. 1. Nov. - 30. Nov. 2026"
            onPrevious={previous}
            onNext={next}
            onOpenYear={jest.fn()}
          />
        </SafeAreaProvider>,
      );
      expect(screen.getByTestId("analysis-month-toolbar-header")).toHaveStyle({
        paddingBottom: compact ? 0 : SCREEN_LAYOUT.headerBottomPadding,
      });
      expect(screen.getByText("So. 1. Nov. - 30. Nov. 2026").parent).toHaveStyle({
        flexShrink: 1,
      });
      expect(screen.getByText("So. 1. Nov. - 30. Nov. 2026").parent).not.toHaveStyle({ flex: 1 });
      expect(screen.getByTestId("analysis-month-toolbar-header-title-area")).toHaveStyle({
        minHeight: 44,
      });
      expect(screen.getByTestId("analysis-month-toolbar-header-toolbar-area")).toHaveStyle({
        marginTop: compact ? 0 : 6,
      });
      expect(screen.getByTestId("analysis-month-toolbar")).toHaveStyle({
        alignItems: compact ? "flex-start" : "center",
      });
      const back = screen.getByRole("button", { name: /^Vorheriger Monat/ });
      const forward = screen.getByRole("button", { name: /^Nächster Monat/ });
      for (const control of [back, forward]) {
        expect(control).toHaveStyle({
          width: 44,
          height: 44,
          justifyContent: compact ? "flex-start" : "center",
        });
      }
      await fireEvent.press(back);
      await fireEvent.press(forward);
      expect(previous).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("header", { name: "Auswertung" })).toHaveProp(
        "dynamicTypeRamp",
        "largeTitle",
      );
      await screen.unmount();
    },
  );
});
