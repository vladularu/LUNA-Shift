import { EMPTY_ABSENCE_PAY, overtimeReferenceFacts } from "./absence-pay";
import { UserFacingError } from "./errors";
import {
  SHIFT_TYPES,
  type CalendarEntry,
  type SaveShiftInput,
  type ShiftEntry,
  type ShiftType,
} from "./types";
import { calculateTimedShiftMinutes } from "@/engine/working-time";

export function canMarkSickOutage(type: string) {
  return type !== "SICK" && SHIFT_TYPES.includes(type as ShiftType);
}

export function isSickPlan(input: SaveShiftInput) {
  if (input.specialDuty || !canMarkSickOutage(input.type)) return false;
  if (input.type === "VACATION" || input.type === "FREE") return !input.startTime && !input.endTime;
  return !!input.startTime && !!input.endTime;
}

// Older type changes also have a plannedShift, but no reversible editor state.
export function isSickOutage(entry: CalendarEntry): boolean {
  return entry.kind === "SHIFT" && entry.type === "SICK" && !!entry.absencePay?.sickRestore;
}

export function asSickOutage(input: SaveShiftInput): SaveShiftInput {
  if (input.type === "SICK" || !isSickPlan(input)) {
    throw new UserFacingError("Bitte prüfe die Dienstart und die geplanten Zeiten.");
  }
  const vacation = input.type === "VACATION";
  const allDayPlan = vacation
    ? { type: "VACATION" as const, absencePay: input.absencePay ?? null }
    : input.type === "FREE"
      ? { type: "FREE" as const }
      : input.allDay
        ? { type: input.type, startTime: input.startTime!, endTime: input.endTime! }
        : undefined;
  return {
    ...input,
    type: "SICK",
    allDay: true,
    startTime: null,
    endTime: null,
    breakMinutes: 0,
    overtimeMinutes: 0,
    tariffOvertimeConfirmed: false,
    substitutionBonusCents: null,
    notification: null,
    alarm: null,
    alarmEnabled: false,
    absencePay: {
      ...EMPTY_ABSENCE_PAY,
      day: input.type === "FREE" ? "FREE" : vacation ? (input.absencePay?.day ?? "AUTO") : "PAID",
      plannedShift: allDayPlan
        ? null
        : {
            type: input.type,
            startTime: input.startTime!,
            endTime: input.endTime!,
            breakMinutes: input.breakMinutes ?? 0,
          },
      sickRestore: {
        ...(allDayPlan && { allDayPlan }),
        ...(input.absencePay?.rosteredOvertime !== undefined && {
          rosteredOvertime: input.absencePay.rosteredOvertime,
        }),
        overtimeMinutes: input.overtimeMinutes ?? 0,
        tariffOvertimeConfirmed: input.tariffOvertimeConfirmed ?? false,
        substitutionBonusCents: input.substitutionBonusCents ?? null,
        notification: input.notification ?? null,
        alarm: input.alarm ?? null,
        alarmEnabled: input.alarm != null || !!input.alarmEnabled,
      },
    },
  };
}

export function restoreSickOutage(entry: ShiftEntry): ShiftEntry {
  const plan = entry.absencePay?.plannedShift;
  const restore = entry.absencePay?.sickRestore;
  if (entry.type !== "SICK" || !restore) return entry;
  const { rosteredOvertime, allDayPlan, ...fields } = restore;
  if (allDayPlan)
    return {
      ...entry,
      ...fields,
      ...allDayPlan,
      type: allDayPlan.type,
      allDay: true,
      absencePay: "absencePay" in allDayPlan ? allDayPlan.absencePay : null,
    };
  if (!plan) return entry;
  return {
    ...entry,
    ...plan,
    ...fields,
    type: plan.type as ShiftType,
    allDay: false,
    absencePay: overtimeReferenceFacts(rosteredOvertime),
  };
}

export function sickOutageMinutes(entry: ShiftEntry, timeZone: string): number {
  return isSickOutage(entry) ? calculateTimedShiftMinutes(restoreSickOutage(entry), timeZone) : 0;
}
export class SickConflictError extends UserFacingError {}
