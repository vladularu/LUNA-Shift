import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const NODE_FORGE_ADVISORY_URL = "https://github.com/advisories/GHSA-86w9-cpqp-85rv";
export const NODE_FORGE_VERSION = "1.4.4";
export const NODE_FORGE_SOURCE_SHA256 = Object.freeze({
  "rsa.js": "7de298acd2ecc2124763430c9d139a2c4cdf9958b1402962f7455703e992cb63",
  "pem.js": "e8924037685f22dfb10ea9d1b780a7ae4f4eb3e6c601cef4079e7747bb4c8922",
  "pkcs12.js": "4e471bf3e717d940a07b34d5716d988cfa01b143c38c3fc1f8b597cb83d29742",
  "pbe.js": "674750301f7c7d44b7b52c80bde90399aef8ff6021e6d6ccd1553ce3f5768c81",
  "tls.js": "3250a1cc7d0017e7d3328d14c6f92945fcdc54480709c55ab418e64f90803e09",
  "x509.js": "eb2088df40138b7e72f844d97ebeb1db21fd374b6dd9ec160c63071d19e2de48",
  "oids.js": "13e31fe08ccb431fefe44f9d2285891b846e65b17b24329bf14eed04de584015",
  "asn1.js": "77cc3ca2b4c1009e93cf26594232598f253bd3e046f16eb32386c8bf644857b6",
  "jsbn.js": "fe52ad3e8a65884c78d1a115ca2fa869e98c353ee2a3c0df76a7cf4f0df87594",
  "http.js": "9d5ab17ac2735014373cb5dcec93a9ffc36f236843d4aff64969cff326de2b14",
  "ed25519.js": "1b2e4cf0cd4f89647f667dc2ab77912ea2e434e57f87cdd094420afbad5b0175",
  "cipherModes.js": "904c168aecdfdf07afce4e38bdc9e0a8f3a799274b8c36d0adae3439a83324a8",
});
export const NODE_FORGE_PATCHED_SHA256 = NODE_FORGE_SOURCE_SHA256["rsa.js"];
const archiveIntegrity =
  "sha512-T6VRRpF3+czIGcXW/LOeoD7Ej28d8CF1UMEAbJyJRUtYMvyXAgxUPW2kbUibumvV9LiUQAznJOFyeYclzSJMMg==";
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const proofs = new WeakSet();

function hash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function installedTarget(root) {
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  const copies = Object.entries(lock.packages ?? {}).filter(([name]) =>
    name.endsWith("/node-forge"),
  );
  if (
    copies.length !== 1 ||
    copies[0][0] !== "node_modules/node-forge" ||
    copies[0][1].version !== NODE_FORGE_VERSION ||
    copies[0][1].integrity !== archiveIntegrity
  )
    throw new Error("NODE_FORGE_LOCK_IDENTITY");
  const packagePath = join(root, "node_modules/node-forge/package.json");
  const metadata = JSON.parse(readFileSync(packagePath, "utf8"));
  if (metadata.version !== NODE_FORGE_VERSION || metadata.name !== "node-forge")
    throw new Error("NODE_FORGE_INSTALLED_VERSION");
  const file = join(root, "node_modules/node-forge/lib/rsa.js");
  const actual = realpathSync(file);
  const location = relative(realpathSync(root), actual).replaceAll("\\", "/");
  if (location !== "node_modules/node-forge/lib/rsa.js")
    throw new Error("NODE_FORGE_TARGET_OUTSIDE_CHECKOUT");
  for (const [parent, entry] of Object.entries(lock.packages)) {
    if (!entry.dependencies?.["node-forge"]) continue;
    const parentFile = join(root, parent, "package.json");
    if (!existsSync(parentFile)) throw new Error("NODE_FORGE_PARENT_MISSING");
    const parentRequire = createRequire(parentFile);
    if (realpathSync(parentRequire.resolve("node-forge/lib/rsa.js")) !== actual)
      throw new Error("NODE_FORGE_PARENT_RESOLUTION");
  }
  return file;
}

/** Verify the exact upstream release; never rewrite installed cryptographic code. */
export function applyNodeForgeHardening(root = repoRoot) {
  return verifyNodeForgeHardening(root);
}

/** Proof is opaque and cannot be supplied via environment, JSON or a caller-created object. */
export function verifyNodeForgeHardening(root = repoRoot) {
  const file = installedTarget(root);
  for (const [name, expected] of Object.entries(NODE_FORGE_SOURCE_SHA256)) {
    const source = join(dirname(file), name);
    const location = relative(realpathSync(root), realpathSync(source)).replaceAll("\\", "/");
    if (location !== `node_modules/node-forge/lib/${name}`)
      throw new Error("NODE_FORGE_TARGET_OUTSIDE_CHECKOUT");
    if (hash(readFileSync(source)) !== expected) throw new Error("NODE_FORGE_HARDENING_MISSING");
  }
  const proof = Object.freeze({ nodes: Object.freeze(["node_modules/node-forge"]) });
  proofs.add(proof);
  return proof;
}

export function isVerifiedNodeForgeHardening(proof) {
  return typeof proof === "object" && proof !== null && proofs.has(proof);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const command = process.argv[2];
    if (command === "apply") applyNodeForgeHardening();
    else if (command === "verify") verifyNodeForgeHardening();
    else throw new Error("NODE_FORGE_COMMAND");
    console.log(
      `node-forge ${NODE_FORGE_VERSION}: verified upstream security fixes (${NODE_FORGE_PATCHED_SHA256}).`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
