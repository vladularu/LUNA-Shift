import { useMemo, useState } from "react";
import type { CalendarEntry, SaveShiftInput, ShiftEntry, UserProfile } from "@/domain/types";
import type { usePflegeShiftEntries } from "@/application/pflegeshift-provider";
import { calculateSpecialDutyPay } from "@/engine/special-duty-pay";
import type { RuleResolver } from "@/rules/rule-resolver";
import { standbyBillingCandidates, standbyBillingTransferInputs } from "./standby-billing-transfer";
import { StandbyBillingTransferFields } from "./standby-billing-transfer-fields";
import { DayEditorSpecialDutyFields } from "./day-editor-special-duty";
import { editorDutyTariff } from "./special-duty-editor-state";
import type { useEntryEditorDraft } from "./use-entry-editor-draft";
import type { DutyReviewField } from "./duty-review-field";
import type { SpecialDuty } from "@/domain/special-duty";
import type { DutyTariffFamily } from "@/engine/special-duty-tariff";
import { standbyGroupOptions } from "@/engine/standby-hourly-rate";

function affectedField(
  notes: readonly string[],
  duty: SpecialDuty,
  tariff: DutyTariffFamily | null,
): DutyReviewField | undefined {
  for (const note of notes) {
    if (
      note.startsWith("Bewertung laut Arbeitgeber") ||
      note.startsWith("Die gespeicherte Bereitschaftsregelung") ||
      note.startsWith("Diese Sonderbewertung")
    )
      return tariff || duty.standbyAgreement ? "ASSESSMENT" : "TARIFF";
    if (note.includes("Bereitschaftsstufe")) {
      const agreement = duty.standbyAgreement;
      const monthly = tariff === "TVOED_B" || tariff === "TVL_43" || tariff === "TVH_43";
      return duty.standbyLevel !== "UNKNOWN" && monthly && agreement?.sequence == null
        ? "SEQUENCE"
        : "LEVEL";
    }
    if (note.startsWith("Die Bereitschaftsgruppe")) {
      return tariff &&
        duty.standbyAgreement?.rateMode !== "AGREED" &&
        standbyGroupOptions(tariff).length
        ? "GROUP"
        : "RATE";
    }
    if (note.startsWith("Für deine Ausbildung:")) return "RATE";
    if (note.includes("genaue Lage") || note.startsWith("Prüfe den Beginn und die Dauer"))
      return "BREAK";
    if (note.includes("Dauer und Pausenangabe")) return "PERIOD";
    if (note.startsWith("Ergänze das vereinbarte Verfahren")) return "TIME_OFF";
    if (note.startsWith("Wähle noch, ob") || note.startsWith("Wähle für deine Einsätze"))
      return "SETTLEMENT";
    if (note.startsWith("Bestätige noch, ob alle Einsätze")) return "CALLOUTS";
  }
  return undefined;
}

export function useStandbyBillingReview({
  original,
  draft,
  date,
  save,
  entries,
  profile,
  resolver,
  focused,
}: {
  readonly original: ShiftEntry | null;
  readonly draft: ReturnType<typeof useEntryEditorDraft>;
  readonly date: string;
  readonly save: Pick<ReturnType<typeof usePflegeShiftEntries>, "upsertShift" | "upsertShifts">;
  readonly entries: readonly CalendarEntry[];
  readonly profile: UserProfile | null;
  readonly resolver: RuleResolver;
  readonly focused: boolean;
}) {
  const duty = draft.specialDuty[0];
  const [selection, setSelection] = useState<readonly ShiftEntry[]>([]);
  const candidates = useMemo(
    () => standbyBillingCandidates(original, duty, entries, profile, resolver),
    [original, duty, entries, profile, resolver],
  );
  const tariff = editorDutyTariff(profile, original?.date ?? date);
  const [startTime] = draft.startTime;
  const [endTime] = draft.endTime;
  const [breakMinutes] = draft.breakMinutes;
  const review = useMemo(() => {
    if (!profile || !original || !duty || duty.kind === "SPLIT") return undefined;
    if (![startTime, endTime].every((clock) => /^\d{2}:\d{2}$/.test(clock))) return undefined;
    const line = calculateSpecialDutyPay(
      original.date.slice(0, 7),
      [{ ...original, startTime, endTime, breakMinutes: Number(breakMinutes), specialDuty: duty }],
      profile,
      resolver,
    ).find((result) => !result.complete);
    return line
      ? { message: line.notes[0], field: affectedField(line.notes, duty, tariff) }
      : undefined;
  }, [original, duty, profile, resolver, startTime, endTime, breakMinutes, tariff]);
  return {
    fields: (
      <DayEditorSpecialDutyFields
        billingFocus={focused}
        billingMessage={focused ? review?.message : undefined}
        reviewField={review?.field}
        billingActions={
          <StandbyBillingTransferFields
            candidates={candidates}
            selected={selection}
            onChange={setSelection}
          />
        }
        tariffFamily={tariff}
        draft={draft}
        date={original?.date ?? date}
        timeZone={profile?.timeZone ?? "Europe/Berlin"}
      />
    ),
    saveShift: async (input: SaveShiftInput) => {
      const transferInputs =
        original && duty && selection.length
          ? standbyBillingTransferInputs(original, duty, selection, candidates)
          : [];
      return transferInputs.length
        ? (await save.upsertShifts([input, ...transferInputs]))[0]
        : save.upsertShift(input);
    },
  };
}
