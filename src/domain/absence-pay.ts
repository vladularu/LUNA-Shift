import { Temporal } from "@js-temporal/polyfill";
import {
  NOTIFICATION_UNITS,
  type CalendarEntry,
  type ShiftEntry,
  type TimedShiftType,
  type UserProfile,
} from "./types";
import { employmentProfileAt } from "./employment-history";
import { UserFacingError } from "./errors";

export function isTariffAbsence(entry: CalendarEntry, profile: UserProfile) {
  if (
    entry.kind !== "SHIFT" ||
    entry.deletedAt != null ||
    (entry.type !== "VACATION" && entry.type !== "SICK")
  )
    return false;
  return absencePayTariffAt(profile, entry.date) !== null;
}

export function hasTariffAbsenceInMonth(
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
) {
  return entries.some((entry) => entry.date.startsWith(month) && isTariffAbsence(entry, profile));
}

/** Salary preparation includes the annual proposal and variable pay from the prior two months. */
export function hasTariffAbsenceInPayrollYear(
  year: number,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
) {
  const from = String(year - 1) + "-11-01",
    through = String(year) + "-12-31";
  return entries.some((e) => e.date >= from && e.date <= through && isTariffAbsence(e, profile));
}

export function absencePayTariffAt(profile: UserProfile, date: string) {
  const dated = employmentProfileAt(profile, date);
  if (dated.salaryBasisConflict || dated.manualMonthlyGrossCents != null) return null;
  const families = [
    dated.tariff && "VKA",
    dated.vkaETariff && "VKA",
    dated.tvlKrTariff && "TVL",
    dated.tvhKrTariff && "TVH",
    dated.tvUkNursingTariff && "TVUK",
    dated.nursingTrainingTariff && "TVAOED",
    dated.tvalPflegeTariff && "TVAL",
  ] as const;
  const selected = families.filter((family) => family != null);
  return selected.length === 1 ? selected[0] : null;
}
export function plannedAbsence(
  prior: ShiftEntry | null,
  oldType: string,
  nextType: string,
  timed: boolean,
): AbsencePayFacts | null {
  if (
    !prior ||
    prior.type !== oldType ||
    !timed ||
    prior.allDay ||
    prior.specialDuty ||
    prior.type === "TRAINING" ||
    !prior.startTime ||
    !prior.endTime ||
    (nextType !== "SICK" && nextType !== "VACATION")
  )
    return null;
  return {
    ...EMPTY_ABSENCE_PAY,
    day: "PAID",
    plannedShift: {
      type: prior.type,
      startTime: prior.startTime,
      endTime: prior.endTime,
      breakMinutes: prior.breakMinutes,
    },
  };
}
export function supportsRosteredOvertime(profile: UserProfile | null | undefined, date: string) {
  const tariff = profile && absencePayTariffAt(profile, date);
  return tariff === "VKA" || tariff === "TVL" || tariff === "TVH";
}

export interface AbsencePayFacts {
  /** Worked shift's contribution to a later average. Missing means unknown. */
  readonly rosteredOvertime?: boolean;
  readonly sickRestore?: Required<
    Pick<
      ShiftEntry,
      | "overtimeMinutes"
      | "tariffOvertimeConfirmed"
      | "substitutionBonusCents"
      | "notification"
      | "alarm"
      | "alarmEnabled"
    >
  > & {
    readonly rosteredOvertime?: boolean;
    readonly allDayPlan?:
      | { readonly type: "VACATION"; readonly absencePay: AbsencePayFacts | null }
      | { readonly type: "FREE" }
      | { readonly type: TimedShiftType; readonly startTime: string; readonly endTime: string };
  };
  readonly day: "AUTO" | "PAID" | "FREE" | "UNPAID" | "EXCUSED_UNPAID";
  readonly dailyRateCents: number | null;
  readonly workdaysPerWeek: number | null;
  readonly referenceCents?: number | null;
  readonly referenceDays?: number | null;
  readonly plannedShift?: {
    readonly type: string;
    readonly startTime: string;
    readonly endTime: string;
    readonly breakMinutes: number;
  } | null;
  readonly historyComplete: boolean;
  /** First day of this continuous absence, including intervening roster days off. */
  readonly eventStart: string | null;
}

export const EMPTY_ABSENCE_PAY: AbsencePayFacts = {
  day: "AUTO",
  dailyRateCents: null,
  workdaysPerWeek: null,
  historyComplete: false,
  eventStart: null,
};

export function overtimeReferenceFacts(answer: boolean | undefined): AbsencePayFacts | null {
  return answer === undefined ? null : { ...EMPTY_ABSENCE_PAY, rosteredOvertime: answer };
}

function validRestore(
  value: unknown,
  date: string,
): value is NonNullable<AbsencePayFacts["sickRestore"]> {
  if (!value || typeof value !== "object") return false;
  const hasPlan = Object.hasOwn(value, "rosteredOvertime");
  const allDay = Object.hasOwn(value, "allDayPlan");
  if (Object.keys(value).length !== (hasPlan ? 7 : 6) + Number(allDay)) return false;
  const {
    allDayPlan,
    overtimeMinutes,
    tariffOvertimeConfirmed,
    substitutionBonusCents: bonus,
    notification: n,
    alarm,
    alarmEnabled,
  } = value as NonNullable<AbsencePayFacts["sickRestore"]>;
  if (allDay) {
    if (!allDayPlan || hasPlan) return false;
    if (allDayPlan.type === "FREE") {
      if (Object.keys(allDayPlan).length !== 1) return false;
    } else if (allDayPlan.type === "VACATION") {
      if (
        Object.keys(allDayPlan).length !== 2 ||
        !("absencePay" in allDayPlan) ||
        allDayPlan.absencePay === undefined
      )
        return false;
      // VACATION cannot contain another restore snapshot.
      validateAbsencePay(allDayPlan.absencePay, "VACATION", date);
    } else if (
      !["EARLY", "LATE", "NIGHT", "DAY", "CUSTOM", "TRAINING"].includes(allDayPlan.type) ||
      !("startTime" in allDayPlan) ||
      Object.keys(allDayPlan).length !== 3 ||
      allDayPlan.startTime === allDayPlan.endTime ||
      ![allDayPlan.startTime, allDayPlan.endTime].every(
        (t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t),
      )
    )
      return false;
  }
  return (
    Number.isInteger(overtimeMinutes) &&
    overtimeMinutes >= 0 &&
    overtimeMinutes <= 1440 &&
    typeof tariffOvertimeConfirmed === "boolean" &&
    (!hasPlan ||
      (tariffOvertimeConfirmed &&
        overtimeMinutes > 0 &&
        typeof (value as { rosteredOvertime: unknown }).rosteredOvertime === "boolean")) &&
    (bonus === null || (Number.isSafeInteger(bonus) && bonus >= 0 && bonus <= 10000000)) &&
    typeof alarmEnabled === "boolean" &&
    (alarm === null ||
      (!!alarm &&
        alarmEnabled &&
        Object.keys(alarm).length === 1 &&
        typeof alarm.time === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(alarm.time))) &&
    (n === null ||
      (!!n &&
        Object.keys(n).length === 4 &&
        Number.isInteger(n.amount) &&
        n.amount >= 0 &&
        n.amount <= 365 &&
        NOTIFICATION_UNITS.includes(n.unit) &&
        (n.direction === "BEFORE" || n.direction === "AFTER") &&
        (n.reference === "START" || n.reference === "END")))
  );
}

export function validateAbsencePay(
  value: unknown,
  type: string,
  date: string,
): AbsencePayFacts | null {
  if (value == null) return null;
  const fail = () => {
    throw new UserFacingError("Bitte die Angaben zum Abwesenheitsaufschlag prüfen.");
  };
  if (typeof value !== "object" || Array.isArray(value)) return fail();
  const item = value as Record<string, unknown>;
  if (type !== "VACATION" && type !== "SICK") {
    if (type === "FREE" || typeof item.rosteredOvertime !== "boolean") return fail();
    const expected = overtimeReferenceFacts(item.rosteredOvertime)!;
    if (
      Object.keys(item).length !== Object.keys(expected).length ||
      Object.entries(expected).some(([key, field]) => item[key] !== field)
    )
      return fail();
    return expected;
  }
  const optional = ["referenceCents", "referenceDays", "plannedShift", "sickRestore"];
  if (
    Object.keys(item).some((k) => !Object.hasOwn(EMPTY_ABSENCE_PAY, k) && !optional.includes(k)) ||
    !Object.keys(EMPTY_ABSENCE_PAY).every((key) => Object.hasOwn(item, key))
  )
    return fail();
  const { referenceCents, referenceDays, plannedShift } = item;
  if (
    referenceCents != null &&
    (typeof referenceCents !== "number" ||
      !Number.isSafeInteger(referenceCents) ||
      referenceCents < 0 ||
      referenceCents > 100000000)
  )
    return fail();
  if (
    referenceDays != null &&
    (typeof referenceDays !== "number" ||
      referenceDays < 1 ||
      referenceDays > 93 ||
      !Number.isFinite(referenceDays))
  )
    return fail();
  if (plannedShift != null) {
    if (typeof plannedShift !== "object" || Array.isArray(plannedShift)) return fail();
    const p = plannedShift as Record<string, unknown>;
    if (
      Object.keys(p).length !== 4 ||
      !(
        ["EARLY", "LATE", "NIGHT", "DAY", "CUSTOM"].includes(String(p.type)) ||
        (p.type === "TRAINING" && type === "SICK" && item.sickRestore !== undefined)
      ) ||
      ![p.startTime, p.endTime].every(
        (t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t),
      ) ||
      p.startTime === p.endTime ||
      typeof p.breakMinutes !== "number" ||
      !Number.isInteger(p.breakMinutes) ||
      p.breakMinutes < 0 ||
      p.breakMinutes > 1440
    )
      return fail();
  }
  const { day, dailyRateCents, workdaysPerWeek, historyComplete, eventStart } = item;
  const restore = item.sickRestore;
  if (
    restore !== undefined &&
    (type !== "SICK" ||
      !validRestore(restore, date) ||
      (restore.allDayPlan
        ? !!plannedShift || (restore.allDayPlan.type === "FREE" && day !== "FREE")
        : !plannedShift || day !== "PAID"))
  )
    return fail();
  if (
    !["AUTO", "PAID", "FREE", "UNPAID", "EXCUSED_UNPAID"].includes(day as string) ||
    typeof historyComplete !== "boolean"
  )
    return fail();
  if (
    dailyRateCents !== null &&
    (typeof dailyRateCents !== "number" ||
      !Number.isSafeInteger(dailyRateCents) ||
      dailyRateCents < 0 ||
      dailyRateCents > 1000000)
  )
    return fail();
  if (
    workdaysPerWeek !== null &&
    (typeof workdaysPerWeek !== "number" ||
      !Number.isFinite(workdaysPerWeek) ||
      workdaysPerWeek < 0.1 ||
      workdaysPerWeek > 7)
  )
    return fail();
  if (eventStart !== null) {
    if (typeof eventStart !== "string" || eventStart.length !== 10 || eventStart > date)
      return fail();
    try {
      if (Temporal.PlainDate.from(eventStart).toString() !== eventStart) return fail();
    } catch {
      return fail();
    }
  }
  return {
    ...(restore === undefined ? {} : { sickRestore: restore }),
    ...(referenceCents == null ? {} : { referenceCents }),
    ...(referenceDays == null ? {} : { referenceDays }),
    ...(plannedShift == null
      ? {}
      : { plannedShift: plannedShift as AbsencePayFacts["plannedShift"] }),
    day: day as AbsencePayFacts["day"],
    dailyRateCents,
    workdaysPerWeek,
    historyComplete,
    eventStart,
  };
}
