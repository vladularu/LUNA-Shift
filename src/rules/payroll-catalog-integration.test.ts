import { describe, expect, it } from "vitest";

import { storedRuleCatalogRuntime } from "@/application/rule-catalog-runtime";
import { migrateDatabase } from "@/infrastructure/database/migrations";
import {
  activateRuleCatalog,
  loadActiveRuleCatalog,
} from "@/infrastructure/database/rule-catalog-repository";
import { TariffAnnualTestDatabase } from "@/infrastructure/database/tariff-annual-test-database";
import { offlinePreviewPayrollCatalog, payrollLegalCarrier } from "./payroll-catalog-test-fixtures";
import { RULE_CATALOG_SUPPORTED_ENGINE_CONTRACT_VERSIONS } from "./rule-catalog-engine-support";
import { requireResolvedPackage, serializeRuleResolverForCache } from "./rule-resolver";

describe("offline signed PREVIEW payroll catalog", () => {
  it("loads the bound policy from storage and changes cache identity after a same-revision update", async () => {
    const preview = offlinePreviewPayrollCatalog();
    const carrier = payrollLegalCarrier();
    const initial = await preview.publish(carrier);
    const adapter = new TariffAnnualTestDatabase();
    const { db } = adapter;

    try {
      await migrateDatabase(db);
      await expect(activateRuleCatalog(db, await preview.verify(initial))).resolves.toMatchObject({
        status: "ACTIVATED",
        generation: 1,
      });
      const firstStored = await loadActiveRuleCatalog(db);
      expect(firstStored).not.toBeNull();
      const first = storedRuleCatalogRuntime(firstStored!);
      const policy = first.resolver.payrollPolicy!;
      expect(first.diagnosis).toMatchObject({ source: "STORED", selectedGeneration: 1 });
      expect(policy).toEqual(carrier.rules.payrollPolicy);
      const legal = requireResolvedPackage(first.resolver.resolveLegal("2026-07-01"));
      expect(legal.engineContractVersion).toBe(20);
      expect(legal.rules.payrollPolicy).toBe(policy);
      expect(requireResolvedPackage(first.resolver.resolveTariff("2026-07-01")).status).toBe(
        "PUBLISHED",
      );
      expect(requireResolvedPackage(first.resolver.resolveHoliday("2026-07-01")).status).toBe(
        "PUBLISHED",
      );
      const firstCacheKey = serializeRuleResolverForCache(first.resolver);
      expect(firstCacheKey).not.toBeNull();

      const updatedCarrier = payrollLegalCarrier("2026-01-payroll-test-r2");
      const originalLimit = policy.annualNet[1].socialInsurance.healthMonthlyLimitCents;
      updatedCarrier.rules.payrollPolicy.annualNet[1].socialInsurance.healthMonthlyLimitCents =
        originalLimit + 100;
      const updated = await preview.publish(updatedCarrier, initial);
      await expect(activateRuleCatalog(db, await preview.verify(updated))).resolves.toMatchObject({
        status: "ACTIVATED",
        generation: 2,
        previousGeneration: 1,
      });

      const secondStored = await loadActiveRuleCatalog(db);
      expect(secondStored).not.toBeNull();
      const second = storedRuleCatalogRuntime(secondStored!);
      expect(second.diagnosis).toMatchObject({ source: "STORED", selectedGeneration: 2 });
      expect(second.resolver.payrollPolicy!.revision).toBe(policy.revision);
      expect(
        second.resolver.payrollPolicy!.annualNet[1].socialInsurance.healthMonthlyLimitCents,
      ).toBe(originalLimit + 100);
      expect(policy.annualNet[1].socialInsurance.healthMonthlyLimitCents).toBe(originalLimit);
      expect(serializeRuleResolverForCache(first.resolver)).toBe(firstCacheKey);
      const secondCacheKey = serializeRuleResolverForCache(second.resolver);
      expect(secondCacheKey).not.toBeNull();
      expect(secondCacheKey).not.toBe(firstCacheKey);

      const reloaded = storedRuleCatalogRuntime((await loadActiveRuleCatalog(db))!);
      expect(serializeRuleResolverForCache(reloaded.resolver)).toBe(secondCacheKey);
    } finally {
      adapter.database.close();
    }
  });

  it("rejects an otherwise valid catalog on an engine without contract 20 support", async () => {
    const preview = offlinePreviewPayrollCatalog();
    const publication = await preview.publish(payrollLegalCarrier());
    const oldEngine = new Set(RULE_CATALOG_SUPPORTED_ENGINE_CONTRACT_VERSIONS);

    await expect(preview.verify(publication, oldEngine)).rejects.toMatchObject({
      code: "UNSUPPORTED_ENGINE_CONTRACT",
    });
  });

  it("rejects an altered payroll artifact even when the signed manifest and package length match", async () => {
    const preview = offlinePreviewPayrollCatalog();
    const carrier = payrollLegalCarrier();
    const publication = await preview.publish(carrier);
    const packageIndex = publication.manifest.packages.findIndex(
      ({ engineContractVersion }) => engineContractVersion === 20,
    );
    const packageJson = [...publication.packageJson];
    const original = packageJson[packageIndex];
    packageJson[packageIndex] = original.replace(
      carrier.rules.payrollPolicy.revision,
      "test-payroll-v2",
    );
    expect(packageJson[packageIndex]).not.toBe(original);
    expect(packageJson[packageIndex]).toHaveLength(original.length);

    await expect(
      preview.verify({ manifestJson: publication.manifestJson, packageJson }),
    ).rejects.toMatchObject({
      code: "PACKAGE_HASH_MISMATCH",
    });
  });

  it("rejects a payroll update that drops the historical net year before creating artifacts", async () => {
    const preview = offlinePreviewPayrollCatalog();
    const initial = await preview.publish(payrollLegalCarrier());
    const carrier = payrollLegalCarrier("2026-01-payroll-test-r2");
    const omittedYear = carrier.rules.payrollPolicy.annualNet.shift();
    expect(omittedYear?.basis.payrollYear).toBe(2026);

    await expect(preview.publish(carrier, initial)).rejects.toMatchObject({
      code: "INVALID_SOURCE_PACKAGE",
      issues: expect.arrayContaining([
        expect.objectContaining({ path: "/rules/payrollPolicy/annualNet" }),
      ]),
    });
  });
});
