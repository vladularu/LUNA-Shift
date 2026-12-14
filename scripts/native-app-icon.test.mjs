import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const swift = readFileSync(
  new URL("modules/luna-app-icon/ios/LunaAppIconModule.swift", root),
  "utf8",
);

test("Expo resolves the LUNA icon module for the Apple app target", () => {
  const cli = createRequire(import.meta.url).resolve("expo/bin/autolinking");
  const { modules } = JSON.parse(
    execFileSync(process.execPath, [cli, "resolve", "--platform", "apple", "--json"], {
      cwd: root,
      encoding: "utf8",
    }),
  );
  const entry = modules.find((item) => item.packageName === "luna-app-icon");
  assert.equal(entry?.pods[0].podName, "LunaAppIcon");
  assert.equal(entry.modules[0].class, "LunaAppIconModule");
  assert.match(swift, /public final class LunaAppIconModule: Module/);
  assert.match(swift, /Name\("LunaAppIcon"\)/);
});

test("The iOS bridge uses UIKit as the source of truth and nil for the primary LS icon", () => {
  assert.match(swift, /AsyncFunction\("getCurrentIcon"\)/);
  assert.match(swift, /UIApplication\.shared\.alternateIconName/);
  assert.match(swift, /case \.ls: return nil/);
  assert.match(swift, /case \.moon: return "LunaMoon"/);
  assert.match(swift, /case \.calendar: return "LunaCalendar"/);
  assert.doesNotMatch(swift, /UserDefaults/);
});

test("Only validated, supported and changed icons reach the asynchronous UIKit setter", () => {
  assert.match(swift, /AsyncFunction\("supportsAlternateIcons"\)/);
  assert.match(swift, /AsyncFunction\("setIcon"\)/);
  assert.match(swift, /guard let icon = AppIcon\(rawValue: id\)/);
  assert.match(swift, /@MainActor\s+private static func select/);
  assert.match(swift, /guard app\.supportsAlternateIcons else \{ throw/);
  assert.match(swift, /guard app\.alternateIconName != icon\.alternateName else \{ return \}/);
  assert.match(swift, /guard !changing else \{ throw/);
  assert.match(swift, /defer \{ changing = false \}/);
  assert.match(swift, /try await app\.setAlternateIconName\(icon\.alternateName\)/);
});
