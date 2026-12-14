import { execFileSync } from "node:child_process";
import { test } from "vitest";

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
