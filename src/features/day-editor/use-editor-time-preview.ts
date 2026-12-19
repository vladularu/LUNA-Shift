import { useMemo } from "react";
import type { UserProfile } from "@/domain/types";
import { standaloneSickMinutes } from "@/engine/daily-summary";
import { calculateTimedShiftMinutes } from "@/engine/working-time";
import type { RuleResolver } from "@/rules/rule-resolver";
import { editorDutyDuration } from "./special-duty-editor-state";
import { useEditorRustPreview } from "./use-editor-rust-preview";
import type { useEntryEditorDraft } from "./use-entry-editor-draft";
import type { useShiftSaveDraft } from "./use-shift-save-draft";

export function useEditorTimePreview({
  mode,
  date,
  timeZone,
  profile,
  ruleResolver,
  draft,
  shiftDraft,
}: {
  mode: "SHIFT" | "APPOINTMENT";
  date: string;
  timeZone: string;
  profile: UserProfile | null;
  ruleResolver: RuleResolver;
  draft: ReturnType<typeof useEntryEditorDraft>;
  shiftDraft: Pick<ReturnType<typeof useShiftSaveDraft>, "shiftIsTimed" | "outagePay">;
}) {
  const appointment = mode === "APPOINTMENT";
  const timed = appointment ? !draft.allDay[0] : shiftDraft.shiftIsTimed;
  const [startTime] = appointment ? draft.appointmentStart : draft.startTime;
  const [endTime] = appointment ? draft.appointmentEnd : draft.endTime;
  const breakMinutes = appointment ? "0" : draft.breakMinutes[0];
  const overtimeMinutes = appointment ? "0" : draft.overtimeMinutes[0];
  const specialDuty = appointment ? null : draft.specialDuty[0];
  const previewDraft = useMemo(
    () =>
      timed
        ? { date, timeZone, startTime, endTime, breakMinutes, overtimeMinutes, specialDuty }
        : null,
    [timed, date, timeZone, startTime, endTime, breakMinutes, overtimeMinutes, specialDuty],
  );
  const nativePreview = useEditorRustPreview(previewDraft);
  const [absencePay] = draft.absencePay;
  const { outagePay } = shiftDraft;
  const standalone = !appointment && draft.shiftType[0] === "SICK" && !absencePay?.plannedShift;
  function duration() {
    if (!appointment && (standalone || outagePay?.sickRestore?.allDayPlan) && profile)
      return standaloneSickMinutes(
        date,
        profile,
        ruleResolver,
        outagePay?.day ?? absencePay?.day ?? "AUTO",
      );
    if (nativePreview) return nativePreview.value?.durationMinutes ?? null;
    if (appointment)
      return timed
        ? calculateTimedShiftMinutes(
            { date, startTime, endTime, breakMinutes: 0, allDay: false },
            timeZone,
          )
        : null;
    return editorDutyDuration(
      timed,
      {
        date,
        startTime,
        endTime,
        breakMinutes: Number(breakMinutes) || 0,
        allDay: false,
        specialDuty,
      },
      timeZone,
    );
  }
  return { nativePreview, durationMinutes: duration(), standalone };
}
