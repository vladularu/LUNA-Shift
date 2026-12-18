import { describe, expect, it, vi } from "vitest";
import { employmentDataFromProfile } from "@/domain/employment-history";
import { remunerationDataFromLegacy } from "@/domain/remuneration-profile";
import { newSpecialDuty } from "@/domain/special-duty";
import { newStandbyAgreement } from "@/domain/standby-agreement";
import { EMPTY_ABSENCE_PAY } from "@/domain/absence-pay";
import { analysisSalaryKey, prepareAnalysisSalarySteps } from "@/features/analysis/analysis-salary";
import { reportMoney, reportView } from "./report-view-data";
import type { CalendarEntry, ShiftEntry, UserProfile } from "@/domain/types";
import { bundledRuleResolver, RuleResolutionError, type RuleResolver } from "@/rules/rule-resolver";
import { buildReportSteps, type ReportInput } from "./report-data";
import {
  appendReportData,
  type ReportDocument,
  type ReportEntry,
  type ReportRow,
} from "./report-document";
import { reportEntries } from "./report-entry-data";
import type { WorkplaceData } from "@/domain/workplace-rules";
import { reportChecksToCsv, reportToCsv, reportToHtml } from "./report-formats";
import { automatedSettings } from "@/domain/net-pay-automation-test-fixtures";
import type { MonthlyNetPaySettings, SavedMonthlyNetPaySettings } from "@/domain/net-pay-profile";
import { forecastProfile, forecastShift } from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { calculateAutomaticNetPayForecast } from "@/engine/net-pay-automatic-forecast";
import { calculateMonthlyAnalysis } from "@/features/analysis/monthly-analysis";
import { annualSalaryForecast } from "@/features/salary/annual-salary-forecast";
import { DEFAULT_SALARY_PAYMENT_PREFERENCES, setSalaryPaymentLag } from "@/domain/salary-payment";
import { salaryPaymentInput } from "@/features/salary/salary-payment-input";
import { prepareAutomaticNetPay } from "@/features/salary/automatic-net-pay-preparation";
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

const profile: UserProfile = {
  displayName: "Müller",
  employerName: "Klinik",
  federalState: "NW",
  holidayRegion: "NONE",
  weeklyMinutes: 2310,
  timeZone: "Europe/Berlin",
  regularRotatingNightWork: false,
  sundayHolidayWorkEligible: true,
  allEmploymentWorkRecorded: true,
  tariff: null,
  manualMonthlyGrossCents: 500000,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
};
function shift(id: string, date: string, extra: Partial<ShiftEntry> = {}): ShiftEntry {
  return {
    kind: "SHIFT",
    id,
    date,
    title: "Frühdienst",
    type: "EARLY",
    templateId: null,
    startTime: "08:00",
    endTime: "16:00",
    breakMinutes: 30,
    overtimeMinutes: 0,
    color: "#123456",
    symbol: "F",
    note: "Übergabe; Zimmer 2",
    holidayPremiumMode: "WITH_TIME_OFF",
    revision: 1,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    deletedAt: null,
    ...extra,
  };
}
function input(extra: Partial<ReportInput> = {}): ReportInput {
  return {
    period: "2026-08",
    entries: [shift("a", "2026-08-03")],
    profile,
    tariffDecisions: [],
    workPatternSettings: { assignment: "UNKNOWN", workplaceCoverage: "UNKNOWN", updatedAt: null },
    ruleResolver: bundledRuleResolver,
    createdAt: "2026-08-15T12:00:00+02:00",
    referenceDate: "2026-08-15",
    youthProtection: false,
    testMonths: [],
    ...extra,
  };
}
function build(extra: Partial<ReportInput> = {}): ReportDocument {
  const steps = buildReportSteps(input(extra));
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

it("exports the same known payout as the salary card when a prior month's duty is incomplete", () => {
  const tvl: UserProfile = {
    ...forecastProfile,
    tariff: null,
    tvlKrTariff: { payGroup: "KR8", payLevel: 4, universityRegion: "WEST" },
  };
  const duty = forecastShift({
    id: "july",
    date: "2026-07-07",
    type: "CUSTOM",
    startTime: "08:00",
    endTime: "16:00",
    breakMinutes: 0,
    specialDuty: {
      ...newSpecialDuty("STANDBY", "08:00", "16:00", "Europe/Berlin"),
      version: 2,
      standbyLevel: "II",
      settlement: "PAY",
      standbyAgreement: { ...newStandbyAgreement("TVOED_K"), rule: "STANDARD", sequence: 1 },
    },
  });
  const entries = [
    duty,
    forecastShift({ id: "august", date: "2026-08-05" }),
    forecastShift({ id: "july-night", date: "2026-07-20" }),
  ];
  const preferences = setSalaryPaymentLag(DEFAULT_SALARY_PAYMENT_PREFERENCES, "2026-08", 1);
  const settings = input({
    profile: tvl,
    entries,
    netPayTimeline: [savedNet(automatedSettings("2026-01"))],
  });
  const projection = salaryPaymentInput(
    "2026-08",
    tvl,
    {
      entries,
      tariffDecisions: [],
      workPatternSettings: settings.workPatternSettings,
      resolver: bundledRuleResolver,
    },
    preferences,
    "PAYOUT",
  );
  const report = build({ ...settings, salaryPaymentPreferences: preferences });
  expect(reportView(report).gross).toBe(projection.pay.knownGrossAmount);
  expect(reportView(report).grossPartial).toBe(true);
  expect(reportView(report).net).toBeNull();
  expect(reportToHtml(report)).toContain("Bekanntes Brutto");
  expect(reportView(report).specialDutyNote).toContain("passt nicht zum Tarif");
  const fixed = {
    ...duty,
    revision: 2,
    specialDuty: {
      ...duty.specialDuty!,
      standbyLevel: "B" as const,
      standbyAgreement: {
        ...newStandbyAgreement("TVL_43"),
        rule: "STANDARD" as const,
        sequence: 1,
        payGroup: "KR_VII",
      },
    },
  };
  const repaired = reportView(
    build({
      ...settings,
      entries: [fixed, ...entries.slice(1)],
      salaryPaymentPreferences: preferences,
    }),
  );
  expect(repaired.grossPartial).toBe(false);
  expect(repaired.gross).toBeGreaterThan(reportView(report).gross!);
  const forecast = prepareAutomaticNetPay(
    "2026-08",
    settings.netPayTimeline![0].settings,
    tvl,
    {
      entries: [fixed, ...entries.slice(1)],
      tariffDecisions: [],
      workPatternSettings: settings.workPatternSettings,
      resolver: bundledRuleResolver,
    },
    { preferences, perspective: "PAYOUT", sourceSettings: settings.netPayTimeline ?? [] },
  );
  expect(forecast.result.status).toBe("available");
  if (forecast.result.status === "available")
    expect(repaired.net).toBe(forecast.result.pay.netCents / 100);
});
function value(report: ReportDocument, section: string, field: string, period = "2026-08") {
  return report.rows.find(
    (row) => row.section === section && row.field === field && row.period === period,
  )?.value;
}

describe("special duty account and SFN export", () => {
  function standby(settlement: "PAY" | "TIME_OFF", night = false) {
    const start = night ? "22:00" : "08:00",
      end = night ? "23:00" : "16:00";
    return forecastShift({
      id: "standby",
      date: "2026-07-07",
      startTime: start,
      endTime: end,
      breakMinutes: night ? 0 : 30,
      specialDuty: {
        ...newSpecialDuty("STANDBY", start, end, "Europe/Berlin"),
        version: 2,
        standbyLevel: "II",
        settlement,
        standbyAgreement: {
          ...newStandbyAgreement("TVOED_K"),
          rule: "STANDARD",
          timeOffMode: "WEIGHTED",
        },
      },
    });
  }
  it("exports precise account credits while retaining recorded work and avoiding duplicate cash", () => {
    const report = build({
      period: "2026-07",
      entries: [standby("TIME_OFF")],
      profile: forecastProfile,
    });
    const view = reportView(report);
    expect(view.actual).toBe(450);
    expect(view.timeAccount).toBe(337.5);
    expect(view.monthly[0].actual).toBe(337.5);
    expect(view.specialDuties).toBe(0);
    const html = reportToHtml(report);
    expect(html).toContain("5:37:30");
    expect(html).toContain("Erfasste Zeit: 7:30");
    const annual = build({
      period: "2026",
      entries: [standby("TIME_OFF")],
      profile: forecastProfile,
    });
    expect(reportView(annual).timeAccount).toBe(337.5);
    expect(reportToHtml(annual)).toContain("<td>5:37:30 h</td>");
  });
  it("includes the known night payment in gross without exposing internal tax traces", () => {
    const report = build({
      period: "2026-07",
      entries: [standby("PAY", true)],
      profile: forecastProfile,
      netPayTimeline: [savedNet(automatedSettings("2026-01"))],
    });
    const view = reportView(report);
    expect(view.specialDuties).toBe(20.96);
    expect(view.net).not.toBeNull();
    expect(view.timeAccount).toBe(0);
    expect(report.rows.some((row) => row.field.includes("payrollTrace"))).toBe(false);
    expect(
      report.rows.some(
        (row) =>
          row.field.endsWith("standbyPay.nightPremiumCents") &&
          Number(row.value.replace(",", ".")) === 3.49,
      ),
    ).toBe(true);
  });
});

function savedNet(settings: MonthlyNetPaySettings): SavedMonthlyNetPaySettings {
  return { settings, revision: 1, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
}

describe("Netto im gemeinsamen PDF-/CSV-Bericht", () => {
  it.each([
    ["2026-11-18", "2027-01"],
    ["2026-12-31", "2027-02"],
  ])(
    "pays the %s night and substitution once in %s after a step, hours and insurance change",
    (date, period) => {
      const changed = {
        ...forecastProfile,
        weeklyMinutes: 1800,
        tariff: { ...forecastProfile.tariff!, payLevel: 5 as const },
      };
      const profile: UserProfile = {
        ...changed,
        employmentTimeline: [forecastProfile, changed].map((p, i) => ({
          effectiveFrom: i ? "2027-01-01" : null,
          data: remunerationDataFromLegacy(p),
          employment: employmentDataFromProfile(p),
          revision: 1,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        })),
      };
      const old = automatedSettings("2026-01");
      const settings = {
        ...old,
        month: "2027-01",
        profile: { ...old.profile, healthAdditionalRateBps: 350 },
      };
      const entries = [
        forecastShift({ id: "claim", date, substitutionBonusCents: 7551 }),
        forecastShift({ id: "current", date: period + "-15", substitutionBonusCents: 9200 }),
      ];
      const preferences = setSalaryPaymentLag(DEFAULT_SALARY_PAYMENT_PREFERENCES, "2027-01", 2);
      const timeline = [savedNet(old), savedNet(settings)];
      const data = input({
        period,
        entries,
        profile,
        salaryPaymentPreferences: preferences,
        netPayTimeline: timeline,
        referenceDate: period + "-22",
      });
      const ctx = {
        entries,
        tariffDecisions: [],
        workPatternSettings: data.workPatternSettings,
        resolver: bundledRuleResolver,
      };
      const projection = salaryPaymentInput(period, profile, ctx, preferences, "PAYOUT");
      const claim = projection.sources.find((s) => s.month === date.slice(0, 7))!;
      const current = projection.sources.find((s) => s.month === period)!;
      expect(claim.profile.tariff?.payLevel).toBe(4);
      expect(current.profile.tariff?.payLevel).toBe(5);
      expect(current.profile.weeklyMinutes).toBe(1800);
      expect(projection.pay.substitutionBonuses).toEqual([
        { shiftId: "claim", date, amountCents: 7551 },
      ]);
      expect(projection.pay.timePremiumAmount).toBe(claim.pay.timePremiumAmount);
      expect(projection.pay.personalBaseAmount).toBe(current.pay.personalBaseAmount);
      const forecast = prepareAutomaticNetPay(period, settings, profile, ctx, {
        preferences,
        perspective: "PAYOUT",
        sourceSettings: timeline,
      });
      expect(forecast.result).toMatchObject({ status: "available" });
      if (forecast.result.status !== "available") return;
      const gross = projection.pay.estimatedGrossAmount!;
      expect(forecast.result.pay.amounts.grossCents).toBe(Math.round(gross * 100));
      const report = build(data);
      const view = reportView(report);
      expect(view.gross).toBe(gross);
      expect(current.pay.personalBaseAmount).toBe(3310.07);
      expect(forecast.result.pay.socialInsurance.healthCents).toBe(31793);
      if (period === "2027-02") {
        expect(claim.pay.shiftBreakdowns?.[0]?.premiumLines).toMatchObject([
          { key: "night", minutes: 480, amount: 36.45 },
          { key: "holiday", minutes: 360, amount: 47.84 },
          { key: "preholiday", minutes: 180, amount: 23.92 },
        ]);
        expect([gross, forecast.result.pay.netCents]).toEqual([3623.78, 243284]);
      } else {
        expect([gross, forecast.result.pay.netCents]).toEqual([3552.02, 236108]);
      }
      expect(view.net).toBe(forecast.result.pay.netCents / 100);
      const request = {
        month: period,
        profile,
        settings,
        annualPayments: [],
        context: ctx,
        payment: { preferences, perspective: "PAYOUT" as const, sourceSettings: timeline },
      };
      const steps = prepareAnalysisSalarySteps(request, analysisSalaryKey(request));
      let step = steps.next();
      while (!step.done) step = steps.next();
      expect(step.value.projection?.pay.estimatedGrossAmount).toBe(view.gross);
      expect(step.value.forecast?.result).toEqual(forecast.result);
      const expected =
        Math.round(
          (projection.pay.allowanceAmount +
            projection.pay.careAllowanceAmount +
            projection.pay.tvoedAllowanceAmount) *
            100 +
            7551,
        ) / 100;
      expect(view.allowances).toBe(expected);
      expect(reportToHtml(report)).toContain(reportMoney(expected));
      expect(reportToHtml(report)).toContain(reportMoney(gross));
      expect(reportToHtml(report)).toContain("vorläufig");
    },
  );
  it("counts a zero payout but never fills missing payouts with earned pay", () => {
    const rows: ReportRow[] = [];
    appendReportData(rows, "Jahresauswertung", "2027", "Jahresübersicht", {
      estimatedGrossAmount: 9000,
      availablePayMonthCount: 12,
    });
    for (let month = 1; month <= 12; month++) {
      const period = "2027-" + String(month).padStart(2, "0");
      appendReportData(
        rows,
        "Gehaltsprognose",
        period,
        "Bruttoschätzung",
        month <= 3
          ? { available: true, estimatedGrossAmount: [3100.31, 3220.52, 0][month - 1] }
          : { status: "Nicht verfügbar" },
      );
    }
    const report = { period: "2027", createdAt: "2027-01-15T00:00:00Z", rows };
    expect(reportView(report)).toMatchObject({ gross: 6320.83, payCount: 3 });
    const historical = {
      ...report,
      period: "2026",
      rows: rows.map((row) => ({ ...row, period: row.period.replace("2027", "2026") })),
    };
    expect(reportView(historical)).toMatchObject({ gross: 9000, payCount: 12 });
    expect(
      reportView({
        ...report,
        rows: rows.map((row) =>
          row.section === "Gehaltsprognose" ? { ...row, value: "Nicht verfügbar" } : row,
        ),
      }),
    ).toMatchObject({ gross: null, payCount: 0 });
  });
  it("reports paid holiday sickness and both prior-year bonuses once in February", () => {
    const period = "2027-02";
    const entries = [
      forecastShift({
        id: "sick",
        date: "2026-12-25",
        type: "SICK",
        allDay: true,
        startTime: null,
        endTime: null,
        breakMinutes: 0,
        absencePay: {
          ...EMPTY_ABSENCE_PAY,
          day: "PAID",
          workdaysPerWeek: 5,
          referenceCents: 97500,
        },
      }),
      forecastShift({ id: "first", date: "2026-12-05", substitutionBonusCents: 7551 }),
      forecastShift({ id: "second", date: "2026-12-06", substitutionBonusCents: 2001 }),
      forecastShift({ id: "current", date: "2027-02-01" }),
    ];
    const data = input({
      period,
      profile: forecastProfile,
      entries,
      salaryPaymentPreferences: setSalaryPaymentLag(
        DEFAULT_SALARY_PAYMENT_PREFERENCES,
        "2027-01",
        2,
      ),
      netPayTimeline: [savedNet(automatedSettings("2026-01"))],
    });
    const report = build(data);
    expect(value(report, "Gehaltsprognose", "absencePayAmount", period)).toEqual("15");
    const view = reportView(report);
    // Pflege- und Tarifzulage, U/K, zwei Einspringzulagen
    expect(view.allowances).toBe((14182 + 2500 + 1500 + 7551 + 2001) / 100);
    expect(view.net).toBeGreaterThan(0);
    expect(reportToHtml(report)).toContain(reportMoney(view.allowances));
  });
  it("exports standby cash, valuation and proposed leave as separate financial facts", () => {
    const entry = forecastShift({
      date: "2026-07-07",
      startTime: "06:00",
      endTime: "14:00",
      breakMinutes: 0,
      specialDuty: {
        ...newSpecialDuty("STANDBY", "06:00", "14:00", "Europe/Berlin"),
        version: 2,
        standbyLevel: "II",
        settlement: "PAY",
        standbyAgreement: { ...newStandbyAgreement("TVOED_K"), rule: "STANDARD" },
      },
    });
    const report = build({
      period: "2026-07",
      profile: forecastProfile,
      entries: [entry],
      netPayTimeline: [savedNet(automatedSettings("2026-01"))],
    });
    expect(reportView(report).specialDuties).toBe(139.74);
    expect(reportView(report).net).not.toBeNull();
    expect(
      report.rows.some(
        (row) => row.field.endsWith("standbyPay.weightedMinutes") && row.value === "360",
      ),
    ).toBe(true);
    expect(
      report.rows.some(
        (row) => row.field.endsWith("standbyPay.actualMinutes") && row.value === "480",
      ),
    ).toBe(true);
    expect(reportToHtml(report)).toContain("Bereitschaftsvergütung");
    expect(reportToCsv(report)).not.toContain("139,74");
  });
  it("includes completed daytime callout pay once in the financial report", () => {
    const entry = forecastShift({
      date: "2026-07-07",
      startTime: "06:00",
      endTime: "18:00",
      breakMinutes: 0,
      specialDuty: {
        ...newSpecialDuty("ON_CALL", "06:00", "18:00", "Europe/Berlin"),
        settlement: "PAY",
        calloutsComplete: true,
        callouts: [
          { kind: "REMOTE", start: 600, end: 625, departure: 600, returned: 625, breakMinutes: 0 },
        ],
      },
    });
    const report = build({
      period: "2026-07",
      profile: forecastProfile,
      entries: [entry],
      netPayTimeline: [savedNet(automatedSettings("2026-01"))],
    });
    expect(reportView(report).specialDuties).toBeGreaterThan(48.06 + 24.03);
    expect(reportView(report).net).not.toBeNull();
    expect(
      report.rows.some(
        (row) => row.field.endsWith("calloutPay.actualMinutes") && row.value === "25",
      ),
    ).toBe(true);
    expect(
      report.rows.some((row) => row.field.endsWith("calloutPay.paidMinutes") && row.value === "60"),
    ).toBe(true);
    expect(reportToHtml(report)).toContain("Bereitschaftsvergütung");
    expect(reportToCsv(report)).not.toContain("Einsatzvergütung");
  });
  it("exports on-call flat rates with taxable gross and a separate financial component", () => {
    const entry = forecastShift({
      date: "2026-07-07",
      startTime: "06:00",
      endTime: "18:00",
      breakMinutes: 0,
      specialDuty: {
        ...newSpecialDuty("ON_CALL", "06:00", "18:00", "Europe/Berlin"),
        calloutsComplete: true,
      },
    });
    const report = build({
      period: "2026-07",
      profile: forecastProfile,
      entries: [entry],
      netPayTimeline: [savedNet(automatedSettings("2026-01"))],
    });
    expect(value(report, "Gehaltsprognose", "specialDutyAmount", "2026-07")).toBe("48,06");
    expect(reportView(report).specialDuties).toBe(48.06);
    expect(reportView(report).net).not.toBeNull();
    expect(report.rows.find((row) => row.field === "specialDutyAmount")?.label).toContain(
      "Bereitschaftsvergütung",
    );
    expect(reportToCsv(report)).not.toContain("48,06");
    expect(reportToHtml(report)).toContain("Bereitschaftsvergütung");
    const open = build({
      period: "2026-07",
      profile: forecastProfile,
      entries: [{ ...entry, specialDuty: { ...entry.specialDuty!, calloutsComplete: false } }],
    });
    expect(reportView(open).gross).toBeGreaterThan(0);
    expect(reportView(open).grossPartial).toBe(true);
    expect(reportView(open).net).toBeNull();
    expect(reportToHtml(open)).toContain("Bekanntes Brutto");
    expect(reportView(open).specialDutyNote).toContain("Bestätige noch");
    expect(reportToHtml(open)).toContain("Bestätige noch");
  });
  it("includes the unsaved tariff forecast consistently in monthly gross, net and the annual total", () => {
    const base = input({
      profile: forecastProfile,
      entries: [],
      period: "2026-11",
      netPayTimeline: [savedNet(automatedSettings("2026-01"))],
    });
    const annual = annualSalaryForecast(2026, base.profile, {
      ...base,
      resolver: base.ruleResolver,
    });
    const monthly = build(base);
    const yearly = build({ ...base, period: "2026" });
    const bonus = String(annual.proposal!.grossCents / 100).replace(".", ",");
    expect(value(monthly, "Gehaltsprognose", "annualPaymentAmount", "2026-11")).toBe(bonus);
    expect(value(yearly, "Gehaltsprognose", "annualPaymentAmount", "2026-11")).toBe(bonus);
    expect(value(yearly, "Jahresauswertung", "annualPaymentAmount", "2026")).toBe(bonus);
    expect(value(monthly, "Netto-Prognose", "annualPayment.netIncluded", "2026-11")).toBe("Ja");
    expect(reportToHtml(monthly)).toContain("Jahressonderzahlung");
    expect(value(yearly, "Gehaltsprognose", "annualPaymentAmount", "2026-12")).toBeUndefined();
  });

  it.each<readonly [string, UserProfile, number]>([
    [
      "TVAöD",
      {
        ...forecastProfile,
        tariff: null,
        nursingTrainingTariff: { trainingYear: 3, sector: "BT_K", tariffRegion: "OTHER" },
      },
      148804,
    ],
    [
      "TVA-L",
      {
        ...forecastProfile,
        tariff: null,
        tvalPflegeTariff: {
          trainingYear: 3,
          universityRegion: "WEST",
          employerScope: "SECTION_43",
        },
      },
      153235,
    ],
  ])(
    "uses the corrected automatic %s amount in monthly and annual exports after clearing own pay",
    (_, selected, expected) => {
      const initial = automatedSettings("2026-01");
      const base = input({
        profile: selected,
        entries: [],
        period: "2026-11",
        netPayTimeline: [savedNet(initial)],
      });
      const monthly = build(base),
        yearly = build({ ...base, period: "2026" });
      const valueText = String(expected / 100).replace(".", ",");
      expect(value(monthly, "Gehaltsprognose", "annualPaymentAmount", "2026-11")).toBe(valueText);
      expect(value(yearly, "Jahresauswertung", "annualPaymentAmount", "2026")).toBe(valueText);
      expect(value(monthly, "Netto-Prognose", "annualPayment.netIncluded", "2026-11")).toBe("Ja");
      expect(reportToHtml(monthly)).not.toContain("3.818,16");
      expect(reportToHtml(yearly)).not.toContain("3.818,16");
    },
  );
  const period = "2026-07";
  const netInput = {
    period,
    profile: forecastProfile,
    entries: [forecastShift()],
    tariffDecisions: [
      {
        month: period,
        allowanceStatus: "NONE" as const,
        revision: 1,
        confirmedAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
    ],
    netPayTimeline: [savedNet(automatedSettings(period))],
  };
  it("exportiert identische Netto-Beträge, Steuerabzüge und Zuschlagsdaten wie die App", () => {
    const data = input(netInput);
    const monthly = calculateMonthlyAnalysis(
      period,
      data.entries,
      data.profile,
      data.tariffDecisions,
      data.workPatternSettings,
      data.ruleResolver,
    );
    if (!monthly.pay.ok) throw new Error("Brutto-Basis fehlt");
    const expected = calculateAutomaticNetPayForecast(
      {
        month: period,
        profile: data.profile,
        settings: data.netPayTimeline![0].settings,
        shifts: monthly.monthShifts,
        pay: monthly.pay.value,
      },
      data.ruleResolver,
    );
    if (expected.result.status !== "available") throw new Error(expected.result.reason);
    const report = build(netInput);
    expect(value(report, "Netto-Prognose", "result.pay.netCents", period)).toBe(
      String(expected.result.pay.netCents / 100).replace(".", ","),
    );
    expect(value(report, "Netto-Prognose", "result.pay.tax.wageTaxCents", period)).toBe(
      String(expected.result.pay.tax.wageTaxCents / 100).replace(".", ","),
    );
    expect(value(report, "Netto-Grundlagen", "settings.profile.taxClass", period)).toBe("1");
    expect(reportToCsv(report)).not.toContain('"Netto-Prognose"');
    expect(reportToHtml(report)).toContain("Netto geschätzt");
    expect(reportToHtml(report)).toContain("Steuern");
  });
  it("enthält bestätigte Sonderzahlungen im Monatsbrutto und kennzeichnet fehlende Jahresgrundlagen im PDF", () => {
    const initial = automatedSettings(period);
    const withBonus = {
      ...initial,
      automation: {
        ...initial.automation!,
        annualPayments: [{ revision: 1, payoutMonth: period, grossCents: 360_000, netBasis: null }],
      },
    };
    const baseline = build(netInput);
    const data = { ...netInput, netPayTimeline: [savedNet(withBonus)] };
    const actual = build(data);
    const gross = (document: ReportDocument) =>
      Number(value(document, "Gehaltsprognose", "estimatedGrossAmount", period)?.replace(",", "."));
    expect(Math.round((gross(actual) - gross(baseline)) * 100)).toBe(360_000);
    expect(reportToHtml(actual)).toContain("Netto ohne Sonderzahlung");
    expect(reportToHtml(actual)).toContain("Jahresgrundlagen ergänzen");
    const yearly = build({ ...data, period: "2026" });
    expect(value(yearly, "Jahresauswertung", "availableNetMonthCount", "2026")).toBe("6");
    expect(reportView(yearly).monthly[6].net).toBeGreaterThan(0);
    expect(reportToHtml(yearly)).toContain("Jahresgrundlagen ergänzen");
  });
  it("verwendet eine neue datierte Netto-Konfiguration erst ab ihrem Gültigkeitsmonat", () => {
    const first = automatedSettings("2026-01");
    const second = {
      ...automatedSettings("2026-08"),
      profile: { ...first.profile, taxClass: 3 as const },
    };
    const timeline = [savedNet(second), savedNet(first)];
    expect(
      value(
        build({ ...netInput, netPayTimeline: timeline }),
        "Netto-Grundlagen",
        "settings.profile.taxClass",
        period,
      ),
    ).toBe("1");
    expect(
      value(
        build({ ...netInput, period: "2026-08", netPayTimeline: timeline }),
        "Netto-Grundlagen",
        "settings.profile.taxClass",
      ),
    ).toBe("3");
  });
  it("weist fehlende oder nur zukünftige Netto-Angaben ohne Nullbetrag aus", () => {
    for (const netPayTimeline of [[], [savedNet(automatedSettings("2026-09"))]]) {
      const report = build({ ...netInput, netPayTimeline });
      expect(value(report, "Netto-Prognose", "netCents", period)).toBe("Nicht verfügbar");
      expect(value(report, "Netto-Prognose", "status", period)).toBe("Nicht verfügbar");
    }
  });
  it("bewahrt den Grund einer nicht unterstützten Netto-Berechnung", () => {
    const settings = { ...automatedSettings(period), specialCases: ["PRIVATE_INSURANCE" as const] };
    const report = build({ ...netInput, netPayTimeline: [savedNet(settings)] });
    expect(value(report, "Netto-Prognose", "result.status", period)).toBe("Nicht verfügbar");
    expect(value(report, "Netto-Prognose", "result.reason", period)).toBeTruthy();
    expect(value(report, "Netto-Prognose", "netCents", period)).toBe("Nicht verfügbar");
  });
  it("summiert im Jahr nur verfügbare Netto-Monate und nennt die Abdeckung", () => {
    const report = build({ ...netInput, period: "2026" });
    const netRows = report.rows.filter(
      (row) => row.section === "Netto-Prognose" && row.field === "result.pay.netCents",
    );
    expect(netRows).toHaveLength(6);
    expect(value(report, "Jahresauswertung", "availableNetMonthCount", "2026")).toBe("6");
    const expected =
      Math.round(netRows.reduce((sum, row) => sum + Number(row.value.replace(",", ".")), 0) * 100) /
      100;
    expect(value(report, "Jahresauswertung", "netCents", "2026")).toBe(
      String(expected).replace(".", ","),
    );
    expect(
      report.rows.find((row) => row.record === "Netto-Prognose" && row.field === "reason")?.value,
    ).toContain("6 von 12 Monaten");
  });
  it("zeigt bei einem Jahr ohne Netto-Grundlagen keine erfundene Jahressumme", () => {
    const report = build({ ...netInput, period: "2026", netPayTimeline: [] });
    expect(value(report, "Jahresauswertung", "netCents", "2026")).toBe("Nicht verfügbar");
    expect(value(report, "Jahresauswertung", "availableNetMonthCount", "2026")).toBe("0");
  });
});

describe("vollständige Berichtsdaten", () => {
  it.each(["2026-08", "2026"])(
    "keeps routine readiness in the exported scope instead of warning totals (%s)",
    (period) => {
      const entries = [
        shift("standby", "2026-08-03", {
          startTime: "08:00",
          endTime: "12:00",
          breakMinutes: 0,
          specialDuty: newSpecialDuty("STANDBY", "08:00", "12:00", "Europe/Berlin"),
        }),
      ];
      const report = build({ period, entries });
      const section = period.length === 4 ? "Jahresauswertung" : "Auswertung";
      expect(Number(value(report, section, "warningCount", period))).toBe(0);
      expect(Number(value(report, section, "scopeCount", period))).toBe(1);
      expect(Number(value(report, section, "prerequisiteCount", period))).toBe(0);
      const html = reportToHtml(report);
      expect(html).toContain("Prüfumfang bei Bereitschaften eingeschränkt");
      expect(html).not.toContain("Angaben in der App ergänzen");
      if (period.length !== 4)
        expect(
          report.rows.some((row) => row.section === section && row.field.startsWith("scopeNotes.")),
        ).toBe(true);
    },
  );
  it("enthält Arbeitszeit, Profil, Prognose und sämtliche gespeicherten Dienstfelder", () => {
    const entry = shift("a", "2026-08-03", {
      location: { name: "Klinik", address: "Straße 2", latitude: 51, longitude: 7 },
    });
    const report = build({ entries: [entry] });
    expect(value(report, "Arbeitszeit", "actualMinutes")).toBe("450");
    expect(value(report, "Gehaltsprognose", "estimatedGrossAmount")).toBe("5000");
    expect(value(report, "Profil", "displayName")).toBe("Müller");
    expect(value(report, "Dienste und Abwesenheiten", "location.address")).toBe("Straße 2");
    expect(value(report, "Dienste und Abwesenheiten", "note")).toBe("Übergabe; Zimmer 2");
    expect(
      report.rows
        .filter((row) => row.section === "Dienste und Abwesenheiten")
        .map((row) => row.field),
    ).toEqual(expect.arrayContaining(Object.keys(entry).filter((key) => key !== "location")));
  });
  it("exportiert Termine und Abwesenheiten, aber keine gelöschten oder fremden Monatseinträge", () => {
    const appointment: CalendarEntry = {
      ...shift("termin", "2026-08-03"),
      kind: "APPOINTMENT",
      allDay: false,
      title: "Besprechung",
      recurrence: { frequency: "WEEK", interval: 1 },
    };
    const report = build({
      entries: [
        shift("deleted", "2026-08-04", { deletedAt: "2026-08-05" }),
        shift("other", "2026-07-31"),
        shift("vacation", "2026-08-05", {
          type: "VACATION",
          startTime: null,
          endTime: null,
          breakMinutes: 0,
        }),
        appointment,
      ],
    });
    expect(value(report, "Termine", "recurrence.frequency")).toBe("Woche");
    expect(value(report, "Dienste und Abwesenheiten", "type")).toBe("Urlaub");
    expect(
      report.rows.some(
        (row) => row.record.endsWith(" · deleted") || row.record.endsWith(" · other"),
      ),
    ).toBe(false);
  });
  it("enthält sämtliche Prüfhinweise auch bei kritischen Schichten", () => {
    const report = build({
      entries: [
        shift("long", "2026-08-03", { startTime: "06:00", endTime: "22:00", breakMinutes: 0 }),
      ],
    });
    expect(Number(value(report, "Auswertung", "criticalCount"))).toBeGreaterThan(0);
    expect(
      report.rows.some(
        (row) =>
          row.section === "Auswertung" &&
          row.field.startsWith("issues.") &&
          row.field.endsWith(".description"),
      ),
    ).toBe(true);
  });
  it("enthält Tarifgrundlagen, Zuschlagspositionen und Zulagenprüfung", () => {
    const report = build({
      profile: {
        ...profile,
        manualMonthlyGrossCents: null,
        tariff: {
          payGroup: "P8",
          payLevel: 4,
          sector: "BT_K",
          tariffRegion: "OTHER",
          fullTimeWeeklyMinutes: 2310,
        },
      },
      entries: [
        shift("night", "2026-08-03", { type: "NIGHT", startTime: "22:00", endTime: "06:00" }),
      ],
    });
    expect(
      Number(value(report, "Gehaltsprognose", "timePremiumAmount")?.replace(",", ".")),
    ).toBeGreaterThan(0);
    expect(report.rows.some((row) => row.field === "shiftBreakdowns.0.premiumLines.0.amount")).toBe(
      true,
    );
    expect(report.rows.some((row) => row.field.startsWith("assessment.criteria."))).toBe(true);
  });
  it("zeigt fehlende Gehaltsgrundlagen explizit statt null Euro", () => {
    const report = build({ profile: { ...profile, manualMonthlyGrossCents: null } });
    expect(value(report, "Gehaltsprognose", "status")).toBe("Nicht verfügbar");
    expect(value(report, "Gehaltsprognose", "estimatedGrossAmount")).toBe("Nicht verfügbar");
  });
  it("bleibt bei fehlenden Regeln exportierbar und kennzeichnet die Grenzen", () => {
    const missing: RuleResolver = {
      ...bundledRuleResolver,
      resolveHoliday: (date) => ({
        ok: false,
        error: {
          code: "RULE_PACKAGE_NOT_FOUND",
          kind: "HOLIDAY",
          packageId: "missing",
          effectiveDate: date,
          message: "Feiertagsstand fehlt",
        },
      }),
    };
    const report = build({ ruleResolver: missing });
    expect(value(report, "Arbeitszeit", "status")).toBe("Nicht verfügbar");
    expect(value(report, "Auswertung", "status")).toBe("Nicht verfügbar");
    expect(value(report, "Dienste und Abwesenheiten", "id")).toBe("a");
    expect(value(report, "Schichtstatistik", "totalMinutes")).toBe("450");
  });
  it("exportiert zwölf Monate mit Jahresübersicht und markiert Testdaten", () => {
    const report = build({ period: "2026", testMonths: ["2026-08", "2025-08"] });
    expect(
      new Set(
        report.rows.filter((row) => row.section === "Gehaltsprognose").map((row) => row.period),
      ).size,
    ).toBe(12);
    expect(value(report, "Jahresauswertung", "estimatedGrossAmount", "2026")).toBe("60000");
    expect(value(report, "Bericht", "testMonths.0", "2026")).toBe("2026-08");
    expect(report.rows.some((row) => row.value === "2025-08")).toBe(false);
  });
  it.each(["2026-00", "2026-13", "2026-08-03", "1899", "abcd"])(
    "weist ungültigen Zeitraum %s zurück",
    (period) => {
      expect(() => build({ period })).toThrow();
    },
  );
});

describe("PDF und CSV aus demselben Datenbestand", () => {
  const rows: ReportRow[] = [];
  appendReportData(rows, "Termine", "2026-08", "Termin", {
    title: 'Übung; "Team"\nZeile 2',
    note: '<script>alert("x")</script>',
    amount: 12.5,
    balanceMinutes: -30,
    special: "=HYPERLINK(1)",
    blank: null,
  });
  const entry: ReportEntry = {
    date: "2026-08-03",
    title: 'Übung; "Team"\nZeile 2',
    kind: "APPOINTMENT",
    typeLabel: "Termin",
    color: "#123456",
    allDay: false,
    startTime: "08:00",
    endTime: "16:00",
    nextDay: false,
    breakMinutes: null,
    durationMinutes: 480,
    creditMinutes: null,
  };
  const report: ReportDocument = {
    period: "2026-08",
    createdAt: "2026-08-15",
    rows,
    entries: [entry],
  };
  it("nutzt BOM, Semikolon, CRLF, deutsche Zahlen und korrektes Quoting", () => {
    const csv = reportToCsv(report);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Übung; ""Team""\nZeile 2"');
    expect(csv).toContain('"8,00"');
    expect(csv).toContain("\r\n");
    expect(csv).not.toContain("Nicht hinterlegt");
    expect(csv).not.toContain("Schlüssel");
  });
  it.each(["=1+1", "+SUM(1)", "@SUM(1)", "-cmd", "\t=1", "\r@SUM(1)"])(
    "neutralisiert Excel-Formeln %s",
    (text) => {
      const dangerous: ReportRow[] = [];
      appendReportData(dangerous, text, "2026-08", text, { note: text });
      expect(
        reportToCsv({ ...report, rows: dangerous, entries: [{ ...entry, title: text }] }),
      ).toContain(`"'${text}"`);
    },
  );
  it("escaped sämtliche Nutzereingaben im offlinefähigen PDF-HTML", () => {
    const output = reportToHtml({
      ...report,
      entries: [{ ...entry, title: '<script>alert("x")</script>' }, entry],
    });
    expect(output).toContain("&lt;script&gt;");
    expect(output).not.toContain("<script>");
    expect(output).toContain("Übung; &quot;Team&quot;");
    expect(output).not.toContain("Schlüssel");
    expect(output).toContain("Nicht verfügbar");
    expect(output).toContain("Keine Lohnabrechnung");
    expect(output).toContain("table-header-group");
    expect(output).not.toContain("https://");
  });
  it("erhält verschachtelte Listen, Karten, leere Listen und Nullwerte", () => {
    const nested: ReportRow[] = [];
    appendReportData(nested, "Details", "2026", "Datensatz", {
      distribution: new Map([["NIGHT", 3]]),
      items: [{ amount: 5.25 }],
      empty: [],
      unknown: null,
    });
    expect(nested.map((row) => [row.field, row.value])).toEqual([
      ["distribution.NIGHT", "3"],
      ["items.0.amount", "5,25"],
      ["empty", "Keine"],
      ["unknown", "Nicht hinterlegt"],
    ]);
  });
});
describe("Grenzen und Vollständigkeit", () => {
  it("grenzt Standard, Kompakt und Gehalt ab, ohne technische oder abgeschaltete Daten auszugeben", () => {
    const report = build();
    const standard = reportToHtml(report);
    const compact = reportToHtml(report, { layout: "compact", includeSalary: true });
    const privateReport = reportToHtml(report, { layout: "standard", includeSalary: false });
    expect(standard.match(/<article /g)).toHaveLength(2);
    expect(compact.match(/<article /g)).toHaveLength(1);
    expect(compact).toContain("Dein Monatsplan");
    expect(privateReport).not.toContain("Gehaltsprognose");
    expect(privateReport).not.toContain("5.000,00");
    expect(privateReport).not.toContain("Grundgehalt");
    expect(standard).not.toContain("createdAt");
    expect(standard).not.toContain("shiftBreakdowns");
    expect(standard).not.toContain("Übergabe; Zimmer 2");
  });
  it("exportiert eine CSV-Zeile pro Eintrag und trennt Urlaubsgutschriften von Dienstzeiten", () => {
    const report = build({
      entries: [
        shift("work", "2026-08-03"),
        shift("vacation", "2026-08-05", {
          type: "VACATION",
          startTime: null,
          endTime: null,
          breakMinutes: 0,
        }),
      ],
    });
    const csv = reportToCsv(report);
    expect(csv.trim().split("\r\n")).toHaveLength(3);
    expect(report.entries?.find((entry) => entry.date === "2026-08-05")?.creditMinutes).toBe(462);
    expect(csv).toContain('"7,50";""');
    expect(csv).toContain('"";"7,70"');
    expect(csv).not.toContain("Netto");
    expect(csv).not.toContain('"revision"');
  });
  it("verwendet die echte Zeitumstellung und kennzeichnet das Ende am Folgetag", () => {
    const entries = reportEntries(
      [shift("night", "2026-10-24", { type: "NIGHT", startTime: "22:00", endTime: "06:00" })],
      profile,
      bundledRuleResolver,
    );
    expect(entries[0].durationMinutes).toBe(510);
    expect(entries[0].nextDay).toBe(true);
    expect(
      reportToCsv({ period: "2026-10", createdAt: "2026-10-12", rows: [], entries }),
    ).toContain('"Ja";"30";"8,50"');
  });
  it("vergibt die Tagesgutschrift bei mehrfachen Abwesenheiten nur einmal", () => {
    const entries = reportEntries(
      [
        shift("vacation", "2026-08-05", { type: "VACATION", startTime: null, endTime: null }),
        shift("sick", "2026-08-05", { type: "SICK", startTime: null, endTime: null }),
        shift("sick2", "2026-08-05", { type: "SICK", startTime: null, endTime: null }),
      ],
      profile,
      bundledRuleResolver,
    );
    expect(entries.map((entry) => entry.creditMinutes)).toEqual([0, 462, 0]);
  });
  it("begrenzt volle Monate auf drei PDF-Seiten und erhält alle CSV-Einträge", () => {
    const report = build();
    const first = report.entries![0];
    const sixty = { ...report, entries: Array.from({ length: 60 }, () => first) };
    expect(reportToHtml(sixty).match(/<article /g)).toHaveLength(3);
    const crowded = { ...report, entries: [...sixty.entries, first] };
    expect(reportToHtml(crowded).match(/<article /g)).toHaveLength(2);
    expect(reportToHtml(crowded)).toContain("PDF tagesweise verdichtet");
    expect(reportToCsv(crowded).trim().split("\r\n")).toHaveLength(62);
  });
  it("zeigt zwölf Monatszeilen und kennzeichnet nur teilweise verfügbare Jahresprognosen", () => {
    const report = build({ period: "2026" });
    const output = reportToHtml(report, { layout: "compact", includeSalary: true });
    expect(output.match(/<article /g)).toHaveLength(1);
    expect(output).toContain("12 Monate im Überblick");
    expect(output).toContain("Brutto: 12/12 Monate verfügbar");
    expect(output).toContain("Netto: 0/12 Monate verfügbar");
    expect(output).toContain("Nicht verfügbar");
    expect(output).not.toContain("Netto-Grundlagen");
  });
  it("kennzeichnet fehlendes Jahresgehalt und Zulagen statt unbekannte Werte auf null Euro zu setzen", () => {
    const report = build({
      period: "2026",
      profile: { ...profile, manualMonthlyGrossCents: null },
    });
    expect(value(report, "Jahresauswertung", "estimatedGrossAmount", "2026")).toBe(
      "Nicht verfügbar",
    );
    expect(value(report, "Jahresauswertung", "premiumAmount", "2026")).toBe("Nicht verfügbar");
    expect(value(report, "Jahresauswertung", "availablePayMonthCount", "2026")).toBe("0");
    expect(value(report, "Gehaltsprognose", "timePremiumAmount")).toBe("Nicht verfügbar");
  });
  it("übersetzt keine Namen, Titel oder Notizen, die zufällig einem internen Schlüssel entsprechen", () => {
    const rows: ReportRow[] = [];
    appendReportData(rows, "Dienste und Abwesenheiten", "2026-08", "Dienst", {
      title: "SHIFT",
      note: "NONE",
      name: "UNKNOWN",
      notification: { amount: 30, unit: "MINUTE", direction: "BEFORE", reference: "START" },
    });
    expect(rows.find((row) => row.field === "title")?.value).toBe("SHIFT");
    expect(rows.find((row) => row.field === "note")?.value).toBe("NONE");
    expect(rows.find((row) => row.field === "name")?.value).toBe("UNKNOWN");
    expect(rows.find((row) => row.field === "notification.amount")?.unit).toBe("");
    expect(rows.find((row) => row.field === "notification.unit")?.value).toBe("Minute");
  });
  it("stellt Arbeitszeiten in der PDF-Zusammenfassung als Stunden und Minuten dar", () => {
    const output = reportToHtml(build());
    expect(output).toContain("Erfasste Kontozeit");
    expect(output).toContain("7:30 h");
    expect(output).not.toContain("<h2>Profil");
  });
  it("exportiert Zulagenbestätigungen und leere Monate ohne Einträge zu erfinden", () => {
    const report = build({
      entries: [],
      tariffDecisions: [
        {
          month: "2026-08",
          allowanceStatus: "NONE",
          revision: 1,
          confirmedAt: "2026-08-01",
          updatedAt: "2026-08-01",
        },
      ],
    });
    expect(value(report, "Tarifbestätigung", "allowanceStatus")).toBe("Keine");
    expect(value(report, "Kalendereinträge", "status")).toBe("Keine Einträge");
    expect(value(report, "Gehaltsprognose", "estimatedGrossAmount")).toBe("5000");
  });
});

describe("PDF und App mit gleicher Bedeutung", () => {
  function netPresentationReport(period: string): ReportDocument {
    const rows: ReportRow[] = [];
    const month = period.length === 4 ? `${period}-01` : period;
    const year = Number(period.slice(0, 4));
    appendReportData(rows, "Netto-Prognose", month, "Netto", {
      result: {
        status: "available",
        pay: {
          netCents: 314152,
          calculationBasis: {
            payrollYear: year,
            rulesYear: 2026,
            status: year === 2027 ? "PREVIOUS_YEAR_ESTIMATE" : "VERIFIED",
          },
        },
      },
    });
    if (period.length === 4)
      appendReportData(rows, "Jahresauswertung", period, "Netto", {
        netCents: 314152,
        availableNetMonthCount: 1,
      });
    return { period, rows, createdAt: "2026-10-15", entries: [] };
  }

  it.each(["2027-01", "2027"])(
    "bewahrt Vorläufigkeit, Regelstand und angemessene Netto-Genauigkeit für %s",
    (period) => {
      const report = netPresentationReport(period);
      for (const layout of ["standard", "compact"] as const) {
        const output = reportToHtml(report, { layout, includeSalary: true });
        expect(output).toContain("2027 vorläufig · Lohnsteuer nach Stand 2026");
        expect(output).toContain("3.140 €");
        expect(output).not.toContain("3.141,52");
        expect(reportToHtml(report, { layout, includeSalary: false })).not.toContain(
          "2027 vorläufig",
        );
      }
      expect(value(report, "Netto-Prognose", "result.pay.netCents", "2027-01")).toBe("3141,52");
    },
  );

  it("zeigt ein verifiziertes Netto weiter centgenau ohne Vorjahreshinweis", () => {
    const output = reportToHtml(netPresentationReport("2026-01"));
    expect(output).toContain("3.141,52 €");
    expect(output).not.toContain("vorläufig");
  });

  it.each(["2026-08", "2026"])(
    "trennt fehlende Prüfgrundlagen von Warnungen im Bericht %s",
    (period) => {
      const report = build({
        period,
        profile: { ...profile, allEmploymentWorkRecorded: null },
      });
      const section = period.length === 4 ? "Jahresauswertung" : "Auswertung";
      expect(value(report, section, "warningCount", period)).toBe("0");
      expect(Number(value(report, section, "prerequisiteCount", period))).toBeGreaterThan(0);
      const output = reportToHtml(report);
      expect(output).toContain("Prüfgrundlagen unvollständig");
      expect(output).not.toContain("Arbeitszeiten aus allen Jobs erfasst?");
    },
  );

  it.each([
    ["06:30", 540, true, 0],
    ["09:00", 720, true, 1],
    ["09:00", 720, false, 0],
  ] as const)(
    "gleicht die betriebliche Ruhezeit bei Folgedienst um %s Uhr ab",
    (startTime, minutes, enabled, expected) => {
      const workplace: WorkplaceData = {
        enabled,
        handled: true,
        exceptions: [],
        history: [
          {
            from: "2026-01-01",
            rules: {
              rest: {
                mode: "rest",
                source: "agreed",
                onRequest: false,
                minutes,
                duty: "regular",
                basis: "",
                compensation: "",
              },
            },
          },
        ],
      };
      const report = build({
        workplace,
        profile: { ...profile, industry: "HEALTHCARE", workplaceHistory: workplace.history },
        entries: [
          shift("late", "2026-08-03", { startTime: "14:00", endTime: "22:00" }),
          shift("early", "2026-08-04", { startTime }),
        ],
      });
      expect(report.checkMonths?.[0].counts.workplace).toBe(expected);
      expect(reportToHtml(report)).toContain(`Betriebsregeln: ${expected}`);
      const csv = reportChecksToCsv(report);
      expect(csv.split("\r\n").filter((line) => line.includes('"Betriebsregeln"'))).toHaveLength(
        expected,
      );
      if (startTime === "06:30") expect(csv).toContain("Ruhezeit");
      expect(reportToCsv(report)).not.toContain("Betriebsregeln");
    },
  );

  it.each(["2026-08", "2026"])("filtert Empfehlungen in allen Exporten für %s", (period) => {
    const report = build({
      period,
      entries: Array.from({ length: 7 }, (_, i) =>
        shift("day-" + i, "2026-08-" + String(i + 3).padStart(2, "0")),
      ),
    });
    expect(report.rows.some((row) => row.value === "PLANNING_7_DAYS")).toBe(false);
    expect(
      report.rows.some((row) => /checkCounts\.planning|weekendAssessment/.test(row.field)),
    ).toBe(false);
    expect(reportChecksToCsv(report)).not.toContain("Hinweise & Empfehlungen");
    for (const layout of ["standard", "compact"] as const) {
      const output = reportToHtml(report, { layout, includeSalary: true });
      expect(output).toContain("Dienstplan-Check");
      expect(output).not.toContain("Hinweise &amp; Empfehlungen");
    }
  });
});
