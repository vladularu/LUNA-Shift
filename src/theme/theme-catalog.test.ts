import { describe, expect, it } from "vitest";
import { THEME_IDS } from "@/domain/appearance";
import { colorContrastRatio } from "./color-contrast";
import { LIGHT_PALETTE, DARK_PALETTE } from "./palette-values";
import { resolvePalette, THEME_OPTIONS } from "./theme-catalog";
import { CALENDAR_IMAGE_STRENGTH_OPTIONS, calendarImageLabelColor } from "./calendar-image";

describe("theme catalog", () => {
  it("keeps neutral calendar labels readable over extreme photos at every image strength", () => {
    for (const dark of [false, true]) {
      const palette = resolvePalette("standard", dark);
      const photo = dark ? 255 : 0;
      for (const option of CALENDAR_IMAGE_STRENGTH_OPTIONS) {
        const hex = palette.calendarBackground.slice(1);
        const background =
          "#" +
          [0, 2, 4]
            .map((offset) =>
              Math.round(
                parseInt(hex.slice(offset, offset + 2), 16) * option.overlayOpacity +
                  photo * (1 - option.overlayOpacity),
              )
                .toString(16)
                .padStart(2, "0"),
            )
            .join("");
        for (const color of [palette.text, calendarImageLabelColor(palette, option.value)]) {
          expect(
            colorContrastRatio(color, background),
            `${dark ? "dark" : "light"}: ${option.label}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
  it.each(THEME_IDS)("%s keeps content neutral while retaining themed actions", (id) => {
    for (const dark of [false, true]) {
      const palette = resolvePalette(id, dark);
      const standard = dark ? DARK_PALETTE : LIGHT_PALETTE;
      for (const key of [
        "background",
        "calendarBackground",
        "surface",
        "surfaceRaised",
        "surfaceMuted",
        "border",
        "separator",
        "tabBar",
        "primary",
        "onPrimary",
      ] as const) {
        expect(palette[key], `${id}: ${key}`).toBe(standard[key]);
      }
      expect(palette.dark).toBe(dark);
      expect(palette.background).not.toBe(palette.surface);
      expect(palette.primary).toBe(standard.primary);
      expect(colorContrastRatio(palette.onPrimary, palette.primary)).toBeGreaterThanOrEqual(4.5);
      expect(palette.sortAction).toBe(standard.sortAction);
      expect(colorContrastRatio(palette.onSortAction, palette.sortAction)).toBeGreaterThanOrEqual(
        3,
      );
      expect(colorContrastRatio(palette.text, palette.calendarBackground)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(palette.accent).toBe(standard.accent);
    }
  });
  it("retains only LUNA Standard and maps legacy themes to it", () => {
    expect(resolvePalette("standard", false)).toBe(LIGHT_PALETTE);
    expect(resolvePalette("standard", true)).toBe(DARK_PALETTE);
    expect(LIGHT_PALETTE).not.toEqual(DARK_PALETTE);
    expect(THEME_OPTIONS.map((theme) => theme.name)).toEqual(["LUNA Standard"]);
  });
  it("uses OLED page backgrounds with independent graphite cards, sheets and calendar accents", () => {
    const palette = resolvePalette("standard", true);
    expect(palette.background).toBe("#000000");
    expect(palette.groupedBackground).toBe(palette.background);
    expect(palette.onboardingBackground).toBe(palette.background);
    expect(palette.surface).toBe("#19191C");
    expect(palette.cardHeader).toBe(palette.surface);
    expect(palette.weekend).toBe("#141416");
    expect(palette.calendarBackground).toBe("#000000");
    expect(palette.tabBar).toBe("#000000");
    expect(palette.sheetBackground).toBe("#1A1A1A");
    expect(palette.warning).toBe("#B91C1C");
    expect(resolvePalette("standard", false).warning).toBe(palette.warning);
  });
  it.each(THEME_IDS)(
    "%s supports readable light and dark surfaces without changing semantic status colors",
    (id) => {
      for (const dark of [false, true]) {
        const palette = resolvePalette(id, dark);
        const standard = dark ? DARK_PALETTE : LIGHT_PALETTE;
        expect([palette.text, palette.textSecondary, palette.textMuted]).toEqual([
          standard.text,
          standard.textSecondary,
          standard.textMuted,
        ]);
        for (const surface of [
          palette.background,
          palette.surface,
          palette.surfaceRaised,
          palette.surfaceMuted,
          palette.primarySoft,
          palette.secondarySoft,
          palette.tertiarySoft,
        ]) {
          expect(colorContrastRatio(palette.text, surface)).toBeGreaterThanOrEqual(4.5);
          expect(colorContrastRatio(palette.textSecondary, surface)).toBeGreaterThanOrEqual(4.5);
          expect(colorContrastRatio(palette.textMuted, surface)).toBeGreaterThanOrEqual(4.5);
          expect(colorContrastRatio(palette.primary, surface)).toBeGreaterThanOrEqual(4.5);
          for (const foreground of ["info", "success", "warningText", "danger"] as const) {
            expect(
              colorContrastRatio(palette[foreground], surface),
              `${id} ${dark ? "dark" : "light"}: ${foreground} on ${surface}`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
        expect(colorContrastRatio(palette.onAccent, palette.accent)).toBeGreaterThanOrEqual(4.5);
        expect([palette.danger, palette.success, palette.warning]).toEqual([
          standard.danger,
          standard.success,
          standard.warning,
        ]);
      }
    },
  );
});
