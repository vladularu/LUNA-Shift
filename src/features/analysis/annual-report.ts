import { isTariffAbsence } from "@/domain/absence-pay";
import { substitutionBonusCents } from "@/engine/substitution-bonus";
import { tariffAbsenceMonthPay } from "@/features/salary/salary-month-input";
import { restFindingKeys } from "@/engine/workplace-resolution";
import { employmentProfileAt } from "@/domain/employment-history";
import {
  buildMonthlyShiftTypeAnalysis,
  combineShiftTypeAnalyses,
  countSickDays,
  type MonthlyShiftTypeAnalysis,
} from "./analysis-metrics";
import { Temporal } from "@js-temporal/polyfill";
import type { TrainingTimeDay } from "@/engine/youth-types";

import type {
  CalendarEntry,
  MonthlyComplianceResult,
  MonthlyTariffDecision,
  ShiftType,
  TvoedWorkPatternSettings,
  UserProfile,
} from "@/domain/types";
import { calculateMonthlyComplianceSteps } from "@/engine/compliance";
import { calculateMonthlySummary } from "@/engine/monthly-summary";
import { calculateMonthlyPayEstimate } from "@/engine/pay";
import {
  selectAnalysisEntryWindow,
  type AnalysisEntryWindow,
} from "@/features/analysis/analysis-data";
import { buildShiftTypeDistribution } from "@/features/calendar/calendar-metrics";
import { bundledRuleResolver, type RuleResolver } from "@/rules/rule-resolver";
import { classifyChecks, countChecks, type ClassifiedCheckCounts } from "./check-visibility";

import type { AnnualRemuneration } from "./annual-remuneration";

export interface AnnualMonthReport {
  readonly legalRestKeys?: readonly string[];
  readonly scopeCount?: number;
  readonly targetStatus?: "FINAL" | "PROVISIONAL" | "UNAVAILABLE";
  readonly annualPaymentAmount?: number;
  readonly prerequisiteCount?: number;
  readonly tariffPrerequisiteCount?: number;
  /** Missing on legacy reports; use the year coverage as the conservative fallback. */
  readonly complianceComplete?: boolean;
  /** Day-level legal training values; never included in actualMinutes or pay. */
  readonly trainingTimeDays?: readonly TrainingTimeDay[];
  readonly timePremiumAmount?: number | null;
  readonly checkCounts?: ClassifiedCheckCounts;
  readonly infoCount?: number;
  readonly month: string;
  readonly entryCount: number;
  readonly targetMinutes: number | null;
  readonly actualMinutes: number;
  readonly timeAccountMinutes?: number | null;
  readonly balanceMinutes: number | null;
  readonly estimatedGrossAmount: number | null;
  readonly provisionalTariffMonths?: readonly string[];
  readonly premiumAmount: number;
  readonly criticalCount: number;
  readonly warningCount: number;
}

export interface AnnualReport {
  readonly paymentBasis?: "PAYOUT";
  readonly specialDutyAmount?: number;
  readonly scopeCount?: number;
  readonly targetStatus?: "FINAL" | "PROVISIONAL" | "UNAVAILABLE";
  readonly annualPaymentAmount?: number;
  readonly prerequisiteCount?: number;
  readonly tariffPrerequisiteCount?: number;
  /** Present only when the caller supplies a dated snapshot; legacy numbers are not a fallback. */
  readonly remuneration?: AnnualRemuneration;
  readonly shiftTypeAnalysis?: MonthlyShiftTypeAnalysis;
  readonly salarySource?: "MANUAL" | "TARIFF" | "UNSET";
  readonly ownSalaryIncluded?: boolean;
  readonly infoCount?: number;
  readonly year: number;
  readonly months: readonly AnnualMonthReport[];
  readonly targetMinutes: number | null;
  readonly actualMinutes: number;
  readonly timeAccountMinutes?: number | null;
  readonly balanceMinutes: number | null;
  readonly workMinutes: number;
  readonly trainingMinutes: number;
  readonly vacationDays: number;
  readonly sickDays: number;
  readonly freeDays: number;
  readonly entryCount: number;
  readonly activeMonthCount: number;
  readonly availablePayMonthCount: number;
  readonly estimatedGrossAmount: number;
  readonly premiumAmount: number;
  readonly overtimeAmount: number;
  readonly allowanceAmount: number;
  readonly criticalCount: number;
  readonly warningCount: number;
  readonly distribution: ReadonlyMap<ShiftType, number>;
  readonly worktimeCoverageComplete: boolean;
  readonly complianceCoverageComplete: boolean;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

interface AnnualMonthContribution {
  readonly shiftTypeAnalysis: MonthlyShiftTypeAnalysis;
  readonly report: AnnualMonthReport;
  readonly workMinutes: number;
  readonly trainingMinutes: number;
  readonly vacationDays: number;
  readonly sickDays: number;
  readonly freeDays: number;
  readonly availablePay: boolean;
  readonly estimatedGrossAmount: number;
  readonly premiumAmount: number;
  readonly overtimeAmount: number;
  readonly allowanceAmount: number;
  readonly distribution: ReadonlyMap<ShiftType, number>;
}

interface CachedAnnualMonth {
  shiftTypeAnalysis?: {
    readonly profile: UserProfile;
    readonly entries: readonly CalendarEntry[];
    readonly value: MonthlyShiftTypeAnalysis;
  };
  summary?: {
    readonly shifts: readonly CalendarEntry[];
    readonly profile: UserProfile;
    readonly value: ReturnType<typeof calculateMonthlySummary>;
  };
  compliance?: {
    readonly shifts: readonly CalendarEntry[];
    readonly profile: UserProfile;
    readonly referenceDate: string;
    readonly value: MonthlyComplianceResult;
  };
  pay?: {
    readonly monthShifts: readonly CalendarEntry[];
    readonly allowanceShifts: readonly CalendarEntry[];
    readonly profile: UserProfile;
    readonly decision: MonthlyTariffDecision | null;
    readonly workPatternSettings: TvoedWorkPatternSettings | undefined;
    readonly value: ReturnType<typeof calculateMonthlyPayEstimate>;
  };
  distribution?: {
    readonly entries: readonly CalendarEntry[];
    readonly value: ReadonlyMap<ShiftType, number>;
  };
}

export interface AnnualReportComputationCache {
  readonly byResolver: WeakMap<RuleResolver, Map<string, CachedAnnualMonth>>;
}

export function createAnnualReportComputationCache(): AnnualReportComputationCache {
  return { byResolver: new WeakMap() };
}

function sameItems<T>(left: readonly T[], right: readonly T[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

function monthCache(
  cache: AnnualReportComputationCache | undefined,
  ruleResolver: RuleResolver,
  month: string,
): CachedAnnualMonth {
  if (!cache) return {};
  const months = cache.byResolver.get(ruleResolver) ?? new Map<string, CachedAnnualMonth>();
  const existing = months.get(month);
  if (existing) return existing;
  if (!months.has(month) && months.size >= 36) {
    const oldest = months.keys().next().value;
    if (oldest !== undefined) months.delete(oldest);
  }
  const created: CachedAnnualMonth = {};
  months.set(month, created);
  if (!cache.byResolver.has(ruleResolver)) cache.byResolver.set(ruleResolver, months);
  return created;
}

function* calculateAnnualMonthContribution(
  month: string,
  window: AnalysisEntryWindow,
  profile: UserProfile,
  decision: MonthlyTariffDecision | null,
  workPatternSettings: TvoedWorkPatternSettings | undefined,
  referenceDate: string,
  ruleResolver: RuleResolver,
  cached: CachedAnnualMonth,
  entries: readonly CalendarEntry[],
  tariffDecisions: readonly MonthlyTariffDecision[],
): Generator<number, AnnualMonthContribution, void> {
  profile = employmentProfileAt(profile, month + "-01");
  let summary =
    cached.summary &&
    cached.summary.profile === profile &&
    sameItems(cached.summary.shifts, window.monthShifts)
      ? cached.summary.value
      : null;
  if (summary === null) {
    summary = calculateMonthlySummary(month, window.monthShifts, profile, ruleResolver);
    cached.summary = { shifts: window.monthShifts, profile, value: summary };
    yield 1;
  }

  let compliance =
    cached.compliance &&
    cached.compliance.profile === profile &&
    cached.compliance.referenceDate === referenceDate &&
    sameItems(cached.compliance.shifts, window.complianceShifts)
      ? cached.compliance.value
      : null;
  if (compliance === null) {
    const steps = calculateMonthlyComplianceSteps(
      month,
      window.complianceShifts,
      profile.timeZone,
      {
        employmentProfile: profile,
        federalState: profile.federalState,
        holidayRegion: profile.holidayRegion,
        referenceDate,
        ruleResolver,
        weeklyMinutes: profile.weeklyMinutes,
        regularRotatingNightWork: profile.regularRotatingNightWork,
        sundayHolidayWorkEligible: profile.sundayHolidayWorkEligible,
        allEmploymentWorkRecorded: profile.allEmploymentWorkRecorded,
      },
    );
    while (true) {
      const step = steps.next();
      if (step.done) {
        compliance = step.value;
        break;
      }
      yield 2;
    }
    cached.compliance = {
      shifts: window.complianceShifts,
      profile,
      referenceDate,
      value: compliance,
    };
  }

  const absenceMonth = window.monthShifts.some((e) => isTariffAbsence(e, profile));
  let pay =
    !absenceMonth &&
    cached.pay &&
    cached.pay.profile === profile &&
    cached.pay.decision === decision &&
    cached.pay.workPatternSettings === workPatternSettings &&
    sameItems(cached.pay.monthShifts, window.monthShifts) &&
    sameItems(cached.pay.allowanceShifts, window.allowanceShifts)
      ? cached.pay.value
      : null;
  if (pay === null) {
    pay = absenceMonth
      ? tariffAbsenceMonthPay(
          month,
          profile,
          entries,
          tariffDecisions,
          workPatternSettings,
          ruleResolver,
        )
      : calculateMonthlyPayEstimate(
          month,
          window.monthShifts,
          profile,
          decision,
          window.allowanceShifts,
          workPatternSettings,
          ruleResolver,
        );
    cached.pay = {
      monthShifts: window.monthShifts,
      allowanceShifts: window.allowanceShifts,
      profile,
      decision,
      workPatternSettings,
      value: pay,
    };
    yield 3;
  }

  let distribution =
    cached.distribution && sameItems(cached.distribution.entries, window.monthEntries)
      ? cached.distribution.value
      : null;
  if (distribution === null) {
    distribution = buildShiftTypeDistribution(month, window.monthEntries);
    cached.distribution = { entries: window.monthEntries, value: distribution };
  }
  let shiftTypeAnalysis =
    cached.shiftTypeAnalysis &&
    cached.shiftTypeAnalysis.profile === profile &&
    sameItems(cached.shiftTypeAnalysis.entries, window.monthEntries)
      ? cached.shiftTypeAnalysis.value
      : null;
  if (shiftTypeAnalysis === null) {
    shiftTypeAnalysis = buildMonthlyShiftTypeAnalysis(
      month,
      window.monthEntries,
      profile,
      ruleResolver,
    );
    cached.shiftTypeAnalysis = { profile, entries: window.monthEntries, value: shiftTypeAnalysis };
  }
  const allowanceAmount =
    (pay.absencePayAmount ?? 0) +
    pay.allowanceAmount +
    pay.tvoedAllowanceAmount +
    pay.careAllowanceAmount +
    substitutionBonusCents(pay) / 100;

  return Object.freeze({
    shiftTypeAnalysis,
    report: Object.freeze({
      month,
      entryCount: window.monthEntries.length,
      targetMinutes: summary.targetMinutes,
      ...(summary.targetCalculation ? { targetStatus: summary.targetCalculation.status } : {}),
      actualMinutes: summary.actualMinutes,
      ...(summary.timeAccountMinutes === undefined
        ? {}
        : { timeAccountMinutes: summary.timeAccountMinutes }),
      balanceMinutes: summary.specialDutyNotes?.length ? null : summary.balanceMinutes,
      timePremiumAmount: profile.tariff !== null && pay.available ? pay.timePremiumAmount : null,
      estimatedGrossAmount: pay.estimatedGrossAmount,
      ...(pay.provisionalTariffMonths?.length
        ? { provisionalTariffMonths: pay.provisionalTariffMonths }
        : {}),
      premiumAmount: pay.timePremiumAmount + pay.overtimeAmount + allowanceAmount,
      ...countChecks(compliance.issues),
      ...(profile.workplaceHistory?.length
        ? { legalRestKeys: restFindingKeys(compliance.issues) }
        : {}),
      checkCounts: classifyChecks(compliance.issues),
    }),
    workMinutes: summary.work.minutes,
    trainingMinutes: summary.training.minutes,
    vacationDays: summary.vacation.entryCount,
    sickDays: countSickDays(window.monthShifts),
    freeDays: summary.free.entryCount,
    availablePay: pay.available && pay.estimatedGrossAmount !== null,
    estimatedGrossAmount: pay.estimatedGrossAmount ?? 0,
    premiumAmount: pay.timePremiumAmount,
    overtimeAmount: pay.overtimeAmount,
    allowanceAmount,
    distribution,
  });
}

export function* buildAnnualReportSteps(
  year: number,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  tariffDecisions: readonly MonthlyTariffDecision[],
  workPatternSettings?: TvoedWorkPatternSettings,
  cache?: AnnualReportComputationCache,
  referenceDate = Temporal.Now.plainDateISO(profile.timeZone).toString(),
  ruleResolver: RuleResolver = bundledRuleResolver,
): Generator<number, AnnualReport, void> {
  if (!Number.isInteger(year) || year < 1900 || year > 4099) {
    throw new Error("Ungültiges Berichtsjahr.");
  }

  const shiftAnalyses: MonthlyShiftTypeAnalysis[] = [];
  const distribution = new Map<ShiftType, number>();
  const months: AnnualMonthReport[] = [];
  let targetMinutes = 0;
  let actualMinutes = 0;
  let workMinutes = 0;
  let trainingMinutes = 0;
  let vacationDays = 0;
  let sickDays = 0;
  let freeDays = 0;
  let entryCount = 0;
  let activeMonthCount = 0;
  let availablePayMonthCount = 0;
  let estimatedGrossAmount = 0;
  let premiumAmount = 0;
  let overtimeAmount = 0;
  let allowanceAmount = 0;
  let criticalCount = 0;
  let warningCount = 0;
  const windows = Array.from({ length: 12 }, (_, monthIndex) =>
    selectAnalysisEntryWindow(
      entries,
      `${year}-${String(monthIndex + 1).padStart(2, "0")}`,
      ruleResolver,
    ),
  );
  const decisionsByMonth = new Map(tariffDecisions.map((item) => [item.month, item]));

  for (let index = 1; index <= 12; index += 1) {
    const month = `${year}-${String(index).padStart(2, "0")}`;
    const window = windows[index - 1];
    const decision = decisionsByMonth.get(month) ?? null;
    const calculation = calculateAnnualMonthContribution(
      month,
      window,
      profile,
      decision,
      workPatternSettings,
      referenceDate,
      ruleResolver,
      monthCache(cache, ruleResolver, month),
      entries,
      tariffDecisions,
    );
    let contribution: AnnualMonthContribution;
    while (true) {
      const step = calculation.next();
      if (step.done) {
        contribution = step.value;
        break;
      }
      yield index;
    }

    shiftAnalyses.push(contribution.shiftTypeAnalysis);
    for (const [type, count] of contribution.distribution) {
      distribution.set(type, (distribution.get(type) ?? 0) + count);
    }

    targetMinutes += contribution.report.targetMinutes ?? 0;
    actualMinutes += contribution.report.actualMinutes;
    workMinutes += contribution.workMinutes;
    trainingMinutes += contribution.trainingMinutes;
    vacationDays += contribution.vacationDays;
    sickDays += contribution.sickDays;
    freeDays += contribution.freeDays;
    entryCount += contribution.report.entryCount;
    if (contribution.report.entryCount > 0) activeMonthCount += 1;
    if (contribution.availablePay) {
      availablePayMonthCount += 1;
      estimatedGrossAmount += contribution.estimatedGrossAmount;
    }
    premiumAmount += contribution.premiumAmount;
    overtimeAmount += contribution.overtimeAmount;
    allowanceAmount += contribution.allowanceAmount;
    criticalCount += contribution.report.criticalCount;
    warningCount += contribution.report.warningCount;

    months.push(contribution.report);
    yield index;
  }

  return Object.freeze({
    year,
    shiftTypeAnalysis: combineShiftTypeAnalyses(shiftAnalyses),
    salarySource:
      profile.tariff !== null
        ? ("TARIFF" as const)
        : profile.manualMonthlyGrossCents != null
          ? ("MANUAL" as const)
          : ("UNSET" as const),
    months: Object.freeze(months),
    targetMinutes,
    ...(months.some((month) => month.targetStatus)
      ? {
          targetStatus: months.some((month) => month.targetStatus === "PROVISIONAL")
            ? ("PROVISIONAL" as const)
            : ("FINAL" as const),
        }
      : {}),
    actualMinutes,
    ...(months.some((month) => month.timeAccountMinutes !== undefined)
      ? {
          timeAccountMinutes: months.some((month) => month.timeAccountMinutes === null)
            ? null
            : months.reduce(
                (sum, month) => sum + (month.timeAccountMinutes ?? month.actualMinutes),
                0,
              ),
        }
      : {}),
    balanceMinutes: months.some((month) => month.balanceMinutes === null)
      ? null
      : months.some((month) => month.timeAccountMinutes !== undefined)
        ? months.reduce((sum, month) => sum + month.balanceMinutes!, 0)
        : actualMinutes - targetMinutes,
    workMinutes,
    trainingMinutes,
    vacationDays,
    sickDays,
    freeDays,
    entryCount,
    activeMonthCount,
    availablePayMonthCount,
    estimatedGrossAmount: roundMoney(estimatedGrossAmount),
    premiumAmount: roundMoney(premiumAmount),
    overtimeAmount: roundMoney(overtimeAmount),
    allowanceAmount: roundMoney(allowanceAmount),
    criticalCount,
    warningCount,
    distribution,
    worktimeCoverageComplete: true,
    complianceCoverageComplete: true,
  });
}

export function buildAnnualReport(
  year: number,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  tariffDecisions: readonly MonthlyTariffDecision[],
  workPatternSettings?: TvoedWorkPatternSettings,
  ruleResolver: RuleResolver = bundledRuleResolver,
): AnnualReport {
  const steps = buildAnnualReportSteps(
    year,
    entries,
    profile,
    tariffDecisions,
    workPatternSettings,
    undefined,
    undefined,
    ruleResolver,
  );
  while (true) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
