import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  assertExportUnchanged,
  checkedBuild14Export,
  executeRelease,
  exportSnapshot,
  parseOptions,
  verifyFirstBuild14Release,
} from "./publish-testflight-ota.mjs";
import { sha256 } from "./testflight-baseline.mjs";
function mock(failAt) {
  const calls = [];
  const step = (name, value) => async () => {
    calls.push(name);
    if (name === failAt) throw new Error(name + " rejected");
    return value;
  };
  return {
    calls,
    steps: {
      source: step("source"),
      live: step("live"),
      environment: step("environment"),
      contracts: step("contracts"),
      fingerprint: step("fingerprint", "runtime"),
      exportBundle: step("export", { bundle: "checked" }),
      exportUnchanged: step("exportUnchanged"),
      publish: step("publish", { id: "published" }),
      verifyDelivery: step("verifyDelivery", { checked: true }),
    },
  };
}
const plan = { runtime: "runtime", sourceDigest: "digest", dryRun: false };
test("dry run executes source/live/environment/contracts/runtime checks and never exports or publishes", async () => {
  const { calls, steps } = mock();
  const result = await executeRelease({ ...plan, dryRun: true }, steps);
  assert.deepEqual(calls, ["source", "live", "environment", "contracts", "fingerprint", "source"]);
  assert.equal(result.published, false);
});
test("source and live baseline are checked again immediately before publication", async () => {
  const { calls, steps } = mock();
  const result = await executeRelease(plan, steps);
  assert.deepEqual(calls, [
    "source",
    "live",
    "environment",
    "contracts",
    "fingerprint",
    "source",
    "export",
    "source",
    "live",
    "exportUnchanged",
    "publish",
    "verifyDelivery",
  ]);
  assert.equal(result.published, true);
});
for (const failAt of [
  "source",
  "live",
  "environment",
  "contracts",
  "fingerprint",
  "export",
  "exportUnchanged",
]) {
  test("no publication if " + failAt + " fails", async () => {
    const { calls, steps } = mock(failAt);
    await assert.rejects(executeRelease(plan, steps));
    assert.equal(calls.includes("publish"), false);
  });
}
test("a changed source during export blocks publication", async () => {
  const { calls, steps } = mock();
  let checks = 0;
  steps.source = async () => {
    checks++;
    if (checks === 3) throw new Error("changed during export");
  };
  await assert.rejects(executeRelease(plan, steps), /changed during export/);
  assert.equal(calls.includes("publish"), false);
});
test("a concurrently published baseline blocks publication", async () => {
  const { calls, steps } = mock();
  let checks = 0;
  steps.live = async () => {
    checks++;
    if (checks === 2) throw new Error("baseline changed");
  };
  await assert.rejects(executeRelease(plan, steps), /baseline changed/);
  assert.equal(calls.includes("publish"), false);
});
test("runtime cannot be overridden through the release plan", async () => {
  const { calls, steps } = mock();
  await assert.rejects(executeRelease({ ...plan, runtime: "other" }, steps), /runtime/);
  assert.equal(calls.includes("publish"), false);
});
test("delivery verification failure is reported after the single publication without a retry", async () => {
  const { calls, steps } = mock("verifyDelivery");
  await assert.rejects(executeRelease(plan, steps));
  assert.equal(calls.filter((c) => c === "publish").length, 1);
});
test("rejects bypass flags, incomplete plans and shell metacharacters", () => {
  for (const args of [
    [],
    ["--publish"],
    ["--publish", "--dry-run"],
    ["--skip-bundler"],
    ["--runtime-version", "other"],
    ["--channel", "preview"],
    ["--prepared", "../file"],
    ["--message"],
    ["--message", "bad & command"],
    ["--message", "bad$()"],
    ["--message", "bad\nmessage"],
  ])
    assert.throws(() => parseOptions(args));
  assert.equal(parseOptions(["--dry-run"]).dryRun, true);
  assert.equal(
    parseOptions(["--publish", "--message", "Widgets und Netto fuer Build 9"]).message,
    "Widgets und Netto fuer Build 9",
  );
});
const build14 = JSON.parse(
  readFileSync(new URL("../releases/testflight/build-14.first-ota.json", import.meta.url), "utf8"),
);
const storeBuild14 = {
  id: build14.buildId,
  status: "FINISHED",
  distribution: "STORE",
  appIdentifier: "com.lunashift.app",
  appBuildVersion: "14",
  gitCommitHash: build14.buildCommit,
  updateChannel: { name: "production" },
  runtime: { version: build14.runtime },
};
const approvedPreview = {
  id: build14.preview.updateId,
  runtimeVersion: build14.preview.runtime,
  launchAsset: {
    hash: Buffer.from(build14.preview.bundleSha256, "hex").toString("base64url"),
  },
  extra: {
    expoClient: {
      extra: { appVariant: "internal" },
      ios: { bundleIdentifier: "com.pflegeshift.app.internal" },
    },
  },
  assets: Array.from({ length: build14.assetCount }, () => ({})),
};

function build14Endpoints({ preview = approvedPreview, status = 204 } = {}) {
  const calls = [];
  const fetchImplementation = async (url, { headers }) => {
    assert.equal(url, "https://u.expo.dev/" + build14.projectId);
    calls.push([headers["expo-channel-name"], headers["expo-runtime-version"]]);
    assert.equal(headers["expo-platform"], "ios");
    return headers["expo-channel-name"] === "preview"
      ? Response.json(preview)
      : new Response(null, { status });
  };
  return { calls, fetchImplementation };
}

test("permits the selected first Build 14 OTA only for the approved Preview and empty runtime", async () => {
  const { calls, fetchImplementation } = build14Endpoints();
  await verifyFirstBuild14Release(build14, storeBuild14, fetchImplementation);
  assert.deepEqual(calls, [
    ["preview", build14.preview.runtime],
    ["production", build14.runtime],
  ]);
  assert.equal(parseOptions(["--dry-run"]).build, 9);
  assert.equal(parseOptions(["--dry-run", "--build", "14"]).build, 14);
  assert.throws(() => parseOptions(["--dry-run", "--build", "12"]));
});

test("rejects a wrong Build 14 artifact, changed Preview, pre-existing OTA or unavailable channel", async () => {
  const unchanged = build14Endpoints();
  await assert.rejects(() =>
    verifyFirstBuild14Release(
      build14,
      { ...storeBuild14, runtime: { version: build14.preview.runtime } },
      unchanged.fetchImplementation,
    ),
  );
  assert.equal(unchanged.calls.length, 0);
  const changed = build14Endpoints({ preview: { ...approvedPreview, id: "another-preview" } });
  await assert.rejects(
    () => verifyFirstBuild14Release(build14, storeBuild14, changed.fetchImplementation),
    /Preview update has changed/,
  );
  assert.equal(changed.calls.length, 1);
  for (const status of [200, 404, 500]) {
    const { fetchImplementation } = build14Endpoints({ status });
    await assert.rejects(
      () => verifyFirstBuild14Release(build14, storeBuild14, fetchImplementation),
      /Production predecessor/,
    );
  }
});

test("records delivery as Build 14 and keeps TestFlight device verification pending", async () => {
  const { steps } = mock();
  const result = await executeRelease({ ...plan, build: 14 }, steps);
  assert.equal(result.build, 14);
  assert.equal(result.deviceAcceptance, "pending");
});

test("checks exported metadata, bundle and all assets for mutation", () => {
  const root = mkdtempSync(join(tmpdir(), "luna-export-"));
  try {
    const meta = join(root, "metadata.json"),
      bundle = join(root, "bundle.hbc"),
      asset = join(root, "asset.png");
    for (const path of [meta, bundle, asset]) writeFileSync(path, "original");
    const exported = {
      metadataPath: meta,
      metadataSha256: sha256("original"),
      bundlePath: bundle,
      bundleSha256: sha256("original"),
      assets: [{ path: asset, sha256: sha256("original") }],
    };
    assert.doesNotThrow(() => assertExportUnchanged(exported));
    for (const path of [meta, bundle, asset]) {
      writeFileSync(path, "changed");
      assert.throws(() => assertExportUnchanged(exported));
      writeFileSync(path, "original");
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the first Build 14 publication reuses the hashed production payload", () => {
  const root = mkdtempSync(join(tmpdir(), "luna-build14-export-"));
  try {
    const output = "dist/checked-ios";
    const directory = join(root, output);
    mkdirSync(join(directory, "assets"), { recursive: true });
    const bundle = join(directory, "bundle.hbc");
    const asset = join(directory, "assets/example");
    writeFileSync(bundle, "bytecode");
    writeFileSync(asset, "asset");
    const metadata = JSON.stringify({
      version: 0,
      fileMetadata: { ios: { bundle: "bundle.hbc", assets: [{ path: "assets/example" }] } },
    });
    writeFileSync(join(directory, "metadata.json"), metadata);
    const target = {
      productionExport: output,
      productionMetadataSha256: sha256(metadata),
      productionBundleSha256: sha256("bytecode"),
      productionAssetsSha256: sha256(JSON.stringify(["example:" + sha256("asset")])),
      assetCount: 1,
    };
    assert.equal(checkedBuild14Export(root, target).output, output);
    writeFileSync(bundle, "different bytecode");
    assert.throws(() => checkedBuild14Export(root, target));
    writeFileSync(bundle, "bytecode");
    writeFileSync(asset, "different asset");
    assert.throws(() => checkedBuild14Export(root, target));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("export metadata cannot point outside the checked iOS export directory", () => {
  const root = mkdtempSync(join(tmpdir(), "luna-export-scope-"));
  try {
    const output = "artifacts/ios",
      directory = join(root, output);
    mkdirSync(join(directory, "assets"), { recursive: true });
    writeFileSync(join(directory, "bundle.hbc"), "bundle");
    writeFileSync(join(directory, "assets/asset"), "asset");
    writeFileSync(join(root, "outside.hbc"), "outside");
    const metadata = {
      version: 0,
      fileMetadata: { ios: { bundle: "bundle.hbc", assets: [{ path: "assets/asset" }] } },
    };
    const save = () => writeFileSync(join(directory, "metadata.json"), JSON.stringify(metadata));
    save();
    assert.equal(exportSnapshot(root, output).bundleSha256, sha256("bundle"));
    metadata.fileMetadata.ios.bundle = "../../outside.hbc";
    save();
    assert.throws(() => exportSnapshot(root, output), /inside the checkout/);
    metadata.fileMetadata.ios.bundle = "bundle.hbc";
    metadata.fileMetadata.ios.assets[0].path = "../../outside.hbc";
    save();
    assert.throws(() => exportSnapshot(root, output), /inside the checkout/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
