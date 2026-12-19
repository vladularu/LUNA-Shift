import { describe, it, expect } from "vitest";
import {
  validNativePayoutTotals,
  withAnnualPayouts,
  type NativePayoutTotals,
} from "./annual-payout";
import type { AnnualReport } from "./annual-report";
import type { AnnualNetPay } from "./annual-net-pay";

function totals(): NativePayoutTotals {
  return {
    paymentBasis: "PAYOUT",
    availablePayMonthCount: 1,
    estimatedGrossAmount: 4020.05,
    annualPaymentAmount: 900,
    premiumAmount: 120.05,
    specialDutyAmount: 0,
    overtimeAmount: 0,
    allowanceAmount: 0,
    months: Array.from({ length: 12 }, (_, i) => ({
      month: "2027-" + String(i + 1).padStart(2, "0"),
      estimatedGrossAmount: i === 10 ? 4020.05 : null,
      timePremiumAmount: i === 10 ? 120.05 : null,
      premiumAmount: i === 10 ? 120.05 : 0,
      annualPaymentAmount: i === 10 ? 900 : 0,
    })),
  };
}
describe("native year salary panel", () => {
  it("takes final amounts from Rust exactly once, preserving earned time and checks", () => {
    const payoutTotals = totals();
    const input = {
      year: 2027,
      months: payoutTotals.months.map(({ month }) => ({
        month,
        criticalCount: 1,
        actualMinutes: 100,
        estimatedGrossAmount: 1,
      })),
    } as unknown as AnnualReport;
    const calculated = {
      year: 2027,
      payoutTotals,
      salaryForecast: {
        get payments() {
          throw Error("unexpected TS salary calculation");
        },
      },
      get months() {
        throw Error("unexpected TS payout summation");
      },
    } as unknown as AnnualNetPay;
    expect(validNativePayoutTotals(payoutTotals, 2027)).toBe(true);
    const report = withAnnualPayouts(input, calculated);
    expect(withAnnualPayouts(report, calculated)).toEqual(report);
    expect(report).toMatchObject({
      estimatedGrossAmount: 4020.05,
      annualPaymentAmount: 900,
      availablePayMonthCount: 1,
    });
    expect(report.months[10]).toMatchObject({
      estimatedGrossAmount: 4020.05,
      annualPaymentAmount: 900,
      criticalCount: 1,
      actualMinutes: 100,
    });
    expect(report.months[11].estimatedGrossAmount).toBeNull();
    expect(input.months[10].estimatedGrossAmount).toBe(1);
  });
  it("rejects mixed years, duplicate periods, invalid cents and incomplete rows", () => {
    const current = totals();
    expect(validNativePayoutTotals(current, 2026)).toBe(false);
    for (const patch of [
      { months: current.months.slice(1) },
      { months: Array(12).fill(current.months[0]) },
      { estimatedGrossAmount: 4020.06 },
      { specialDutyAmount: 0.001 },
      { allowanceAmount: -1 },
      { availablePayMonthCount: 0 },
      { premiumAmount: Number.NaN },
      { months: current.months.map((row) => ({ ...row, provisionalTariffMonths: ["2027-13"] })) },
    ])
      expect(validNativePayoutTotals({ ...current, ...patch }, 2027)).toBe(false);
  });
});
