import {
  prepareComplianceCalendarSteps,
  type CompliancePreparation,
} from "./compliance-preparation";
import type { PreparedRestProvider } from "./compliance-rest-kernel";
import { checkPlanningSeries } from "./compliance-planning-series";
import { specialDutyComplianceIssues } from "./special-duty-compliance";
import {
  createSplitDutyBreakCheck,
  interruptionMinutes,
  workGroupsByRecordedDate,
  type SplitDutyBreakCheck,
} from "./compliance-split-breaks";
import { createDatedComplianceCalculator, employmentEvidenceIntervals } from "./dated-compliance";
import { hasAgreedRestLimit, rulesAt } from "@/domain/workplace-rules";
import { employmentProfileAt } from "@/domain/employment-history";
import { Temporal } from "@js-temporal/polyfill";
import { finishMonthlyCompliance } from "./compliance-result";
import { checkPlanningNightsSteps } from "./planning-night-recovery";
import { checkTariffWorkingTimeSteps } from "./tariff-compliance";
import { checkPlanningWeekendsSteps } from "./planning-weekends";

import type {
  UserProfile,
  ComplianceIssue,
  FederalState,
  HolidayRegion,
  MonthlyComplianceResult,
  ShiftEntry,
} from "@/domain/types";
import { calculateSimpleYouthCompliance } from "@/engine/simple-youth-duty-time";
import { checkEvidenceCompleteness } from "@/engine/compliance-evidence";
import { createComplianceIssue as issue, germanQuantity } from "@/engine/compliance-issue";
import {
  compensatedShortRestIndexes,
  restPeriods,
  type ComplianceInterval as Interval,
} from "@/engine/compliance-sequences";
import {
  checkNightWorkingTimeAverage,
  isNightWork,
  qualifyAsNightWorkerIncrementally,
} from "@/engine/compliance-night-work";
import { checkWorkingTimeAverageIncrementally } from "@/engine/compliance-working-time-average";
import { checkSundayHolidayRestIncrementally } from "@/engine/compliance-sunday-holiday-rest";
import type { RuleLegalRules } from "@/rules/contracts.generated";
import { bundledRuleResolver, type RuleResolver } from "@/rules/rule-resolver";

export {
  prepareComplianceCalendarSteps,
  prepareComplianceIntervalsIncrementally,
} from "./compliance-preparation";

export interface ComplianceOptions {
  readonly restKernel?: PreparedRestProvider;
  readonly preparation?: CompliancePreparation;
  /** The dated orchestrator assesses weekends once with the original full timeline. */
  readonly skipWeekendAssessment?: boolean;
  readonly employmentProfile?: UserProfile;
  readonly employmentAssessmentPeriod?: { readonly from: string; readonly until: string | null };
  readonly federalState?: FederalState;
  readonly referenceDate?: string;
  readonly weeklyMinutes?: number;
  readonly holidayRegion?: HolidayRegion;
  readonly regularRotatingNightWork?: boolean | null;
  readonly sundayHolidayWorkEligible?: boolean | null;
  readonly allEmploymentWorkRecorded?: boolean | null;
  readonly ruleResolver?: RuleResolver;
  readonly sectorId?: string;
  readonly youthProtection?: boolean;
}

const hours = (minutes: number): string => `${Math.round((minutes / 60) * 100) / 100} h`;

function dateLabel(date: Temporal.PlainDate): string {
  return `${String(date.day).padStart(2, "0")}.${String(date.month).padStart(2, "0")}.${date.year}`;
}

function minutesBetween(left: Temporal.ZonedDateTime, right: Temporal.ZonedDateTime): number {
  return Math.round(Number(right.epochMilliseconds - left.epochMilliseconds) / 60_000);
}

function checkDuplicates(intervals: readonly Interval[]): ComplianceIssue[] {
  const seen = new Map<string, ShiftEntry>();
  const issues: ComplianceIssue[] = [];
  for (const item of intervals) {
    const key = [
      item.shift.date,
      item.shift.startTime,
      item.shift.endTime,
      item.shift.breakMinutes,
      item.shift.type,
    ].join("|");
    const previous = seen.get(key);
    if (previous) {
      issues.push(
        issue(
          "critical",
          "LEGAL",
          "DATA_DUPLICATE",
          "Doppelter Kalendereintrag",
          "Derselbe Dienst wurde mit identischer Zeit, Pause und Dienstart mehrfach erfasst.",
          [previous, item.shift],
        ),
      );
    } else {
      seen.set(key, item.shift);
    }
  }
  return issues;
}

function checkOverlaps(intervals: readonly Interval[]): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  for (let index = 0; index < intervals.length - 1; index++) {
    const current = intervals[index];
    const next = intervals[index + 1];
    const duplicate =
      current.start.epochMilliseconds === next.start.epochMilliseconds &&
      current.end.epochMilliseconds === next.end.epochMilliseconds &&
      current.shift.breakMinutes === next.shift.breakMinutes &&
      current.shift.type === next.shift.type;
    if (!duplicate && Temporal.ZonedDateTime.compare(next.start, current.end) < 0) {
      issues.push(
        issue(
          "critical",
          "LEGAL",
          "SHIFT_OVERLAP",
          "Dienste überschneiden sich",
          "Zwei arbeitszeitrelevante Einträge liegen zeitlich übereinander.",
          [current.shift, next.shift],
        ),
      );
    }
  }
  return issues;
}

function hasContinuousWorkOverBreakThreshold(
  items: readonly Interval[],
  rules: RuleLegalRules,
): boolean {
  const firstBreakThreshold = continuousWorkThreshold(rules);
  let blockStart: Temporal.ZonedDateTime | null = null;
  let blockEnd: Temporal.ZonedDateTime | null = null;
  for (const item of items) {
    if (item.shift.breakMinutes > 0) {
      blockStart = null;
      blockEnd = null;
      continue;
    }
    if (
      !blockStart ||
      !blockEnd ||
      minutesBetween(blockEnd, item.start) >= rules.breaks.minimumSegmentMinutes
    ) {
      blockStart = item.start;
      blockEnd = item.end;
    } else if (Temporal.ZonedDateTime.compare(item.end, blockEnd) > 0) {
      blockEnd = item.end;
    }
    if (blockStart && blockEnd && minutesBetween(blockStart, blockEnd) > firstBreakThreshold)
      return true;
  }
  return false;
}

function continuousWorkThreshold(rules: RuleLegalRules): number {
  return Math.min(...rules.breaks.tiers.map((tier) => tier.overMinutes));
}

function requiredBreakMinutes(netMinutes: number, rules: RuleLegalRules): number {
  return rules.breaks.tiers.reduce(
    (required, tier) =>
      netMinutes > tier.overMinutes ? Math.max(required, tier.requiredMinutes) : required,
    0,
  );
}

function* checkWorkingTime(
  intervals: readonly Interval[],
  rules: RuleLegalRules,
  engineContractVersion: number,
  nightWorkerQualified: boolean,
  isPlannedSplitBreak: SplitDutyBreakCheck,
): Generator<number, ComplianceIssue[], void> {
  const issues: ComplianceIssue[] = [];
  for (const items of workGroupsByRecordedDate(intervals)) {
    const shifts = items.map((item) => item.shift);
    const date = shifts.at(-1)!.date;
    const net = items.reduce((sum, item) => sum + item.netMinutes, 0);
    const containsNightWork = items.some((item) => isNightWork(item, rules));
    const interruptions = interruptionMinutes(
      items,
      rules.breaks.minimumSegmentMinutes,
      isPlannedSplitBreak,
      intervals,
    );
    // Split gaps are already outside net work. Credit them only for the break requirement.
    const recordedBreak =
      shifts.reduce((sum, shift) => sum + shift.breakMinutes, 0) + interruptions.planned;

    if (net > rules.workingTime.maxDailyMinutes) {
      issues.push(
        issue(
          "critical",
          "LEGAL",
          "ARBZG_3_MAX_10H",
          "Tagesarbeitszeit über 10 Stunden",
          `${hours(net)} Nettoarbeitszeit überschreiten die ${rules.workingTime.maxDailyMinutes / 60}-Stunden-Grenze.`,
          shifts,
          date,
          {
            rule: "ARBZG_3_MAX_10H",
            netMinutes: net,
            maximumMinutes: rules.workingTime.maxDailyMinutes,
          },
        ),
      );
    } else if (
      engineContractVersion < 4 &&
      net > rules.workingTime.standardDailyMinutes &&
      !(containsNightWork && nightWorkerQualified)
    ) {
      issues.push(
        issue(
          "warning",
          "LEGAL",
          "ARBZG_3_OVER_8H",
          "Tagesarbeitszeit über 8 Stunden",
          `${hours(net)} Nettoarbeitszeit erfordern einen zulässigen Ausgleichszeitraum.`,
          shifts,
          date,
          { rule: "ARBZG_3_OVER_8H", netMinutes: net },
        ),
      );
    }

    const requiredBreak = requiredBreakMinutes(net, rules);
    if (recordedBreak < requiredBreak) {
      if (recordedBreak + interruptions.unconfirmed >= requiredBreak) {
        issues.push(
          issue(
            "warning",
            "LEGAL",
            "ARBZG_4_INTERRUPTION",
            "Unterbrechung als Pause prüfen",
            `${interruptions.unconfirmed} Minuten zwischen Diensten könnten die fehlende Pause abdecken. Bitte die tatsächliche Pausenlage prüfen.`,
            shifts,
            date,
            { rule: "ARBZG_4_INTERRUPTION", interruptionMinutes: interruptions.unconfirmed },
          ),
        );
      } else {
        issues.push(
          issue(
            "critical",
            "LEGAL",
            "ARBZG_4_BREAK",
            "Pause zu kurz",
            `${interruptions.planned > 0 ? "Berücksichtigt" : "Erfasst"} sind ${recordedBreak} Minuten Pause; erforderlich sind mindestens ${requiredBreak} Minuten.`,
            shifts,
            date,
            {
              rule: "ARBZG_4_BREAK",
              recordedBreakMinutes: recordedBreak,
              requiredBreakMinutes: requiredBreak,
            },
          ),
        );
      }
    }
    if (hasContinuousWorkOverBreakThreshold(items, rules)) {
      const thresholdHours = continuousWorkThreshold(rules) / 60;
      const thresholdLabel = germanQuantity(thresholdHours);
      issues.push(
        issue(
          "critical",
          "LEGAL",
          "ARBZG_4_CONTINUOUS",
          `Mehr als ${thresholdLabel} Stunden ohne dokumentierte Pause`,
          `Ein zusammenhängender Arbeitsblock überschreitet ${thresholdLabel} Stunden ohne dokumentierte Ruhepause.`,
          shifts,
          date,
          { rule: "ARBZG_4_CONTINUOUS", maximumContinuousMinutes: continuousWorkThreshold(rules) },
        ),
      );
    }
    for (const item of items) {
      if (item.shift.breakMinutes > item.grossMinutes) {
        issues.push(
          issue(
            "critical",
            "LEGAL",
            "TIME_PLAUSIBILITY",
            "Pause länger als Dienst",
            "Die eingetragene Pause ist länger als die gesamte Brutto-Dienstzeit.",
            [item.shift],
            undefined,
            {
              rule: "TIME_PLAUSIBILITY",
              breakMinutes: item.shift.breakMinutes,
              grossMinutes: item.grossMinutes,
            },
          ),
        );
      }
      if (item.grossMinutes > rules.workingTime.grossPlanningWarningMinutes) {
        issues.push(
          issue(
            "warning",
            "PLANNING",
            "TIME_GROSS_OVER_16H",
            "Dienst länger als 16 Stunden",
            `Die Brutto-Dienstzeit beträgt ${hours(item.grossMinutes)} und sollte auf einen Eingabefehler geprüft werden.`,
            [item.shift],
            undefined,
            { rule: "TIME_GROSS_OVER_16H", grossMinutes: item.grossMinutes },
          ),
        );
      }
    }
    yield 1;
  }
  return issues;
}

function checkRestAndSequence(
  intervals: readonly Interval[],
  referenceDate: Temporal.PlainDate,
  rules: RuleLegalRules,
  sectorId: string,
  profile: UserProfile | undefined,
  originalShifts: readonly ShiftEntry[],
  coverageEnd: string,
): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  const periods = restPeriods(intervals);
  const deviation =
    rules.restPeriod.deviations.find((candidate) => candidate.sectorIds.includes(sectorId)) ?? null;
  const history = profile?.workplaceHistory;
  const original = history?.length ? new Map(originalShifts.map((s) => [s.id, s])) : null;
  const applicable = periods.map(({ current, next }) => {
    if (!history?.length || !profile || !deviation || sectorId !== "care") return null;
    const date = next.start.toPlainDate().toString();
    const employment = employmentProfileAt(profile, date);

    const rule = rulesAt(history, date).rest;
    if (
      rule?.mode !== "rest" ||
      rule.source !== "agreed" ||
      (rule.minutes < rules.restPeriod.defaultMinutes &&
        (!hasAgreedRestLimit(rule) || (employment.industry !== "HEALTHCARE" && !employment.tariff)))
    )
      return null;
    const shift = original?.get(current.shift.id);
    if (!shift || current.shift.id === next.shift.id) return null;
    const kind =
      shift.specialDuty?.kind === "STANDBY"
        ? "standby"
        : shift.specialDuty?.kind === "ON_CALL"
          ? "callout"
          : "regular";
    return rule.duty === "all" || rule.duty === kind ? rule : null;
  });
  const limits = applicable.map((rule) =>
    rule && rule.minutes < rules.restPeriod.defaultMinutes ? rule : null,
  );
  const deviationAt = (index: number) => {
    const local = limits[index];
    if (!local || !deviation) return deviation;
    return local.makeup
      ? {
          ...deviation,
          minimumMinutes: local.minutes,
          compensationMinutes: local.makeup.minutes,
          compensationWithinDays: local.makeup.days,
          compensationWithinCalendarMonths: 0,
        }
      : null;
  };
  const compensated = compensatedShortRestIndexes(
    periods,
    deviationAt,
    rules.restPeriod.defaultMinutes,
  );
  for (let index = 0; index < periods.length; index += 1) {
    const { current, next, minutes: rest } = periods[index];
    if (rest < 0) continue;
    const applicableRule = applicable[index];
    const local = limits[index];
    const makeup = deviationAt(index);
    const minimumMinutes =
      local?.minutes ?? deviation?.minimumMinutes ?? rules.restPeriod.defaultMinutes;
    if (rest < minimumMinutes) {
      issues.push({
        ...issue(
          "critical",
          "LEGAL",
          "ARBZG_5_REST_10H",
          `Ruhezeit unter ${minimumMinutes / 60} Stunden`,
          local
            ? `Die Ruhezeit liegt ${minimumMinutes - rest} Minuten unter der vereinbarten Mindestdauer.`
            : `Zwischen den Diensten liegen nur ${hours(rest)} Ruhezeit. Damit wird auch die für Krankenhäuser und Pflegeeinrichtungen mögliche Verkürzung auf ${minimumMinutes / 60} Stunden unterschritten.`,
          [current.shift, next.shift],
          undefined,
          { rule: "ARBZG_5_REST_10H", restMinutes: rest, minimumRestMinutes: minimumMinutes },
        ),
        ...(applicableRule ? { workplaceRestMinimum: applicableRule.minutes } : {}),
      });
    } else if (
      makeup !== null &&
      rest < rules.restPeriod.defaultMinutes &&
      !compensated.has(index)
    ) {
      const dayDeadline = next.start.toPlainDate().add({ days: makeup.compensationWithinDays });
      const monthDeadline = next.start.toPlainDate().add({
        months: makeup.compensationWithinCalendarMonths ?? 0,
      });
      const deadline =
        Temporal.PlainDate.compare(dayDeadline, monthDeadline) >= 0 ? dayDeadline : monthDeadline;
      const overdue =
        Temporal.PlainDate.compare(referenceDate, deadline) > 0 &&
        (!local ||
          (deadline.toString() <= coverageEnd && profile?.allEmploymentWorkRecorded === true));
      issues.push(
        issue(
          overdue ? "critical" : "warning",
          "LEGAL",
          "ARBZG_5_REST_11H",
          overdue
            ? "Ausgleich für verkürzte Ruhezeit fehlt"
            : "Ausgleich für verkürzte Ruhezeit offen",
          `Die Ruhezeit beträgt ${hours(rest)}. In den eingetragenen Diensten wurde bis ${dateLabel(deadline)} keine noch unbenutzte Ruhezeit von mindestens ${makeup.compensationMinutes / 60} Stunden als Ausgleich erkannt.`,
          [current.shift, next.shift],
          undefined,
          {
            rule: "ARBZG_5_REST_11H",
            restMinutes: rest,
            compensationMinutes: makeup.compensationMinutes,
            compensationDeadline: deadline.toString(),
          },
        ),
      );
    } else if (
      rest >= rules.restPeriod.defaultMinutes &&
      current.shift.type === "LATE" &&
      next.shift.type === "EARLY" &&
      Temporal.PlainDate.from(next.shift.date).since(Temporal.PlainDate.from(current.shift.date))
        .days === rules.planning.lateEarlyDayGap
    ) {
      issues.push(
        issue(
          "warning",
          "PLANNING",
          "PLANNING_LATE_EARLY",
          "Ungünstige Folge Spät zu Früh",
          "Die gesetzliche Ruhezeit ist eingehalten; die kurze Vorwärtsrotation sollte dennoch geprüft werden.",
          [current.shift, next.shift],
          undefined,
          { rule: "PLANNING_LATE_EARLY" },
        ),
      );
    }
  }
  return issues;
}

const datedCompliance = createDatedComplianceCalculator(calculateMonthlyComplianceCoreSteps);
export const calculateMonthlyComplianceSteps = datedCompliance.steps;
export const calculateMonthlyCompliance = datedCompliance.calculate;

function* calculateMonthlyComplianceCoreSteps(
  month: string,
  shifts: readonly ShiftEntry[],
  timeZone: string,
  options: ComplianceOptions = {},
): Generator<number, MonthlyComplianceResult, void> {
  const originalShifts = shifts;
  const dutyIssues = specialDutyComplianceIssues(shifts, month);
  const isPlannedSplitBreak = createSplitDutyBreakCheck(shifts);
  const context = yield* prepareComplianceCalendarSteps(month, shifts, timeZone, options);
  const {
    referenceDate,
    first,
    legalPackage,
    rules,
    baseEnd,
    shortAssessmentStart,
    shortAssessmentEnd,
    start,
    end,
    intervals,
    calculationShifts,
  } = context;
  const ruleResolver = options.ruleResolver ?? bundledRuleResolver;
  shifts = context.shifts;
  const weekend = options.skipWeekendAssessment
    ? null
    : yield* checkPlanningWeekendsSteps(month, originalShifts, timeZone, {
        allEmploymentWorkRecorded: options.allEmploymentWorkRecorded,
        employmentProfile: options.employmentProfile,
        coverageStart: start,
        coverageEnd: Temporal.PlainDate.from(end).add({ days: 1 }).toString(),
      });
  const weekendPlanningIssues = weekend?.issues ?? [];
  const withWeekends = (result: MonthlyComplianceResult): MonthlyComplianceResult => ({
    ...result,
    ...(weekend ? { weekendAssessment: weekend.assessment } : {}),
    // Youth findings keep their own short legal ranges; the result also retains
    // the fully loaded horizon needed by weekend checks and dated aggregation.
    assessmentRange: {
      from:
        result.assessmentRange && result.assessmentRange.from < start
          ? result.assessmentRange.from
          : start,
      through:
        result.assessmentRange && result.assessmentRange.through > end
          ? result.assessmentRange.through
          : end,
    },
  });
  const assessmentStart = shortAssessmentStart.toString();
  const assessmentEnd = shortAssessmentEnd.toString();
  const assessmentIntervals = intervals.filter(
    (item) => item.shift.date >= assessmentStart && item.shift.date <= assessmentEnd,
  );
  const workingTimeAverageIntervals = intervals.filter(
    (item) => item.shift.date >= first.toString() && item.shift.date <= baseEnd.toString(),
  );
  if (options.youthProtection === true) {
    return withWeekends(
      calculateSimpleYouthCompliance(month, intervals, options, [
        ...dutyIssues,
        ...weekendPlanningIssues,
        ...checkDuplicates(assessmentIntervals),
        ...checkOverlaps(assessmentIntervals),
        ...checkPlanningSeries(assessmentIntervals, rules),
      ]),
    );
  }
  if (shifts.length === 0) {
    // No duty-dependent finding is possible without any entry in the entire loaded horizon.
    // Catalog coverage and calendar-year notices still use the authoritative helper.
    const issues = [
      ...dutyIssues,
      ...weekendPlanningIssues,
      ...checkEvidenceCompleteness(month, [], options, rules),
    ];
    issues.push(
      ...(yield* checkSundayHolidayRestIncrementally(
        month,
        [],
        [],
        options,
        referenceDate,
        rules,
        ruleResolver,
        legalPackage.engineContractVersion,
        timeZone,
        start,
        end,
      )),
    );
    return withWeekends(finishMonthlyCompliance(month, issues, start, end));
  }
  const nightWorkerQualification = qualifyAsNightWorkerIncrementally(
    intervals,
    rules,
    legalPackage.engineContractVersion,
    first.year,
    options,
  );
  let nightWorkerQualified = false;
  while (true) {
    const step = nightWorkerQualification.next();
    if (step.done) {
      nightWorkerQualified = step.value;
      break;
    }
    yield step.value;
  }
  yield 1;
  const issues: ComplianceIssue[] = [...dutyIssues, ...weekendPlanningIssues];
  issues.push(
    ...(yield* checkTariffWorkingTimeSteps(month, originalShifts, timeZone, {
      review: ruleResolver.payrollPolicy?.review,
      employmentProfile: options.employmentProfile,
      employmentAssessmentPeriod: options.employmentAssessmentPeriod,
      referenceDate: referenceDate.toString(),
      youthProtection: options.youthProtection,
    })),
  );
  issues.push(
    ...checkEvidenceCompleteness(
      month,
      employmentEvidenceIntervals(assessmentIntervals, options),
      options,
      rules,
    ),
  );
  issues.push(...checkDuplicates(assessmentIntervals));
  yield 2;
  issues.push(...checkOverlaps(assessmentIntervals));
  yield 3;
  issues.push(
    ...(yield* checkWorkingTime(
      assessmentIntervals,
      rules,
      legalPackage.engineContractVersion,
      nightWorkerQualified,
      isPlannedSplitBreak,
    )),
  );
  yield 4;
  const workingTimeAverage = checkWorkingTimeAverageIncrementally(
    month,
    workingTimeAverageIntervals,
    shifts,
    options,
    referenceDate,
    rules,
    ruleResolver,
    legalPackage.engineContractVersion,
    nightWorkerQualified,
  );
  while (true) {
    const step = workingTimeAverage.next();
    if (step.done) {
      issues.push(...step.value);
      break;
    }
    yield step.value;
  }
  issues.push(
    ...checkNightWorkingTimeAverage(
      month,
      assessmentIntervals,
      shifts,
      options,
      referenceDate,
      rules,
      ruleResolver,
      legalPackage.engineContractVersion,
      nightWorkerQualified,
    ),
  );
  yield 5;
  issues.push(
    ...checkRestAndSequence(
      options.employmentProfile?.workplaceHistory?.length ? intervals : assessmentIntervals,
      referenceDate,
      rules,
      options.sectorId ?? "care",
      options.employmentProfile,
      originalShifts,
      end,
    ),
  );
  yield 6;
  const sundayHolidayRest = checkSundayHolidayRestIncrementally(
    month,
    intervals,
    calculationShifts,
    options,
    referenceDate,
    rules,
    ruleResolver,
    legalPackage.engineContractVersion,
    timeZone,
    start,
    end,
  );
  while (true) {
    const step = sundayHolidayRest.next();
    if (step.done) {
      issues.push(...step.value);
      break;
    }
    yield step.value;
  }
  yield 7;
  const scientificNightPlanning = (options.sectorId ?? "care") === "care";
  issues.push(...checkPlanningSeries(assessmentIntervals, rules, !scientificNightPlanning));
  if (scientificNightPlanning)
    issues.push(
      ...(yield* checkPlanningNightsSteps(intervals, originalShifts, timeZone, {
        allEmploymentWorkRecorded: options.allEmploymentWorkRecorded,
        coverageStart: start,
        coverageEnd: end,
      })),
    );
  // Include the end day of overnight services. Shared replacement-day assignment,
  // night-worker qualification and even checks without findings depend on this
  // entire loaded horizon, not just on each finding's display date.
  return withWeekends(finishMonthlyCompliance(month, issues, start, end));
}
