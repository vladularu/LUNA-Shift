import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { COMPACT_TEXT_MAX_SCALE, IOS_TEXT_SCALE, TEXT_MAX_SCALE } from "@/theme/typography";

const COMPACT_SCALE_ALLOWLIST = new Set([
  // Shared text and measurement policy for those compact calendar glyphs.
  "ui/text.tsx",
  "features/calendar/calendar-prototype-canvas.tsx",
  "features/calendar/month-card.tsx",
  "features/calendar/year-overview.tsx",
  "ui/shift-symbol.tsx",
]);

const TEXT_SHRINK_ALLOWLIST = new Set([
  // Fixed widget-style sample cells expose full titles in accessible day labels.
  "features/settings/appearance-calendar-preview.tsx",
  // Opt-in stable calendar title only: full accessible label and font-scaled height.
  "ui/screen-layout.tsx",
  // Opt-in fitting for narrow native header actions with a full accessibility label.
  "ui/glass-action-button.tsx",
  "features/calendar/month-card.tsx",
  "ui/shift-symbol.tsx",
]);

const SINGLE_LINE_ALLOWLIST = new Set([
  // Fixed widget-style sample cells expose full titles in accessible day labels.
  "features/settings/appearance-calendar-preview.tsx",

  // Compact invitation URL only: full link is the accessibility hint; all other card text scales and wraps.
  "features/sharing/sharing-active-invitation-card.tsx",
  // Foreign service glyphs share the bounded day cell; full names stay in the day label and scalable editor.
  "features/calendar/shared-calendar-entry-content.tsx",
  // Bounded prototype day cells; complete titles remain in each day's accessible label.
  "features/calendar/calendar-appointment-label.tsx",
  "features/calendar/prototype-entry-content.tsx",
  "features/calendar/month-card.tsx",
  "features/calendar/year-overview.tsx",
  "ui/shift-symbol.tsx",
]);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") ? [path] : [];
  });
}

describe("font scaling policy", () => {
  it("keeps title fitting opt-in rather than shrinking other screen headers", () => {
    const source = readFileSync(join(process.cwd(), "src/ui/screen-layout.tsx"), "utf8");
    expect(source).toContain("stableTitle = false");
    expect(source).toContain("adjustsFontSizeToFit={stableTitle}");
    expect(source).toContain("numberOfLines={stableTitle ? 1 : undefined}");
    expect(source).toContain("accessibilityLabel={title}");
    expect(source).toContain("TYPOGRAPHY.hero.lineHeight * fontScale");
  });
  it("bounds iOS typography centrally and preserves native multipliers on other platforms", () => {
    expect(IOS_TEXT_SCALE).toEqual({ min: 1, max: 1.12 });
    expect(TEXT_MAX_SCALE).toBe(0);
    expect(COMPACT_TEXT_MAX_SCALE).toBeGreaterThanOrEqual(2);
  });

  it("uses the same bounded font scale in responsive layouts as in labels", () => {
    for (const root of ["src", "app"]) {
      for (const file of sourceFiles(join(process.cwd(), root))) {
        const source = readFileSync(file, "utf8");
        expect(source, relative(process.cwd(), file)).not.toMatch(
          /\{[^{}]*\bfontScale\b[^{}]*\}\s*=\s*useWindowDimensions\(\)|useWindowDimensions\(\)\.fontScale|PixelRatio\.getFontScale\(\)/,
        );
      }
    }
  });

  it("does not introduce restrictive literal font caps", () => {
    const root = join(process.cwd(), "src");
    for (const file of sourceFiles(root)) {
      const source = readFileSync(file, "utf8");
      const caps = source.matchAll(/maxFontSizeMultiplier=\{([\d.]+)\}/g);
      for (const match of caps) {
        const value = Number(match[1]);
        expect(value === 0 || value >= 2, relative(root, file)).toBe(true);
      }
    }
  });

  it("limits compact scaling to redundant visual glyphs", () => {
    const root = join(process.cwd(), "src");
    const users = sourceFiles(root)
      .filter((file) => readFileSync(file, "utf8").includes("COMPACT_TEXT_MAX_SCALE"))
      .map((file) => relative(root, file).replaceAll("\\", "/"));

    expect(new Set(users)).toEqual(COMPACT_SCALE_ALLOWLIST);
  });

  it("limits shrinking and single-line text to compact visual contexts", () => {
    const root = join(process.cwd(), "src");
    const files = sourceFiles(root);
    const shrinkingUsers = files
      .filter((file) => readFileSync(file, "utf8").includes("adjustsFontSizeToFit"))
      .map((file) => relative(root, file).replaceAll("\\", "/"));
    const singleLineUsers = files
      .filter((file) => /numberOfLines=\{1\}/.test(readFileSync(file, "utf8")))
      .map((file) => relative(root, file).replaceAll("\\", "/"));

    expect(new Set(shrinkingUsers)).toEqual(TEXT_SHRINK_ALLOWLIST);
    expect(new Set(singleLineUsers)).toEqual(SINGLE_LINE_ALLOWLIST);
  });
});
