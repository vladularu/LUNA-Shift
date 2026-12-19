import { usesAnnualPayouts } from "@/domain/annual-payment-period";
import type { ReportDocument, ReportEntry } from "./report-document";

export const REPORT_MONTH_NAMES = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];
export const REPORT_WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

export function reportView(report: ReportDocument) {
  const index = new Map<string, string>();
  for (const row of report.rows) {
    const key = `${row.section}/${row.period}/${row.field}`;
    if (!index.has(key)) index.set(key, row.value);
  }
  const text = (section: string, field: string, period = report.period) =>
    index.get(`${section}/${period}/${field}`) ?? "";
  const number = (section: string, field: string, period = report.period): number | null => {
    const value = text(section, field, period);
    const parsed = value.trim() ? Number(value.replace(",", ".")) : NaN;
    return Number.isFinite(parsed) ? parsed : null;
  };
  const annual = report.period.length === 4;
  const periods = annual
    ? REPORT_MONTH_NAMES.map((_, i) => `${report.period}-${String(i + 1).padStart(2, "0")}`)
    : [report.period];
  const monthly = periods.map((period) => {
    const net =
      number("Netto-Prognose", "result.pay.netCents", period) ??
      number("Netto-Prognose", "netCents", period);
    const provisional =
      net !== null &&
      text("Netto-Prognose", "result.pay.calculationBasis.status", period) ===
        "PREVIOUS_YEAR_ESTIMATE";
    const payrollYear = number("Netto-Prognose", "result.pay.calculationBasis.payrollYear", period);
    const rulesYear = number("Netto-Prognose", "result.pay.calculationBasis.rulesYear", period);
    return {
      period,
      target: number("Arbeitszeit", "targetMinutes", period),
      hasTimeAccount: text("Arbeitszeit", "timeAccountMinutes", period) !== "",
      actual:
        text("Arbeitszeit", "timeAccountMinutes", period) !== ""
          ? number("Arbeitszeit", "timeAccountMinutes", period)
          : number("Arbeitszeit", "actualMinutes", period),
      balance: number("Arbeitszeit", "balanceMinutes", period),
      gross: number("Gehaltsprognose", "estimatedGrossAmount", period),
      net,
      provisional,
      netDisplay: reportNetMoney(net, provisional),
      netBasisNote: provisional
        ? payrollYear !== null && rulesYear !== null
          ? `${payrollYear} vorläufig · Lohnsteuer nach Stand ${rulesYear}`
          : "Netto vorläufig · Lohnsteuer nach Vorjahresstand"
        : null,
    };
  });
  const section = annual ? "Jahresauswertung" : "Arbeitszeit";
  const completeTime = !annual || text(section, "worktimeCoverageComplete") !== "Nein";
  const sum = (values: readonly (number | null)[]) =>
    values.every((v) => v !== null)
      ? Math.round(values.reduce<number>((total, v) => total + (v ?? 0), 0) * 100) / 100
      : null;
  const categories = [
    { label: "Dienste", field: "work", credit: false },
    { label: "Schule / Fortbildung", field: "training", credit: false },
    { label: "Urlaub", field: "vacation", credit: true },
    { label: "Krankheit", field: "sick", credit: true },
  ].map((item) => ({
    ...item,
    minutes: sum(periods.map((period) => number("Arbeitszeit", `${item.field}.minutes`, period))),
    count: sum(periods.map((period) => number("Arbeitszeit", `${item.field}.entryCount`, period))),
  }));
  const salarySection = annual ? "Jahresauswertung" : "Gehaltsprognose";
  const checkSection = annual ? "Jahresauswertung" : "Auswertung";
  // Preserve historical earned-year reports through 2026. From 2027 the
  // total follows the payout table when all monthly statuses are present.
  const useMonthlyGross =
    annual &&
    usesAnnualPayouts(Number(report.period.slice(0, 4))) &&
    periods.every((period) =>
      ["available", "status"].some((field) => index.has(`Gehaltsprognose/${period}/${field}`)),
    );
  const paid = monthly.flatMap(({ period, gross }) =>
    gross !== null && text("Gehaltsprognose", "available", period) === "Ja"
      ? [Math.round(gross * 100)]
      : [],
  );
  const gross = useMonthlyGross
    ? paid.length
      ? paid.reduce((total, cents) => total + cents, 0) / 100
      : null
    : (number(salarySection, "estimatedGrossAmount") ?? number(salarySection, "knownGrossAmount"));
  // Amounts in report rows are already in euros, including the per-shift bonuses.
  const bonusFields = new Set<string>();
  if (!annual)
    for (const row of report.rows) {
      if (
        row.section === "Gehaltsprognose" &&
        row.period === report.period &&
        /^substitutionBonuses\.\d+\.amountCents$/.test(row.field)
      )
        bonusFields.add(row.field);
    }
  const basisNotes = new Set(monthly.map((month) => month.netBasisNote).filter(Boolean));
  if (useMonthlyGross) basisNotes.add("Brutto nach Auszahlungsmonat");
  if (usesAnnualPayouts(Number(report.period.slice(0, 4)))) {
    const tariffMonths = new Set<string>();
    for (const row of report.rows) {
      if (
        row.section === "Gehaltsprognose" &&
        periods.includes(row.period) &&
        /^provisionalTariffMonths\.\d+$/.test(row.field) &&
        /^\d{4}-(0[1-9]|1[0-2])$/.test(row.value)
      )
        tariffMonths.add(row.value);
    }
    if (tariffMonths.size) {
      const labels = [...tariffMonths]
        .sort()
        .map((m) => REPORT_MONTH_NAMES[Number(m.slice(5)) - 1] + " " + m.slice(0, 4));
      basisNotes.add("Vorläufiger Tarifstand " + labels.join(" / "));
    }
  }
  const warnings = number(checkSection, "warningCount");
  const critical = number(checkSection, "criticalCount");
  const info = number(checkSection, "infoCount") ?? 0;
  const prerequisites = number(checkSection, "prerequisiteCount") ?? 0;
  const scopeCount = number(checkSection, "scopeCount") ?? 0;
  const net = annual ? number("Jahresauswertung", "netCents") : monthly[0].net;
  const issues = report.rows
    .filter(
      (row) =>
        row.section === "Auswertung" &&
        row.period === report.period &&
        /^issues\.\d+\.title$/.test(row.field),
    )
    .slice(0, 2)
    .map((row) => {
      const prefix = row.field.replace(/\.title$/, "");
      const date = text("Auswertung", `${prefix}.date`);
      const kind = text("Auswertung", `${prefix}.kind`);
      return `${date ? `${date.slice(8, 10)}.${date.slice(5, 7)}.: ` : ""}${row.value}${kind === "Hinweise & Empfehlungen" || kind === "Dienstfolgen & Erholung" ? " (Hinweise & Empfehlungen)" : ""}`;
    });
  return {
    annual,
    workingTimeTargets: report.workingTimeTargets ?? [],
    monthly,
    categories,
    text,
    number,
    title: annual
      ? report.period
      : `${REPORT_MONTH_NAMES[Number(report.period.slice(5, 7)) - 1]} ${report.period.slice(0, 4)}`,
    name: text("Profil", "displayName"),
    employer: text("Profil", "employerName"),
    referenceDate: text("Bericht", "referenceDate") || report.createdAt.slice(0, 10),
    target: completeTime ? number(section, "targetMinutes") : null,
    actual: completeTime ? number(section, "actualMinutes") : null,
    hasTimeAccount: text(section, "timeAccountMinutes") !== "",
    timeAccount: completeTime ? number(section, "timeAccountMinutes") : null,
    balance: completeTime ? number(section, "balanceMinutes") : null,
    gross,
    grossPartial: number(salarySection, "knownGrossAmount") !== null,
    net,
    netDisplay: reportNetMoney(
      net,
      monthly.some((month) => month.provisional),
    ),
    netBasisNote: [...basisNotes].join(" · "),
    base: annual ? null : number("Gehaltsprognose", "personalBaseAmount"),
    allowances: annual
      ? null
      : sum([
          ...["allowanceAmount", "tvoedAllowanceAmount", "careAllowanceAmount"].map((field) =>
            number("Gehaltsprognose", field),
          ),
          number("Gehaltsprognose", "absencePayAmount") ?? 0,
          ...Array.from(bonusFields, (field) => number("Gehaltsprognose", field)),
        ]),
    premiums: number(salarySection, annual ? "premiumAmount" : "timePremiumAmount"),
    overtime: number(salarySection, "overtimeAmount"),
    specialDuties: annual ? null : number("Gehaltsprognose", "specialDutyAmount"),
    specialDutyNote: report.rows
      .filter(
        (row) =>
          row.section === "Gehaltsprognose" &&
          row.period === report.period &&
          row.field.startsWith("specialDutyNotes"),
      )
      .map((row) => row.value)
      .join(" "),
    tax: annual
      ? null
      : sum(
          ["wageTaxCents", "solidarityCents", "churchTaxCents"].map((field) =>
            number("Netto-Prognose", `result.pay.tax.${field}`),
          ),
        ),
    insurance: annual ? null : number("Netto-Prognose", "result.pay.socialInsurance.totalCents"),
    pension: annual ? null : number("Netto-Prognose", "result.pay.pension.employeeCents"),
    pensionOmitted:
      text("Netto-Prognose", "result.pay.pensionOmitted") === "Ja" ||
      text("Netto-Prognose", "pensionOmitted") === "Ja",
    annualPaymentAmount: number("Gehaltsprognose", "annualPaymentAmount"),
    annualPaymentNote: annual
      ? [
          ...new Set(
            periods
              .map((period) => text("Netto-Prognose", "annualPayment.note", period))
              .filter(Boolean),
          ),
        ].join(" ")
      : text("Netto-Prognose", "annualPayment.note"),
    netLabel:
      !annual && text("Netto-Prognose", "annualPayment.netIncluded") === "Nein"
        ? "Netto ohne Sonderzahlung"
        : !annual && text("Netto-Prognose", "annualPayment.pensionOmitted") === "Ja"
          ? "Netto vor Zusatzversorgung der Sonderzahlung"
          : "Netto geschätzt",
    payCount: useMonthlyGross
      ? paid.length
      : annual
        ? (number("Jahresauswertung", "availablePayMonthCount") ?? 0)
        : 0,
    netCount: annual ? (number("Jahresauswertung", "availableNetMonthCount") ?? 0) : 0,
    testData: report.rows.some(
      (row) =>
        row.section === "Bericht" &&
        row.field.startsWith("testMonths.") &&
        row.value.startsWith(report.period),
    ),
    checks:
      critical === null || warnings === null
        ? "Prüfung eingeschränkt. Details siehe App."
        : `${critical} kritisch · ${warnings} ${warnings === 1 ? "Warnung" : "Warnungen"} · ${info} ${info === 1 ? "Hinweis" : "Hinweise"}. Details siehe App.`,
    checkPrerequisites:
      prerequisites > 0
        ? "Prüfgrundlagen unvollständig. Angaben in der App ergänzen."
        : scopeCount > 0
          ? "Prüfumfang bei Bereitschaften eingeschränkt. Details siehe App."
          : null,
    issues,
    entries: report.entries ?? [],
  };
}

export function reportMinutes(value: number | null, signed = false): string {
  if (value === null) return "Nicht verfügbar";
  const sign = value < 0 ? "-" : signed && value > 0 ? "+" : "";
  return `${sign}${Math.floor(Math.abs(value) / 60)}:${String(Math.round(Math.abs(value)) % 60).padStart(2, "0")} h`;
}

export function reportMoney(value: number | null): string {
  return value === null
    ? "Nicht verfügbar"
    : new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })
        .format(value)
        .replaceAll("\u00a0", " ");
}

function reportNetMoney(value: number | null, provisional: boolean): string {
  if (value === null || !provisional) return reportMoney(value);
  // Match the app's netPayForecastEuro precision; report rows already contain euros.
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(Math.round(value / 10) * 10)
    .replaceAll("\u00a0", " ");
}

export function reportDate(value: string): string {
  return `${value.slice(8, 10)}.${value.slice(5, 7)}.${value.slice(0, 4)}`;
}

export function entryTime(entry: ReportEntry): string {
  return entry.allDay
    ? "Ganztägig"
    : `${entry.startTime ?? "-"} - ${entry.endTime ?? "-"}${entry.nextDay ? " +1" : ""}`;
}

export function escapeReportHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
