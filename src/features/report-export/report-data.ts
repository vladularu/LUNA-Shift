import { employmentProfileAt, employmentMonthPeriods } from "@/domain/employment-history";
import { calculateMonthlyWorkingTimeTarget } from "@/engine/working-time-target";
import type {
  WorkingTimeTargetProfile,
  MonthlyWorkingTimeTarget,
} from "@/domain/working-time-target";
import { Temporal } from "@js-temporal/polyfill";
import {
  collectAnnualSalaryPayments,
  resolveNetPaySettings,
  type SavedMonthlyNetPaySettings,
} from "@/domain/net-pay-profile";
import {
  calculateAutomaticNetPayForecast,
  type AutomaticNetPayForecast,
} from "@/engine/net-pay-automatic-forecast";
import {
  DEFAULT_SALARY_PAYMENT_PREFERENCES,
  type SalaryPaymentPreferences,
} from "@/domain/salary-payment";
import {
  annualNetPayMonth,
  summarizeAnnualNetPay,
  type AnnualNetPayMonth,
} from "@/features/analysis/annual-net-pay";
import { prepareAutomaticNetPaySteps } from "@/features/salary/automatic-net-pay-preparation";
import type {
  CalendarEntry,
  MonthlyTariffDecision,
  TvoedWorkPatternSettings,
  UserProfile,
} from "@/domain/types";
import { calculateMonthlyComplianceSteps } from "@/engine/compliance";
import { buildAnnualAvailableReportSteps } from "@/features/analysis/annual-core-report";
import {
  selectAnnualCheckDisplay,
  selectVisibleCompliance,
} from "@/features/analysis/check-visibility";
import { calculateMonthlyAnalysis } from "@/features/analysis/monthly-analysis";
import { RuleResolutionError, type RuleResolver } from "@/rules/rule-resolver";
import { appendReportData, type ReportDocument, type ReportRow } from "./report-document";
import { reportEntries } from "./report-entry-data";
import { withAnnualSalaryPayments } from "@/features/analysis/annual-salary-payments";
import { annualSalaryGrossCents } from "@/domain/annual-salary-payment";
import { annualSalaryForecast } from "@/features/salary/annual-salary-forecast";
import { salaryPaymentInputSteps } from "@/features/salary/salary-payment-input";

import {
  trainingComplianceForState,
  type TrainingComplianceData,
} from "@/features/analysis/training-compliance";
import type { AnnualMonthReport } from "@/features/analysis/annual-report";
import { reportCheckMonth, type ReportCheckMonth } from "./report-checks";
import type { WorkplaceData } from "@/domain/workplace-rules";

export interface ReportInput {
  readonly training?: TrainingComplianceData;
  readonly workplace?: WorkplaceData;
  readonly period: string;
  readonly entries: readonly CalendarEntry[];
  readonly profile: UserProfile & WorkingTimeTargetProfile;
  readonly tariffDecisions: readonly MonthlyTariffDecision[];
  readonly workPatternSettings: TvoedWorkPatternSettings;
  readonly ruleResolver: RuleResolver;
  readonly createdAt: string;
  readonly referenceDate: string;
  readonly youthProtection: boolean;
  readonly testMonths: readonly string[];
  readonly netPayTimeline?: readonly SavedMonthlyNetPaySettings[];
  readonly salaryPaymentPreferences?: SalaryPaymentPreferences;
  readonly netPayProfile?: UserProfile;
}

function reportMonths(period: string): readonly string[] {
  if (!/^\d{4}(-\d{2})?$/.test(period)) throw new Error("Ungültiger Berichtszeitraum.");
  const year = Number(period.slice(0, 4));
  if (year < 1900 || year > 4099) throw new Error("Ungültiger Berichtszeitraum.");
  if (period.length === 7) {
    Temporal.PlainDate.from(`${period}-01`);
    return [period];
  }
  return Array.from(
    { length: 12 },
    (_, index) => `${period}-${String(index + 1).padStart(2, "0")}`,
  );
}

/** Internal tax traces are calculation evidence, not user-facing report fields. */
function reportPayrollValues(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reportPayrollValues);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "payrollTrace" && key !== "payrollTraces")
        .map(([key, item]) => [key, reportPayrollValues(item)]),
    );
  return value;
}

export function* buildReportSteps(
  input: ReportInput,
  collectSection?: (section: string, period: string, record: string, data: unknown) => void,
): Generator<void, ReportDocument, void> {
  const months = reportMonths(input.period);
  const annualPayments = annualSalaryForecast(
    Number(input.period.slice(0, 4)),
    input.profile,
    {
      entries: input.entries,
      tariffDecisions: input.tariffDecisions,
      workPatternSettings: input.workPatternSettings,
      resolver: input.ruleResolver,
      testMonths: input.testMonths,
    },
    collectAnnualSalaryPayments(input.netPayTimeline ?? []),
  ).payments;
  const rows: ReportRow[] = [];
  const checkMonths: ReportCheckMonth[] = [];
  const annualCheckMonths = new Map<string, AnnualMonthReport>();
  const shifts = input.entries.filter((entry) => entry.kind === "SHIFT");
  const checkProfile = input.workplace
    ? {
        ...input.profile,
        workplaceHistory: input.workplace.enabled === false ? undefined : input.workplace.history,
      }
    : input.profile;
  const workingTimeTargets: MonthlyWorkingTimeTarget[] = [];
  const readableEntries: NonNullable<ReportDocument["entries"]>[number][] = [];
  const annualNetMonths: AnnualNetPayMonth[] = [];
  const annual = months.length === 12;
  const netContext = {
    entries: input.entries,
    tariffDecisions: input.tariffDecisions,
    workPatternSettings: input.workPatternSettings,
    resolver: input.ruleResolver,
    testMonths: input.testMonths,
  };
  const add = (section: string, period: string, record: string, data: unknown) => {
    const values = section === "Gehaltsprognose" ? reportPayrollValues(data) : data;
    if (collectSection) collectSection(section, period, record, values);
    else appendReportData(rows, section, period, record, values);
  };
  add("Bericht", input.period, "Grundlagen", {
    createdAt: input.createdAt,
    referenceDate: input.referenceDate,
    testMonths: input.testMonths.filter((month) => months.includes(month)),
    youthProtection: input.youthProtection,
    reason:
      "Gehaltsprognose: unverbindliche Brutto-/Nettoschätzung, keine Lohnabrechnung. Bei regulären Diensten setzt die Prognose Pausen ohne Zeitangabe mittig an. Bei Bereitschaftsdiensten können weitere Pausenangaben nötig sein. Automatische Prüfhinweise sind keine Rechtsberatung.",
  });
  const {
    workingTimeTarget: _calculationInput,
    employmentTimeline: _history,
    ownRemuneration: _own,
    ...savedProfile
  } = employmentProfileAt(checkProfile, months[0] + "-01");
  add("Profil", input.period, "Berechnungsgrundlagen", savedProfile);
  add("Profil", input.period, "Arbeitsmuster", input.workPatternSettings);
  if (input.profile.employmentTimeline?.some((item) => item.employment))
    for (const month of months) {
      for (const period of employmentMonthPeriods(input.profile, month, month + "-31")) {
        const {
          employmentTimeline: _timeline,
          workingTimeTarget: _target,
          ownRemuneration: _own,
          ...p
        } = period.profile as typeof input.profile;
        add("Profil", month, "Beschäftigung ab " + period.from, p);
      }
    }
  yield;
  if (months.length === 12) {
    const steps = buildAnnualAvailableReportSteps(
      Number(input.period),
      input.entries,
      checkProfile,
      input.tariffDecisions,
      input.workPatternSettings,
      input.referenceDate,
      input.ruleResolver,
      {
        youthProtection: input.youthProtection,
        ...(input.training ? { training: { data: input.training, shifts } } : {}),
      },
    );
    let step = steps.next();
    while (!step.done) {
      yield;
      step = steps.next();
    }
    const annual = withAnnualSalaryPayments(
      selectAnnualCheckDisplay(step.value, false),
      input.netPayTimeline ?? [],
      annualPayments,
    );
    for (const row of annual.months) annualCheckMonths.set(row.month, row);
    add("Jahresauswertung", input.period, "Jahresübersicht", {
      ...annual,
      premiumAmount: annual.availablePayMonthCount === 0 ? null : annual.premiumAmount,
      overtimeAmount: annual.availablePayMonthCount === 0 ? null : annual.overtimeAmount,
      allowanceAmount: annual.availablePayMonthCount === 0 ? null : annual.allowanceAmount,
      criticalCount: annual.complianceCoverageComplete ? annual.criticalCount : null,
      warningCount: annual.complianceCoverageComplete ? annual.warningCount : null,
      infoCount: annual.complianceCoverageComplete ? annual.infoCount : null,
      prerequisiteCount: annual.complianceCoverageComplete ? (annual.prerequisiteCount ?? 0) : null,
      scopeCount: annual.complianceCoverageComplete ? (annual.scopeCount ?? 0) : null,
      months: annual.months.map(({ checkCounts, ...item }) => ({
        ...item,
        ...(checkCounts ? { checkCounts: { legal: checkCounts.legal } } : {}),
        premiumAmount: item.estimatedGrossAmount === null ? null : item.premiumAmount,
        criticalCount: item.complianceComplete === false ? null : item.criticalCount,
        warningCount: item.complianceComplete === false ? null : item.warningCount,
        infoCount: item.complianceComplete === false ? null : item.infoCount,
        prerequisiteCount: item.complianceComplete === false ? null : (item.prerequisiteCount ?? 0),
        scopeCount: item.complianceComplete === false ? null : (item.scopeCount ?? 0),
      })),
      estimatedGrossAmount:
        annual.availablePayMonthCount === 0 ? null : annual.estimatedGrossAmount,
      reason: `Gehaltsprognose für ${annual.availablePayMonthCount} von 12 Monaten verfügbar; die Summe umfasst ausschließlich diese Monate.`,
    });
    yield;
  }
  for (const month of months) {
    if (input.profile.workingTimeTarget)
      workingTimeTargets.push(
        calculateMonthlyWorkingTimeTarget(month, input.profile, input.ruleResolver),
      );
    const calculation = calculateMonthlyAnalysis(
      month,
      input.entries,
      input.profile,
      input.tariffDecisions,
      input.workPatternSettings,
      input.ruleResolver,
    );
    add(
      "Arbeitszeit",
      month,
      "Monatsübersicht",
      calculation.summary.ok
        ? {
            ...calculation.summary.value,
            ...(calculation.summary.value.specialDutyNotes?.length
              ? { balanceMinutes: null, status: "Zeitgutschrift der Bereitschaften noch offen" }
              : {}),
          }
        : { status: "Nicht verfügbar", reason: calculation.summary.error.message },
    );
    add("Schichtstatistik", month, "Verteilung", calculation.shiftTypeAnalysis);
    let pay = calculation.pay;
    if (input.salaryPaymentPreferences) {
      try {
        const paymentSteps = salaryPaymentInputSteps(
          month,
          input.profile,
          netContext,
          input.salaryPaymentPreferences,
          "PAYOUT",
        );
        let paymentStep = paymentSteps.next();
        while (!paymentStep.done) {
          yield;
          paymentStep = paymentSteps.next();
        }
        pay = { ok: true, value: paymentStep.value.pay };
      } catch (error) {
        if (!(error instanceof RuleResolutionError)) throw error;
        pay = { ok: false, error, failure: error.failure };
      }
    }
    const savedNet = resolveNetPaySettings(month, input.netPayTimeline ?? []);
    const annualGross = annualSalaryGrossCents(month, annualPayments);
    add(
      "Gehaltsprognose",
      month,
      "Bruttoschätzung",
      pay.ok
        ? pay.value.available
          ? {
              ...pay.value,
              estimatedGrossAmount:
                pay.value.estimatedGrossAmount === null
                  ? null
                  : Math.round(pay.value.estimatedGrossAmount * 100 + annualGross) / 100,
              ...(annualGross ? { annualPaymentAmount: annualGross / 100 } : {}),
            }
          : pay.value.knownGrossAmount !== undefined
            ? {
                ...pay.value,
                knownGrossAmount: Math.round(pay.value.knownGrossAmount * 100 + annualGross) / 100,
                ...(annualGross ? { annualPaymentAmount: annualGross / 100 } : {}),
                status: pay.value.ownSalary
                  ? "Bekanntes Brutto"
                  : "Bekanntes Brutto · Bereitschaft noch offen",
              }
            : {
                ...pay.value,
                timePremiumAmount: null,
                overtimeAmount: null,
                allowanceAmount: null,
                tvoedAllowanceAmount: null,
                careAllowanceAmount: null,
                status: "Nicht verfügbar",
              }
        : { status: "Nicht verfügbar", reason: pay.error.message },
    );
    const decision = input.tariffDecisions.find((item) => item.month === month);
    if (savedNet) add("Netto-Grundlagen", month, "Gespeicherte Angaben", savedNet);
    let forecast: AutomaticNetPayForecast | null = null;
    if (savedNet) {
      if (annual || (input.salaryPaymentPreferences && savedNet.settings.version === 2)) {
        if (savedNet.settings.version === 2 && !input.testMonths.includes(month)) {
          const steps = prepareAutomaticNetPaySteps(
            month,
            savedNet.settings,
            input.netPayProfile ?? input.profile,
            netContext,
            {
              preferences: input.salaryPaymentPreferences ?? DEFAULT_SALARY_PAYMENT_PREFERENCES,
              perspective: "PAYOUT",
              sourceSettings: input.netPayTimeline ?? [],
            },
          );
          let next = steps.next();
          while (!next.done) {
            yield;
            next = steps.next();
          }
          forecast = next.value;
        }
      } else if (pay.ok) {
        forecast = calculateAutomaticNetPayForecast(
          {
            month,
            profile: input.profile,
            settings: savedNet.settings.automation
              ? {
                  ...savedNet.settings,
                  automation: { ...savedNet.settings.automation, annualPayments },
                }
              : savedNet.settings,
            shifts: calculation.monthShifts,
            pay: pay.value,
          },
          input.ruleResolver,
        );
      }
    }
    if (forecast) {
      add("Netto-Prognose", month, "Berechnung und Abzüge", forecast);
      if (annual) annualNetMonths.push(annualNetPayMonth(month, forecast));
      if (forecast.result.status !== "available")
        add("Netto-Prognose", month, "Ergebnis", { netCents: null });
    } else {
      if (annual)
        annualNetMonths.push({
          month,
          netCents: null,
          status: input.testMonths.includes(month)
            ? "Im Testmonat gesperrt"
            : "Noch nicht eingerichtet",
          notes: [],
          preliminary: false,
        });
      add("Netto-Prognose", month, "Ergebnis", {
        status: "Nicht verfügbar",
        netCents: null,
        reason:
          annual && input.testMonths.includes(month)
            ? "Im Testmonat gesperrt"
            : savedNet && (!annual || savedNet.settings.version === 2)
              ? "Die Brutto-Berechnungsgrundlagen sind nicht verfügbar."
              : "Für diesen Monat sind keine Netto-Angaben eingerichtet.",
      });
    }
    add("Tarifbestätigung", month, "Zulagen", decision ?? null);
    yield;
    const selected = calculation.complianceShifts;
    let checkResult = null;
    if (!selected.ok) {
      add("Auswertung", month, "Arbeitszeitprüfung", {
        status: "Nicht verfügbar",
        reason: selected.error.message,
      });
    } else {
      try {
        const steps = calculateMonthlyComplianceSteps(
          month,
          selected.value,
          input.profile.timeZone,
          {
            employmentProfile: checkProfile,
            federalState: input.profile.federalState,
            holidayRegion: input.profile.holidayRegion,
            weeklyMinutes: input.profile.weeklyMinutes,
            referenceDate: input.referenceDate,
            regularRotatingNightWork: input.profile.regularRotatingNightWork,
            sundayHolidayWorkEligible: input.profile.sundayHolidayWorkEligible,
            allEmploymentWorkRecorded: input.profile.allEmploymentWorkRecorded,
            youthProtection: input.youthProtection,
            ruleResolver: input.ruleResolver,
          },
        );
        let step = steps.next();
        while (!step.done) {
          yield;
          step = steps.next();
        }
        const assessed =
          annual && input.training
            ? trainingComplianceForState({
                month,
                adult: step.value,
                training: input.training,
                shifts,
                profile: checkProfile,
                ruleResolver: input.ruleResolver,
              })
            : step.value;
        if (!assessed) throw new Error("Ausbildungsdaten werden geladen.");
        const compliance = selectVisibleCompliance(assessed, false);
        checkResult = compliance;
        add("Auswertung", month, "Arbeitszeitprüfung", {
          ...compliance,
          prerequisiteCount: compliance.prerequisiteCount ?? 0,
        });
      } catch (error) {
        if (!(error instanceof RuleResolutionError)) throw error;
        add("Auswertung", month, "Arbeitszeitprüfung", {
          status: "Nicht verfügbar",
          reason: error.message,
        });
      }
    }
    checkMonths.push(
      reportCheckMonth(
        month,
        checkResult,
        shifts,
        input.profile.timeZone,
        input.workplace,
        annualCheckMonths.get(month),
      ),
    );
    yield;
    const entries = input.entries
      .filter((entry) => entry.deletedAt === null && entry.date.startsWith(`${month}-`))
      .sort(
        (left, right) =>
          left.date.localeCompare(right.date) ||
          (left.startTime ?? "").localeCompare(right.startTime ?? "") ||
          left.id.localeCompare(right.id),
      );
    if (entries.length === 0)
      add("Kalendereinträge", month, "Tagesliste", { status: "Keine Einträge" });
    readableEntries.push(...reportEntries(entries, input.profile, input.ruleResolver));
    for (const entry of entries) {
      add(
        entry.kind === "SHIFT" ? "Dienste und Abwesenheiten" : "Termine",
        month,
        `${entry.date} · ${entry.title} · ${entry.id}`,
        entry,
      );
      yield;
    }
  }
  if (annual) {
    const summary = summarizeAnnualNetPay(Number(input.period), annualNetMonths);
    add("Jahresauswertung", input.period, "Netto-Prognose", {
      netCents: summary.netCents,
      availableNetMonthCount: summary.availableMonthCount,
      reason: `Netto-Prognose für ${summary.availableMonthCount} von 12 Monaten verfügbar; die Summe umfasst ausschließlich diese Monate.`,
    });
  }
  return {
    period: input.period,
    createdAt: input.createdAt,
    rows,
    entries: readableEntries,
    checkMonths,
    ...(workingTimeTargets.length ? { workingTimeTargets } : {}),
  };
}
