import { useRef, useState } from "react";
import { Keyboard, View, Pressable } from "react-native";
import { Temporal } from "@js-temporal/polyfill";
import type { SaveProfileInput, UserProfile } from "@/domain/types";
import {
  captureEmploymentProfile,
  employmentTimelineKey,
  employmentProfileAt,
} from "@/domain/employment-history";
import { requireRemunerationDate } from "@/domain/remuneration-profile";
import { userFacingErrorMessage } from "@/domain/errors";
import { usePflegeShiftProfile } from "@/application/pflegeshift-provider";
import { SelectionSheet } from "@/ui/selection-sheet";
import { SecondaryButton } from "@/ui/form-controls";
import { FormStatus } from "@/ui/form-layout";
import { SheetBackFooter } from "@/ui/sheet-back-footer";
import { Text } from "@/ui/text";
import { usePalette } from "@/theme/palette";
import { CONTROL_CORNERS, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { SurfaceCard, RowButton } from "@/ui/design-system";
import { profileWorkLabel, profileSalaryLabel } from "./work-profile-summary";
import { ProfileDateField } from "./profile-date-field";
import { CalendarChoiceRows } from "./calendar-choice-rows";
import { employmentChangedFields, employmentUndoInput } from "./employment-change";

type BuildInput = (date: string, final: boolean) => SaveProfileInput;
export function useEmploymentSaveFlow(initial: UserProfile, reviewDate?: string) {
  const { updateProfile } = usePflegeShiftProfile();
  const profileForReview = (profile: UserProfile) =>
    reviewDate ? employmentProfileAt(profile, reviewDate) : profile;
  const [base, setBase] = useState(() => profileForReview(initial));
  const [current, setCurrent] = useState(initial);
  const [editingFrom, setEditingFrom] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState<{ build: BuildInput } | null>(null);
  const [scope, setScope] = useState<"all" | "date" | null>(null);
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ before: UserProfile; saved: UserProfile } | null>(null);
  const today = Temporal.Now.plainDateISO(base.timeZone).toString();
  async function commit(build: BuildInput, selected: "all" | "date", day: string) {
    if (busy.current) return;
    try {
      const effectiveFrom =
        selected === "all"
          ? null
          : requireRemunerationDate(
              /^\d{2}\.\d{2}\.\d{4}$/u.test(day) ? day.split(".").reverse().join("-") : day,
            );
      const input = build(effectiveFrom ?? today, true);
      const fields = employmentChangedFields(base, input);
      if (!fields.length) {
        setPending(null);
        setMessage("Keine Änderungen zu speichern.");
        return;
      }
      busy.current = true;
      setSaving(true);
      setError(null);
      const saved = await updateProfile({
        ...input,
        validity: {
          effectiveFrom,
          fields,
          expectedProfileUpdatedAt: base.updatedAt,
          expectedTimeline: employmentTimelineKey(base.employmentTimeline ?? []),
          baseline: captureEmploymentProfile(base),
          ...(effectiveFrom === null ? { correctionFields: fields } : {}),
        },
      });
      const changed =
        employmentTimelineKey(saved.employmentTimeline ?? []) !==
          employmentTimelineKey(current.employmentTimeline ?? []) ||
        employmentChangedFields(current, saved).length > 0;
      if (changed) setReceipt({ before: current, saved });
      setCurrent(saved);
      setBase(profileForReview(saved));
      setEditingFrom(null);
      setRevision((v) => v + 1);
      setPending(null);
      setMessage(
        !changed
          ? "Diese Angaben sind für den Zeitraum bereits gespeichert."
          : effectiveFrom
            ? `Gespeichert · ab ${effectiveFrom.split("-").reverse().join(".")}`
            : "Gespeichert · bisherige Angaben berichtigt",
      );
    } catch (e) {
      setError(userFacingErrorMessage(e, "Die Angaben konnten nicht gespeichert werden."));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  function request(build: BuildInput) {
    if (busy.current) return;
    try {
      Keyboard.dismiss();
      setError(null);
      const input = build(today, false);
      const fields = employmentChangedFields(base, input);
      if (!fields.length) {
        setMessage("Keine Änderungen zu speichern.");
        return;
      }
      const extrasChanged = fields.includes("ownRemuneration");
      if (
        !reviewDate &&
        !extrasChanged &&
        !base.salaryBasisConflict &&
        base.regularRotatingNightWork == null &&
        base.sundayHolidayWorkEligible == null &&
        base.allEmploymentWorkRecorded == null &&
        (!base.workPattern ||
          (base.workPattern.workplaceCoverage === "UNKNOWN" &&
            base.workPattern.assignment === "UNKNOWN")) &&
        !base.employmentTimeline?.length &&
        ![
          base.tariff,
          base.manualMonthlyGrossCents,
          base.nursingTrainingTariff,
          base.vkaETariff,
          base.tvlKrTariff,
          base.tvhKrTariff,
          base.tvUkNursingTariff,
          base.tvalPflegeTariff,
        ].some(Boolean)
      ) {
        void commit(build, "all", "");
        return;
      }
      setScope(editingFrom || extrasChanged ? "date" : null);
      const suggestedDate =
        editingFrom ?? reviewDate ?? (extrasChanged ? today.slice(0, 7) + "-01" : undefined);
      setDate(suggestedDate ? suggestedDate.split("-").reverse().join(".") : "");
      setPending({ build });
    } catch (e) {
      setError(userFacingErrorMessage(e, "Bitte deine Angaben prüfen."));
    }
  }
  async function undo() {
    if (!receipt || busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const restored = await updateProfile(employmentUndoInput(receipt.before, receipt.saved));
      setCurrent(restored);
      setBase(profileForReview(restored));
      setEditingFrom(null);
      setRevision((v) => v + 1);
      setReceipt(null);
      setMessage("Letzte Änderung zurückgenommen.");
    } catch (e) {
      setError(userFacingErrorMessage(e, "Die Änderung konnte nicht zurückgenommen werden."));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  function editPeriod(from: string) {
    if (busy.current || pending) return;
    const item = current.employmentTimeline?.find(
      (item) => item.effectiveFrom === from && item.employment,
    );
    if (!item) return;
    setBase(employmentProfileAt(current, from));
    setEditingFrom(from);
    setRevision((v) => v + 1);
    setMessage(null);
    setError(null);
  }
  return {
    base,
    current,
    editingFrom,
    editPeriod,
    revision,
    referenceDate: today,
    pending,
    scope,
    setScope,
    date,
    setDate,
    saving,
    message,
    error,
    receipt,
    request,
    undo,
    confirm: () => (pending && scope ? commit(pending.build, scope, date) : Promise.resolve()),
    close: () => {
      if (!busy.current) {
        setPending(null);
        setError(null);
      }
    },
    discard: () => {
      if (!busy.current) {
        setRevision((v) => v + 1);
        setMessage(null);
        setError(null);
      }
    },
    endHistory: () => {
      if (!busy.current) {
        setBase(profileForReview(current));
        setEditingFrom(null);
        setRevision((v) => v + 1);
        setMessage(null);
        setError(null);
      }
    },
  };
}
export type EmploymentSaveFlow = ReturnType<typeof useEmploymentSaveFlow>;

export function EmploymentSaveDialog({ flow }: { readonly flow: EmploymentSaveFlow }) {
  const palette = usePalette();
  if (!flow.pending) return null;
  const saveLabel =
    flow.scope === "all"
      ? "Gesamten Zeitraum berichtigen"
      : flow.scope === "date" && flow.date.trim()
        ? `Ab ${flow.date} speichern`
        : "Speichern";
  return (
    <SelectionSheet
      luna
      closeInHeader="always"
      title="Ab wann gilt die Änderung?"
      visible
      onClose={flow.close}
      disabled={flow.saving}
      cancelLabel="Zurück zu deinen Angaben"
      footer={
        <SheetBackFooter
          accessibilityLabel={flow.saving ? "Wird gespeichert" : undefined}
          busy={flow.saving}
          disabled={flow.saving || !flow.scope || (flow.scope === "date" && !flow.date.trim())}
          icon="checkmark"
          label={saveLabel}
          onPress={() => void flow.confirm()}
          tone="primary"
        />
      }
    >
      {() => (
        <View
          style={{ paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.md }}
        >
          <SurfaceCard testID="employment-validity-options">
            <CalendarChoiceRows
              label="Zeitraum der Änderung"
              options={[
                { value: "date", label: "Ab einem Datum", caption: "Gilt ab dem gewählten Tag." },
                {
                  value: "all",
                  label: "Rückwirkend berichtigen",
                  caption: "Frühere Berechnungen werden angepasst.",
                },
              ]}
              value={flow.scope}
              disabled={flow.saving}
              onChange={(scope) => {
                if (scope === "date" && !flow.date) {
                  flow.setDate(flow.referenceDate.split("-").reverse().join("."));
                }
                flow.setScope(scope);
              }}
            />
          </SurfaceCard>
          {flow.scope === "date" ? (
            <View
              testID="employment-validity-date"
              style={{
                ...CONTROL_CORNERS,
                paddingHorizontal: SPACING.md,
                backgroundColor: palette.surface,
              }}
            >
              <ProfileDateField
                alignContent="center"
                value={flow.date}
                onChange={flow.setDate}
                disabled={flow.saving}
              />
            </View>
          ) : null}
          {flow.scope === "all"
            ? (flow.base.employmentTimeline ?? [])
                .filter((p) => p.effectiveFrom && p.effectiveFrom > flow.referenceDate)
                .map((p) => (
                  <Text
                    key={p.effectiveFrom}
                    style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}
                  >
                    Geplante Änderung ab {p.effectiveFrom!.split("-").reverse().join(".")} bleibt
                    erhalten.
                  </Text>
                ))
            : null}
          <FormStatus error={flow.error} />
        </View>
      )}
    </SelectionSheet>
  );
}
export function EmploymentSaveFeedback({
  flow,
  dirty = false,
}: {
  readonly flow: EmploymentSaveFlow;
  readonly dirty?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const palette = usePalette();
  const history = (flow.current.employmentTimeline ?? []).filter(
    (p) => p.effectiveFrom && p.employment,
  );
  return (
    <>
      <FormStatus message={flow.message} error={flow.pending ? null : flow.error} />
      {flow.receipt ? (
        <SecondaryButton disabled={flow.saving} onPress={() => void flow.undo()}>
          Letzte Änderung rückgängig
        </SecondaryButton>
      ) : null}
      {flow.editingFrom ? (
        <SecondaryButton disabled={flow.saving} onPress={flow.endHistory}>
          Zurück zu aktuellen Angaben
        </SecondaryButton>
      ) : null}
      {history.length ? (
        <View style={{ gap: SPACING.sm }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Änderungsverlauf"
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((v) => !v)}
            style={{ minHeight: 48, justifyContent: "center" }}
          >
            <Text style={{ color: palette.textMuted, ...TYPOGRAPHY.body }}>
              Änderungsverlauf {expanded ? "⌃" : "⌄"}
            </Text>
          </Pressable>
          {expanded ? (
            <SurfaceCard>
              {history.map((item) => {
                const selected = employmentProfileAt(flow.current, item.effectiveFrom!);
                return (
                  <RowButton
                    key={item.effectiveFrom}
                    title={`Ab ${item.effectiveFrom!.split("-").reverse().join(".")}`}
                    subtitle={`${profileWorkLabel(selected)} · ${profileSalaryLabel(selected)}`}
                    accessibilityLabel={`Angaben ab ${item.effectiveFrom!.split("-").reverse().join(".")} berichtigen`}
                    disabled={flow.saving || dirty}
                    onPress={() => flow.editPeriod(item.effectiveFrom!)}
                  />
                );
              })}
            </SurfaceCard>
          ) : null}
        </View>
      ) : null}
    </>
  );
}
