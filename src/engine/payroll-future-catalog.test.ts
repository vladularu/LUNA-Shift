import { describe, expect, it } from "vitest";

import type { RuleTariffPackage } from "@/rules/contracts.generated";
import {
  BUNDLED_RULE_CATALOG,
  bundledRuleResolver,
  createRuleResolver,
  requireResolvedPackage,
} from "@/rules/rule-resolver";

import { forecastProfile, forecastShift } from "./net-pay-tvoed-forecast-test-fixtures";
import { payrollTariffContinuation } from "./payroll-tariff-continuation";
import { calculateMonthlyPayEstimate } from "./simple-pay";

// All dates and amounts below are synthetic test data.
const base = requireResolvedPackage(bundledRuleResolver.resolveTariff("2027-03-31"));
const profile = {
  ...forecastProfile,
  tariff: { ...forecastProfile.tariff!, payGroup: "P7" as const, payLevel: 2 as const },
};

function synthetic(from: string, to: string, cents: number): RuleTariffPackage {
  const pkg = structuredClone(base);
  pkg.validFrom = from;
  pkg.validTo = to;
  pkg.versionId = `synthetic-${from}-${cents}`;
  for (const table of pkg.rules.payTables)
    for (const row of table.entries) row.monthlyCents = cents;
  for (const rule of pkg.rules.allowanceRules) {
    rule.validFrom = from;
    rule.validTo = to;
  }
  return pkg;
}

function catalog(...packages: RuleTariffPackage[]) {
  return createRuleResolver({ ...BUNDLED_RULE_CATALOG, tariff: packages });
}

function estimate(month: string, resolver: ReturnType<typeof catalog>, dates: string[] = []) {
  return calculateMonthlyPayEstimate(
    month,
    dates.map((date, index) => forecastShift({ id: String(index), date })),
    profile,
    null,
    undefined,
    undefined,
    resolver,
  );
}

describe("synthetic future TVöD P catalogs", () => {
  const prior = synthetic("2027-01-01", "2027-12-31", 300000);
  const next = synthetic("2028-01-01", "2028-12-31", 320000);

  it("uses the dated 2028 table ahead of continuation", () => {
    const source = catalog(prior, next);
    const continuation = payrollTariffContinuation(source, "2028-01");
    expect(
      requireResolvedPackage(continuation.resolver.resolveTariff("2028-01-01")).versionId,
    ).toBe(next.versionId);
    expect(estimate("2028-01", source)).toMatchObject({
      available: true,
      personalBaseAmount: 3200,
    });
    expect(estimate("2028-01", source).provisionalTariffMonths).toBeUndefined();
    expect(estimate("2029-01", source)).toMatchObject({
      personalBaseAmount: 3200,
      provisionalTariffMonths: ["2028-12"],
    });
  });

  it("uses both dated changes within 2029", () => {
    const source = catalog(
      prior,
      next,
      synthetic("2029-01-01", "2029-05-15", 330000),
      synthetic("2029-05-16", "2029-08-31", 340000),
      synthetic("2029-09-01", "2029-12-31", 350000),
    );
    expect(estimate("2029-04", source).personalBaseAmount).toBe(3300);
    expect(estimate("2029-05", source, ["2029-05-04", "2029-05-20"])).toMatchObject({
      available: true,
      personalBaseAmount: 3351.61,
    });
    expect(estimate("2029-06", source).personalBaseAmount).toBe(3400);
    expect(estimate("2029-09", source).personalBaseAmount).toBe(3500);
    expect(estimate("2030-01", source)).toMatchObject({
      personalBaseAmount: 3500,
      provisionalTariffMonths: ["2029-12"],
    });
  });

  it("does not resolve ambiguous or unknown 2030 rules by continuation", () => {
    const source = catalog(
      prior,
      next,
      synthetic("2030-01-01", "2030-12-31", 360000),
      synthetic("2030-01-01", "2030-12-31", 370000),
    );
    const { resolver } = payrollTariffContinuation(source, "2030-01");
    expect(resolver.resolveTariff("2030-01-04")).toMatchObject({
      ok: false,
      error: { code: "RULE_PACKAGE_AMBIGUOUS" },
    });
    expect(resolver.resolveTariff("2030-01-04", "unknown-test-track")).toMatchObject({
      ok: false,
      error: { code: "RULE_PACKAGE_NOT_FOUND" },
    });
  });

  it("recalculates the same historical shifts after a retroactive correction", () => {
    const shifts = ["2028-06-04", "2028-06-11"];
    const corrected = synthetic("2028-01-01", "2028-12-31", 325000);
    const before = estimate("2028-06", catalog(prior, next), shifts);
    const after = estimate("2028-06", catalog(prior, corrected), shifts);
    expect(before.personalBaseAmount).toBe(3200);
    expect(after.personalBaseAmount).toBe(3250);
    expect(after.shiftBreakdowns.map((item) => item.date)).toEqual(
      before.shiftBreakdowns.map((item) => item.date),
    );
    expect(after.estimatedGrossAmount!).toBeGreaterThan(before.estimatedGrossAmount!);
  });
});
