import type { ReportDocument, ReportOptions } from "./report-document";
import type { ReportFormat } from "./share-report";
import { ReportExportError } from "./report-export-error";
import { persistentCheckValue } from "@/features/analysis/persistent-analysis-values";
import type { AnnualMonthReport } from "@/features/analysis/annual-report";
import type { CalendarEntry } from "@/domain/types";
import { reportCheckMonth } from "./report-checks";

type Fields = Record<string, unknown>;
const object = (value: unknown): value is Fields =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const strings = (value: Fields, keys: string[]) =>
  keys.every((key) => typeof value[key] === "string");
const amounts = (value: Fields, keys: string[]) =>
  keys.every((key) => value[key] === null || Number.isFinite(value[key]));
const count = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
const invalid = (): never => {
  throw new ReportExportError(
    "Die Berichtsdaten sind unvollständig. Bitte erstelle den Bericht erneut.",
  );
};

/** Rust chooses the amount and precision. iOS supplies locale-specific punctuation. */
function display(value: unknown, net: unknown): string {
  if (value === "Nicht verfügbar" && net === null) return value;
  if (
    !object(value) ||
    net === null ||
    typeof value.euros !== "number" ||
    !Number.isFinite(value.euros) ||
    typeof value.negativeZero !== "boolean" ||
    (value.fractionDigits !== 0 && value.fractionDigits !== 2)
  )
    return invalid();
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: value.fractionDigits,
    maximumFractionDigits: value.fractionDigits,
  })
    .format(value.negativeZero && value.euros === 0 ? -0 : value.euros)
    .replaceAll("\u00a0", " ");
}

function presentChecks(
  sources: unknown,
  months: string[],
  entries: readonly CalendarEntry[],
  zone: string,
) {
  if (!Array.isArray(sources) || sources.length !== months.length) return invalid();
  const shifts = entries.filter((entry) => entry.kind === "SHIFT");
  return sources.map((source: unknown, i: number) => {
    const month = months[i];
    if (!object(source) || source.month !== month) return invalid();
    const { visible, annual } = source;
    if (visible !== null && (!persistentCheckValue(visible) || visible.month !== month))
      return invalid();
    if (months.length === 12) {
      if (
        !object(annual) ||
        annual.month !== month ||
        typeof annual.complianceComplete !== "boolean"
      )
        return invalid();
      const legal = object(annual.checkCounts) && annual.checkCounts.legal;
      if (
        !object(legal) ||
        !count(legal.criticalCount) ||
        !count(legal.warningCount) ||
        !count(legal.infoCount)
      )
        return invalid();
    } else if (annual != null) return invalid();
    return reportCheckMonth(
      month,
      visible,
      shifts,
      zone,
      undefined,
      annual as AnnualMonthReport | undefined,
    );
  });
}
function target(value: unknown, month: string) {
  return (
    object(value) &&
    value.month === month &&
    ["FINAL", "PROVISIONAL", "UNAVAILABLE"].includes(String(value.status)) &&
    Array.isArray(value.notices) &&
    value.notices.every((notice: unknown) => object(notice) && strings(notice, ["code", "message"]))
  );
}
function entry(value: unknown, period: string) {
  return (
    object(value) &&
    typeof value.date === "string" &&
    value.date.startsWith(period + "-") &&
    (value.kind === "SHIFT" || value.kind === "APPOINTMENT") &&
    strings(value, ["title", "typeLabel", "color"]) &&
    typeof value.allDay === "boolean" &&
    typeof value.nextDay === "boolean" &&
    [value.startTime, value.endTime].every((item) => item === null || typeof item === "string") &&
    amounts(value, ["durationMinutes", "creditMinutes", "breakMinutes"])
  );
}

/** Decode only the chosen period and artifact, never retry a failed native job in TypeScript. */
export function nativeReportResult(
  section: unknown,
  period: string,
  format: ReportFormat,
  options: ReportOptions,
  createdAt: string,
  hasTargets: boolean,
  recorded: readonly CalendarEntry[],
  zone: string,
): ReportDocument {
  if (!object(section) || section.state !== "READY" || !object(section.value)) return invalid();
  const result = section.value;
  if (result.period !== period || result.format !== format) return invalid();
  const annual = period.length === 4;
  const months = annual
    ? Array.from({ length: 12 }, (_, i) => period + "-" + String(i + 1).padStart(2, "0"))
    : [period];
  if (format === "CSV" && options.csvContent !== "checks") {
    const header =
      '\uFEFF"Datum";"Wochentag";"Art";"Dienst / Termin";"Beginn";"Ende";"Ende am Folgetag";"Pause (Min)";"Dienst- / Terminzeit (h)";"Zeitgutschrift (h)"\r\n';
    const text = result.text;
    if (
      typeof text !== "string" ||
      !text.startsWith(header) ||
      !text.endsWith("\r\n") ||
      (hasTargets &&
        !months.every((month) => text.includes(`\r\n"Sollzeitberechnung";"${month}";`)))
    )
      return invalid();
    return { period, createdAt, rows: [], nativeCsv: text };
  }
  const { view, entries, workingTimeTargets } = result;
  const checkMonths = presentChecks(result.checkSources, months, recorded, zone);
  if (format === "CSV") return { period, createdAt, rows: [], checkMonths };
  if (
    typeof result.createdAt !== "string" ||
    result.createdAt.slice(0, 10) !== createdAt.slice(0, 10) ||
    !object(view) ||
    view.annual !== annual ||
    view.referenceDate !== createdAt.slice(0, 10) ||
    !strings(view, [
      "title",
      "name",
      "employer",
      "checks",
      "netLabel",
      "annualPaymentNote",
      "specialDutyNote",
      "netBasisNote",
    ]) ||
    !["hasTimeAccount", "grossPartial", "pensionOmitted", "testData"].every(
      (key) => typeof view[key] === "boolean",
    ) ||
    !amounts(view, [
      "target",
      "actual",
      "timeAccount",
      "balance",
      "gross",
      "net",
      "base",
      "allowances",
      "premiums",
      "overtime",
      "specialDuties",
      "tax",
      "insurance",
      "pension",
      "annualPaymentAmount",
    ]) ||
    !count(view.payCount) ||
    !count(view.netCount) ||
    !Array.isArray(view.issues) ||
    !view.issues.every((item: unknown) => typeof item === "string") ||
    !(view.checkPrerequisites === null || typeof view.checkPrerequisites === "string") ||
    !Array.isArray(entries) ||
    !entries.every((item: unknown) => entry(item, period)) ||
    !Array.isArray(workingTimeTargets) ||
    workingTimeTargets.length !== (hasTargets ? months.length : 0) ||
    !workingTimeTargets.every((item: unknown, i: number) => target(item, months[i])) ||
    !Array.isArray(view.categories) ||
    !view.categories.every(
      (item: unknown) =>
        object(item) &&
        strings(item, ["field", "label"]) &&
        typeof item.credit === "boolean" &&
        amounts(item, ["minutes", "count"]),
    ) ||
    !Array.isArray(view.monthly) ||
    view.monthly.length !== months.length
  )
    return invalid();
  const monthly = view.monthly.map((item: unknown, i: number) => {
    if (
      !object(item) ||
      item.period !== months[i] ||
      typeof item.hasTimeAccount !== "boolean" ||
      typeof item.provisional !== "boolean" ||
      !(item.netBasisNote === null || typeof item.netBasisNote === "string") ||
      !amounts(item, ["target", "actual", "balance", "gross", "net"])
    )
      return invalid();
    return { ...item, netDisplay: display(item.netDisplay, item.net) };
  });
  const nativePdfView = {
    ...view,
    entries,
    workingTimeTargets,
    monthly,
    netDisplay: display(view.netDisplay, view.net),
  } as unknown as NonNullable<ReportDocument["nativePdfView"]>;
  return { period, createdAt: result.createdAt, rows: [], checkMonths, nativePdfView };
}
