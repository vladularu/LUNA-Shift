import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";

import annualNet from "../../modules/luna-engine/rust/src/net/annual_rules.json";
import annualSalary from "../../modules/luna-engine/rust/src/report/financial/annual_salary_rules.json";
import duty from "../../modules/luna-engine/rust/src/pay/duty_policy.json";
import review from "../../modules/luna-engine/rust/src/compliance/tariff/review.json";
import holiday from "../../rules/examples/holiday-package.valid.json";
import legal from "../../rules/packages/reviewed/de-arbzg-care/2026-01-youth-r2.json";
import tariff from "../../rules/examples/tariff-package.valid.json";
import standby from "../engine/standby-tables.json";
import type { RuleLegalPackage, RulePackage, RulePayrollPolicy } from "./contracts.generated";
import { RULE_CATALOG_SUPPORTED_ENGINE_CONTRACT_VERSIONS } from "./rule-catalog-engine-support";
import {
  createRuleCatalogPublication,
  type RuleCatalogPublication,
  type RuleCatalogPublicationSource,
} from "./rule-catalog-publication";
import {
  verifyRuleCatalogArtifacts,
  verifyRuleManifest,
  type RuleCatalogCryptography,
  type RuleCatalogVerificationPolicy,
  type UntrustedRuleCatalogArtifacts,
} from "./rule-catalog-verification";
import { isRuleCatalogRuntimeCompatible } from "./rule-resolver";

const keyId = "preview-payroll-test";

export function payrollLegalCarrier(versionId = "2026-01-payroll-test"): RuleLegalPackage & {
  rules: { payrollPolicy: RulePayrollPolicy };
} {
  return structuredClone({
    ...legal,
    versionId,
    engineContractVersion: 20,
    rules: {
      ...legal.rules,
      payrollPolicy: {
        version: 1,
        revision: "test-payroll-v1",
        annualNet,
        annualSalary,
        duty,
        review,
        standby,
      },
    },
  }) as ReturnType<typeof payrollLegalCarrier>;
}

function reviewedSource(
  value: Pick<RulePackage, "packageId" | "versionId">,
): RuleCatalogPublicationSource {
  const reviewedCommit = "2".repeat(40);
  return {
    sourcePath: `rules/packages/reviewed/${value.packageId}/${value.versionId}.json`,
    sourceJson: JSON.stringify({
      ...value,
      status: "REVIEWED",
      review: {
        status: "REVIEWED",
        reviewedBy: "offline-payroll-test",
        reviewedAt: "2026-08-27T12:00:00Z",
        gitCommit: reviewedCommit,
      },
    }),
    reviewedCommit,
    reviewedCommitJson: JSON.stringify({
      ...value,
      status: "DRAFT",
      review: { status: "DRAFT", reviewedBy: null, reviewedAt: null, gitCommit: null },
    }),
  };
}

export function offlinePreviewPayrollCatalog() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const policy: RuleCatalogVerificationPolicy = {
    expectedChannel: "PREVIEW",
    // Only this isolated preview harness can consume the pending native contract.
    supportedEngineContractVersions: new Set([
      ...RULE_CATALOG_SUPPORTED_ENGINE_CONTRACT_VERSIONS,
      20,
    ]),
    trustedPublicKeys: new Map([
      [keyId, Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url")],
    ]),
    acceptsCatalog: isRuleCatalogRuntimeCompatible,
  };
  const cryptography: RuleCatalogCryptography = {
    sha256: async (bytes) => createHash("sha256").update(bytes).digest(),
    verifyEd25519: async (signature, message, rawPublicKey) =>
      verify(
        null,
        message,
        createPublicKey({
          key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(rawPublicKey).toString("base64url") },
          format: "jwk",
        }),
        signature,
      ),
  };

  return {
    async publish(carrier: RuleLegalPackage, previous?: RuleCatalogPublication) {
      const previousManifest =
        previous && (await verifyRuleManifest(previous.manifestJson, policy, cryptography));
      const generation = (previousManifest?.generation ?? 0) + 1;
      const sources = [tariff, carrier, holiday].map(reviewedSource);
      return createRuleCatalogPublication({
        request: {
          schemaVersion: 1,
          generation,
          channel: "PREVIEW",
          publishedAt: new Date(Date.UTC(2026, 7, 28, 12, 0, generation)).toISOString(),
          rollbackOfGeneration: null,
          packageSources: sources.map((source) => source.sourcePath),
          signing: { algorithm: "ED25519", canonicalization: "RFC8785", keyId },
        },
        sources,
        signer: {
          sha256: cryptography.sha256,
          signEd25519: async (message) => sign(null, message, privateKey),
        },
        verifiedPreviousManifest: previousManifest,
      });
    },
    verify(
      artifacts: UntrustedRuleCatalogArtifacts,
      supportedEngineContractVersions = policy.supportedEngineContractVersions,
    ) {
      return verifyRuleCatalogArtifacts(
        artifacts,
        { ...policy, supportedEngineContractVersions },
        cryptography,
      );
    },
  };
}
