import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import {
  assertPreviewAcceptance,
  assertUpdateGroup,
  verifyBuild15Local,
  assertExportUnchanged,
  checkedExport,
  executeRelease,
  exportSnapshot,
  parseOptions,
  verifyFirstRelease,
  verifyBuild15FollowUp,
} from "./publish-testflight-ota.mjs";

import {
  FIRST_15,
  ACCEPTED_15,
  CANDIDATE_15,
  prepareBuild15,
  build15Target,
  readBuild15,
  assetDigest,
} from "./testflight-build15.mjs";
import { sha256, sourceInventory } from "./testflight-baseline.mjs";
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
    "source",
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
    ["--build", "15", "--build", "9", "--dry-run"],
    [
      "--prepared",
      "artifacts/testflight-release/abc/plan.json",
      "--plan-sha",
      "a".repeat(64),
      "--dry-run",
    ],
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
  await verifyFirstRelease(build14, storeBuild14, fetchImplementation);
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
    verifyFirstRelease(
      build14,
      { ...storeBuild14, runtime: { version: build14.preview.runtime } },
      unchanged.fetchImplementation,
    ),
  );
  assert.equal(unchanged.calls.length, 0);
  const changed = build14Endpoints({ preview: { ...approvedPreview, id: "another-preview" } });
  await assert.rejects(
    () => verifyFirstRelease(build14, storeBuild14, changed.fetchImplementation),
    /Preview update has changed/,
  );
  assert.equal(changed.calls.length, 1);
  for (const status of [200, 404, 500]) {
    const { fetchImplementation } = build14Endpoints({ status });
    await assert.rejects(
      () => verifyFirstRelease(build14, storeBuild14, fetchImplementation),
      /Production predecessor/,
    );
  }
});

test("Build 15 requires a matching Preview, intact assets, and an empty production runtime", async () => {
  assert.equal(parseOptions(["--dry-run", "--build", "15"]).build, 15);
  const hash = sha256("asset");
  const asset = { key: "example", hash: Buffer.from(hash, "hex").toString("base64url") };
  const target = {
    ...build14,
    build: 15,
    assetCount: 1,
    preview: {
      ...build14.preview,
      assetsSha256: sha256(JSON.stringify(["example:" + hash])),
      deviceAcceptance: null,
    },
  };
  const store = { ...storeBuild14, appBuildVersion: "15" };
  const preview = { ...approvedPreview, assets: [asset] };
  await verifyFirstRelease(target, store, build14Endpoints({ preview }).fetchImplementation);
  await assert.rejects(
    verifyFirstRelease(target, storeBuild14, build14Endpoints({ preview }).fetchImplementation),
  );
  await assert.rejects(
    verifyFirstRelease(
      target,
      store,
      build14Endpoints({ preview, status: 200 }).fetchImplementation,
    ),
    /Production predecessor/,
  );
  await assert.rejects(
    verifyFirstRelease(
      target,
      store,
      build14Endpoints({ preview: { ...preview, assets: [{ ...asset, key: "changed" }] } })
        .fetchImplementation,
    ),
    /Preview assets changed/,
  );
  assert.throws(() => assertPreviewAcceptance(target), /acceptance pending/);
  target.preview.deviceAcceptance = { status: "accepted", updateId: "other" };
  assert.throws(() => assertPreviewAcceptance(target), /Wrong accepted/);
  target.preview.deviceAcceptance.updateId = target.preview.updateId;
  assert.doesNotThrow(() => assertPreviewAcceptance(target));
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
    assert.equal(checkedExport(root, target).output, output);
    writeFileSync(bundle, "different bytecode");
    assert.throws(() => checkedExport(root, target));
    writeFileSync(bundle, "bytecode");
    writeFileSync(asset, "different asset");
    assert.throws(() => checkedExport(root, target));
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

test("requires explicit Build 15 selection for a follow-up publication", () => {
  assert.throws(() => parseOptions(["--dry-run", "--follow-up"]), /explicitly targets Build 15/);
  assert.equal(parseOptions(["--build", "15", "--dry-run", "--follow-up"]).followUp, true);
});

test("a Build 15 follow-up verifies both live manifests and the bytes of their bundle and assets", async () => {
  const storeBuild15 = { ...storeBuild14, appBuildVersion: "15" };
  const bundle = Buffer.from("release bundle");
  const asset = Buffer.from("release asset");
  const bundleSha256 = sha256(bundle);
  const assets = [{ key: "shared-asset", sha256: sha256(asset) }];
  const target = {
    ...build14,
    build: 15,
    preview: {
      ...build14.preview,
      deviceAcceptance: { status: "accepted", updateId: build14.preview.updateId },
      group: "preview-group",
      bundleSha256,
      assets,
    },
    predecessor: { updateId: "previous-production", group: "previous-group", bundleSha256, assets },
  };
  const production = {
    ...approvedPreview,
    id: target.predecessor.updateId,
    runtimeVersion: target.runtime,
    extra: {
      expoClient: {
        extra: { appVariant: "production" },
        ios: { bundleIdentifier: "com.lunashift.app" },
      },
    },
  };
  const launchAsset = {
    key: "bundle",
    url: "https://assets.eascdn.net/bundle",
    hash: Buffer.from(bundleSha256, "hex").toString("base64url"),
  };
  const manifestAssets = [
    {
      key: assets[0].key,
      url: "https://assets.eascdn.net/asset",
      hash: Buffer.from(assets[0].sha256, "hex").toString("base64url"),
    },
  ];
  const calls = [];
  function fetcher({
    productionId = production.id,
    previewId = approvedPreview.id,
    wrongAsset = false,
    wrongBundle = false,
  } = {}) {
    return async (url, { headers }) => {
      if (String(url) === launchAsset.url) return new Response(wrongBundle ? "changed" : bundle);
      if (String(url) === manifestAssets[0].url)
        return new Response(wrongAsset ? "wrong asset" : asset);
      const channel = headers["expo-channel-name"];
      assert.equal(String(url), "https://u.expo.dev/" + target.projectId);
      calls.push(channel);
      assert.equal(
        headers["expo-runtime-version"],
        channel === "preview" ? target.preview.runtime : target.runtime,
      );
      const manifest =
        channel === "preview"
          ? { ...approvedPreview, id: previewId }
          : { ...production, id: productionId };
      return Response.json({ ...manifest, launchAsset, assets: manifestAssets });
    };
  }
  await verifyBuild15FollowUp(target, storeBuild15, fetcher());
  assert.deepEqual(calls, ["preview", "production"]);
  await assert.rejects(
    verifyBuild15FollowUp(target, storeBuild15, fetcher({ previewId: "changed" })),
    /not served on preview/,
  );
  await assert.rejects(
    verifyBuild15FollowUp(target, storeBuild15, fetcher({ wrongBundle: true })),
    /differs from the checked export/,
  );
  await assert.rejects(
    () =>
      verifyBuild15FollowUp(
        target,
        storeBuild15,
        fetcher({
          productionId: "unexpected-production",
        }),
      ),
    /not served on production/,
  );
  await assert.rejects(
    () =>
      verifyBuild15FollowUp(
        target,
        storeBuild15,
        fetcher({
          wrongAsset: true,
        }),
      ),
    /differs from the checked export/,
  );
});

const root15 = resolve(import.meta.dirname, "..");
const references = readBuild15(root15, build14.projectId);

test("Build 15 acceptance is available offline without historical artifacts", () => {
  const { first, accepted } = references;
  assert.equal(first.assetCount, 38);
  assert.equal(accepted.assets.length, accepted.assetCount);
  assert.equal(accepted.deviceAcceptance.updateId, accepted.updateId);
  const result = verifyBuild15Local(
    root15,
    { baseline: build14, report: { sourceDigest: accepted.sourceDigest } },
    false,
  );
  assert.equal(result.matchesAcceptedSource, true);
  assert.equal(result.candidateVerified, false);
  assert.equal(result.baselineUpdateId, accepted.updateId);
});

test("rejects a replaced native reference, wrong device acceptance or corrupt approved assets", () => {
  const dir = mkdtempSync(join(tmpdir(), "luna-accepted-"));
  try {
    mkdirSync(join(dir, "releases/testflight"), { recursive: true });
    const save = (path, value) => writeFileSync(join(dir, path), JSON.stringify(value));
    const { first, accepted } = references;
    save(FIRST_15, first);
    for (const mutate of [
      (a) => (a.deviceAcceptance.status = "pending"),
      (a) => (a.deviceAcceptance.updateId = first.embeddedUpdateId),
      (a) => (a.assets[0].sha256 = sha256("different")),
      (a) => (a.assets[1] = a.assets[0]),
      (a) => (a.runtime = "other"),
      (a) => (a.buildId = "other"),
    ]) {
      const copy = structuredClone(accepted);
      mutate(copy);
      save(ACCEPTED_15, copy);
      assert.throws(() => readBuild15(dir, first.projectId));
    }
    save(ACCEPTED_15, accepted);
    save(FIRST_15, { ...first, artifactSha256: sha256("wrong binary") });
    assert.throws(() => readBuild15(dir, first.projectId), /origin changed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a new plan binds the approved predecessor, matching Preview, source and exact iOS export", () => {
  const dir = mkdtempSync(join(tmpdir(), "luna-candidate-"));
  try {
    const { first, accepted } = references;
    const sourceDigest = sha256("next source");
    const current = { baseline: build14, report: { sourceDigest } };
    const output = "dist/next-ios";
    mkdirSync(join(dir, output), { recursive: true });
    mkdirSync(join(dir, "releases/testflight"), { recursive: true });
    writeFileSync(join(dir, FIRST_15), JSON.stringify(first));
    writeFileSync(join(dir, ACCEPTED_15), JSON.stringify(accepted));
    assert.throws(() => verifyBuild15Local(dir, current, true), /candidate.json/);
    const save = (file, data) => writeFileSync(join(dir, output, file), data);
    save("bundle", "production bundle");
    save("image", "photo");
    save(
      "metadata.json",
      JSON.stringify({
        version: 0,
        fileMetadata: { ios: { bundle: "bundle", assets: [{ path: "image" }] } },
      }),
    );
    const snapshot = exportSnapshot(dir, output);
    const preview = { ...first.preview, sourceDigest, assetsSha256: assetDigest(snapshot.assets) };
    const candidate = prepareBuild15(references, sourceDigest, preview, snapshot);
    const target = build15Target(references, candidate, sourceDigest);
    assert.equal(target.predecessor, accepted);
    assert.equal(target.assetCount, 1);
    assert.equal(target.buildId, first.buildId);
    writeFileSync(join(dir, CANDIDATE_15), JSON.stringify(candidate));
    assert.equal(verifyBuild15Local(dir, current, true).candidateVerified, true);
    assert.throws(() => build15Target(references, candidate, sha256("later")), /source changed/);
    for (const mutate of [
      (a) => (a.predecessorSha256 = sha256("old")),
      (a) => (a.preview.sourceDigest = sha256("wrong")),
      (a) => (a.preview.runtime = first.runtime),
      (a) => (a.preview.build = 15),
      (a) => (a.preview.deviceAcceptance.status = "pending"),
      (a) => (a.preview.deviceAcceptance.updateId = accepted.updateId),
      (a) => (a.preview.assetsSha256 = sha256("changed")),
      (a) => (a.preview.group = "missing"),
      (a) => (a.productionExport = "dist/../other"),
      (a) => (a.assetCount = 0),
    ]) {
      const copy = structuredClone(candidate);
      mutate(copy);
      assert.throws(() => build15Target(references, copy, sourceDigest));
    }
    for (const file of ["bundle", "image", "metadata.json"]) {
      const original = readFileSync(join(dir, output, file));
      save(file, "changed");
      assert.throws(() => verifyBuild15Local(dir, current, true));
      save(file, original);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a valid update ID cannot be paired with another group, runtime or branch", () => {
  const a = references.accepted;
  const row = {
    platform: "ios",
    branch: "production",
    runtimeVersion: a.runtime,
    id: a.updateId,
    group: a.group,
    isRollBackToEmbedded: false,
  };
  const check = (rows) => assertUpdateGroup(rows, a, a.runtime, "production");
  check([row]);
  for (const bad of [
    { group: "other" },
    { branch: "preview" },
    { platform: "android" },
    { id: "other" },
    { runtimeVersion: "wrong" },
    { isRollBackToEmbedded: true },
  ]) {
    assert.throws(() => check([{ ...row, ...bad }]));
  }
  assert.throws(() => check([row, row]));
});
test("changes during the final live check prevent publication", async () => {
  const { calls, steps } = mock();
  let live = 0;
  steps.live = async () => {
    live++;
  };
  steps.source = async () => {
    if (live === 2) throw new Error("plan changed");
  };
  await assert.rejects(executeRelease({ ...plan, build: 15 }, steps), /plan changed/);
  assert.equal(calls.includes("publish"), false);
});
test("directory links cannot hide release sources or substitute an export", () => {
  const dir = mkdtempSync(join(tmpdir(), "luna-junction-"));
  try {
    mkdirSync(join(dir, "src"));
    mkdirSync(join(dir, "outside"));
    symlinkSync(
      join(dir, "outside"),
      join(dir, "src", "link"),
      process.platform === "win32" ? "junction" : "dir",
    );
    assert.throws(() => sourceInventory(dir), /symlink/);
    assert.throws(() => exportSnapshot(dir, "src/link"), /symbolic links/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
