import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acceptedBaselineFromReceipt,
  acceptedBuild15FromReceipt,
} from "./accept-testflight-baseline.mjs";
import { assetDigest } from "./testflight-build15.mjs";
import { inventoryDigest } from "./testflight-baseline.mjs";
const id = "00000000-0000-4000-8000-000000000001",
  hash = "a".repeat(64);
function fixture() {
  const files = [{ path: "src/widget.ts", sha256: hash }],
    digest = inventoryDigest(files);
  return {
    plan: { sourceInventory: files, sourceDigest: digest, createdAt: "2026-11-04T10:00:00Z" },
    result: {
      published: true,
      dryRun: false,
      channel: "production",
      platform: "ios",
      build: 9,
      projectId: id,
      buildId: id,
      runtime: "b".repeat(40),
      sourceDigest: digest,
      update: { id, group: id },
      delivery: {
        httpStatus: 200,
        updateId: id,
        group: id,
        bundleSha256: hash,
        assetsVerified: 1,
        verified: [
          { kind: "asset", key: "asset", sha256: hash },
          { kind: "bundle", key: "bundle", sha256: hash },
        ],
      },
    },
    evidence: {
      status: "accepted",
      build: 9,
      updateId: id,
      sourceDigest: digest,
      date: "2026-11-04",
      quote: "Alle vier Flows auf iPhone getestet",
      flows: { calendar: "passed", widgets: "passed", netPay: "passed", invitation: "passed" },
    },
  };
}
test("records the frozen published source and verified assets after full device acceptance", () => {
  const { plan, result, evidence } = fixture(),
    baseline = acceptedBaselineFromReceipt(plan, result, evidence);
  assert.deepEqual(baseline.files, plan.sourceInventory);
  assert.equal(baseline.updateId, id);
  assert.equal(baseline.assets.length, 1);
});
for (const name of ["calendar", "widgets", "netPay", "invitation"]) {
  test("partial device acceptance cannot replace the complete baseline: " + name, () => {
    const { plan, result, evidence } = fixture();
    evidence.flows[name] = "pending";
    assert.throws(() => acceptedBaselineFromReceipt(plan, result, evidence));
  });
}
test("rejects another update, another source, an unverified delivery or evidence predating the release", () => {
  for (const mutate of [
    (f) => (f.evidence.updateId = id.replace(/1$/, "2")),
    (f) => (f.plan.sourceInventory[0].sha256 = "c".repeat(64)),
    (f) => (f.result.delivery.httpStatus = 500),
    (f) => f.result.delivery.verified.pop(),
    (f) => (f.result.published = false),
    (f) => (f.result.dryRun = true),
    (f) => (f.evidence.date = "2026-11-03"),
    (f) => (f.evidence.quote = ""),
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => acceptedBaselineFromReceipt(f.plan, f.result, f.evidence));
  }
});
test("Build 15 acceptance requires the exact published successor and all four flows", () => {
  const { plan, result, evidence } = fixture();
  const target = {
    build: 15,
    buildId: id,
    projectId: id,
    runtime: result.runtime,
    sourceDigest: plan.sourceDigest,
    productionBundleSha256: hash,
    productionAssetsSha256: assetDigest([result.delivery.verified[0]]),
    assetCount: 1,
    predecessor: { updateId: id.replace(/1$/, "2"), group: id.replace(/1$/, "3") },
  };
  Object.assign(plan, {
    build: 15,
    followUp: true,
    dryRun: false,
    buildId: id,
    projectId: id,
    runtime: target.runtime,
  });
  result.build = 15;
  evidence.build = 15;
  const accepted = acceptedBuild15FromReceipt(plan, result, evidence, target);
  assert.equal(accepted.build, 15);
  assert.equal(accepted.assetsSha256, target.productionAssetsSha256);
  assert.equal(accepted.deviceAcceptance.updateId, id);
  assert.throws(() => acceptedBaselineFromReceipt(plan, result, evidence));
  for (const change of [
    (f) => (f.evidence.flows.netPay = "pending"),
    (f) => (f.evidence.build = 9),
    (f) => (f.plan.dryRun = true),
    (f) => (f.plan.followUp = false),
    (f) => (f.result.delivery.verified[0].sha256 = "b".repeat(64)),
    (f) => (f.plan.runtime = "other"),
    (f) => (f.target.productionBundleSha256 = "b".repeat(64)),
    (f) => (f.target.predecessor.updateId = id),
    (f) => (f.target.predecessor.group = id),
    (f) => (f.evidence.updateId = "other"),
    (f) => (f.plan.sourceInventory[0].sha256 = hash.replace("a", "b")),
  ]) {
    const f = structuredClone({ plan, result, evidence, target });
    change(f);
    assert.throws(() => acceptedBuild15FromReceipt(f.plan, f.result, f.evidence, f.target));
  }
});
