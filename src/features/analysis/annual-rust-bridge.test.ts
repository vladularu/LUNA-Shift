import { describe, expect, it } from "vitest";
import {
  annualRustReportResult,
  annualRustNetResult,
  annualRustRequest,
  createStoredAnnualRustCalculator,
  type AnnualRustCalculator,
} from "./annual-rust-bridge";
import { annualAnalysisKey, type AnnualAnalysisRequest } from "./annual-analysis";
import { persistentAnnualNetPay } from "./annual-net-pay-cache";
import { summarizeAnnualNetPay } from "./annual-net-pay";
import { withAnnualPayouts } from "./annual-payout";
import type { AnnualRustDomainReport } from "./monthly-rust-finance";
import fixture from "./annual-rust-bridge.fixture.json";

const raw = () => structuredClone(fixture.rawBase) as unknown as AnnualRustDomainReport;
function payoutNet() {
  const payout = {
    grossCents: 320000,
    baseCents: 300000,
    premiumCents: 10000,
    overtimeCents: 4000,
    allowanceCents: 5000,
    specialDutyCents: 1000,
    tariffMonths: ["2027-04"],
  };
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: "2027-" + String(i + 1).padStart(2, "0"),
    payout,
    status: null,
    netCents: 200000,
    notes: ["Vorläufig"],
    preliminary: true,
  }));
  const saved = fixture.rawNet.salaryForecast;
  const salaryForecast = {
    ...saved,
    payments: saved.payments.map((row) => ({ ...row, payoutMonth: "2027-11" })),
    proposal: { ...saved.proposal, referenceMonths: ["2027-07", "2027-08", "2027-09"] },
  };
  const payoutTotals = {
    paymentBasis: "PAYOUT",
    availablePayMonthCount: 12,
    estimatedGrossAmount: 39816.83,
    premiumAmount: 1200,
    overtimeAmount: 480,
    allowanceAmount: 600,
    specialDutyAmount: 120,
    annualPaymentAmount: 1416.83,
    months: months.map(({ month }) => ({
      month,
      estimatedGrossAmount: month === "2027-11" ? 4616.83 : 3200,
      timePremiumAmount: 100,
      premiumAmount: 200,
      annualPaymentAmount: month === "2027-11" ? 1416.83 : 0,
      provisionalTariffMonths: payout.tariffMonths,
    })),
  };
  return { ...summarizeAnnualNetPay(2027, months), salaryForecast, payoutTotals };
}
const payoutReport = (value: unknown): AnnualRustDomainReport => ({
  period: { kind: "YEAR", year: 2027 },
  sections: { net: { state: "READY", value } },
});
describe("recorded real Rust annual domain reports", () => {
  it("maps all original report fields and revives the existing distribution Map", () => {
    const value = annualRustReportResult(fixture.base.year, raw());
    expect({ ...value, distribution: [...value.distribution] }).toEqual(fixture.report);
    expect(value).not.toHaveProperty("views");
  });
  it("retains the complete original net and mathematical annual payment forecast", () => {
    const value = annualRustNetResult(
      fixture.base.year,
      fixture.rawNet as unknown as AnnualRustDomainReport,
    );
    expect(value).toEqual(fixture.net);
    expect(persistentAnnualNetPay(value, fixture.base.year, true)).toBe(true);
    const { salaryForecast: _forecast, ...legacy } = value;
    expect(persistentAnnualNetPay(legacy, fixture.base.year, true)).toBe(false);
    expect(persistentAnnualNetPay(legacy, fixture.base.year)).toBe(true);
  });
  it.each(["wrong year", "missing month", "unavailable checks", "nonfinite gross"])(
    "rejects %s instead of inventing values",
    (failure) => {
      const value = structuredClone(fixture.rawBase);
      if (failure === "wrong year") value.period.year++;
      if (failure === "missing month") value.sections.time.value.months.pop();
      if (failure === "unavailable checks")
        Object.assign(value.sections.checks, { state: "UNAVAILABLE", value: null });
      if (failure === "nonfinite gross")
        value.sections.gross.value.legacy.value.estimatedGrossAmount = Infinity;
      expect(() =>
        annualRustReportResult(fixture.base.year, value as unknown as AnnualRustDomainReport),
      ).toThrow();
    },
  );
  it("separates engine versions while preserving the original key when disabled", () => {
    const request = fixture.base as unknown as AnnualAnalysisRequest;
    expect(annualRustRequest(request, null)).toBe(request);
    const calculator = { cacheIdentity: "engine-one" } as AnnualRustCalculator;
    expect(annualAnalysisKey(annualRustRequest(request, calculator))).not.toBe(
      annualAnalysisKey(request),
    );
    expect(annualAnalysisKey(annualRustRequest(request, calculator))).not.toBe(
      annualAnalysisKey(annualRustRequest(request, { ...calculator, cacheIdentity: "engine-two" })),
    );
  });
});

describe("compact annual payout response", () => {
  it("uses the embedded forecast and adds the annual payment exactly once", () => {
    const net = annualRustNetResult(2027, payoutReport(payoutNet()));
    expect(net.netCents).toBe(2400000);
    expect(net.preliminary).toBe(true);
    const earned = annualRustReportResult(fixture.base.year, raw());
    const report = withAnnualPayouts(
      {
        ...earned,
        year: 2027,
        months: earned.months.map((row, i) => ({ ...row, month: net.months[i].month })),
      },
      net,
    );
    expect(report.estimatedGrossAmount).toBe(38400 + 1416.83);
    expect(report.months[10]).toMatchObject({
      estimatedGrossAmount: 4616.83,
      annualPaymentAmount: 1416.83,
      provisionalTariffMonths: ["2027-04"],
    });
    expect(withAnnualPayouts(report, net)).toEqual(report);
  });
  it("rejects missing forecasts, malformed payout rows and inconsistent totals", () => {
    const value = payoutNet();
    const { salaryForecast, ...missing } = value;
    const { payoutTotals, ...legacy } = value;
    expect(persistentAnnualNetPay(legacy, 2027, true)).toBe(true);
    expect(persistentAnnualNetPay(legacy, 2027, true, true)).toBe(false);
    expect(() => annualRustNetResult(2027, payoutReport(legacy))).toThrow();
    expect(() =>
      annualRustNetResult(
        2027,
        payoutReport({
          ...value,
          payoutTotals: { ...payoutTotals, months: payoutTotals.months.slice(1) },
        }),
      ),
    ).toThrow();
    expect(() => annualRustNetResult(2027, { ...payoutReport(missing), salaryForecast })).toThrow();
    expect(() => annualRustNetResult(2027, payoutReport({ ...value, netCents: 1 }))).toThrow();
    for (const payout of [undefined, { ...value.months[0].payout, grossCents: 1 }]) {
      const months = [{ ...value.months[0], payout }, ...value.months.slice(1)];
      expect(() => annualRustNetResult(2027, payoutReport({ ...value, months }))).toThrow();
    }
  });
  it("accepts only the requested test restrictions and never persists them", () => {
    const value = payoutNet();
    const blocked = {
      month: "2027-01",
      status: "Im Testmonat gesperrt",
      netCents: null,
      notes: [],
      preliminary: false,
      payout: null,
    };
    const test = summarizeAnnualNetPay(2027, [blocked, ...value.months.slice(1)]);
    const run = (input: unknown, month = blocked.month) =>
      annualRustNetResult(2027, payoutReport(input), false, [month]);
    expect(run(test)).toEqual(test);
    expect(persistentAnnualNetPay(test, 2027)).toBe(false);
    expect(() => run(test, "2027-02")).toThrow();
    expect(() => run({ ...test, salaryForecast: value.salaryForecast })).toThrow();
    expect(() => run({ ...test, payoutTotals: value.payoutTotals })).toThrow();
    expect(() =>
      run({
        ...test,
        months: [{ ...blocked, payout: value.months[0].payout }, ...test.months.slice(1)],
      }),
    ).toThrow();
  });
  it("binds external capability to the captured generation, separate from the legacy cache", () => {
    type Inputs = Parameters<typeof createStoredAnnualRustCalculator>;
    const create = (version?: number, external?: number) =>
      createStoredAnnualRustCalculator(
        {} as Inputs[0],
        {
          expectedEngineVersion: "test",
          annualPayoutVersion: version,
          externalPayrollVersion: external,
        } as Inputs[1],
        { source: "STORED", selectedGeneration: 8 } as Inputs[2],
        [],
      );
    expect(create(1, 1)).toMatchObject({ annualPayoutVersion: 1, externalPayrollGeneration: 8 });
    expect(create(1).externalPayrollGeneration).toBeUndefined();
    expect(create().cacheIdentity).not.toBe(create(1, 1).cacheIdentity);
  });
});
