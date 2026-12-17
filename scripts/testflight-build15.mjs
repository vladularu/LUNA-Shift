import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { safePath, sha256 } from "./testflight-baseline.mjs";

export const FIRST_15 = "releases/testflight/build-15.first-ota.json";
export const ACCEPTED_15 = "releases/testflight/build-15.accepted.json";
export const CANDIDATE_15 = "releases/testflight/build-15.candidate.json";
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;

export function assetDigest(assets) {
  return sha256(JSON.stringify(assets.map(({ key, sha256 }) => key + ":" + sha256).sort()));
}

export function assertPreviewAcceptance(target) {
  const { preview } = target;
  assert.equal(preview.deviceAcceptance?.status, "accepted", "Preview device acceptance pending");
  assert.equal(preview.deviceAcceptance.updateId, preview.updateId, "Wrong accepted Preview");
}

function checkEvidence(update) {
  assert.match(update.updateId, UUID);
  assert.match(update.group, UUID);
  assert.match(update.sourceDigest, HASH);
  assert.match(update.bundleSha256, HASH);
  assert.match(update.assetsSha256, HASH);
  assert.match(update.deviceAcceptance.confirmedOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(update.deviceAcceptance.confirmation?.trim(), "Missing iPhone confirmation");
}

export function readBuild15(root, projectId) {
  const first = JSON.parse(readFileSync(join(root, FIRST_15), "utf8"));
  // Permanent anchor for the signed binary, embedded bundle, first export and Preview 67.
  assert.equal(
    sha256(JSON.stringify(first)),
    "d71f242f1d214c015e870d43aa568dfed7b2ec4da45207dddb98725b75866463",
    "Build 15 origin changed",
  );
  assert.equal(first.projectId, projectId);
  const accepted = JSON.parse(readFileSync(join(root, ACCEPTED_15), "utf8"));
  validateBuild15Acceptance(first, accepted);
  return { first, accepted };
}

export function validateBuild15Acceptance(first, accepted) {
  for (const key of ["build", "buildId", "runtime", "projectId"])
    assert.equal(accepted[key], first[key], "Wrong accepted " + key);
  assert.equal(
    accepted.deviceAcceptance?.status,
    "accepted",
    "TestFlight device acceptance pending",
  );
  assert.equal(
    accepted.deviceAcceptance.updateId,
    accepted.updateId,
    "Wrong accepted TestFlight update",
  );
  checkEvidence(accepted);
  assert.ok(accepted.assetCount > 0);
  assert.equal(accepted.assets.length, accepted.assetCount);
  assert.equal(new Set(accepted.assets.map((a) => a.key)).size, accepted.assetCount);
  for (const asset of accepted.assets) {
    assert.match(asset.key, /^[a-zA-Z0-9._-]+$/);
    assert.match(asset.sha256, HASH);
  }
  assert.equal(
    assetDigest(accepted.assets),
    accepted.assetsSha256,
    "Accepted asset inventory changed",
  );
}

// The candidate carries no authority to replace the native identity or the live predecessor.
export function build15Target({ first, accepted }, candidate, sourceDigest) {
  assert.equal(
    candidate.predecessorSha256,
    sha256(JSON.stringify(accepted)),
    "Production reference changed",
  );
  assert.equal(candidate.sourceDigest, sourceDigest, "Candidate source changed");
  const {
    preview,
    productionExport,
    productionMetadataSha256,
    productionBundleSha256,
    productionAssetsSha256,
    assetCount,
  } = candidate;
  assertPreviewAcceptance(candidate);
  checkEvidence(preview);
  assert.equal(preview.build, first.preview.build);
  assert.equal(preview.runtime, first.preview.runtime);
  assert.equal(preview.sourceDigest, sourceDigest, "Different Preview source");
  assert.equal(preview.assetsSha256, productionAssetsSha256, "Preview assets changed");
  assert.ok(Number.isSafeInteger(assetCount) && assetCount > 0);
  assert.match(productionMetadataSha256, HASH);
  assert.match(productionBundleSha256, HASH);
  assert.ok(
    safePath(productionExport) && /^dist\/[a-zA-Z0-9._/-]+$/.test(productionExport),
    "Invalid production export directory",
  );
  return {
    ...first,
    predecessor: accepted,
    sourceDigest,
    productionExport,
    productionMetadataSha256,
    productionBundleSha256,
    productionAssetsSha256,
    assetCount,
    preview,
  };
}

export function prepareBuild15(references, sourceDigest, preview, exported) {
  const candidate = {
    predecessorSha256: sha256(JSON.stringify(references.accepted)),
    sourceDigest,
    productionExport: exported.output,
    productionMetadataSha256: exported.metadataSha256,
    productionBundleSha256: exported.bundleSha256,
    productionAssetsSha256: assetDigest(exported.assets),
    assetCount: exported.assets.length,
    preview,
  };
  build15Target(references, candidate, sourceDigest);
  return candidate;
}
