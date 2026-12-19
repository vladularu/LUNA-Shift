import { describe, expect, it, vi } from "vitest";
import {
  forecastProfile as profile,
  forecastShift,
} from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { embeddedReviewedRuleResolver as resolver } from "@/rules/embedded-reviewed-rules";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import type { MonthlyRustChecksCalculator } from "./monthly-rust-checks";
import type { MonthlyRustCalculator } from "./monthly-rust-bridge";
import {
  selectMonthCalculator,
  selectChecksCalculator,
  supportsNativeYear,
} from "./analysis-calculator";

const native = Object.assign(vi.fn<MonthlyRustCalculator>(), { payrollContinuationVersion: 1 });
const checks = Object.assign(vi.fn<MonthlyRustChecksCalculator>(), {
  timeChecksVersion: 1,
  cacheIdentity: "new",
});
describe("calculator capabilities for a dated snapshot", () => {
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
