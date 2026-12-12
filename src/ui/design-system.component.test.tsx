import { fireEvent, render } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { StyleSheet } from "react-native";

import { DARK_PALETTE, LIGHT_PALETTE } from "@/theme/palette-values";
import { InlineNotice, RowButton, SegmentedControl, SurfaceCard } from "@/ui/design-system";
import { DynamicTypeProvider } from "@/ui/text";

let mockPalette = LIGHT_PALETTE;
jest.mock("@/theme/palette", () => ({ usePalette: () => mockPalette }));

beforeEach(() => {
  mockPalette = LIGHT_PALETTE;
});

describe("SurfaceCard", () => {
  it.each([LIGHT_PALETTE, DARK_PALETTE])(
    "keeps the card fill and explicit border colors in dark=$dark",
    async (palette) => {
      mockPalette = palette;
      const screen = await render(
        <>
          <SurfaceCard testID="standard-card" />
          <SurfaceCard testID="status-card" style={{ borderColor: palette.tariffCheckBorder }} />
        </>,
      );

      expect(screen.getByTestId("standard-card")).toHaveStyle({
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.surface,
      });
      expect(screen.getByTestId("status-card")).toHaveStyle({
        borderColor: palette.tariffCheckBorder,
      });
    },
  );
});

describe("design system accessibility", () => {
  it("exposes selected tabs and announces changes", async () => {
    const onChange = jest.fn();
    const screen = await render(
      <SegmentedControl
        kind="view"
        items={[
          { value: "MONTH", label: "Monat" },
          { value: "YEAR", label: "Jahr" },
        ]}
        onChange={onChange}
        value="MONTH"
      />,
    );

    expect(screen.getByRole("tab", { name: "Monat", selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Jahr" }));
    expect(onChange).toHaveBeenCalledWith("YEAR");
  });

  it("renders error notices as alerts", async () => {
    const screen = await render(<InlineNotice message="Speichern fehlgeschlagen" tone="error" />);

    expect(screen.getByRole("alert")).toHaveTextContent("Speichern fehlgeschlagen");
  });

  it("keeps animated rows in one horizontal line", async () => {
    const screen = await render(
      <RowButton leading={<></>} onPress={() => undefined} subtitle="Beschreibung" title="Titel" />,
    );

    expect(screen.getByRole("button")).toHaveStyle({
      minHeight: 56,
      flexDirection: "row",
      alignItems: "center",
    });
  });

  it.each(["ios", "android"] as const)(
    "keeps settings labels readable at maximum %s text size",
    async (os) => {
      const platform = jest.replaceProperty(
        jest.requireActual<typeof import("react-native")>("react-native").Platform,
        "OS",
        os,
      );
      const dimensions = jest
        .spyOn(
          jest.requireActual<typeof import("react-native")>("react-native"),
          "useWindowDimensions",
        )
        .mockReturnValue({ width: 320, height: 568, scale: 2, fontScale: 3.1 });
      try {
        const onPress = jest.fn();
        const screen = await render(
          <DynamicTypeProvider>
            <RowButton
              leading={<></>}
              title="Arbeitgeber"
              subtitle="Vitos"
              subtitleBelow
              onPress={onPress}
            />
          </DynamicTypeProvider>,
        );
        const title = screen.getByText("Arbeitgeber");
        if (os === "ios") {
          expect(title).toHaveStyle({ fontSize: 16 * 1.12 });
          expect(title.parent).toHaveStyle({ flex: 1, minWidth: 0 });
          expect(title.parent).not.toBe(screen.getByText("Vitos").parent);
        } else {
          expect(title.parent).toBe(screen.getByText("Vitos").parent);
          expect(title.parent?.parent).toHaveStyle({ flex: 1, minWidth: 0 });
        }
        expect(title.props.numberOfLines).toBeUndefined();
        await fireEvent.press(screen.getByRole("button"));
        expect(onPress).toHaveBeenCalledTimes(1);
      } finally {
        platform.restore();
        dimensions.mockRestore();
      }
    },
  );

  it("gives expanded descriptions the full row width without limiting text scaling", async () => {
    const onPress = jest.fn();
    const onLongPress = jest.fn();
    const screen = await render(
      <RowButton
        leading={<></>}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={5000}
        subtitleBelow
        subtitle="SQLite · ausschließlich auf diesem Gerät"
        title="Lokale Datenspeicherung"
      />,
    );
    const title = screen.getByText("Lokale Datenspeicherung");
    const subtitle = screen.getByText("SQLite · ausschließlich auf diesem Gerät");
    expect(subtitle.parent).not.toBe(title.parent);
    expect(subtitle.parent).toHaveStyle({ flex: 1, minWidth: 0 });
    expect(title.parent?.parent?.parent).toBe(subtitle.parent);
    for (const text of [title, subtitle]) {
      expect(text.props.numberOfLines).toBeUndefined();
      expect(text.props.maxFontSizeMultiplier).toBe(0);
      expect(text.props.adjustsFontSizeToFit).not.toBe(true);
    }
    await fireEvent.press(screen.getByRole("button"));
    await fireEvent(screen.getByRole("button"), "longPress");
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });
});
