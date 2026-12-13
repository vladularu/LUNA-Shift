import { isSickOutage, restoreSickOutage } from "@/domain/sick-outage";
import type { AbsencePayFacts } from "@/domain/absence-pay";
import { projectDutyCalendarDays } from "./special-duty";
import { employmentProfileAt } from "@/domain/employment-history";
import { Temporal } from "@js-temporal/polyfill";

import type { ShiftEntry, ShiftType, UserProfile } from "@/domain/types";
import type {
  WorkingTimeTargetContext,
  WorkingTimeTargetProfile,
} from "@/domain/working-time-target";
import {
  calculateMonthlyWorkingTimeTarget,
  requireTargetMinutes,
} from "@/engine/working-time-target";
import { calculateTimedShiftBounds } from "@/engine/working-time";
import { bundledRuleResolver, type RuleResolver } from "@/rules/rule-resolver";

type ProfileForTime = WorkingTimeTargetProfile &
  Pick<UserProfile, "timeZone"> &
  Partial<Pick<UserProfile, "employmentTimeline">>;

interface MinuteInterval {
  readonly start: number;
  readonly end: number;
}

/** Reporting may observe the existing allocation without recalculating groups independently. */
export type WorkCreditObserver = (entry: ShiftEntry, minutes: number) => void;

export interface DailyWorkCredit {
  readonly date: string;
  readonly targetMinutes: number;
  readonly actualMinutes: number;
  readonly balanceMinutes: number;
  readonly workMinutes: number;
  readonly trainingMinutes: number;
  readonly vacationMinutes: number;
  readonly sickMinutes: number;
  readonly overlapMinutes: number;
  readonly minutesByType: Readonly<Partial<Record<ShiftType, number>>>;
}

export interface TimedDailyWorkCredit {
  readonly date: string;
  readonly actualMinutes: number;
  readonly workMinutes: number;
  readonly trainingMinutes: number;
  readonly overlapMinutes: number;
  readonly minutesByType: Readonly<Partial<Record<ShiftType, number>>>;
}

export function calculateDailyTargetMinutes(
  date: string,
  profile: Pick<UserProfile, "federalState" | "weeklyMinutes"> &
    Partial<Pick<UserProfile, "holidayRegion" | "employmentTimeline">>,
  ruleResolver: RuleResolver = bundledRuleResolver,
  targetContext?: WorkingTimeTargetContext,
): number {
  const plainDate = Temporal.PlainDate.from(date);
  const result = calculateMonthlyWorkingTimeTarget(
    plainDate.toPlainYearMonth().toString(),
    profile,
    ruleResolver,
    targetContext,
  );
  requireTargetMinutes(result);
  return result.days[plainDate.day - 1].targetMinutes!;
}

function mergeInterval(
  intervals: readonly MinuteInterval[],
  next: MinuteInterval,
): readonly MinuteInterval[] {
  const merged: MinuteInterval[] = [];
  for (const interval of [...intervals, next].sort((left, right) => left.start - right.start)) {
    if (merged.length === 0 || interval.start > merged[merged.length - 1].end) {
      merged.push({ ...interval });
      continue;
    }
    const candidate = merged[merged.length - 1];
    merged[merged.length - 1] = {
      start: candidate.start,
      end: Math.max(candidate.end, interval.end),
    };
  }
  return merged;
}

function overlappingMinutes(interval: MinuteInterval, coverage: readonly MinuteInterval[]): number {
  return coverage.reduce(
    (sum, covered) =>
      sum +
      Math.max(0, Math.min(interval.end, covered.end) - Math.max(interval.start, covered.start)),
    0,
  );
}

function creditTimedEntries(
  entries: readonly ShiftEntry[],
  timeZone: string,
  initialCoverage: readonly MinuteInterval[] = [],
  onCredit?: WorkCreditObserver,
): {
  readonly minutes: number;
  readonly overlapMinutes: number;
  readonly coverage: readonly MinuteInterval[];
  readonly minutesByType: Readonly<Partial<Record<ShiftType, number>>>;
} {
  const candidates = entries
    .map((entry) => ({
      entry,
      bounds: calculateTimedShiftBounds(
        entry.type === "SICK" ? restoreSickOutage(entry) : entry,
        timeZone,
      ),
    }))
    .filter(
      (
        candidate,
      ): candidate is {
        readonly entry: ShiftEntry;
        readonly bounds: NonNullable<ReturnType<typeof calculateTimedShiftBounds>>;
      } => candidate.bounds !== null,
    )
    .sort(
      (left, right) =>
        left.bounds.startEpochMinutes - right.bounds.startEpochMinutes ||
        left.entry.id.localeCompare(right.entry.id),
    );
  let coverage = [...initialCoverage];
  let minutes = 0;
  let overlapMinutes = 0;
  const minutesByType: Partial<Record<ShiftType, number>> = {};

  for (const { entry, bounds } of candidates) {
    const interval = {
      start: bounds.startEpochMinutes,
      end: bounds.endEpochMinutes,
    };
    const uncoveredGrossMinutes = Math.max(
      0,
      bounds.grossMinutes - overlappingMinutes(interval, coverage),
    );
    const creditedMinutes = Math.min(bounds.netMinutes, uncoveredGrossMinutes);
    minutes += creditedMinutes;
    minutesByType[entry.type] = (minutesByType[entry.type] ?? 0) + creditedMinutes;
    onCredit?.(entry, creditedMinutes);
    overlapMinutes += bounds.netMinutes - creditedMinutes;
    coverage = [...mergeInterval(coverage, interval)];
  }

  return Object.freeze({
    minutes,
    overlapMinutes,
    coverage: Object.freeze(coverage),
    minutesByType: Object.freeze(minutesByType),
  });
}

// Vacation and historical AUTO entries retain the weekday / holiday rule.
function weekdayAbsenceMinutes(date: string, profile: ProfileForTime, ruleResolver: RuleResolver) {
  const plainDate = Temporal.PlainDate.from(date);
  const reference = calculateMonthlyWorkingTimeTarget(
    plainDate.toPlainYearMonth().toString(),
    {
      federalState: profile.federalState,
      holidayRegion: profile.holidayRegion,
      weeklyMinutes: profile.weeklyMinutes,
    },
    ruleResolver,
  );
  return plainDate.dayOfWeek <= 5 &&
    !reference.adjustments.some(
      (adjustment) => adjustment.date === date && adjustment.kind === "STATUTORY_HOLIDAY",
    )
    ? Math.round(profile.weeklyMinutes / 5)
    : 0;
}

/** Daily reference before subtracting work already credited on the same day. */
export function standaloneSickMinutes(
  date: string,
  profile: ProfileForTime,
  resolver: RuleResolver = bundledRuleResolver,
  day: AbsencePayFacts["day"] = "PAID",
): number {
  if (day !== "AUTO" && day !== "PAID") return 0;
  if (profile.employmentTimeline) profile = employmentProfileAt(profile as UserProfile, date);
  if (day === "AUTO") return weekdayAbsenceMinutes(date, profile, resolver);
  const period = profile.workingTimeTarget?.context?.periods.find(
    (p) => p.validFrom <= date && (!p.validTo || date <= p.validTo),
  );
  const model = period?.model;
  const days = model?.kind === "FIXED_WEEK" ? model.weekdayMinutes.filter((m) => m > 0).length : 5;
  return Math.round((period?.weeklyMinutes ?? profile.weeklyMinutes) / (days || 5));
}

export function calculateDailyWorkCredit(
  date: string,
  entries: readonly ShiftEntry[],
  profile: ProfileForTime,
  ruleResolver: RuleResolver = bundledRuleResolver,
  onCredit?: WorkCreditObserver,
): DailyWorkCredit {
  if (profile.employmentTimeline) profile = employmentProfileAt(profile as UserProfile, date);
  const active = projectDutyCalendarDays(entries).filter(
    (entry) => entry.deletedAt === null && entry.date === date,
  );
  const timed = calculateTimedDailyWorkCredit(date, active, profile, onCredit);
  const targetMinutes = calculateDailyTargetMinutes(date, profile, ruleResolver);
  // A missed planned duty already has an exact credit, including on weekends.
  // Never top it up with the weekday estimate or allocate its minutes twice.
  let sickMinutes = timed.minutesByType.SICK ?? 0;
  let vacationMinutes = 0;
  if (!active.some(isTimedOutage)) {
    const absences = active
      .filter((entry) => entry.type === "SICK" || entry.type === "VACATION")
      .sort((a, b) => a.id.localeCompare(b.id));
    const paid = absences.find(
      (entry) =>
        entry.type === "SICK" && entry.absencePay?.day === "PAID" && !entry.absencePay.plannedShift,
    );
    const sick =
      paid ??
      absences.find(
        (entry) =>
          entry.type === "SICK" && [undefined, "AUTO", "PAID"].includes(entry.absencePay?.day),
      );
    const owner = sick ?? absences.find((entry) => entry.type === "VACATION");
    if (owner) {
      const reference = paid
        ? standaloneSickMinutes(date, profile, ruleResolver)
        : weekdayAbsenceMinutes(date, profile, ruleResolver);
      const remaining = Math.max(0, reference - timed.actualMinutes);
      if (sick) sickMinutes = remaining;
      else vacationMinutes = remaining;
      if (remaining > 0) onCredit?.(owner, remaining);
    }
  }
  const actualMinutes = timed.workMinutes + timed.trainingMinutes + sickMinutes + vacationMinutes;
  const minutesByType: Partial<Record<ShiftType, number>> = {
    ...timed.minutesByType,
  };
  if (sickMinutes > 0) minutesByType.SICK = sickMinutes;
  if (vacationMinutes > 0) minutesByType.VACATION = vacationMinutes;

  return Object.freeze({
    date,
    targetMinutes,
    actualMinutes,
    balanceMinutes: actualMinutes - targetMinutes,
    workMinutes: timed.workMinutes,
    trainingMinutes: timed.trainingMinutes,
    vacationMinutes,
    sickMinutes,
    overlapMinutes: timed.overlapMinutes,
    minutesByType: Object.freeze(minutesByType),
  });
}

function isTimedOutage(entry: ShiftEntry) {
  return isSickOutage(entry) && !!entry.absencePay?.plannedShift;
}

export function calculateTimedDailyWorkCredit(
  date: string,
  entries: readonly ShiftEntry[],
  profile: Pick<ProfileForTime, "timeZone">,
  onCredit?: WorkCreditObserver,
): TimedDailyWorkCredit {
  const active = projectDutyCalendarDays(entries).filter(
    (entry) => entry.deletedAt === null && entry.date === date,
  );
  const workEntries = active.filter(
    (entry) => !["TRAINING", "VACATION", "SICK", "FREE"].includes(entry.type),
  );
  const trainingEntries = active.filter((entry) => entry.type === "TRAINING");
  const work = creditTimedEntries(workEntries, profile.timeZone, [], onCredit);
  const training = creditTimedEntries(trainingEntries, profile.timeZone, work.coverage, onCredit);
  // Real work and training take precedence. Charge only uncovered planned intervals
  // to the original SICK entries, so reports retain their individual allocations.
  const missed = active.filter(isTimedOutage);
  const outages = missed.length
    ? creditTimedEntries(missed, profile.timeZone, training.coverage, onCredit)
    : null;
  const timedMinutes = work.minutes + training.minutes + (outages?.minutes ?? 0);
  const minutesByType: Partial<Record<ShiftType, number>> = {
    ...work.minutesByType,
    ...training.minutesByType,
    ...outages?.minutesByType,
  };

  return Object.freeze({
    date,
    actualMinutes: timedMinutes,
    workMinutes: work.minutes,
    trainingMinutes: training.minutes,
    overlapMinutes: work.overlapMinutes + training.overlapMinutes + (outages?.overlapMinutes ?? 0),
    minutesByType: Object.freeze(minutesByType),
  });
}
