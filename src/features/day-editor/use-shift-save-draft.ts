import { useState } from "react";
import { overtimeReferenceFacts, type AbsencePayFacts } from "@/domain/absence-pay";
import { userFacingErrorMessage } from "@/domain/errors";
import { asSickOutage, canMarkSickOutage, isSickOutage } from "@/domain/sick-outage";
import type { SaveShiftInput, ShiftEntry, ShiftTemplate, ShiftType } from "@/domain/types";
import type { useEntryEditorDraft } from "./use-entry-editor-draft";

// The editor holds the planned service. Only a marked absence is persisted as SICK.
export function useShiftSaveDraft(
  savedShift: ShiftEntry | null,
  draft: ReturnType<typeof useEntryEditorDraft>,
  date: string,
  setError: (message: string | null) => void,
) {
  const wasOutage = savedShift !== null && isSickOutage(savedShift);
  const [outagePay, setOutagePay] = useState<AbsencePayFacts | null>(
    wasOutage ? (savedShift?.absencePay ?? null) : null,
  );
  const [specialDuty] = draft.specialDuty;
  const [shiftType] = draft.shiftType;
  const [shiftAllDay] = draft.shiftAllDay;
  const [alarm] = draft.alarm;
  const holidayPremiumMode = savedShift?.holidayPremiumMode ?? "WITH_TIME_OFF";
  const shiftIsAbsence = ["VACATION", "SICK", "FREE"].includes(shiftType);
  const shiftIsTimed = !shiftIsAbsence && !shiftAllDay;
  const canMarkOutage = !specialDuty && canMarkSickOutage(shiftType);

  function shiftInput(): SaveShiftInput {
    const overtime = shiftIsTimed ? Number(draft.overtimeMinutes[0]) : 0;
    const confirmed = overtime > 0 && draft.tariffOvertimeConfirmed[0];
    const breakValue = shiftIsTimed ? Number(draft.breakMinutes[0]) : 0;
    return {
      ...(savedShift ? { id: savedShift.id, expectedRevision: savedShift.revision } : {}),
      date: savedShift?.date ?? date,
      specialDuty,
      substitutionBonusCents: shiftIsAbsence ? null : draft.readSubstitutionBonus(),
      absencePay:
        shiftType === "VACATION" || shiftType === "SICK"
          ? draft.absencePay[0]
          : confirmed
            ? overtimeReferenceFacts(draft.rosteredOvertime[0])
            : null,
      templateId: shiftType === "SICK" ? null : draft.selectedTemplateId[0],
      title: draft.shiftTitle[0],
      type: shiftType,
      allDay: shiftIsAbsence || shiftAllDay,
      startTime: shiftIsAbsence ? null : draft.startTime[0],
      endTime: shiftIsAbsence ? null : draft.endTime[0],
      breakMinutes: breakValue,
      color: draft.shiftColor[0],
      symbol: draft.shiftSymbol[0],
      note: draft.shiftNote[0],
      notification: draft.shiftNotification[0],
      alarmEnabled: shiftIsTimed && alarm !== null,
      alarm: shiftIsTimed && alarm !== "START" ? alarm : null,
      location: draft.shiftLocation[0],
      overtimeMinutes: overtime,
      tariffOvertimeConfirmed: confirmed,
      holidayPremiumMode,
    };
  }

  function toggleOutage(enabled: boolean) {
    try {
      setOutagePay(enabled ? (asSickOutage(shiftInput()).absencePay ?? null) : null);
      setError(null);
    } catch (reason) {
      setError(userFacingErrorMessage(reason, "Krankheitsausfall konnte nicht markiert werden."));
    }
  }

  return {
    shiftIsTimed,
    shiftIsAbsence,
    outagePay,
    hasChanges: draft.hasChanges || wasOutage !== !!outagePay,
    sickOutage: canMarkOutage ? ([outagePay, toggleOutage] as const) : undefined,
    chooseType(type: ShiftType, templates: readonly ShiftTemplate[]) {
      if (type === "SICK" && savedShift && canMarkSickOutage(savedShift.type) && canMarkOutage)
        toggleOutage(true);
      else draft.chooseShiftType(type, templates);
    },
    read() {
      const input = shiftInput();
      return outagePay ? { ...asSickOutage(input), absencePay: outagePay } : input;
    },
  };
}
