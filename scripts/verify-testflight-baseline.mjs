import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  assertServedBaseline,
  checkCandidate,
  fetchServedManifest,
} from "./testflight-baseline.mjs";

export function runContractChecks(root) {
  const commands = [
    ["--import", "tsx", "--test", "scripts/testflight-release-contract.test.mjs"],
    ["node_modules/vitest/vitest.mjs", "run", "src/engine/net-pay-payment-forecast.test.ts"],
    [
      "node_modules/jest/bin/jest.js",
      "--runInBand",
      "--runTestsByPath",
      "src/infrastructure/sharing/invitation-delivery.component.test.tsx",
      "src/features/salary/net-pay-automatic-screen.component.test.tsx",
    ],
    ["scripts/verify-calendar-widget-runtime.mjs"],
  ];
  for (const args of commands) {
    const result = spawnSync(process.execPath, args, {
      cwd: root,
      env: process.env,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    if (result.error || result.status !== 0)
      throw new Error(
        "Mandatory release contract failed: " +
          args[0] +
          "\n" +
          (result.stdout ?? "") +
          (result.stderr ?? ""),
      );
    process.stdout.write((result.stdout ?? "") + (result.stderr ?? ""));
  }
}

export async function verifyTestFlight(
  root,
  { live = false, contracts = false, fetchImplementation, build15 = false, followUp = false } = {},
) {
  const candidate = checkCandidate(root);
  const { baseline, inventory, report } = candidate;
  let reference = { runtime: baseline.runtime };
  if (build15) {
    const { verifyBuild15Local, verifyBuild15Live } = await import("./publish-testflight-ota.mjs");
    reference = verifyBuild15Local(root, candidate, followUp);
    if (live) await verifyBuild15Live(root, followUp);
  } else if (live) {
    assertServedBaseline(baseline, await fetchServedManifest(baseline, fetchImplementation));
  }
  if (contracts) runContractChecks(root);
  return { ...report, ...reference, liveBaselineVerified: live, inventory };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const live = args.includes("--live");
    const followUp = args.includes("--follow-up");
    const build15 = args.includes("--build");
    const flags = args.filter((arg) => !["--live", "--contracts", "--follow-up"].includes(arg));
    if (
      new Set(args).size !== args.length ||
      (build15 ? flags.join(" ") !== "--build 15" : flags.length || followUp)
    )
      throw new Error(
        "Usage: node scripts/verify-testflight-baseline.mjs [--live] [--contracts] [--build 15 [--follow-up]]",
      );
    const root = resolve(import.meta.dirname, "..");
    const result = await verifyTestFlight(root, {
      live,
      build15,
      followUp,
      contracts: args.includes("--contracts"),
    });
    const { inventory, ...summary } = result;
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
