import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkCandidate, confinedPath } from "./testflight-baseline.mjs";
import { exportSnapshot } from "./publish-testflight-ota.mjs";
import { CANDIDATE_15, prepareBuild15, readBuild15 } from "./testflight-build15.mjs";

const root = resolve(import.meta.dirname, "..");
const [evidence, output] = process.argv.slice(2);
if (process.argv.length !== 4 || !evidence || !output?.startsWith("dist/"))
  throw new Error("Usage: node scripts/prepare-testflight-15.mjs <preview.json> dist/<ios-export>");
const { baseline, report } = checkCandidate(root);
const references = readBuild15(root, baseline.projectId);
const preview = JSON.parse(readFileSync(confinedPath(root, evidence), "utf8"));
const candidate = prepareBuild15(
  references,
  report.sourceDigest,
  preview,
  exportSnapshot(root, output),
);
writeFileSync(join(root, CANDIDATE_15), JSON.stringify(candidate, null, 2) + "\n", { flag: "wx" });
console.log("Prepared local candidate " + CANDIDATE_15);
