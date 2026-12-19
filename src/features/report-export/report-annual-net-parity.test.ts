import { describe, expect, it, vi } from "vitest";
import { embeddedReviewedRuleResolver } from "@/rules/embedded-reviewed-rules";
import { buildAnnualAvailableReportSteps } from "@/features/analysis/annual-core-report";
import { withAnnualPayouts } from "@/features/analysis/annual-payout";
import { persistentAnnualNetPay } from "@/features/analysis/annual-net-pay-cache";
import { automatedSettings } from "@/domain/net-pay-automation-test-fixtures";
import { DEFAULT_SALARY_PAYMENT_PREFERENCES, setSalaryPaymentLag } from "@/domain/salary-payment";
import type { SavedMonthlyNetPaySettings } from "@/domain/net-pay-profile";
import { forecastProfile, forecastShift } from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS } from "@/engine/simple-pay";
import { RuleResolutionError, bundledRuleResolver } from "@/rules/rule-resolver";
import { annualNetPaySteps, type AnnualNetPayRequest } from "@/features/analysis/annual-net-pay";
import { buildReportSteps, type ReportInput } from "./report-data";
import * as netPreparation from "@/features/salary/automatic-net-pay-preparation";
import { reportView } from "./report-view-data";
import { reportToCsv, reportToHtml } from "./report-formats";

vi.mock("@/features/analysis/rule-computation", () => ({
  captureRuleComputation: (compute: () => unknown) => {
    try {
      return { ok: true, value: compute() };
    } catch (error) {
      if (!(error instanceof RuleResolutionError)) throw error;
      return { ok: false, error, failure: error.failure };
    }
  },
}));
function finish<Y, T>(steps: Generator<Y, T, void>): T {
  while (true) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}
function fixture(start = "2026-01", lag: 0 | 1 | 2 = 0, year = 2026): AnnualNetPayRequest {
  const settings = automatedSettings(start);
  return {
    year,
    profile: forecastProfile,
    timeline: [{ settings, revision: 1, createdAt: "2026-01-01", updatedAt: "2026-01-01" }],
    preferences: setSalaryPaymentLag(DEFAULT_SALARY_PAYMENT_PREFERENCES, `${year}-01`, lag),
    context: {
      entries: Array.from({ length: 12 }, (_, index) =>
        forecastShift({
          id: `m-${index}`,
          date: `${year}-${String(index + 1).padStart(2, "0")}-05`,
        }),
      ),
      tariffDecisions: [],
      workPatternSettings: DEFAULT_TVOED_WORK_PATTERN_SETTINGS,
      resolver: bundledRuleResolver,
      testMonths: [],
    },
  };
}
function earnedReport(request: AnnualNetPayRequest) {
  return finish(
    buildAnnualAvailableReportSteps(
      request.year,
      request.context.entries,
      request.profile,
      request.context.tariffDecisions,
      request.context.workPatternSettings,
      `${request.year}-11-07`,
      request.context.resolver,
      { youthProtection: false },
    ),
  );
}
function check(request: AnnualNetPayRequest, calculationProfile?: ReportInput["profile"]) {
  const ui = finish(annualNetPaySteps(request));
  const input: ReportInput & { salaryPaymentPreferences: AnnualNetPayRequest["preferences"] } = {
    period: String(request.year),
    entries: request.context.entries,
    profile: calculationProfile ?? request.profile,
    netPayProfile: request.profile,
    tariffDecisions: request.context.tariffDecisions,
    workPatternSettings: request.context.workPatternSettings,
    ruleResolver: request.context.resolver,
    referenceDate: `${request.year}-11-07`,
    createdAt: `${request.year}-11-07T12:00:00Z`,
    youthProtection: false,
    testMonths: request.context.testMonths ?? [],
    netPayTimeline: request.timeline,
    salaryPaymentPreferences: request.preferences,
  };
  const report = finish(buildReportSteps(input));
  const pdf = reportView(report);
  expect(pdf.net).toBe(ui.netCents === null ? null : ui.netCents / 100);
  expect(pdf.netCount).toBe(ui.availableMonthCount);
  expect(pdf.monthly.map((month) => month.net)).toEqual(
    ui.months.map((month) => (month.netCents === null ? null : month.netCents / 100)),
  );
  for (const layout of ["standard", "compact"] as const) {
    expect(reportToHtml(report, { layout, includeSalary: true })).toContain(
      `Netto: ${ui.availableMonthCount}/12 Monate verfügbar`,
    );
  }
  const csv = reportToCsv(report);
  expect(csv).not.toContain("Netto");
  expect(csv.trim().split("\r\n")).toHaveLength(
    request.context.entries.filter((entry) => entry.date.startsWith(`${request.year}-`)).length + 1,
  );
  return { ui, report, pdf };
}
describe("annual PDF uses the UI net-pay rules", () => {
  it("retains the month and base net when the annual payment lacks its own net basis", () => {
    const request = fixture();
    const saved = request.timeline[0];
    const timeline: readonly SavedMonthlyNetPaySettings[] = [
      {
        ...saved,
        settings: {
          ...saved.settings,
          automation: {
            ...saved.settings.automation!,
            annualPayments: [
              { revision: 1, payoutMonth: "2026-07", grossCents: 360000, netBasis: null },
            ],
          },
        },
      },
    ];
    const { ui, report } = check({ ...request, timeline });
    expect(ui.months[6].netCents).toBeGreaterThan(0);
    expect(ui.months[6].notes).toContain("Sonderzahlung nur im Brutto");
    expect(ui.availableMonthCount).toBe(12);
    expect(reportToHtml(report)).toContain("Jahresgrundlagen ergänzen");
  });
  it.each([0, 1, 2] as const)(
    "uses the saved payout delay of %s months for every net forecast",
    (lag) => {
      expect(check(fixture("2026-01", lag)).ui.availableMonthCount).toBeGreaterThan(0);
    },
  );
  it.each([0, 1, 12])("keeps availability correct for %s configured months", (count) => {
    const request = fixture(count === 1 ? "2026-12" : "2026-01");
    const { ui } = check(count === 0 ? { ...request, timeline: [] } : request);
    expect(ui.availableMonthCount).toBe(count);
  });
  it("excludes test months without treating their missing net as zero", () => {
    const request = fixture();
    const { ui } = check({ ...request, context: { ...request.context, testMonths: ["2026-08"] } });
    expect(ui.months[7].netCents).toBeNull();
    expect(ui.availableMonthCount).toBe(11);
  });
  it("uses the net settings effective in each individual month", () => {
    const request = fixture();
    const changed = {
      ...request.timeline[0],
      settings: {
        ...automatedSettings("2026-08"),
        profile: { ...request.timeline[0].settings.profile, taxClass: 3 as const },
      },
    };
    const { ui } = check({ ...request, timeline: [...request.timeline, changed] });
    expect(ui.months[6].netCents).not.toBe(ui.months[7].netCents);
  });
  it("counts a genuinely available zero net instead of marking it missing", () => {
    // A known zero at the forecast boundary must survive both aggregations and PDF formatting.
    const original = netPreparation.prepareAutomaticNetPaySteps;
    const preparation = vi
      .spyOn(netPreparation, "prepareAutomaticNetPaySteps")
      .mockImplementation(function* (...args: Parameters<typeof original>) {
        const forecast = yield* original(...args);
        return forecast.result.status === "available"
          ? {
              ...forecast,
              result: { ...forecast.result, pay: { ...forecast.result.pay, netCents: 0 } },
            }
          : forecast;
      });
    try {
      const { ui, pdf } = check(fixture());
      expect(ui.netCents).toBe(0);
      expect(ui.availableMonthCount).toBe(12);
      expect(pdf.netDisplay).toContain("0,00");
    } finally {
      preparation.mockRestore();
    }
  });
  it("sums the twelve actual 2027 payout rows including 2026 arrears and excluding 2028 claims", () => {
    const request = fixture("2026-01", 2, 2027);
    const entries = [
      forecastShift({ id: "november", date: "2026-11-18", substitutionBonusCents: 7523 }),
      forecastShift({ id: "december", date: "2026-12-31", substitutionBonusCents: 13456 }),
      ...request.context.entries,
    ];
    const { pdf } = check({ ...request, context: { ...request.context, entries } });
    expect(pdf.monthly.every((m) => m.gross !== null)).toBe(true);
    expect(pdf.payCount).toBe(12);
    expect(pdf.gross).toBe(51726.85);
    expect(pdf.gross).toBe(
      pdf.monthly.reduce((total, m) => total + Math.round(m.gross! * 100), 0) / 100,
    );
  });
  it.each([
    [0, 51469.67],
    [1, 51659.62],
    [2, 51734.85],
  ] as const)(
    "aligns every salary and PDF payout at lag %i without changing earned premiums",
    (lag, expected) => {
      const input = fixture("2026-01", lag, 2027);
      const entries = [
        forecastShift({ id: "nov", date: "2026-11-18", substitutionBonusCents: 7523 }),
        forecastShift({ id: "dec", date: "2026-12-31", substitutionBonusCents: 13456 }),
        ...input.context.entries,
      ];
      const request = {
        ...input,
        context: { ...input.context, entries, resolver: embeddedReviewedRuleResolver },
      };
      const earned = earnedReport(request);
      const { ui, pdf, report } = check(request);
      expect(persistentAnnualNetPay(ui, 2027, true)).toBe(true);
      const salary = withAnnualPayouts(earned, ui);
      expect(earned.estimatedGrossAmount).toBe(51469.67);
      expect(salary.paymentBasis).toBe("PAYOUT");
      expect(salary.estimatedGrossAmount).toBe(expected);
      expect(pdf.gross).toBe(expected);
      expect(salary.months.map((m) => m.estimatedGrossAmount)).toEqual(
        pdf.monthly.map((m) => m.gross),
      );
      expect(salary.premiumAmount).toBe(lag ? 616.26 : 560.87);
      expect(earned.premiumAmount).toBe(560.87);
      expect(ui.months.every((m) => m.netCents !== null)).toBe(true);
      expect(salary.availablePayMonthCount).toBe(12);
      expect(withAnnualPayouts(salary, ui)).toEqual(salary);
      for (const layout of ["standard", "compact"] as const) {
        const html = reportToHtml(report, { layout, includeSalary: true });
        expect(html).toContain("Brutto nach Auszahlungsmonat");
        expect(html).toContain("Vorläufiger Tarifstand März 2027");
        expect(html).toContain("Lohnsteuer nach Stand 2026");
        expect(reportToHtml(report, { layout, includeSalary: false })).not.toContain("Tarifstand");
      }
    },
  );
  it("keeps the payout schedule without net settings and counts a zero but no unavailable pay", () => {
    const input = fixture("2026-01", 2, 2027);
    const request = { ...input, timeline: [] };
    const { ui, pdf } = check(request);
    const earned = earnedReport(request);
    expect(pdf.net).toBeNull();
    expect(pdf.payCount).toBe(10);
    const salary = withAnnualPayouts(earned, ui);
    expect(salary.estimatedGrossAmount).toBe(pdf.gross);
    expect(salary.availablePayMonthCount).toBe(pdf.payCount);
    expect(salary.months.map((m) => m.estimatedGrossAmount)).toEqual(
      pdf.monthly.map((m) => m.gross),
    );
    const zero = {
      grossCents: 0,
      baseCents: 0,
      allowanceCents: 0,
      premiumCents: 0,
      overtimeCents: 0,
      specialDutyCents: 0,
      tariffMonths: [],
    };
    const months = ui.months.map((m, i) => ({ ...m, payout: i === 1 ? zero : null }));
    const snapshot = { ...ui, months };
    expect(persistentAnnualNetPay(snapshot, 2027, true)).toBe(true);
    expect(persistentAnnualNetPay({ ...snapshot, salaryForecast: undefined }, 2027)).toBe(false);
    expect(withAnnualPayouts(earned, snapshot)).toMatchObject({
      availablePayMonthCount: 1,
      estimatedGrossAmount: 0,
    });
    for (const bad of [
      undefined,
      { ...zero, grossCents: 1 },
      { ...zero, tariffMonths: ["2027-13"] },
    ]) {
      expect(
        persistentAnnualNetPay(
          { ...ui, months: months.map((m, i) => (i === 1 ? { ...m, payout: bad } : m)) },
          2027,
          true,
        ),
      ).toBe(false);
    }
  });
  it("adds a saved annual instalment once on top of confirmed cash gross", () => {
    const input = fixture("2026-01", 0, 2027);
    const saved = input.timeline[0];
    const request = {
      ...input,
      timeline: [
        {
          ...saved,
          settings: {
            ...saved.settings,
            automation: {
              ...saved.settings.automation!,
              annualPayments: [
                { revision: 1 as const, payoutMonth: "2027-11", grossCents: 12345, netBasis: null },
              ],
            },
          },
        },
      ],
    };
    const { ui, pdf } = check(request);
    const earned = earnedReport(request);
    const salary = withAnnualPayouts(earned, ui);
    expect(salary.annualPaymentAmount).toBe(123.45);
    expect(salary.estimatedGrossAmount).toBe(pdf.gross);
    expect(salary.months[10].estimatedGrossAmount).toBe(pdf.monthly[10].gross);
    expect(withAnnualPayouts(salary, ui)).toEqual(salary);
  });
  it("shows a provisional monthly tariff once without requiring a net forecast", () => {
    const input = fixture("2026-01", 0, 2027);
    for (const period of ["2027-01", "2027-04"]) {
      const report = finish(
        buildReportSteps({
          period,
          profile: input.profile,
          entries: input.context.entries,
          netPayTimeline: [],
          salaryPaymentPreferences: input.preferences,
          tariffDecisions: [],
          workPatternSettings: input.context.workPatternSettings,
          ruleResolver: embeddedReviewedRuleResolver,
          referenceDate: period + "-07",
          createdAt: period + "-07T12:00:00Z",
          testMonths: [],
          youthProtection: false,
        }),
      );
      for (const layout of ["standard", "compact"] as const) {
        const html = reportToHtml(report, { layout, includeSalary: true });
        expect(html.split("Vorläufiger Tarifstand März 2027")).toHaveLength(
          period === "2027-04" ? 2 : 1,
        );
        expect(html).not.toContain("Lohnsteuer nach Stand");
      }
    }
  });
  it.each([0, 1, 2] as const)(
    "keeps 2028 gross aligned with the payout PDF for lag %i without inventing net rules",
    (lag) => {
      const input = fixture("2026-01", lag, 2028);
      const request = {
        ...input,
        context: {
          ...input.context,
          entries: [
            forecastShift({ id: "prior", date: "2027-11-18", substitutionBonusCents: 7523 }),
            forecastShift({ id: "carry", date: "2027-12-31", substitutionBonusCents: 13456 }),
            ...input.context.entries,
            forecastShift({ id: "leap", date: "2028-02-29", substitutionBonusCents: 7512 }),
          ],
        },
      };
      const { ui, pdf } = check(request);
      const salary = withAnnualPayouts(earnedReport(request), ui);
      expect(ui.netCents).toBeNull();
      expect(ui.availableMonthCount).toBe(0);
      expect(ui.months.every((m) => m.payout != null)).toBe(true);
      expect(salary.estimatedGrossAmount).toBeGreaterThan(0);
      expect(salary.estimatedGrossAmount).toBe(pdf.gross);
      expect(salary.months.map((m) => m.estimatedGrossAmount)).toEqual(
        pdf.monthly.map((m) => m.gross),
      );
      expect(persistentAnnualNetPay(ui, 2028, true)).toBe(true);
    },
  );
  it("retains previous-year basis notices in the following year's PDF", () => {
    const { ui, report } = check(fixture("2027-01", 0, 2027));
    expect(ui.availableMonthCount).toBeGreaterThan(0);
    expect(ui.preliminary).toBe(true);
    expect(reportToHtml(report)).toContain("vorläufig");
  });
  it("includes the annual payment net when its full basis is available", () => {
    const request = fixture();
    const saved = request.timeline[0];
    const timeline = [
      {
        ...saved,
        settings: {
          ...saved.settings,
          automation: {
            ...saved.settings.automation!,
            annualPayments: [
              {
                revision: 1,
                payoutMonth: "2026-07",
                grossCents: 360000,
                netBasis: { kind: "CONSTANT_PAY" as const },
              },
            ],
          },
        },
      },
    ];
    const { ui } = check({ ...request, timeline });
    expect(ui.months[6].notes).toContain("Jahressonderzahlung enthalten");
    expect(ui.months[6].netCents).toBeGreaterThan(check(request).ui.months[6].netCents!);
  });
  it("keeps annual net tied to the same saved profile as the UI even when report account inputs are enriched", () => {
    const request = fixture();
    check(request, { ...request.profile, tariff: null, manualMonthlyGrossCents: 900000 });
  });
});
