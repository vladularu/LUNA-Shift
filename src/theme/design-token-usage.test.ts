import { readFileSync, readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const SOURCE_ROOTS = ["app", "src/features", "src/navigation", "src/ui"];

function collectSourceFiles(directory: string): string[] {
  return readdirSync(join(process.cwd(), directory), { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(path);
    if (![".ts", ".tsx"].includes(extname(entry.name))) return [];
    if (/\.(?:component\.|integration\.)?test\.tsx?$/.test(entry.name)) return [];
    if (entry.name.endsWith(".d.ts")) return [];
    return [path];
  });
}

function normalized(path: string) {
  return relative(process.cwd(), join(process.cwd(), path)).replaceAll("\\", "/");
}

const SOURCE_FILES = SOURCE_ROOTS.flatMap(collectSourceFiles).map(normalized).sort();

function filesMatching(pattern: RegExp) {
  return SOURCE_FILES.filter((file) =>
    pattern.test(readFileSync(join(process.cwd(), file), "utf8")),
  );
}

describe("semantic design token usage", () => {
  it("discovers every productive app and UI source recursively", () => {
    expect(SOURCE_FILES.length).toBeGreaterThanOrEqual(60);
    expect(SOURCE_FILES).toContain("src/ui/screen-layout.tsx");
  });

  it("uses theme colors for all UI surfaces", () => {
    expect(filesMatching(/#[0-9A-Fa-f]{6}|rgba\(/)).toEqual([]);
  });

  it("uses typography tokens for font sizes and line heights", () => {
    expect(filesMatching(/(?:fontSize|lineHeight)\s*:\s*[0-9]/)).toEqual([]);
  });

  it("uses shared or derived corner radii", () => {
    expect(filesMatching(/borderRadius\s*:\s*[0-9]/)).toEqual([]);
  });

  it("uses shared or derived horizontal padding", () => {
    expect(filesMatching(/paddingHorizontal\s*:\s*[0-9]/)).toEqual([]);
  });

  it("routes shared form, report, and tab layouts through the screen shell", () => {
    const sharedLayouts = [
      "src/ui/form-layout.tsx",
      "src/ui/report-layout.tsx",
      "src/ui/tab-root-header.tsx",
    ];

    expect(
      sharedLayouts.filter((file) =>
        /ScreenScrollView|TabScreenHeader/.test(readFileSync(join(process.cwd(), file), "utf8")),
      ),
    ).toEqual(sharedLayouts);
  });
});
