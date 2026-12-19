import { Temporal } from "@js-temporal/polyfill";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SQLiteDatabase } from "expo-sqlite";
import { forecastProfile, forecastShift } from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { calculateMonthlyCompliance } from "@/engine/compliance";
import { emptyWorkplaceData } from "@/domain/workplace-rules";
import { embeddedRuleCatalogRuntime } from "@/application/rule-catalog-runtime";
import { reportView } from "./report-view-data";
import { reportToHtml } from "./report-pdf";
import { reportChecksToCsv, reportToCsv } from "./report-formats";
import { prepareNativeReport } from "./report-native-export";

const mocks = vi.hoisted(() => ({ get: vi.fn(), read: vi.fn(), calculate: vi.fn(), csv: vi.fn() }));
vi.mock("@/features/analysis/monthly-rust-transport", () => ({
  getMonthlyRustTransport: mocks.get,
}));
vi.mock("@/features/analysis/monthly-rust-source", () => ({
  createStoredMonthlyRustInputReader: () => mocks.read,
}));
vi.mock("@/features/analysis/monthly-rust-finance", () => ({
  createMonthlyRustFinanceBridge: () => mocks.calculate,
}));
vi.mock("./report-native-format", () => ({ encodeReportCsvNative: mocks.csv }));
const db = {} as SQLiteDatabase;
const { resolver, diagnosis } = embeddedRuleCatalogRuntime(null);
const observed = Temporal.ZonedDateTime.from("2027-01-05T05:30+01:00[Europe/Berlin]");
const input = (period: string): Parameters<typeof prepareNativeReport>[1] => ({
  period,
  format: "PDF",
  options: { includeSalary: true, layout: "compact" },
  entries: [],
  profile: forecastProfile,
  ruleResolver: resolver,
  diagnosis,
  workplace: emptyWorkplaceData,
  training:
    period.length === 4 ? { status: "ready", error: null, profiles: [], shifts: [] } : undefined,
  observed,
  youthProtection: false,
  testMonths: [],
});
const sources = {
  WORK_PROFILE: {
    profileRow: {
      time_zone: forecastProfile.timeZone,
      weekly_minutes: forecastProfile.weeklyMinutes,
      updated_at: forecastProfile.updatedAt,
    },
  },
  YOUTH_PREFERENCE: null,
  TRAINING_PROFILES: [],
  TRAINING_SHIFT_DETAILS: [],
  TEST_MONTHS: [],
  NET_PAY_SETTINGS_TIMELINE: [{ month: "2026-01", settings_json: "{}" }],
  SALARY_PAYMENT_PREFERENCES: { value: '{"version":1,"periods":[]}' },
};
const ready = (value: unknown) => ({ sections: { exportReport: { state: "READY", value } } });
function pdf(period: string) {
  const createdAt = observed.toString();
  const original = reportView({ period, createdAt, rows: [] });
  const netDisplay = { euros: 3210, fractionDigits: 0, negativeZero: false };
  const view = {
    ...original,
    gross: 4333.33,
    net: 3214.56,
    netDisplay,
    netBasisNote: "Vorläufiger Tarifstand März 2027",
    monthly: original.monthly.map((month) => ({ ...month, net: 3214.56, netDisplay })),
  };
  return {
    format: "PDF",
    period,
    createdAt,
    view,
    entries: [],
    workingTimeTargets: [],
    checkSources: view.monthly.map(({ period: month }) => ({
      month,
      visible: null,
      ...(period.length === 4
        ? {
            annual: {
              month,
              complianceComplete: false,
              checkCounts: { legal: { criticalCount: 0, warningCount: 0, infoCount: 0 } },
            },
          }
        : {}),
    })),
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockReturnValue({
    reportExportVersion: 1,
    payrollContinuationVersion: 1,
    externalPayrollVersion: 1,
  });
  mocks.read.mockResolvedValue({ sources });
});
describe("iOS report artifacts from the finance queue", () => {
  it.each(["2026-12", "2027-01", "2027", "2028"])(
    "passes the exact payment inputs and displays native values in %s",
    async (period) => {
      const request = input(period);
      mocks.calculate.mockResolvedValue(ready(pdf(period)));
      const result = await prepareNativeReport(db, request);
      expect(mocks.calculate).toHaveBeenCalledTimes(1);
      expect(mocks.calculate).toHaveBeenCalledWith(
        {
          ...(period.length === 4 ? { year: Number(period) } : { month: period }),
          perspective: "PAYOUT",
          sections: { time: false, gross: false, net: false, checks: false },
          exportReport: {
            exportVersion: 1,
            format: "PDF",
            layout: "compact",
            includeSalary: true,
            profileRole: "PROVIDED",
            records: { kind: "RECORDED_ENTRIES", entries: [] },
            observedEpochMilliseconds: observed.epochMilliseconds,
            netSettingsRows: sources.NET_PAY_SETTINGS_TIMELINE,
            salaryPreferenceRow: sources.SALARY_PAYMENT_PREFERENCES,
          },
        },
        expect.objectContaining({ referenceDate: "2027-01-05" }),
      );
      const html = reportToHtml(result!, request.options);
      expect(html).toContain("3.210 €");
      expect(html).toContain("4.333,33 €");
      expect(html).toContain("Vorläufiger Tarifstand März 2027");
      expect(html).toContain("Prüfung eingeschränkt");
    },
  );
  it("uses the calculation profile and omits net settings when salary is disabled", async () => {
    const request = input("2027-04");
    const profile = {
      ...request.profile,
      workingTimeTarget: { status: "ready" as const, notices: [] },
    };
    mocks.calculate.mockResolvedValue(
      ready({
        ...pdf(request.period),
        workingTimeTargets: [{ month: request.period, notices: [], status: "FINAL" }],
      }),
    );
    await prepareNativeReport(db, {
      ...request,
      profile,
      options: { includeSalary: false, layout: "standard" },
    });
    expect(mocks.calculate.mock.calls[0][0].exportReport).toMatchObject({
      profileRole: "CALCULATION",
      netSettingsRows: [],
      salaryPreferenceRow: null,
    });
    expect(mocks.calculate.mock.calls[0][1].sources).not.toHaveProperty(
      "NET_PAY_SETTINGS_TIMELINE",
    );
  });
  it("routes calendar CSV directly and encodes grouped check sources separately", async () => {
    const request = {
      ...input("2027"),
      format: "CSV" as const,
      training: undefined,
      workplace: undefined,
    };
    const text = reportToCsv({ period: "2027", createdAt: observed.toString(), rows: [] });
    mocks.calculate.mockResolvedValueOnce(ready({ period: "2027", format: "CSV", text }));
    expect((await prepareNativeReport(db, request))?.nativeCsv).toBe(text);
    expect(mocks.csv).not.toHaveBeenCalled();
    expect(mocks.calculate.mock.calls[0][0].exportReport).toMatchObject({
      includeSalary: false,
      csvContent: "entries",
      netSettingsRows: [],
      salaryPreferenceRow: null,
    });
    const checksRequest = {
      ...input("2027"),
      format: "CSV" as const,
      options: { ...request.options, csvContent: "checks" as const },
    };
    mocks.calculate.mockResolvedValue(
      ready({ period: "2027", format: "CSV", checkSources: pdf("2027").checkSources }),
    );
    mocks.csv.mockImplementationOnce(reportChecksToCsv).mockResolvedValueOnce(null);
    expect((await prepareNativeReport(db, checksRequest))?.nativeCsv).toContain('"2027-12";');
    expect(mocks.csv.mock.calls[0][0].checkMonths).toHaveLength(12);
    await expect(prepareNativeReport(db, checksRequest)).rejects.toThrow(
      "RUST_REPORT_CHECK_CSV_INVALID",
    );
  });
  it("uses the recorded shifts to present legal findings in the checks CSV", async () => {
    const month = "2026-08";
    const entries = [
      forecastShift({ id: "late", date: "2026-08-03", startTime: "14:00", endTime: "22:00" }),
      forecastShift({ id: "early", date: "2026-08-04", startTime: "06:30", endTime: "14:00" }),
    ];
    const visible = calculateMonthlyCompliance(month, entries, forecastProfile.timeZone, {
      referenceDate: "2026-08-05",
    });
    mocks.calculate.mockResolvedValue(
      ready({ period: month, format: "CSV", checkSources: [{ month, visible }] }),
    );
    mocks.csv.mockImplementationOnce(reportChecksToCsv);
    const request = {
      ...input(month),
      entries,
      format: "CSV" as const,
      options: { layout: "standard" as const, includeSalary: false, csvContent: "checks" as const },
    };
    await prepareNativeReport(db, request);
    const checks = mocks.csv.mock.calls[0][0].checkMonths[0];
    expect(checks.counts.workplace).toBe(0);
    expect(checks.findings).toContainEqual(
      expect.objectContaining({ area: "legal", from: "2026-08-03", until: "2026-08-04" }),
    );
    mocks.calculate.mockResolvedValueOnce(
      ready({
        period: month,
        format: "CSV",
        checkSources: [{ month, visible: { ...visible, month: "2026-09" } }],
      }),
    );
    await expect(prepareNativeReport(db, request)).rejects.toThrow("unvollständig");
    expect(mocks.csv).toHaveBeenCalledTimes(1);
  });
  it("requires complete training data and rejects concurrent changes", async () => {
    const request = input("2027");
    expect(() => prepareNativeReport(db, { ...request, training: undefined })).toThrow(
      "CHECKS_UNAVAILABLE",
    );
    mocks.read.mockResolvedValueOnce({
      sources: { ...sources, TRAINING_PROFILES: [{ effective_from: "2026-02-01", revision: 1 }] },
    });
    await expect(prepareNativeReport(db, request)).rejects.toThrow("TRAINING_CHANGED");
    expect(mocks.calculate).not.toHaveBeenCalled();
    expect(
      prepareNativeReport(db, {
        ...request,
        workplace: { ...emptyWorkplaceData, history: [{ from: "2027-01-01", rules: {} }] },
      }),
    ).toBeNull();
  });
  it("rejects malformed or unavailable output without retrying", async () => {
    const request = input("2027");
    const value = pdf("2027");
    for (const result of [
      ready(pdf("2026")),
      ready({ ...value, checkSources: [] }),
      ready({ ...value, view: { ...value.view, netDisplay: null } }),
      { sections: { exportReport: { state: "UNAVAILABLE" } } },
    ]) {
      mocks.calculate.mockResolvedValueOnce(result);
      await expect(prepareNativeReport(db, request)).rejects.toThrow("unvollständig");
    }
    expect(mocks.calculate).toHaveBeenCalledTimes(4);
  });
  it("does not submit missing profiles or stale test restrictions", async () => {
    mocks.read.mockResolvedValueOnce({ sources: { ...sources, WORK_PROFILE: null } });
    await expect(prepareNativeReport(db, input("2027"))).rejects.toThrow("INPUT_CHANGED");
    await expect(
      prepareNativeReport(db, { ...input("2027"), testMonths: ["2027-02"] }),
    ).rejects.toThrow("INPUT_CHANGED");
    expect(mocks.calculate).not.toHaveBeenCalled();
  });
  it("selects the old path before snapshot capture for old builds and mismatched catalogs", () => {
    const request = input("2027");
    mocks.get.mockReturnValueOnce({});
    expect(prepareNativeReport(db, request)).toBeNull();
    expect(prepareNativeReport(db, { ...request, ruleResolver: { ...resolver } })).toBeNull();
    expect(
      prepareNativeReport(db, {
        ...request,
        diagnosis: { ...diagnosis, source: "STORED", selectedGeneration: 8 },
      }),
    ).toBeNull();
    expect(mocks.read).not.toHaveBeenCalled();
  });
});
