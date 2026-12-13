import { EMPTY_ABSENCE_PAY, plannedAbsence } from "@/domain/absence-pay";
import { resolveShiftTypePreset } from "./shift-type-preset";
import { selectionFeedback } from "@/ui/haptics";
import { decimalFormValue, parseNetPayDecimal } from "@/features/salary/net-pay-form-values";
import { ValidationError } from "@/domain/validation";
import type {
  ShiftTemplate,
  Appointment,
  EntryAlarm,
  EntryLocation,
  EntryNotification,
  RecurrenceRule,
  ShiftEntry,
  ShiftType,
} from "@/domain/types";
import type { SpecialDuty } from "@/domain/special-duty";
import { useState } from "react";

import { SHIFT_TYPE_COLORS } from "@/theme/palette";

export function useEntryEditorDraft(
  initialShift: ShiftEntry | null,
  initialAppointment: Appointment | null,
  mode: "SHIFT" | "APPOINTMENT",
) {
  const absencePay = useState(initialShift?.absencePay ?? null);
  const specialDuty = useState<SpecialDuty | null>(initialShift?.specialDuty ?? null);
  const substitutionBonus = useState<string | null>(() =>
    initialShift?.substitutionBonusCents == null
      ? null
      : initialShift.substitutionBonusCents === 0
        ? ""
        : decimalFormValue(initialShift.substitutionBonusCents),
  );
  const shiftType = useState<ShiftType>(initialShift?.type ?? "CUSTOM");
  const shiftAllDay = useState(initialShift?.allDay ?? false);
  const selectedTemplateId = useState(initialShift?.templateId ?? null);
  const shiftTitle = useState(initialShift?.title ?? "Dienst");
  const startTime = useState(initialShift?.startTime ?? "08:00");
  const endTime = useState(initialShift?.endTime ?? "16:00");
  const breakMinutes = useState(String(initialShift?.breakMinutes ?? 30));
  const shiftColor = useState(initialShift?.color ?? SHIFT_TYPE_COLORS.CUSTOM);
  const shiftSymbol = useState(initialShift?.symbol ?? "D");
  const shiftNote = useState(initialShift?.note ?? "");
  const shiftNotification = useState<EntryNotification | null>(initialShift?.notification ?? null);
  const initialEntry = initialShift ?? initialAppointment;
  const alarm = useState<EntryAlarm | "START" | null>(
    initialEntry?.alarm ?? (initialEntry?.alarmEnabled ? "START" : null),
  );
  const shiftLocation = useState<EntryLocation | null>(initialShift?.location ?? null);
  const overtimeMinutes = useState(String(initialShift?.overtimeMinutes ?? 0));
  const rosteredOvertime = useState(initialShift?.absencePay?.rosteredOvertime);
  const tariffOvertimeConfirmed = useState(initialShift?.tariffOvertimeConfirmed ?? false);
  const appointmentTitle = useState(initialAppointment?.title ?? "Ohne Titel");
  const allDay = useState(initialAppointment?.allDay ?? false);
  const appointmentStart = useState(initialAppointment?.startTime ?? "12:00");
  const appointmentEnd = useState(initialAppointment?.endTime ?? "13:00");
  const appointmentNote = useState(initialAppointment?.note ?? "");
  const appointmentRecurrence = useState<RecurrenceRule | null>(
    initialAppointment?.recurrence ?? null,
  );
  const appointmentNotification = useState<EntryNotification | null>(
    initialAppointment?.notification ?? null,
  );
  const appointmentLocation = useState<EntryLocation | null>(initialAppointment?.location ?? null);
  const draft = JSON.stringify(
    mode === "SHIFT"
      ? [
          shiftType[0],
          specialDuty[0],
          substitutionBonus[0],
          absencePay[0],
          shiftAllDay[0],
          selectedTemplateId[0],
          shiftTitle[0],
          startTime[0],
          endTime[0],
          breakMinutes[0],
          shiftColor[0],
          shiftSymbol[0],
          shiftNote[0],
          shiftNotification[0],
          alarm[0],
          shiftLocation[0],
          overtimeMinutes[0],
          tariffOvertimeConfirmed[0],
          rosteredOvertime[0],
        ]
      : [
          appointmentTitle[0],
          allDay[0],
          appointmentStart[0],
          appointmentEnd[0],
          appointmentNote[0],
          appointmentRecurrence[0],
          appointmentNotification[0],
          alarm[0],
          appointmentLocation[0],
        ],
  );
  const [initialDraft] = useState(draft);
  return {
    chooseShiftType(type: ShiftType, templates: readonly ShiftTemplate[]) {
      const preset = resolveShiftTypePreset(type, templates);
      specialDuty[1](null);
      if (type !== shiftType[0])
        absencePay[1](
          plannedAbsence(
            initialShift,
            shiftType[0],
            type,
            !shiftAllDay[0] && !["VACATION", "SICK", "FREE"].includes(shiftType[0]),
          ) ?? (type === "SICK" ? { ...EMPTY_ABSENCE_PAY, day: "PAID" } : null),
        );
      shiftType[1](type);
      shiftAllDay[1](preset.allDay);
      if (preset.templateId !== selectedTemplateId[0] && preset.templateId !== null) {
        alarm[1](templates.find((template) => template.id === preset.templateId)?.alarm ?? null);
      }
      selectedTemplateId[1](preset.templateId);
      shiftTitle[1](preset.title);
      startTime[1](preset.startTime ?? "08:00");
      endTime[1](preset.endTime ?? "16:00");
      breakMinutes[1](String(preset.breakMinutes));
      shiftColor[1](preset.color);
      shiftSymbol[1](preset.symbol);
      selectionFeedback();
    },
    // Opening an appointment sheet alone must not create its default values.
    hasChanges: (mode === "SHIFT" && initialShift === null) || draft !== initialDraft,
    specialDuty,
    substitutionBonus,
    readSubstitutionBonus() {
      const value = substitutionBonus[0];
      if (value === null) return null;
      if (!value.trim()) return 0;
      try {
        return parseNetPayDecimal(value, 100, "die Einspringzulage");
      } catch {
        throw new ValidationError(
          "Bitte einen gültigen Bruttobetrag für die Einspringzulage eingeben.",
        );
      }
    },
    absencePay,
    shiftType,
    shiftAllDay,
    selectedTemplateId,
    shiftTitle,
    startTime,
    endTime,
    breakMinutes,
    shiftColor,
    shiftSymbol,
    shiftNote,
    shiftNotification,
    alarm,
    alarmProps: {
      alarmEnabled: alarm[0] !== null,
      alarmTime: alarm[0] === null || alarm[0] === "START" ? null : alarm[0].time,
    },
    shiftLocation,
    overtimeMinutes,
    tariffOvertimeConfirmed,
    rosteredOvertime,
    appointmentTitle,
    allDay,
    appointmentStart,
    appointmentEnd,
    appointmentNote,
    appointmentRecurrence,
    appointmentNotification,
    appointmentLocation,
  };
}
