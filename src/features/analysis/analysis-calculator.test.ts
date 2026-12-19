import { describe, expect, it, vi } from "vitest";
import {
  forecastProfile as profile,
  forecastShift,
} from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import {
  embeddedReviewedRuleResolver as resolver,
  EMBEDDED_REVIEWED_RULE_CATALOG,
} from "@/rules/embedded-reviewed-rules";
import { payrollLegalCarrier } from "@/rules/payroll-catalog-test-fixtures";
import { storedRuleCatalogRuntime } from "@/application/rule-catalog-runtime";
import type { ValidatedRuleCatalog } from "@/rules/validation";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import type { MonthlyRustChecksCalculator } from "./monthly-rust-checks";
import type { MonthlyRustCalculator } from "./monthly-rust-bridge";
import {
  selectMonthCalculator,
  selectChecksCalculator,
  supportsNativeYear,
  supportsNativePayrollMonth,
} from "./analysis-calculator";

const native = Object.assign(vi.fn<MonthlyRustCalculator>(), { payrollContinuationVersion: 1 });
const checks = Object.assign(vi.fn<MonthlyRustChecksCalculator>(), {
  timeChecksVersion: 1,
  cacheIdentity: "new",
});
describe("calculator capabilities for a dated snapshot", () => {
  it("uses only the exact stored generation captured by the native reader", () => {
    const source = EMBEDDED_REVIEWED_RULE_CATALOG;
    const packages = [...source.tariff, payrollLegalCarrier(), ...source.holiday];
    const catalog = {
      packages,
      manifest: {
        tracks: [source.tariff[0], source.legal[0], source.holiday[0]].map(
          ({ kind, packageId }) => ({ kind, packageId }),
        ),
        signing: { keyId: "isolated" },
      },
    } as unknown as ValidatedRuleCatalog;
    const external = storedRuleCatalogRuntime({
      activeGeneration: 9,
      generation: 8,
      recoveredFromGeneration: 9,
      catalog,
    }).resolver;
    const selected = Object.assign(vi.fn<MonthlyRustCalculator>(), {
      payrollContinuationVersion: 1,
      externalPayrollGeneration: 8,
    });
    const choose = (calc: MonthlyRustCalculator, sourceResolver = external) =>
      selectMonthCalculator(calc, "2027-04", [], profile, sourceResolver);
    expect(choose(selected)).toBe(selected);
    expect(external.payrollPolicy).toBeDefined();
    expect(selectMonthCalculator(native, "2026-03", [], profile, external)).toBeNull();
    expect(selectMonthCalculator(selected, "2026-03", [], profile, external)).toBe(selected);
    expect(selectChecksCalculator(checks, "2026-03", profile, external)).toBeNull();
    expect(selectChecksCalculator(checks, "2027-03", profile, external)).toBeNull();
    expect(supportsNativeYear(2026, [], profile, external)).toBe(false);
    expect(choose(native)).toBeNull();
    expect(choose(selected, { ...external })).toBeNull();
    const current = { annualPayoutVersion: 1, monthlyNetVersion: 1, externalPayrollGeneration: 8 };
    expect(supportsNativeYear(2027, [], profile, external, current)).toBe(true);
    expect(supportsNativePayrollMonth("2027-01", [], profile, external, current)).toBe(true);
    for (const generation of [9, undefined]) {
      const stale = { ...current, externalPayrollGeneration: generation };
      expect(supportsNativeYear(2027, [], profile, external, stale)).toBe(false);
      expect(supportsNativePayrollMonth("2026-03", [], profile, external, stale)).toBe(false);
    }
    selected.externalPayrollGeneration = 9;
    expect(choose(selected)).toBeNull();
  });
  it.each(["SICK", "VACATION"] as const)(
    "selects only the compatible TVoeD reader for %s in the current and preceding claim year",
    (type) => {
      const reader = Object.assign(vi.fn<MonthlyRustCalculator>(), {
        payrollContinuationVersion: 1,
        monthlyNetVersion: 1,
        annualPayoutVersion: 1,
        absencePayrollVersion: 1,
      });
      const prior = forecastShift({
        type,
        date: "2026-12-17",
        allDay: true,
        startTime: null,
        endTime: null,
        breakMinutes: 0,
      });
      expect(selectMonthCalculator(reader, "2026-12", [prior], profile, resolver)).toBe(reader);
      expect(selectMonthCalculator(native, "2026-12", [prior], profile, resolver)).toBeNull();
      expect(supportsNativeYear(2027, [prior], profile, resolver, reader)).toBe(true);
      expect(supportsNativePayrollMonth("2027-01", [prior], profile, resolver, reader)).toBe(true);
      for (const version of [undefined, 0, 2]) {
        const old = { ...reader, absencePayrollVersion: version };
        expect(supportsNativeYear(2027, [prior], profile, resolver, old)).toBe(false);
        expect(supportsNativePayrollMonth("2027-01", [prior], profile, resolver, old)).toBe(false);
      }
      expect(supportsNativeYear(2027, [prior], profile, { ...resolver }, reader)).toBe(false);
      const bonus = forecastShift({ date: "2026-10-19", substitutionBonusCents: 1000 });
      expect(supportsNativeYear(2027, [prior, bonus], profile, resolver, reader)).toBe(false);
      expect(
        selectMonthCalculator(reader, "2026-12", [prior, bonus], profile, resolver),
      ).toBeNull();
    },
  );
  it("checks each financial capability and prior December before selecting a reader", () => {
    const monthly = { monthlyNetVersion: 1 };
    const yearly = { annualPayoutVersion: 1 };
    expect(supportsNativeYear(2027, [], profile, resolver, yearly)).toBe(true);
    expect(supportsNativeYear(2027, [], profile, resolver, monthly)).toBe(false);
    expect(supportsNativePayrollMonth("2027-01", [], profile, resolver, monthly)).toBe(true);
    expect(supportsNativePayrollMonth("2027-01", [], profile, resolver, yearly)).toBe(false);
    expect(supportsNativeYear(2028, [], profile, resolver, yearly)).toBe(false);
    const prior = [forecastShift({ date: "2026-12-19", substitutionBonusCents: 1000 })];
    expect(supportsNativePayrollMonth("2027-01", prior, profile, resolver, monthly)).toBe(false);
    expect(supportsNativeYear(2027, prior, profile, resolver, yearly)).toBe(false);
  });
  it("preserves historical calculations without claiming unsupported annual payouts", () => {
    const old = vi.fn<MonthlyRustCalculator>();
    expect(selectMonthCalculator(old, "2026-07", [], profile, resolver)).toBe(old);
    expect(supportsNativeYear(2026, [], profile, resolver)).toBe(true);
    for (const period of ["2027-01", "2027-04", "2028-01", "2030-01"]) {
      expect(selectMonthCalculator(old, period, [], profile, resolver)).toBeNull();
      expect(supportsNativeYear(Number(period.slice(0, 4)), [], profile, resolver)).toBe(false);
    }
  });
  it.each(["2027-01", "2027-03", "2027-04", "2027-12"])(
    "checks engine and tariff scope in %s",
    (month) => {
      expect(selectChecksCalculator(checks, month, profile, resolver)).toBe(checks);
      expect(
        selectChecksCalculator(
          Object.assign(vi.fn<MonthlyRustChecksCalculator>(), { cacheIdentity: "old" }),
          month,
          profile,
          resolver,
        ),
      ).toBeNull();
      expect(selectMonthCalculator(native, month, [], profile, resolver)).toBe(native);
      expect(selectMonthCalculator(native, month, [], profile, { ...resolver })).toBeNull();
      expect(
        selectMonthCalculator(native, month, [], { ...profile, tariff: null }, resolver),
      ).toBeNull();
      expect(
        selectMonthCalculator(
          native,
          month,
          [forecastShift({ date: month + "-08", substitutionBonusCents: 1000 })],
          profile,
          resolver,
        ),
      ).toBeNull();
      expect(selectMonthCalculator(native, month, [], profile, bundledRuleResolver)).toBe(native);
    },
  );
  it("requires complete coverage and a recognized capability", () => {
    expect(selectChecksCalculator(checks, "2028-01", profile, resolver)).toBeNull();
    expect(selectMonthCalculator(native, "2028-01", [], profile, resolver)).toBeNull();
    const short = {
      ...resolver,
      resolveLegal: (date: string) => {
        const result = resolver.resolveLegal(date);
        return result.ok
          ? { ...result, value: { ...result.value, validTo: "2027-04-15" } }
          : result;
      },
    };
    expect(selectChecksCalculator(checks, "2027-04", profile, short)).toBeNull();
    const unsupported = Object.assign(vi.fn<MonthlyRustCalculator>(), {
      payrollContinuationVersion: 2,
    });
    expect(selectMonthCalculator(unsupported, "2027-04", [], profile, resolver)).toBeNull();
  });
});
