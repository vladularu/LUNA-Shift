import { describe, expect, it } from "vitest";
import legal from "../../rules/packages/reviewed/de-arbzg-care/2026-01-youth-r2.json";
import annualNet from "../../modules/luna-engine/rust/src/net/annual_rules.json";
import annualSalary from "../../modules/luna-engine/rust/src/report/financial/annual_salary_rules.json";
import duty from "../../modules/luna-engine/rust/src/pay/duty_policy.json";
import review from "../../modules/luna-engine/rust/src/compliance/tariff/review.json";
import standby from "../engine/standby-tables.json";
import { LEGACY_RULE_PACKAGE_IDS } from "./bundled-rules";
import type { RuleLegalPackage } from "./contracts.generated";
import {
  BUNDLED_RULE_CATALOG,
  createRuleResolver,
  RuleCatalogCompatibilityError,
  serializeRuleResolverForCache,
} from "./rule-resolver";

const ids = { ...LEGACY_RULE_PACKAGE_IDS, legal: legal.packageId };
function carrier(): RuleLegalPackage {
  return JSON.parse(
    JSON.stringify({
      ...legal,
      engineContractVersion: 20,
      rules: {
        ...legal.rules,
        payrollPolicy: {
          version: 1,
          revision: "test-1",
          annualNet,
          annualSalary,
          duty,
          review,
          standby,
        },
      },
    }),
  );
}
const make = (...items: RuleLegalPackage[]) =>
  createRuleResolver({ ...BUNDLED_RULE_CATALOG, legal: items }, ids);
describe("one complete payroll policy per resolver", () => {
  it("keeps historical resolvers unchanged", () => {
    expect(createRuleResolver().payrollPolicy).toBeUndefined();
  });
  it("pins the selected tracks even if the caller reuses the original object", () => {
    const input = { ...ids };
    const resolver = createRuleResolver({ ...BUNDLED_RULE_CATALOG, legal: [carrier()] }, input);
    const key = serializeRuleResolverForCache(resolver);
    input.legal = "foreign";
    expect(resolver.resolveLegal("2026-06-01").ok).toBe(true);
    expect(serializeRuleResolverForCache(resolver)).toBe(key);
  });
  it("isolates old calculations and cache keys when a carrier object is reused", () => {
    const original = carrier();
    const before = make(original);
    const oldLimit = annualNet[1].socialInsurance.healthMonthlyLimitCents;
    const input = original.rules.payrollPolicy!;
    input.annualNet[1].socialInsurance.healthMonthlyLimitCents += 100;
    const after = make(original);
    expect(before.payrollPolicy!.annualNet[1].socialInsurance.healthMonthlyLimitCents).toBe(
      oldLimit,
    );
    expect(after.payrollPolicy!.annualNet[1].socialInsurance.healthMonthlyLimitCents).toBe(
      oldLimit + 100,
    );
    expect(Object.isFrozen(before.payrollPolicy!.annualNet[1].socialInsurance)).toBe(true);
    expect(serializeRuleResolverForCache(before)).toEqual(
      serializeRuleResolverForCache(make(carrier())),
    );
    expect(serializeRuleResolverForCache(before)).not.toEqual(serializeRuleResolverForCache(after));
  });
  it("rejects foreign, incomplete, duplicate and unversioned snapshots", () => {
    const a = carrier();
    const wrongKind = {
      ...BUNDLED_RULE_CATALOG.holiday[0],
      rules: { ...BUNDLED_RULE_CATALOG.holiday[0].rules, payrollPolicy: a.rules.payrollPolicy },
    };
    expect(() => createRuleResolver({ ...BUNDLED_RULE_CATALOG, holiday: [wrongKind] })).toThrow(
      RuleCatalogCompatibilityError,
    );
    expect(() =>
      createRuleResolver(BUNDLED_RULE_CATALOG, LEGACY_RULE_PACKAGE_IDS, {
        catalog: { ...BUNDLED_RULE_CATALOG, legal: [a] },
        packageIds: ids,
        compatiblePackageIds: LEGACY_RULE_PACKAGE_IDS,
        validBefore: { tariff: "2027-01-01", legal: "2027-01-01", holiday: "2027-01-01" },
      }),
    ).toThrow(RuleCatalogCompatibilityError);
    expect(() => make(a, carrier())).toThrow(RuleCatalogCompatibilityError);
    expect(() => make({ ...a, packageId: "foreign" })).toThrow(RuleCatalogCompatibilityError);
    expect(() => make({ ...a, engineContractVersion: 10 })).toThrow(RuleCatalogCompatibilityError);
    delete a.rules.payrollPolicy;
    expect(() => make(a)).toThrow(RuleCatalogCompatibilityError);
  });
});
