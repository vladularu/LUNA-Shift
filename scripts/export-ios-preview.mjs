// Run via eas env:exec preview "node scripts/export-ios-preview.mjs".
// env:exec alone does not apply the iOS build profile. Never change the native runtime here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const read = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));
const profile = read("eas.json").build.preview;
assert.equal(profile.channel, "preview");
assert.equal(profile.environment, "preview");
assert.equal(process.env.APP_VARIANT, "internal");
assert.ok(process.env.EXPO_PUBLIC_SHARING_SUPABASE_URL);
assert.ok(process.env.EXPO_PUBLIC_SHARING_SUPABASE_PUBLISHABLE_KEY);
const env = { ...process.env, ...profile.env, ...profile.ios.env, EXPO_NO_DOTENV: "1", CI: "1" };
assert.equal(env.APP_VARIANT, "internal");
assert.equal(env.LUNA_FULL_ENGINE, "1");
const switches = [
  "MONTH_TRIAL",
  "NET_BRIDGE",
  "ANNUAL_BRIDGE",
  "CHECKS_BRIDGE",
  "SALARY_PREPARATION",
];
for (const name of switches) {
  const key = "EXPO_PUBLIC_RUST_" + name;
  assert.equal(profile.ios.env[key], "1", key + " missing from the iOS preview profile");
}
const output = "dist/preview-" + randomUUID();
const run = spawnSync(
  process.execPath,
  [
    "node_modules/expo/bin/cli",
    "export",
    "--platform",
    "ios",
    "--output-dir",
    output,
    "--dump-assetmap",
    "--clear",
    "--max-workers",
    "2",
  ],
  { cwd: root, env, stdio: "inherit" },
);
if (run.error) throw run.error;
assert.equal(run.status, 0, "iOS preview export failed");
const { fileMetadata } = read(output + "/metadata.json");
assert.deepEqual(Object.keys(fileMetadata), ["ios"]);
const { bundle, assets } = fileMetadata.ios;
const bytes = readFileSync(join(root, output, bundle));
assert.ok(
  bytes.includes("useTrialMonthlyRustCalculator") && bytes.includes("useNativeNetCalculator"),
  "Missing native calculators in Hermes output",
);
assert.ok(!bytes.includes("useOriginalSalaryReport"), "The TypeScript salary hook was selected");
console.log(
  JSON.stringify({
    output,
    bundle,
    assets: assets.length,
    hash: createHash("sha256").update(bytes).digest("base64url"),
  }),
);
