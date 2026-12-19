import type { SQLiteDatabase } from "expo-sqlite";
import { Temporal } from "@js-temporal/polyfill";
import {
  storedGenerationOf,
  type RuleCatalogRuntimeDiagnosis,
} from "@/application/rule-catalog-runtime";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import { embeddedReviewedRuleResolver } from "@/rules/embedded-reviewed-rules";
import { needsCalendarSalaryInYear } from "@/features/analysis/calendar-salary-projection";
import { createStoredMonthlyRustInputReader } from "@/features/analysis/monthly-rust-source";
import {
  createMonthlyRustFinanceBridge,
  type MonthlyRustTransport,
} from "@/features/analysis/monthly-rust-finance";
import { getMonthlyRustTransport } from "@/features/analysis/monthly-rust-transport";
import type { ReportInput } from "./report-data";
import type { ReportOptions } from "./report-document";
import type { ReportFormat } from "./share-report";
import { nativeReportResult } from "./report-native-result";
import { encodeReportCsvNative } from "./report-native-format";

type ExportInput = Pick<
  ReportInput,
  | "period"
  | "entries"
  | "profile"
  | "ruleResolver"
  | "youthProtection"
  | "testMonths"
  | "workplace"
  | "training"
> & {
  readonly diagnosis: RuleCatalogRuntimeDiagnosis;
  readonly format: ReportFormat;
  readonly options: ReportOptions;
  readonly observed: Temporal.ZonedDateTime;
};

/** Select before doing any calculation. Older engines and uncovered profiles
 * keep the existing export; a started native operation either succeeds or fails. */
export function supportsNativeReport(
  input: ExportInput,
  transport: MonthlyRustTransport | null,
): transport is MonthlyRustTransport {
  if (transport?.reportExportVersion !== 1 || transport.payrollContinuationVersion !== 1)
    return false;
  const { diagnosis, ruleResolver, profile, period, entries, workplace, training } = input;
  const year = Number(period.slice(0, 4));
  if (
    !/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(period) ||
    year < 1900 ||
    year > 4099 ||
    profile.salaryBasisConflict ||
    profile.employmentTimeline?.length ||
    profile.workplaceHistory?.length ||
    (workplace?.enabled !== false && workplace?.history.length) ||
    (profile.workingTimeTarget && profile.workingTimeTarget.status !== "ready") ||
    needsCalendarSalaryInYear(year, entries, profile)
  )
    return false;
  if (input.format === "PDF" || input.options.csvContent === "checks") {
    if (!workplace || (period.length === 4 && training?.status !== "ready"))
      throw new Error("RUST_REPORT_CHECKS_UNAVAILABLE");
  }
  if (diagnosis.source === "STORED")
    return (
      transport.externalPayrollVersion === 1 &&
      diagnosis.selectedGeneration != null &&
      storedGenerationOf(ruleResolver) === diagnosis.selectedGeneration
    );
  return diagnosis.source === "APP_EMBEDDED"
    ? ruleResolver === embeddedReviewedRuleResolver
    : diagnosis.source === "LEGACY_EMBEDDED" && ruleResolver === bundledRuleResolver;
}

const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

function assertSnapshot(input: ExportInput, sources: Readonly<Record<string, unknown>>) {
  const { WORK_PROFILE: work, YOUTH_PREFERENCE: youth, TEST_MONTHS: tests } = sources;
  const row = record(work) && work.profileRow;
  if (
    !record(row) ||
    row.updated_at !== input.profile.updatedAt ||
    row.time_zone !== input.profile.timeZone ||
    row.weekly_minutes !== input.profile.weeklyMinutes ||
    (youth === null
      ? input.youthProtection
      : !record(youth) || youth.value !== String(input.youthProtection)) ||
    !Array.isArray(tests) ||
    tests.length !== input.testMonths.length ||
    !tests.every(
      (item: unknown) =>
        record(item) && typeof item.month === "string" && input.testMonths.includes(item.month),
    )
  )
    throw new Error("RUST_REPORT_INPUT_CHANGED");
  if (input.training) {
    // Both SQLite readers return these rows in effective_from / shift_id order.
    // Reject edits between the UI's read and the native snapshot.
    const { profiles, shifts } = input.training;
    const { TRAINING_PROFILES: storedProfiles, TRAINING_SHIFT_DETAILS: details } = sources;
    if (
      !Array.isArray(storedProfiles) ||
      storedProfiles.length !== profiles.length ||
      !storedProfiles.every(
        (row: unknown, i: number) =>
          record(row) &&
          row.effective_from === profiles[i].data.effectiveFrom &&
          row.revision === profiles[i].revision &&
          row.updated_at === profiles[i].updatedAt,
      ) ||
      !Array.isArray(details) ||
      details.length !== shifts.length ||
      !details.every(
        (row: unknown, i: number) =>
          record(row) &&
          row.shift_id === shifts[i].shiftId &&
          row.revision === shifts[i].revision &&
          row.updated_at === shifts[i].updatedAt,
      )
    )
      throw new Error("RUST_REPORT_TRAINING_CHANGED");
  }
}

async function prepare(db: SQLiteDatabase, input: ExportInput, transport: MonthlyRustTransport) {
  const { period, format, options, observed, entries, profile } = input;
  const includeSalary = format === "PDF" && options.includeSalary;
  const read = createStoredMonthlyRustInputReader(db, input.diagnosis);
  const captured = await read({ entries, profile });
  assertSnapshot(input, captured.sources);
  const {
    NET_PAY_SETTINGS_TIMELINE: timeline,
    SALARY_PAYMENT_PREFERENCES: preferences,
    ...sources
  } = { ...captured.sources };
  if (!input.training) {
    delete sources.TRAINING_PROFILES;
    delete sources.TRAINING_SHIFT_DETAILS;
  }
  if (
    includeSalary &&
    (!Array.isArray(timeline) ||
      !(preferences === null || (record(preferences) && typeof preferences.value === "string")))
  )
    throw new Error("RUST_REPORT_PAYROLL_UNAVAILABLE");
  const request = {
    perspective: "PAYOUT" as const,
    sections: { time: false, gross: false, net: false, checks: false },
    exportReport: {
      exportVersion: 1,
      format,
      layout: options.layout,
      includeSalary,
      ...(format === "CSV" ? { csvContent: options.csvContent ?? "entries" } : {}),
      profileRole: profile.workingTimeTarget ? "CALCULATION" : "PROVIDED",
      observedEpochMilliseconds: observed.epochMilliseconds,
      records: { kind: "RECORDED_ENTRIES", entries },
      netSettingsRows: includeSalary ? timeline : [],
      salaryPreferenceRow: includeSalary ? preferences : null,
    },
  };
  const finance = createMonthlyRustFinanceBridge(transport);
  const snapshot = { ...captured, sources, referenceDate: observed.toPlainDate().toString() };
  const report =
    period.length === 4
      ? await finance({ ...request, year: Number(period) }, snapshot)
      : await finance({ ...request, month: period }, snapshot);
  const document = nativeReportResult(
    report.sections.exportReport,
    period,
    format,
    options,
    observed.toString(),
    !!profile.workingTimeTarget,
    entries,
    profile.timeZone,
  );
  if (format !== "CSV" || options.csvContent !== "checks") return document;
  const nativeCsv = await encodeReportCsvNative(document, "checks");
  if (
    !nativeCsv?.startsWith('\uFEFF"Monat";"Von";"Bis";"Kategorie";"Befund";"Beschreibung"\r\n') ||
    !nativeCsv.endsWith("\r\n") ||
    !document.checkMonths?.every(({ month }) => nativeCsv.includes(`\r\n"${month}";`))
  )
    throw new Error("RUST_REPORT_CHECK_CSV_INVALID");
  return { ...document, nativeCsv };
}

export function prepareNativeReport(db: SQLiteDatabase, input: ExportInput) {
  const transport = getMonthlyRustTransport();
  return supportsNativeReport(input, transport) ? prepare(db, input, transport) : null;
}
