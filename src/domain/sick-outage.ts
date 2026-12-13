import { EMPTY_ABSENCE_PAY, overtimeReferenceFacts } from "./absence-pay";
import { UserFacingError } from "./errors";
import type { CalendarEntry, SaveShiftInput, ShiftEntry, ShiftType } from "./types";
import { calculateTimedShiftMinutes } from "@/engine/working-time";

export function canMarkSickOutage(type: string) {
  return ["EARLY", "LATE", "NIGHT", "DAY", "CUSTOM"].includes(type);
}

// Older type changes also have a plannedShift, but no reversible editor state.
export function isSickOutage(entry: CalendarEntry): boolean {
  return entry.kind === "SHIFT" && entry.type === "SICK" && !!entry.absencePay?.sickRestore;
}

export function asSickOutage(input: SaveShiftInput): SaveShiftInput {
  if (
    !canMarkSickOutage(input.type) ||
    input.allDay ||
    input.specialDuty ||
    !input.startTime ||
    !input.endTime
  ) {
    throw new UserFacingError(
      "Für den Krankheitsausfall fehlt ein geplanter Dienst mit Uhrzeiten.",
    );
  }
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
      day: "PAID",
      plannedShift: {
        type: input.type,
        startTime: input.startTime,
        endTime: input.endTime,
        breakMinutes: input.breakMinutes ?? 0,
      },
      sickRestore: {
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
  if (entry.type !== "SICK" || !plan || !restore) return entry;
  const { rosteredOvertime, ...fields } = restore;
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
