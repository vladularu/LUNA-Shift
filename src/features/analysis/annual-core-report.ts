import { isTariffAbsence } from "@/domain/absence-pay";
import { tariffAbsenceMonthPay } from "@/features/salary/salary-month-input";
import { restFindingKeys } from "@/engine/workplace-resolution";
import { employmentProfileAt } from "@/domain/employment-history";
import type { CompliancePreparation } from "@/engine/compliance-preparation";
import type { PreparedRestProvider } from "@/engine/compliance-rest-kernel";
import { WorkingTimeTargetError } from "@/domain/working-time-target-validation";
import { selectTvhKrAssessmentShifts } from "@/engine/simple-tvh-kr-profile-pay";
import { selectTvUkAssessmentShifts } from "@/engine/simple-tvuk-nursing-profile-pay";
import { selectTvlKrAssessmentShifts } from "@/engine/simple-tvl-kr-profile-pay";
import { selectVkaEAssessmentShifts } from "@/engine/simple-vka-e-pay";
import { selectNursingTrainingAssessmentShifts } from "@/engine/simple-nursing-training-pay";
import type {
  CalendarEntry,
  MonthlyComplianceResult,
  MonthlyPayEstimate,
  MonthlyTariffDecision,
  ShiftEntry,
  ShiftType,
  TvoedWorkPatternSettings,
  UserProfile,
} from "@/domain/types";
import { calculateMonthlyComplianceSteps } from "@/engine/compliance";
import { COMPLIANCE_CALCULATION_VERSION } from "@/engine/compliance-version";
import { calculateMonthlySummary, calculateMonthlySummarySteps } from "@/engine/monthly-summary";
import { prepareMonthlyPaySteps } from "@/engine/prepare-monthly-pay";
import { calculateMonthlyPayEstimate } from "@/engine/simple-pay";
import { calculateAssessedMonthlyRemuneration } from "@/engine/remuneration-month";
import { hasOwnSalaryMonth, ownSalaryMonthPay } from "@/engine/manual-salary-gross";
import { substitutionBonusCents, withSubstitutionBonuses } from "@/engine/substitution-bonus";
import { createManualMonthlyPayEstimate } from "@/engine/pay-fallback";
import {
  summarizeAnnualRemuneration,
  type AnnualRemunerationInput,
  type AnnualMonthlyRemuneration,
  type AnnualRemunerationMonth,
} from "./annual-remuneration";
import {
  selectAllowanceShifts,
  selectComplianceShifts,
  selectMonthlyAnalysisEntries,
} from "@/features/analysis/analysis-data";
import {
  buildMonthlyShiftTypeAnalysisSteps,
  combineShiftTypeAnalyses,
  type MonthlyShiftTypeAnalysis,
  buildMonthlyTimedShiftTypeAnalysisSteps,
} from "@/features/analysis/analysis-metrics";
import type { AnnualMonthReport, AnnualReport } from "@/features/analysis/annual-report";
import { classifyChecks, countChecks } from "./check-visibility";
import {
  trainingComplianceForState,
  type TrainingComplianceData,
  type TrainingComplianceResult,
} from "./training-compliance";
import { buildShiftTypeDistribution } from "@/features/calendar/calendar-metrics";
import {
  requireResolvedPackage,
  RuleResolutionError,
  type RuleResolver,
} from "@/rules/rule-resolver";

const ABSENCE_TYPES = new Set<ShiftType>(["VACATION", "SICK", "FREE"]);

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function captureRuleValue<T>(calculate: () => T): T | null {
  try {
    return calculate();
  } catch (error) {
    if (error instanceof RuleResolutionError || error instanceof WorkingTimeTargetError)
      return null;
    throw error;
  }
}

function* captureRuleSteps<T>(
  calculate: () => Generator<number, T, void>,
): Generator<number, T | null, void> {
  try {
    return yield* calculate();
  } catch (error) {
    if (error instanceof RuleResolutionError || error instanceof WorkingTimeTargetError)
      return null;
    throw error;
  }
}

export function buildAnnualCoreReport(
  year: number,
  entries: readonly CalendarEntry[],
  profile: Pick<UserProfile, "timeZone">,
): AnnualReport {
  const steps = buildAnnualCoreReportSteps(year, entries, profile);
  while (true) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export function* buildAnnualCoreReportSteps(
  year: number,
  entries: readonly CalendarEntry[],
  profile: Pick<UserProfile, "timeZone">,
): Generator<number, AnnualReport, void> {
  const shiftAnalyses: MonthlyShiftTypeAnalysis[] = [];
  const distribution = new Map<ShiftType, number>();
  const months: AnnualMonthReport[] = [];
  let actualMinutes = 0;
  let workMinutes = 0;
  let trainingMinutes = 0;
  let vacationDays = 0;
  let sickDays = 0;
  let freeDays = 0;
  let entryCount = 0;
  let activeMonthCount = 0;

  for (let monthIndex = 1; monthIndex <= 12; monthIndex += 1) {
    const month = `${year}-${String(monthIndex).padStart(2, "0")}`;
    const monthEntries = entries.filter(
      (entry) => entry.deletedAt === null && entry.date.startsWith(`${month}-`),
    );
    const shifts = monthEntries.filter((entry): entry is ShiftEntry => entry.kind === "SHIFT");
    const timed = yield* buildMonthlyTimedShiftTypeAnalysisSteps(month, monthEntries, profile);
    shiftAnalyses.push(timed);
    const monthDistribution = buildShiftTypeDistribution(month, monthEntries);
    for (const [type, count] of monthDistribution) {
      distribution.set(type, (distribution.get(type) ?? 0) + count);
    }
    const monthWorkMinutes = timed.items
      .filter((item) => item.type !== "TRAINING" && !ABSENCE_TYPES.has(item.type))
      .reduce((sum, item) => sum + item.minutes, 0);
    const monthTrainingMinutes = timed.items.find((item) => item.type === "TRAINING")?.minutes ?? 0;
    const monthActualMinutes = monthWorkMinutes + monthTrainingMinutes;

    actualMinutes += monthActualMinutes;
    workMinutes += monthWorkMinutes;
    trainingMinutes += monthTrainingMinutes;
    vacationDays += shifts.filter((shift) => shift.type === "VACATION").length;
    sickDays += shifts.filter((shift) => shift.type === "SICK").length;
    freeDays += shifts.filter((shift) => shift.type === "FREE").length;
    entryCount += monthEntries.length;
    if (monthEntries.length > 0) activeMonthCount += 1;
    months.push(
      Object.freeze({
        month,
        entryCount: monthEntries.length,
        targetMinutes: null,
        actualMinutes: monthActualMinutes,
        balanceMinutes: null,
        estimatedGrossAmount: null,
        timePremiumAmount: null,
        premiumAmount: 0,
        criticalCount: 0,
        warningCount: 0,
      }),
    );
  }

  return Object.freeze({
    year,
    shiftTypeAnalysis: combineShiftTypeAnalyses(shiftAnalyses),
    months: Object.freeze(months),
    targetMinutes: null,
    actualMinutes,
    balanceMinutes: null,
    workMinutes,
    trainingMinutes,
    vacationDays,
    sickDays,
    freeDays,
    entryCount,
    activeMonthCount,
    availablePayMonthCount: 0,
    estimatedGrossAmount: 0,
    premiumAmount: 0,
    overtimeAmount: 0,
    allowanceAmount: 0,
    criticalCount: 0,
    warningCount: 0,
    distribution,
    worktimeCoverageComplete: false,
    complianceCoverageComplete: false,
  });
}

interface AvailableMonthCalculation {
  readonly remuneration?: AnnualMonthlyRemuneration | null;
  readonly shiftTypeAnalysis: MonthlyShiftTypeAnalysis | null;
  readonly compliance: MonthlyComplianceResult | null;
  readonly pay: MonthlyPayEstimate | null;
  readonly summary: ReturnType<typeof calculateMonthlySummary> | null;
}

interface CachedPart<T> {
  readonly key: string;
  readonly value: T;
}

export interface AvailableMonthCache {
  remuneration?: CachedPart<AnnualMonthlyRemuneration | null>;
  shiftTypeAnalysis?: CachedPart<MonthlyShiftTypeAnalysis | null>;
  summary?: CachedPart<ReturnType<typeof calculateMonthlySummary> | null>;
  compliance?: CachedPart<MonthlyComplianceResult | null>;
  pay?: CachedPart<MonthlyPayEstimate | null>;
}

export function createAnnualAvailableReportCache() {
  return new WeakMap<RuleResolver, Map<string, AvailableMonthCache>>();
}

export function annualInputKey(value: unknown): string {
  return JSON.stringify([COMPLIANCE_CALCULATION_VERSION, value], (_key, item: unknown) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return item;
    const record = item as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, record[key]]),
    );
  });
}

export interface AnnualRestPreparation {
  readonly inputs: Map<string, ReturnType<typeof annualComplianceInput>>;
  readonly contexts: CompliancePreparation;
  readonly provider: PreparedRestProvider;
}

export function annualComplianceInput(
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  referenceDate: string,
  ruleResolver: RuleResolver,
  youthProtection = false,
) {
  profile = employmentProfileAt(profile, month + "-01");
  const shifts = captureRuleValue(() => {
    requireResolvedPackage(ruleResolver.resolveHoliday(`${month}-01`));
    return selectComplianceShifts(entries, month, ruleResolver);
  });
  return {
    profile,
    shifts,
    key: annualInputKey([shifts, profile, referenceDate, youthProtection]),
  };
}

export interface AnnualComputationOptions {
  readonly restPreparation?: AnnualRestPreparation;
  readonly youthProtection?: boolean;
  readonly training?: {
    readonly data: TrainingComplianceData;
    readonly shifts: readonly ShiftEntry[];
  };
  readonly remuneration?: AnnualRemunerationInput;
  readonly cache?: ReturnType<typeof createAnnualAvailableReportCache>;
  readonly onCore?: (report: AnnualReport) => void;
  readonly onMonth?: (month: string, parts: AvailableMonthCache) => void;
}

function* calculateAvailableMonth(
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  decision: MonthlyTariffDecision | null,
  workPatternSettings: TvoedWorkPatternSettings,
  referenceDate: string,
  ruleResolver: RuleResolver,
  cached: AvailableMonthCache,
  tariffDecisions: readonly MonthlyTariffDecision[],
  remuneration?: AnnualRemunerationInput,
  youthProtection = false,
  restPreparation?: AnnualRestPreparation,
): Generator<number, AvailableMonthCalculation, void> {
  const restInput =
    restPreparation?.inputs.get(month) ??
    annualComplianceInput(month, entries, profile, referenceDate, ruleResolver, youthProtection);
  profile = restInput.profile;
  const monthlyEntries = selectMonthlyAnalysisEntries(entries, month);
  const summaryKey = annualInputKey([monthlyEntries.monthShifts, profile]);
  const summary =
    cached.summary?.key === summaryKey
      ? cached.summary.value
      : yield* captureRuleSteps(() =>
          calculateMonthlySummarySteps(month, monthlyEntries.monthShifts, profile, ruleResolver),
        );
  cached.summary = { key: summaryKey, value: summary };
  const shiftTypeAnalysis =
    cached.shiftTypeAnalysis?.key === summaryKey
      ? cached.shiftTypeAnalysis.value
      : summary === null
        ? null
        : yield* buildMonthlyShiftTypeAnalysisSteps(
            month,
            monthlyEntries.monthEntries,
            profile,
            ruleResolver,
          );
  cached.shiftTypeAnalysis = { key: summaryKey, value: shiftTypeAnalysis };
  yield 1;

  let compliance: MonthlyComplianceResult | null = null;
  const complianceShifts = restInput.shifts;
  // Use the engine's complete legal window, not merely the edited month.
  const complianceKey = restInput.key;
  if (cached.compliance?.key === complianceKey) {
    compliance = cached.compliance.value;
  } else if (complianceShifts !== null) {
    try {
      const steps = calculateMonthlyComplianceSteps(month, complianceShifts, profile.timeZone, {
        preparation: restPreparation?.contexts,
        restKernel: restPreparation?.provider,
        employmentProfile: profile,
        federalState: profile.federalState,
        holidayRegion: profile.holidayRegion,
        referenceDate,
        ruleResolver,
        weeklyMinutes: profile.weeklyMinutes,
        regularRotatingNightWork: profile.regularRotatingNightWork,
        sundayHolidayWorkEligible: profile.sundayHolidayWorkEligible,
        allEmploymentWorkRecorded: profile.allEmploymentWorkRecorded,
        youthProtection,
      });
      while (true) {
        const step = steps.next();
        if (step.done) {
          compliance = step.value;
          break;
        }
        yield 2;
      }
    } catch (error) {
      if (!(error instanceof RuleResolutionError)) throw error;
    }
  }
  cached.compliance = { key: complianceKey, value: compliance };
  yield 2;

  if (remuneration !== undefined) {
    const decisions = remuneration.allowanceDecisions.find(
      (item) => item.month === month,
    )?.decisions;
    const key = annualInputKey([
      remuneration.status,
      remuneration.profiles,
      remuneration.shifts,
      remuneration.overtimeAllocations,
      remuneration.paidAbsences,
      remuneration.actualAnnualPayments,
      remuneration.tariffAnnualClaims,
      remuneration.tvlShiftWork,
      remuneration.savedAnnexAConfirmations,
      remuneration.savedAnnexAPremiumFacts,
      remuneration.annexAPauseDetails,
      remuneration.annexAPauseDetailsComplete,
      remuneration.savedSueConfirmations,
      remuneration.savedSueAllowanceConfirmations,
      decisions,
      profile,
      decision,
      workPatternSettings,
    ]);
    const result =
      cached.remuneration?.key === key
        ? cached.remuneration.value
        : remuneration.status !== "ready"
          ? null
          : captureRuleValue(() => {
              const monthlyInput = {
                month,
                shifts: remuneration.shifts,
                history: remuneration.profiles,
                savedOvertimeAllocations: remuneration.overtimeAllocations,
                paidAbsences: remuneration.paidAbsences,
                actualAnnualPayments: remuneration.actualAnnualPayments,
                tariffAnnualClaims: remuneration.tariffAnnualClaims,
                tvlShiftWork: remuneration.tvlShiftWork,
                savedAnnexAConfirmations: remuneration.savedAnnexAConfirmations,
                savedAnnexAPremiumFacts: remuneration.savedAnnexAPremiumFacts,
                annexAPauseDetails: remuneration.annexAPauseDetails,
                annexAEntriesComplete: true,
                annexAPauseDetailsComplete: remuneration.annexAPauseDetailsComplete,
                savedSueConfirmations: remuneration.savedSueConfirmations,
                savedSueAllowanceConfirmations: remuneration.savedSueAllowanceConfirmations,
                workProfile: profile,
                settings: workPatternSettings,
                resolver: ruleResolver,
                decisions,
                legacyDecision: decision,
              };
              return calculateAssessedMonthlyRemuneration(monthlyInput);
            });
    cached.remuneration = { key, value: result };
    yield 3;
    return { compliance, pay: null, summary, shiftTypeAnalysis, remuneration: result };
  }

  // Legacy callers remain supported until their UI hooks supply the dated snapshot.
  const allowanceShifts = captureRuleValue(() =>
    profile.tvhKrTariff
      ? selectTvhKrAssessmentShifts(entries, month)
      : profile.tvUkNursingTariff
        ? selectTvUkAssessmentShifts(entries, month)
        : profile.tvlKrTariff || profile.tvalPflegeTariff
          ? selectTvlKrAssessmentShifts(entries, month)
          : profile.vkaETariff
            ? selectVkaEAssessmentShifts(entries, month)
            : profile.nursingTrainingTariff
              ? selectNursingTrainingAssessmentShifts(entries, month)
              : profile.tariff === null
                ? monthlyEntries.monthShifts
                : selectAllowanceShifts(entries, month, ruleResolver),
  );
  const absenceMonth = monthlyEntries.monthShifts.some((e) => isTariffAbsence(e, profile));
  const payKey = annualInputKey([
    ...(absenceMonth ? [entries, tariffDecisions] : []),
    monthlyEntries.monthShifts,
    allowanceShifts,
    profile,
    decision,
    workPatternSettings,
  ]);
  if (cached.pay?.key !== payKey && allowanceShifts !== null)
    yield* prepareMonthlyPaySteps(
      month,
      monthlyEntries.monthShifts,
      profile,
      decision,
      allowanceShifts,
      workPatternSettings,
      ruleResolver,
    );
  const pay =
    cached.pay?.key === payKey
      ? cached.pay.value
      : captureRuleValue(() => {
          if (allowanceShifts === null) return null;
          if (absenceMonth)
            return tariffAbsenceMonthPay(
              month,
              profile,
              entries,
              tariffDecisions,
              workPatternSettings,
              ruleResolver,
            );
          return calculateMonthlyPayEstimate(
            month,
            monthlyEntries.monthShifts,
            profile,
            decision,
            allowanceShifts,
            workPatternSettings,
            ruleResolver,
          );
        });
  cached.pay = { key: payKey, value: pay };
  yield 3;

  return { compliance, pay, summary, shiftTypeAnalysis };
}

export function* buildAnnualAvailableReportSteps(
  year: number,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  tariffDecisions: readonly MonthlyTariffDecision[],
  workPatternSettings: TvoedWorkPatternSettings,
  referenceDate: string,
  ruleResolver: RuleResolver,
  options: AnnualComputationOptions = {},
): Generator<number, AnnualReport, void> {
  if (!Number.isInteger(year) || year < 1900 || year > 4099) {
    throw new Error("Ungültiges Berichtsjahr.");
  }
  const core = yield* buildAnnualCoreReportSteps(year, entries, profile);
  options.onCore?.(core);
  // Explicit paint boundary: do not start legal work in the core's scheduler slice.
  yield 0;
  const monthsCache = options.cache?.get(ruleResolver) ?? new Map<string, AvailableMonthCache>();
  options.cache?.set(ruleResolver, monthsCache);
  const decisions = new Map(tariffDecisions.map((item) => [item.month, item]));
  const remunerationMonths: AnnualRemunerationMonth[] = [];
  const shiftAnalyses: MonthlyShiftTypeAnalysis[] = [];
  const months: AnnualMonthReport[] = [];
  const ownSalaryIncluded = core.months.some(({ month }) => hasOwnSalaryMonth(profile, month));
  let targetMinutes = 0;
  let summaryActualMinutes = 0;
  let estimatedGrossAmount = 0;
  let premiumAmount = 0;
  let overtimeAmount = 0;
  let allowanceAmount = 0;
  let criticalCount = 0;
  let warningCount = 0;
  let availablePayMonthCount = 0;
  let worktimeCoverageComplete = true;
  let complianceCoverageComplete = true;

  for (const coreMonth of core.months) {
    const cached = monthsCache.get(coreMonth.month) ?? {};
    const previous = { ...cached };
    if (!monthsCache.has(coreMonth.month) && monthsCache.size >= 36) {
      monthsCache.delete(monthsCache.keys().next().value!);
    }
    monthsCache.set(coreMonth.month, cached);
    const calculation = calculateAvailableMonth(
      coreMonth.month,
      entries,
      profile,
      decisions.get(coreMonth.month) ?? null,
      workPatternSettings,
      referenceDate,
      ruleResolver,
      cached,
      tariffDecisions,
      options.remuneration,
      options.youthProtection,
      options.restPreparation,
    );
    let available: AvailableMonthCalculation;
    while (true) {
      const step = calculation.next();
      if (step.done) {
        available = step.value;
        break;
      }
      yield step.value;
    }
    if (
      (["summary", "shiftTypeAnalysis", "compliance", "pay", "remuneration"] as const).some(
        (part) =>
          previous[part]?.key !== cached[part]?.key ||
          previous[part]?.value !== cached[part]?.value,
      )
    )
      options.onMonth?.(coreMonth.month, cached);

    // Keep the cached ArbZG result unmodified. Training profiles and actual pauses
    // can change independently, including a same-revision backup restoration.
    const compliance: TrainingComplianceResult | null = options.training
      ? trainingComplianceForState({
          month: coreMonth.month,
          adult: available.compliance,
          training: options.training.data,
          shifts: options.training.shifts,
          profile,
          ruleResolver,
        })
      : available.compliance;
    remunerationMonths.push({ month: coreMonth.month, result: available.remuneration ?? null });
    worktimeCoverageComplete &&= available.summary !== null;
    complianceCoverageComplete &&= compliance !== null && compliance.trainingComplete !== false;
    if (available.summary !== null) {
      if (available.shiftTypeAnalysis) shiftAnalyses.push(available.shiftTypeAnalysis);
      targetMinutes += available.summary.targetMinutes;
      summaryActualMinutes += available.summary.actualMinutes;
    }
    if (compliance !== null) {
      criticalCount += compliance.criticalCount;
      warningCount += compliance.warningCount;
    }
    let grossPay = available.pay;
    if (ownSalaryIncluded) {
      const month = coreMonth.month;
      const dated = employmentProfileAt(profile, month + "-01");
      if (hasOwnSalaryMonth(profile, month)) {
        grossPay = captureRuleValue(() => ownSalaryMonthPay(month, entries, profile, ruleResolver));
      } else if (grossPay === null && dated.manualMonthlyGrossCents != null) {
        grossPay = withSubstitutionBonuses(
          createManualMonthlyPayEstimate(month, dated.manualMonthlyGrossCents),
          entries,
        );
      }
    }
    const payAvailable = grossPay?.available === true && grossPay.estimatedGrossAmount !== null;
    if (payAvailable && grossPay !== null) {
      availablePayMonthCount += 1;
      estimatedGrossAmount += grossPay.estimatedGrossAmount ?? 0;
      premiumAmount += grossPay.timePremiumAmount;
      overtimeAmount += grossPay.overtimeAmount;
      allowanceAmount +=
        grossPay.allowanceAmount +
        grossPay.tvoedAllowanceAmount +
        grossPay.careAllowanceAmount +
        substitutionBonusCents(grossPay) / 100 +
        (grossPay.absencePayAmount ?? 0);
    }
    months.push(
      Object.freeze({
        ...coreMonth,
        complianceComplete: compliance !== null && compliance.trainingComplete !== false,
        trainingTimeDays: compliance?.trainingTimeDays ?? [],
        timePremiumAmount:
          payAvailable &&
          (ownSalaryIncluded ||
            profile.tariff !== null ||
            profile.nursingTrainingTariff != null ||
            profile.vkaETariff != null ||
            profile.tvlKrTariff != null ||
            profile.tvUkNursingTariff != null ||
            profile.tvhKrTariff != null ||
            profile.tvalPflegeTariff != null)
            ? grossPay!.timePremiumAmount
            : null,
        targetMinutes: available.summary?.targetMinutes ?? null,
        targetStatus: available.summary?.targetCalculation?.status,
        actualMinutes: available.summary?.actualMinutes ?? coreMonth.actualMinutes,
        ...(available.summary?.timeAccountMinutes === undefined
          ? {}
          : { timeAccountMinutes: available.summary.timeAccountMinutes }),
        balanceMinutes: available.summary?.specialDutyNotes?.length
          ? null
          : (available.summary?.balanceMinutes ?? null),
        estimatedGrossAmount: payAvailable ? (grossPay?.estimatedGrossAmount ?? null) : null,
        ...(available.pay?.provisionalTariffMonths?.length
          ? { provisionalTariffMonths: available.pay.provisionalTariffMonths }
          : {}),
        premiumAmount: payAvailable
          ? (grossPay?.timePremiumAmount ?? 0) +
            (grossPay?.overtimeAmount ?? 0) +
            (grossPay?.allowanceAmount ?? 0) +
            (grossPay?.tvoedAllowanceAmount ?? 0) +
            (grossPay?.careAllowanceAmount ?? 0) +
            (grossPay ? substitutionBonusCents(grossPay) / 100 : 0) +
            (grossPay?.absencePayAmount ?? 0)
          : 0,
        ...countChecks(compliance?.issues ?? []),
        ...(profile.workplaceHistory?.length
          ? { legalRestKeys: restFindingKeys(compliance?.issues ?? []) }
          : {}),
        checkCounts: classifyChecks(compliance?.issues ?? []),
      }),
    );
    yield 4;
  }

  const actualMinutes = worktimeCoverageComplete ? summaryActualMinutes : core.actualMinutes;
  const remuneration =
    options.remuneration === undefined
      ? undefined
      : summarizeAnnualRemuneration(year, options.remuneration.status, remunerationMonths);
  return Object.freeze({
    ...core,
    ...(ownSalaryIncluded ? { ownSalaryIncluded } : {}),
    ...(remuneration === undefined ? {} : { remuneration }),
    shiftTypeAnalysis: worktimeCoverageComplete
      ? combineShiftTypeAnalyses(shiftAnalyses)
      : core.shiftTypeAnalysis,
    salarySource:
      profile.tariff !== null ||
      profile.nursingTrainingTariff != null ||
      profile.vkaETariff != null ||
      profile.tvlKrTariff != null ||
      profile.tvUkNursingTariff != null ||
      profile.tvhKrTariff != null ||
      profile.tvalPflegeTariff != null
        ? ("TARIFF" as const)
        : profile.ownRemuneration || profile.manualMonthlyGrossCents != null
          ? ("MANUAL" as const)
          : ("UNSET" as const),
    months: Object.freeze(months),
    targetMinutes: worktimeCoverageComplete ? targetMinutes : null,
    targetStatus: !worktimeCoverageComplete
      ? "UNAVAILABLE"
      : months.some((item) => item.targetStatus === "PROVISIONAL")
        ? "PROVISIONAL"
        : profile && "workingTimeTarget" in profile
          ? "FINAL"
          : undefined,
    actualMinutes,
    ...(months.some((month) => month.timeAccountMinutes !== undefined)
      ? {
          timeAccountMinutes:
            worktimeCoverageComplete && months.every((month) => month.timeAccountMinutes !== null)
              ? months.reduce(
                  (sum, month) => sum + (month.timeAccountMinutes ?? month.actualMinutes),
                  0,
                )
              : null,
        }
      : {}),
    balanceMinutes:
      worktimeCoverageComplete && months.every((item) => item.balanceMinutes !== null)
        ? months.some((month) => month.timeAccountMinutes !== undefined)
          ? months.reduce((sum, month) => sum + month.balanceMinutes!, 0)
          : actualMinutes - targetMinutes
        : null,
    availablePayMonthCount,
    estimatedGrossAmount: roundMoney(estimatedGrossAmount),
    premiumAmount: roundMoney(premiumAmount),
    overtimeAmount: roundMoney(overtimeAmount),
    allowanceAmount: roundMoney(allowanceAmount),
    criticalCount,
    warningCount,
    worktimeCoverageComplete,
    complianceCoverageComplete,
  });
}
