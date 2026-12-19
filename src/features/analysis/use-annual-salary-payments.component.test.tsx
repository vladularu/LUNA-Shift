import { renderHook } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { forecastProfile as mockProfile } from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS as mockPattern } from "@/engine/simple-pay";
import { bundledRuleResolver as mockResolver } from "@/rules/rule-resolver";
import { annualSalaryForecast } from "@/features/salary/annual-salary-forecast";
import { useAnnualNetPay } from "./use-annual-net-pay";
import { useNetPayProfile } from "@/features/salary/use-net-pay-profile";
import { buildAnnualCoreReport } from "./annual-core-report";
import { summarizeAnnualNetPay } from "./annual-net-pay";
import { useAnnualSalaryPayments, useRustAnnualSalaryPayments } from "./use-annual-salary-payments";

jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftProfile: () => ({ profile: mockProfile }),
  usePflegeShiftEntries: () => ({ entries: [] }),
  usePflegeShiftTariff: () => ({ tariffDecisions: [], workPatternSettings: mockPattern }),
}));
jest.mock("@/application/rule-catalog-runtime-provider", () => ({
  useRuleCatalogRuntime: () => ({ resolver: mockResolver }),
}));
jest.mock("@/features/salary/use-net-pay-profile", () => ({
  useNetPayProfile: jest.fn(() => ({
    status: "ready",
    timeline: [],
    annualPayments: [],
    error: null,
  })),
}));
jest.mock("./use-annual-net-pay", () => ({
  useAnnualNetPay: jest.fn(() => ({ report: null, loading: false, error: null })),
}));
jest.mock("@/features/salary/annual-salary-forecast", () => ({
  annualSalaryForecast: jest.fn(() => ({ payments: [], proposal: null, automatic: false })),
}));
const report = buildAnnualCoreReport(2026, [], mockProfile);
beforeEach(() => {
  jest.clearAllMocks();
});

describe("annual financial preparation selection", () => {
  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])("salary=%s, net=%s only activates the requested work", async (salary, net) => {
    await renderHook(() => useAnnualSalaryPayments(report, false, [], { salary, net }));
    expect(useNetPayProfile).toHaveBeenCalledWith("2026-12", salary || net);
    expect(annualSalaryForecast).toHaveBeenCalledTimes(salary ? 1 : 0);
    expect(useAnnualNetPay).toHaveBeenLastCalledWith(2026, expect.anything(), net, []);
  });
  it.each([useAnnualSalaryPayments, useRustAnnualSalaryPayments])(
    "%p prepares 2027 gross even when the net panel is closed",
    async (usePayments) => {
      const base = buildAnnualCoreReport(2027, [], mockProfile);
      const prepared = summarizeAnnualNetPay(
        2027,
        base.months.map(({ month }, i) => ({
          month,
          netCents: null,
          status: "Noch nicht eingerichtet",
          notes: [],
          preliminary: false,
          payout:
            i === 0
              ? {
                  grossCents: 10500,
                  baseCents: 10000,
                  premiumCents: 200,
                  overtimeCents: 100,
                  allowanceCents: 150,
                  specialDutyCents: 50,
                  tariffMonths: ["2027-01"],
                }
              : null,
        })),
      );
      const mock = jest.mocked(useAnnualNetPay);
      const initial = mock.getMockImplementation()!;
      try {
        mock.mockReturnValue({
          report: {
            ...prepared,
            salaryForecast: { payments: [], proposal: null, automatic: false, issue: null },
          },
          loading: false,
          error: null,
        });
        const { result, rerender } = await renderHook(() =>
          usePayments(base, false, [], { salary: true, net: false }),
        );
        expect(mock).toHaveBeenLastCalledWith(2027, expect.anything(), true, []);
        expect(result.current.net.report).toBeNull();
        expect(result.current.report).toMatchObject({
          paymentBasis: "PAYOUT",
          availablePayMonthCount: 1,
          estimatedGrossAmount: 105,
          premiumAmount: 2,
          allowanceAmount: 1.5,
          overtimeAmount: 1,
          specialDutyAmount: 0.5,
        });
        expect(result.current.report.months[1].estimatedGrossAmount).toBeNull();
        expect(base.paymentBasis).toBeUndefined();
        mock.mockReturnValue({ report: null, loading: true, error: null });
        await rerender({});
        expect(result.current).toMatchObject({ loading: true, error: null });
        mock.mockReturnValue({ report: prepared, loading: false, error: null });
        await rerender({});
        expect(result.current.error).toBe("Auszahlungen noch nicht verfügbar.");
      } finally {
        mock.mockImplementation(initial);
      }
    },
  );
  it("keeps all financial work disabled while the base report is pending", async () => {
    await renderHook(() => useAnnualSalaryPayments(report, true, []));
    expect(useNetPayProfile).toHaveBeenCalledWith("2026-12", false);
    expect(annualSalaryForecast).not.toHaveBeenCalled();
    expect(useAnnualNetPay).toHaveBeenLastCalledWith(2026, expect.anything(), false, []);
  });
  it("preserves test-month protection for salary while net receives the restrictions", async () => {
    const months = ["2026-08"];
    await renderHook(() => useAnnualSalaryPayments(report, false, months));
    expect(useNetPayProfile).toHaveBeenCalledWith("2026-12", true);
    expect(annualSalaryForecast).not.toHaveBeenCalled();
    expect(useAnnualNetPay).toHaveBeenLastCalledWith(2026, expect.anything(), true, months);
  });
});
