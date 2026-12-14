import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { appIconAppearances } from "@/theme/app-icon";
import { colorContrastRatio } from "@/theme/color-contrast";

test("the LS preview keeps white ink legible in both clear appearances", () => {
  for (const variant of [appIconAppearances.clearLight, appIconAppearances.clearDark]) {
    expect(variant.ink).toBe("#FFFFFF");
    expect(colorContrastRatio(variant.ink, variant.lsBackgroundColor)).toBeGreaterThanOrEqual(4.5);
  }
});

// Keep Expo's Node-only plugin and autolinking tests outside the Vitest module loader.
test.each(["app-icon-assets", "app-icon-config", "native-app-icon"])(
  "iOS app icon integration · %s",
  (suite) => {
    execFileSync(process.execPath, ["--test", `scripts/${suite}.test.mjs`], {
      encoding: "utf8",
      stdio: "inherit",
    });
  },
  60_000,
);
