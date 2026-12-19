import { clockMinute } from "@/domain/special-duty";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { employmentProfileAt } from "@/domain/employment-history";
import type { RuleResolver } from "@/rules/rule-resolver";
import { dutyPolicyFor, dutyTariffFamily, supportsDutyRules } from "./special-duty-tariff";

interface DutyMonth {
  entry: ShiftEntry;
  dailyFlat?: "START" | "FOLLOWING";
}

/** Only split reviewed New Year's Eve duties. The stored service, ordinal and ID stay intact.
 * Return the original for ambiguous allocations so the existing month guard keeps them open. */
export function dutyMonth(
  month: string,
  entry: ShiftEntry,
  profile: UserProfile,
  resolver: RuleResolver,
): DutyMonth {
  const duty = entry.specialDuty;
  const policy = dutyPolicyFor(resolver);
  const original = { entry };
  if (
    !duty ||
    duty.endDay !== 1 ||
    entry.date < policy.hourlyFrom ||
    !entry.date.endsWith("-12-31") ||
    !entry.startTime ||
    !entry.endTime ||
    entry.endTime === "00:00"
  )
    return original;
  const next = String(Number(entry.date.slice(0, 4)) + 1) + "-01-01";
  const first = entry.date.startsWith(month);
  if (!first && !next.startsWith(month)) return original;
  const work = employmentProfileAt(profile, entry.date);
  const family = dutyTariffFamily(work);
  if (!family || !supportsDutyRules(family, entry.date, next, policy)) return original;
  const after = employmentProfileAt(profile, next);
  if (
    family !== dutyTariffFamily(after) ||
    work.federalState !== after.federalState ||
    work.holidayRegion !== after.holidayRegion ||
    work.timeZone !== after.timeZone
  )
    return original;
  const begin = clockMinute(entry.startTime),
    end = 1440 + clockMinute(entry.endTime);
  if (end - begin > 1440 || end <= 1440) return original;
  const start = first ? begin : 1440,
    stop = first ? 1440 : end;
  const offset = first ? 0 : 1440;
  let dailyFlat: DutyMonth["dailyFlat"];
  if (duty.kind === "ON_CALL") {
    if (family !== "TVUK" && end - begin >= 720) dailyFlat = first ? "START" : "FOLLOWING";
    // A started hour or a combined block of remote calls cannot be rounded twice.
    else if ((family === "TVL_43" || family === "TVH_43") && begin % 60 !== 0) return original;
    if (duty.callouts.some((c) => c.departure < 1440 && c.returned > 1440)) return original;
    const remote = duty.callouts.filter((c) => c.kind === "REMOTE");
    if (remote.some((c) => c.departure < 1440) && remote.some((c) => c.departure >= 1440))
      return original;
  }
  let pause = 0;
  let breakStart = null;
  if (entry.breakMinutes) {
    if (
      duty.breakStart == null ||
      duty.breakStart < begin ||
      duty.breakStart + entry.breakMinutes > end ||
      entry.breakMinutes < 0 ||
      !Number.isSafeInteger(entry.breakMinutes)
    )
      return original;
    const pauseEnd = duty.breakStart + entry.breakMinutes;
    if (
      (duty.breakStart === begin && pauseEnd >= 1440) ||
      (duty.breakStart <= 1440 && pauseEnd === end)
    )
      return original;
    const at = Math.max(start, duty.breakStart);
    pause = Math.max(0, Math.min(stop, pauseEnd) - at);
    if (pause) breakStart = at - offset;
  }
  const callouts = duty.callouts
    .filter((c) => (first ? c.departure < 1440 : c.departure >= 1440))
    .map((c) => ({
      ...c,
      departure: c.departure - offset,
      start: c.start - offset,
      end: c.end - offset,
      returned: c.returned - offset,
    }));
  return {
    dailyFlat,
    entry: {
      ...entry,
      date: first ? entry.date : next,
      startTime: first ? entry.startTime : "00:00",
      endTime: first ? "00:00" : entry.endTime,
      breakMinutes: pause,
      specialDuty: { ...duty, endDay: first ? 1 : 0, breakStart, callouts },
    },
  };
}
