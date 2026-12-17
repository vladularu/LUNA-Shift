import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BASELINE_PATH,
  REVIEW_PATH,
  assertServedBaseline,
  checkCandidate,
  confinedPath,
  decodeManifest,
  fetchServedManifest,
  inventoryDigest,
  sha256,
} from "./testflight-baseline.mjs";

import {
  FIRST_15,
  ACCEPTED_15,
  CANDIDATE_15,
  assetDigest,
  assertPreviewAcceptance,
  build15Target,
  readBuild15,
} from "./testflight-build15.mjs";

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const FIRST_BUILD_14_TARGET = "releases/testflight/build-14.first-ota.json";
export { assertPreviewAcceptance };
export function parseOptions(args) {
  const options = {
    build: 9,
    dryRun: false,
    publish: false,
    message: "TestFlight source preflight",
  };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (args.indexOf(arg) !== index) throw new Error("Duplicate OTA option: " + arg);
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--follow-up") options.followUp = true;
    else if (arg === "--publish") options.publish = true;
    else if (arg === "--build") {
      const build = args[++index];
      if (build !== "9" && build !== "14" && build !== "15")
        throw new Error("Unsupported TestFlight build");
      options.build = Number(build);
    } else if (["--message", "--prepared", "--plan-sha"].includes(arg)) {
      const value = args[++index];
      if (!value || value.startsWith("--")) throw new Error("Missing value for " + arg);
      options[arg === "--message" ? "message" : arg === "--prepared" ? "prepared" : "planSha"] =
        value;
    } else throw new Error("Unsupported OTA option: " + arg);
  }
  if (!/^[\p{L}\p{N} .,:/_#()-]{1,200}$/u.test(options.message))
    throw new Error("Use a plain, single-line release message");
  if (Boolean(options.prepared) !== Boolean(options.planSha))
    throw new Error("Incomplete prepared release plan");
  if (
    options.prepared &&
    (!/^artifacts\/testflight-release\/[a-f0-9-]+\/plan\.json$/.test(options.prepared) ||
      !/^[a-f0-9]{64}$/.test(options.planSha))
  )
    throw new Error("Invalid prepared release path or checksum");
  if (options.prepared && args.length !== 4)
    throw new Error("Prepared plans cannot override release options");
  if (options.dryRun && options.publish) throw new Error("Choose either dry run or publication");
  if (!options.prepared && !options.dryRun && !options.publish)
    throw new Error("Choose --dry-run or --publish explicitly");
  if (options.publish && !args.includes("--message"))
    throw new Error("Publication requires an explicit release message");
  if (options.followUp && (options.build !== 15 || options.prepared))
    throw new Error("A follow-up release explicitly targets Build 15");
  return options;
}
export async function executeRelease(plan, steps) {
  await steps.source();
  await steps.live();
  await steps.environment();
  await steps.contracts();
  const runtime = await steps.fingerprint();
  if (runtime !== plan.runtime)
    throw new Error("The candidate does not match the installed TestFlight runtime");
  await steps.source();
  if (plan.dryRun)
    return { published: false, dryRun: true, runtime, sourceDigest: plan.sourceDigest };
  const exported = await steps.exportBundle();
  await steps.source();
  await steps.live();
  await steps.source();
  await steps.exportUnchanged(exported);
  const update = await steps.publish(exported);
  const delivery = await steps.verifyDelivery(update, exported);
  return {
    published: true,
    dryRun: false,
    runtime,
    sourceDigest: plan.sourceDigest,
    projectId: plan.projectId,
    buildId: plan.buildId,
    build: plan.build ?? 9,
    platform: "ios",
    channel: "production",
    update,
    delivery,
    deviceAcceptance: "pending",
  };
}
function runNode(root, args, log, env = process.env) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    env,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  writeFileSync(log, (result.stdout ?? "") + (result.stderr ?? ""));
  if (result.error || result.status !== 0)
    throw new Error(
      "Release command failed; inspect " + log + (result.error ? ": " + result.error.message : ""),
    );
  return result.stdout;
}
function npxScript() {
  const npm = process.env.npm_execpath;
  const candidate = [
    npm ? join(dirname(npm), "npx-cli.js") : "",
    join(dirname(process.execPath), "node_modules/npm/bin/npx-cli.js"),
    resolve(dirname(process.execPath), "../lib/node_modules/npm/bin/npx-cli.js"),
  ].find((path) => path && existsSync(path));
  if (!candidate) throw new Error("Cannot locate the npx CLI installed with Node.js");
  return candidate;
}
export function fileHashes(root, build, followUp) {
  return Object.fromEntries(
    [
      BASELINE_PATH,
      REVIEW_PATH,
      FIRST_BUILD_14_TARGET,
      ...(followUp ? [CANDIDATE_15] : []),
      ...(build === 15
        ? [
            FIRST_15,
            ACCEPTED_15,
            "scripts/testflight-build15.mjs",
            "scripts/prepare-testflight-15.mjs",
            "scripts/accept-testflight-baseline.mjs",
          ]
        : []),
      "scripts/testflight-baseline.mjs",
      "scripts/verify-testflight-baseline.mjs",
      "scripts/publish-testflight-ota.mjs",
      "scripts/testflight-release-contract.test.mjs",
    ].map((path) => [path, sha256(readFileSync(join(root, path)))]),
  );
}
function exportPath(root, file) {
  const absolute = confinedPath(root, file);
  let path = root;
  for (const part of relative(root, absolute).split(sep)) {
    path = join(path, part);
    if (lstatSync(path).isSymbolicLink()) throw new Error("Export cannot contain symbolic links");
  }
  return absolute;
}

export function exportSnapshot(root, output) {
  const exportRoot = exportPath(root, output);
  const metadataPath = exportPath(exportRoot, "metadata.json");
  const metadata = JSON.parse(readFileSync(metadataPath, "utf8"));
  if (
    metadata.version !== 0 ||
    !metadata.fileMetadata?.ios ||
    Object.keys(metadata.fileMetadata).some((key) => key !== "ios")
  )
    throw new Error("Expected a single iOS export");
  const ios = metadata.fileMetadata.ios;
  const bundlePath = exportPath(exportRoot, ios.bundle);
  const assets = ios.assets.map((entry) => {
    const path = exportPath(exportRoot, entry.path);
    return { key: basename(entry.path), path, sha256: sha256(readFileSync(path)) };
  });
  if (new Set(assets.map((entry) => entry.key)).size !== assets.length)
    throw new Error("Export contains duplicate asset keys");
  return {
    output,
    metadataPath,
    metadataSha256: sha256(readFileSync(metadataPath)),
    bundlePath,
    bundleSha256: sha256(readFileSync(bundlePath)),
    assets,
  };
}
export function checkedExport(root, target) {
  const exported = exportSnapshot(root, target.productionExport);
  assert.equal(exported.metadataSha256, target.productionMetadataSha256);
  assert.equal(exported.bundleSha256, target.productionBundleSha256);
  assert.equal(exported.assets.length, target.assetCount);
  assert.equal(assetDigest(exported.assets), target.productionAssetsSha256);
  return exported;
}

export function assertExportUnchanged(exported) {
  if (
    sha256(readFileSync(exported.metadataPath)) !== exported.metadataSha256 ||
    sha256(readFileSync(exported.bundlePath)) !== exported.bundleSha256 ||
    exported.assets.some((asset) => sha256(readFileSync(asset.path)) !== asset.sha256)
  ) {
    throw new Error("The checked iOS export changed before publication");
  }
}
function fetchUpdate(target, channel, fetchImplementation = fetch) {
  return fetchImplementation("https://u.expo.dev/" + target.projectId, {
    redirect: "error",
    headers: {
      "expo-channel-name": channel,
      "expo-platform": "ios",
      "expo-runtime-version": target.runtime,
      "expo-protocol-version": "1",
      "cache-control": "no-cache",
      accept: "application/expo+json, application/json, multipart/mixed",
    },
    signal: AbortSignal.timeout(30000),
  });
}

function releaseTarget(root, candidate, build, followUp) {
  if (followUp && build !== 15) throw new Error("Invalid follow-up build");
  if (build === 9) return candidate.baseline;
  if (build !== 14 && build !== 15) throw new Error("Unsupported TestFlight build");
  let target;
  if (build === 15) {
    const references = readBuild15(root, candidate.baseline.projectId);
    if (followUp) {
      const plan = JSON.parse(readFileSync(join(root, CANDIDATE_15), "utf8"));
      target = build15Target(references, plan, candidate.report.sourceDigest);
    } else {
      target = references.first;
    }
  } else {
    target = JSON.parse(readFileSync(join(root, FIRST_BUILD_14_TARGET), "utf8"));
  }
  assert.equal(target.build, build);
  assert.equal(target.projectId, candidate.baseline.projectId);
  assert.equal(
    candidate.report.sourceDigest,
    target.sourceDigest,
    "The source differs from the selected Build " + build + " candidate",
  );
  return target;
}

export function assertUpdateGroup(records, update, runtime, branch) {
  const ios = records.filter((record) => record.platform === "ios");
  assert.equal(ios.length, 1, "Expected exactly one iOS update in the group");
  assert.equal(ios[0].id, update.updateId);
  assert.equal(ios[0].group, update.group);
  assert.equal(ios[0].branch, branch);
  assert.equal(ios[0].runtimeVersion, runtime);
  assert.equal(ios[0].isRollBackToEmbedded, false);
}

function checkGroup(root, artifacts, branch, update, runtime) {
  const records = JSON.parse(
    runNode(
      root,
      [npxScript(), "--yes", "eas-cli@latest", "update:view", update.group, "--json"],
      join(artifacts, branch + "-group.log"),
    ),
  );
  assertUpdateGroup(records, update, runtime, branch);
}

function verifySignedBuild(target, build) {
  assert.equal(build.id, target.buildId);
  assert.equal(build.status, "FINISHED");
  assert.equal(build.distribution, "STORE");
  assert.equal(build.appIdentifier, "com.lunashift.app");
  assert.equal(build.appBuildVersion, String(target.build));
  assert.equal(build.gitCommitHash, target.buildCommit);
  assert.equal(build.updateChannel?.name, "production");
  assert.equal(build.runtime?.version, target.runtime);
}

async function checkFollowUp(root, artifacts, target, build) {
  const { assets } = checkedExport(root, target);
  checkGroup(root, artifacts, "preview", target.preview, target.preview.runtime);
  checkGroup(root, artifacts, "production", target.predecessor, target.runtime);
  await verifyBuild15FollowUp(target, build, fetch, assets);
}

export async function verifyBuild15FollowUp(
  target,
  build,
  fetchImplementation = fetch,
  assets = target.preview.assets,
) {
  assert.equal(target.build, 15);
  verifySignedBuild(target, build);
  assertPreviewAcceptance(target);
  await verifyPublished(
    { ...target, runtime: target.preview.runtime },
    { id: target.preview.updateId, group: target.preview.group },
    { ...target.preview, assets },
    { channel: "preview", fetchImplementation, attempts: 1 },
  );
  await verifyPublished(
    target,
    { id: target.predecessor.updateId, group: target.predecessor.group },
    target.predecessor,
    { fetchImplementation, attempts: 1 },
  );
}

// A first OTA must still have the embedded application as its only predecessor.
export async function verifyFirstRelease(target, build, fetchImplementation = fetch) {
  verifySignedBuild(target, build);
  const preview = await fetchUpdate(
    { projectId: target.projectId, runtime: target.preview.runtime },
    "preview",
    fetchImplementation,
  );
  assert.equal(preview.status, 200, "The approved Preview OTA is unavailable");
  const manifest = decodeManifest(preview.headers.get("content-type") ?? "", await preview.text());
  assert.equal(manifest.id, target.preview.updateId, "Preview update has changed");
  assert.equal(manifest.runtimeVersion, target.preview.runtime);
  assert.equal(manifest.extra?.expoClient?.extra?.appVariant, "internal");
  assert.equal(manifest.extra?.expoClient?.ios?.bundleIdentifier, "com.pflegeshift.app.internal");
  assert.equal(
    Buffer.from(manifest.launchAsset?.hash ?? "", "base64url").toString("hex"),
    target.preview.bundleSha256,
  );
  assert.equal(manifest.assets?.length, target.assetCount);
  const live = await fetchUpdate(target, "production", fetchImplementation);
  assert.equal(
    live.status,
    204,
    "The Production predecessor for Build " + target.build + " needs to be reviewed",
  );
  if (target.build === 15) {
    const hashes = manifest.assets
      .map(({ key, hash }) => key + ":" + Buffer.from(hash, "base64url").toString("hex"))
      .sort();
    assert.equal(
      sha256(JSON.stringify(hashes)),
      target.preview.assetsSha256,
      "Preview assets changed",
    );
  }
}

function readAssetRequestHeaders(contentType, raw) {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2];
  if (!boundary || boundary.length > 200) return {};
  for (const part of raw.split("--" + boundary)) {
    const separator = part.indexOf("\r\n\r\n");
    if (separator < 0) continue;
    const head = part.slice(0, separator);
    if (/content-disposition:[^\r\n]*\bname="?extensions"?(?:;|[\r\n]|$)/i.test(head + "\r\n")) {
      return JSON.parse(part.slice(separator + 4).trim()).assetRequestHeaders ?? {};
    }
  }
  return {};
}

async function verifyPublished(
  target,
  update,
  exported,
  { channel = "production", fetchImplementation = fetch, attempts = 6 } = {},
) {
  let manifest;
  let assetRequestHeaders = {};
  for (let attempt = 0; attempt < attempts; attempt++) {
    const response = await fetchUpdate(target, channel, fetchImplementation);
    if (response.status === 200) {
      const contentType = response.headers.get("content-type") ?? "";
      const raw = await response.text();
      manifest = decodeManifest(contentType, raw);
      if (manifest.id === update.id) {
        assetRequestHeaders = readAssetRequestHeaders(contentType, raw);
        break;
      }
    } else if (response.status !== 204) {
      throw new Error(channel + " update manifest HTTP " + response.status);
    }
    if (attempt + 1 < attempts) await new Promise((done) => setTimeout(done, 2000));
  }
  const variant = channel === "production" ? "production" : "internal";
  const bundleId = channel === "production" ? "com.lunashift.app" : "com.pflegeshift.app.internal";
  if (
    manifest?.id !== update.id ||
    manifest.runtimeVersion !== target.runtime ||
    manifest.extra?.expoClient?.extra?.appVariant !== variant ||
    manifest.extra?.expoClient?.ios?.bundleIdentifier !== bundleId
  )
    throw new Error("The expected update is not served on " + channel);
  const expected = new Map(exported.assets.map((asset) => [asset.key, asset]));
  if (
    manifest.assets.length !== expected.size ||
    new Set(manifest.assets.map((asset) => asset.key)).size !== expected.size
  )
    throw new Error("Published asset list differs from the checked export");
  const entries = [
    { remote: manifest.launchAsset, sha256: exported.bundleSha256, kind: "bundle" },
    ...manifest.assets.map((asset) => ({
      remote: asset,
      sha256: expected.get(asset.key)?.sha256,
      kind: "asset",
    })),
  ];
  const verified = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(6, entries.length) }, async () => {
      while (next < entries.length) {
        const entry = entries[next++];
        const url = new URL(entry.remote.url);
        if (url.origin !== "https://assets.eascdn.net" || !entry.sha256)
          throw new Error("Unexpected update asset");
        const response = await fetchImplementation(url, {
          redirect: "error",
          headers: assetRequestHeaders[entry.remote.key] ?? {},
          signal: AbortSignal.timeout(30000),
        });
        if (response.status !== 200) throw new Error("Published asset HTTP " + response.status);
        const bytes = Buffer.from(await response.arrayBuffer());
        const hash = sha256(bytes);
        if (
          hash !== entry.sha256 ||
          hash !== Buffer.from(entry.remote.hash, "base64url").toString("hex")
        )
          throw new Error("Published asset differs from the checked export");
        verified.push({
          key: entry.remote.key,
          sha256: hash,
          bytes: bytes.length,
          kind: entry.kind,
        });
      }
    }),
  );
  return {
    updateId: update.id,
    group: update.group,
    assetsVerified: exported.assets.length,
    bundleSha256: exported.bundleSha256,
    httpStatus: 200,
    verified,
  };
}
async function preparedRelease(root, options) {
  const planPath = confinedPath(root, options.prepared);
  const raw = readFileSync(planPath);
  if (sha256(raw) !== options.planSha) throw new Error("Prepared release plan changed");
  const plan = JSON.parse(raw.toString("utf8"));
  if (
    plan.schemaVersion !== 1 ||
    typeof plan.dryRun !== "boolean" ||
    (plan.followUp !== undefined && typeof plan.followUp !== "boolean") ||
    !/^[a-f0-9]{64}$/.test(plan.sourceDigest ?? "")
  )
    throw new Error("Invalid release plan");
  if (
    !Array.isArray(plan.sourceInventory) ||
    inventoryDigest(plan.sourceInventory) !== plan.sourceDigest
  )
    throw new Error("Prepared source inventory changed");
  parseOptions(["--dry-run", "--message", plan.message]);
  const artifacts = dirname(planPath);
  const output = options.prepared.replace(/\/plan\.json$/, "/ios");
  const check = () => {
    const candidate = checkCandidate(root);
    assert.equal(
      inventoryDigest(candidate.inventory),
      plan.sourceDigest,
      "Release source changed after preflight",
    );
    assert.deepEqual(
      fileHashes(root, plan.build, plan.followUp),
      plan.guardHashes,
      "Release guard or accepted baseline changed after preflight",
    );
    const target = releaseTarget(root, candidate, plan.build ?? 9, plan.followUp);
    assert.equal(target.runtime, plan.runtime);
    assert.equal(target.projectId, plan.projectId);
    assert.equal(target.buildId, plan.buildId);
    return target;
  };
  const target = check();
  if (target.build === 15 && !plan.dryRun) assertPreviewAcceptance(target);
  const { build } = JSON.parse(readFileSync(join(root, "eas.json"), "utf8"));
  // Release contract tests use their standard environment. The iOS export uses the Store profile.
  const bundleEnvironment =
    target.build === 14 || target.build === 15
      ? { ...process.env, ...build.production.env, ...build.production.ios.env }
      : process.env;
  const npx = npxScript();
  const steps = {
    source: async () => {
      check();
    },
    live: async () => {
      if (target.build === 9) {
        assertServedBaseline(target, await fetchServedManifest(target));
        return;
      }
      const build = JSON.parse(
        runNode(
          root,
          [npx, "--yes", "eas-cli@latest", "build:view", target.buildId, "--json"],
          join(artifacts, "build.log"),
        ),
      );
      if (plan.followUp) await checkFollowUp(root, artifacts, target, build);
      else await verifyFirstRelease(target, build);
    },
    environment: async () => {
      if (
        process.env.APP_VARIANT !== "production" ||
        !process.env.EXPO_PUBLIC_SHARING_SUPABASE_URL ||
        !process.env.EXPO_PUBLIC_SHARING_SUPABASE_PUBLISHABLE_KEY
      )
        throw new Error("The EAS production environment was not loaded");
      const config = createRequire(import.meta.url)("expo/config").getConfig(root).exp;
      if (
        config.extra?.appVariant !== "production" ||
        config.ios?.bundleIdentifier !== "com.lunashift.app" ||
        config.extra?.eas?.projectId !== target.projectId
      )
        throw new Error("Unexpected production app configuration");
      if (target.build === 14 || target.build === 15) checkedExport(root, target);
    },
    contracts: async () => {
      runNode(
        root,
        ["scripts/verify-testflight-baseline.mjs", "--contracts"],
        join(artifacts, "contracts.log"),
      );
    },
    fingerprint: async () =>
      JSON.parse(
        runNode(
          root,
          ["node_modules/expo-updates/bin/cli.js", "fingerprint:generate", "--platform", "ios"],
          join(artifacts, "fingerprint.log"),
          bundleEnvironment,
        ),
      ).hash,
    exportBundle: async () => {
      if (target.build === 14 || target.build === 15) return checkedExport(root, target);
      runNode(
        root,
        [
          "node_modules/expo/bin/cli",
          "export",
          "--platform",
          "ios",
          "--output-dir",
          output,
          "--max-workers",
          "2",
        ],
        join(artifacts, "export.log"),
        bundleEnvironment,
      );
      return exportSnapshot(root, output);
    },
    exportUnchanged: async (exported) => {
      if (plan.followUp) checkedExport(root, target);
      assertExportUnchanged(exported);
    },
    publish: async (exported) => {
      const result = JSON.parse(
        runNode(
          root,
          [
            npx,
            "--yes",
            "eas-cli@latest",
            "update",
            "--channel",
            "production",
            "--platform",
            "ios",
            "--environment",
            "production",
            "--input-dir",
            exported.output,
            "--skip-bundler",
            "--message",
            plan.message,
            "--json",
            "--non-interactive",
          ],
          join(artifacts, "publish.log"),
          bundleEnvironment,
        ),
      );
      if (
        !Array.isArray(result) ||
        result.length !== 1 ||
        result[0].platform !== "ios" ||
        !UUID.test(result[0].id ?? "") ||
        !UUID.test(result[0].group ?? "") ||
        (result[0].runtimeVersion ?? result[0].runtime?.version) !== target.runtime
      )
        throw new Error(
          "Unexpected published update metadata; inspect the publication before retrying",
        );
      return { id: result[0].id, group: result[0].group };
    },
    verifyDelivery: async (update, exported) => {
      const delivery = await verifyPublished(target, update, exported);
      if (target.build === 15)
        checkGroup(
          root,
          artifacts,
          "production",
          { updateId: update.id, group: update.group },
          target.runtime,
        );
      return delivery;
    },
  };
  const result = await executeRelease(plan, steps);
  writeFileSync(join(artifacts, "result.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
}
export function verifyBuild15Local(root, candidate, followUp) {
  const { accepted } = readBuild15(root, candidate.baseline.projectId);
  if (followUp) checkedExport(root, releaseTarget(root, candidate, 15, true));
  return {
    build: 15,
    runtime: accepted.runtime,
    baselineUpdateId: accepted.updateId,
    acceptedSourceDigest: accepted.sourceDigest,
    matchesAcceptedSource: accepted.sourceDigest === candidate.report.sourceDigest,
    candidateVerified: followUp,
  };
}

// This checks the accepted production update independently of unpublished work.
export async function verifyBuild15Live(root, followUp = false) {
  const candidate = checkCandidate(root);
  const { first, accepted } = readBuild15(root, candidate.baseline.projectId);
  const target = followUp ? releaseTarget(root, candidate, 15, true) : accepted;
  return verifyBuild15Delivery(root, first, target, followUp);
}

export async function verifyBuild15Delivery(root, first, target, followUp = false) {
  const artifacts = join(root, "artifacts/testflight-release", randomUUID());
  mkdirSync(artifacts, { recursive: true });
  const build = JSON.parse(
    runNode(
      root,
      [npxScript(), "--yes", "eas-cli@latest", "build:view", target.buildId, "--json"],
      join(artifacts, "build.log"),
    ),
  );
  if (followUp) {
    await checkFollowUp(root, artifacts, target, build);
  } else {
    verifySignedBuild(first, build);
    checkGroup(root, artifacts, "production", target, target.runtime);
    await verifyPublished(target, { id: target.updateId, group: target.group }, target, {
      attempts: 1,
    });
  }
  return target.runtime;
}

export async function main(args) {
  const root = resolve(import.meta.dirname, "..");
  const options = parseOptions(args);
  if (options.prepared) return preparedRelease(root, options);
  const candidate = checkCandidate(root);
  if (options.followUp && !existsSync(join(root, CANDIDATE_15)))
    throw new Error("Missing Build 15 candidate. Run scripts/prepare-testflight-15.mjs first.");
  const guardHashes = fileHashes(root, options.build, options.followUp);
  const target = releaseTarget(root, candidate, options.build, options.followUp);
  if (target.build === 15 && options.publish) assertPreviewAcceptance(target);
  if (options.followUp) checkedExport(root, target);
  const relative = "artifacts/testflight-release/" + randomUUID() + "/plan.json";
  const planPath = confinedPath(root, relative);
  mkdirSync(dirname(planPath), { recursive: true });
  const plan = {
    schemaVersion: 1,
    dryRun: options.dryRun,
    message: options.message,
    build: target.build,
    runtime: target.runtime,
    sourceDigest: candidate.report.sourceDigest,
    sourceInventory: candidate.inventory,
    projectId: target.projectId,
    buildId: target.buildId,
    createdAt: new Date().toISOString(),
    followUp: options.followUp,
    guardHashes,
  };
  const raw = JSON.stringify(plan, null, 2) + "\n";
  writeFileSync(planPath, raw);
  const command =
    "node scripts/publish-testflight-ota.mjs --prepared " + relative + " --plan-sha " + sha256(raw);
  const output = runNode(
    root,
    [
      npxScript(),
      "--yes",
      "eas-cli@latest",
      "env:exec",
      "production",
      "--non-interactive",
      command,
    ],
    join(dirname(planPath), "environment.log"),
    { ...process.env, APP_VARIANT: "production" },
  );
  console.log(output.trim());
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
