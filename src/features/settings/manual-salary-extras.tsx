import { useState } from "react";
import { View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import Ionicons from "@/ui/icon";
import { Text } from "@/ui/text";
import { usePalette } from "@/theme/palette";
import { SCREEN_LAYOUT, SELECTION_METRICS, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { CardSeparator, RowButton, SectionHeader, SurfaceCard } from "@/ui/design-system";
import { AmountApplyButton } from "@/ui/number-sheet";
import { Field, TimePickerField } from "@/ui/form-controls";
import { FormStatus } from "@/ui/form-layout";
import { SelectionSheet } from "@/ui/selection-sheet";
import { SelectionControl } from "@/ui/selection-control";
import { LunaChoiceMenu } from "@/ui/luna-choice-menu";
import { ValidationError } from "@/domain/validation";
import { userFacingErrorMessage } from "@/domain/errors";
import type { OwnTimePremium } from "@/domain/own-remuneration";
import {
  nextOwnId,
  ownConfigurationFromDraft,
  type OwnAllowanceDraft,
  type OwnPremiumDraft,
  type OwnRemunerationDraft,
} from "./own-remuneration-form";

const TYPES = [
  ["saturday", "Samstag", "Samstagszuschlag"],
  ["sunday", "Sonntag", "Sonntagszuschlag"],
  ["holiday", "Feiertag", "Feiertagszuschlag"],
  ["night", "Nacht", "Nachtzuschlag"],
] as const;
const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const percentage = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
const rateOptions = [
  { value: "percent", label: "%" },
  { value: "hourly", label: "€/Std." },
] as const;
const combinationOptions = [
  { value: "add", label: "Zusammenrechnen", shortLabel: "Addieren" },
  { value: "highest", label: "Höchster Zuschlag", shortLabel: "Höchster" },
] as const;
const PREMIUM_FIELD_WIDTH = 128;
type Edit =
  | { kind: "premium"; rule: OwnPremiumDraft }
  | { kind: "allowance"; item: OwnAllowanceDraft }
  | { kind: "combination"; choice: OwnRemunerationDraft["combination"] };

function premiumDraft(type: OwnTimePremium["type"]): OwnPremiumDraft {
  return {
    id: type,
    type,
    limited: type === "night",
    start: type === "night" ? "22:00" : "13:00",
    end: type === "night" ? "06:00" : "00:00",
    rate: { kind: "percent", amount: "" },
  };
}

function windowLabel(rule: OwnPremiumDraft) {
  if (!rule.limited) return "Ganztägig";
  if (rule.type !== "night" && rule.end === "00:00") return `Ab ${rule.start} Uhr`;
  return `${rule.start}–${rule.end} Uhr`;
}

export function configuredManualRemuneration(draft: OwnRemunerationDraft, cents: number) {
  if (
    draft.baseKind === "monthly" &&
    draft.partialMonth === "unconfirmed" &&
    !draft.premiums.length &&
    !draft.allowances.length &&
    !draft.overtime &&
    !draft.specialPayments.length
  )
    return null;
  if (
    draft.baseKind === "monthly" &&
    draft.premiums.some((rule) => rule.rate.kind === "percent") &&
    !draft.percentageBasis.trim()
  )
    throw new ValidationError("Bitte den Bezugsstundenlohn für deine Prozentzuschläge eintragen.");
  return ownConfigurationFromDraft(
    {
      ...draft,
      combination: draft.combination || (draft.premiums.length < 2 ? "highest" : ""),
    },
    (cents / 100).toFixed(2),
  );
}

export function ManualSalaryExtras({
  draft,
  disabled,
  onChange,
}: {
  readonly draft: OwnRemunerationDraft;
  readonly disabled: boolean;
  readonly onChange: (draft: OwnRemunerationDraft) => void;
}) {
  const palette = usePalette();
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [basis, setBasis] = useState("");
  const { width, fontScale } = useLunaWindowDimensions();
  const stackFields =
    width < SELECTION_METRICS.narrowWidth || fontScale > SELECTION_METRICS.stackFontScale;
  const numericColumn = stackFields ? undefined : { width: PREMIUM_FIELD_WIDTH, flexShrink: 0 };
  const showPercentageBasis =
    edit?.kind === "premium" && edit.rule.rate.kind === "percent" && draft.baseKind === "monthly";
  const open = (next: Edit) => {
    setError(null);
    setBasis(draft.percentageBasis);
    setEdit(next);
  };
  const formattedRate = (rule: OwnPremiumDraft) => {
    const value = Number(rule.rate.amount.replace(",", "."));
    return rule.rate.kind === "percent"
      ? `${percentage.format(value)} %`
      : `${euro.format(value)}/Std.`;
  };
  function editPremium(change: Partial<OwnPremiumDraft>) {
    if (edit?.kind === "premium") setEdit({ ...edit, rule: { ...edit.rule, ...change } });
  }
  function editAllowance(change: Partial<OwnAllowanceDraft>) {
    if (edit?.kind === "allowance") setEdit({ ...edit, item: { ...edit.item, ...change } });
  }
  function save(dismiss: () => void, remove = false) {
    if (!edit) return;
    let next = { ...draft };
    if (edit.kind === "combination") {
      next.combination = edit.choice;
    } else if (edit.kind === "premium") {
      next.premiums = next.premiums.filter((rule) => rule.id !== edit.rule.id);
      if (!remove) {
        next.premiums = [...next.premiums, edit.rule];
        if (showPercentageBasis) next.percentageBasis = basis;
      }
    } else {
      next.allowances = remove
        ? draft.allowances.filter((item) => item.id !== edit.item.id)
        : draft.allowances.some((item) => item.id === edit.item.id)
          ? draft.allowances.map((item) => (item.id === edit.item.id ? edit.item : item))
          : [...draft.allowances, edit.item];
    }
    try {
      // Validate the edited components independently of the parent gross field.
      configuredManualRemuneration({ ...next, combination: next.combination || "highest" }, 100);
      onChange(next);
      dismiss();
    } catch (issue) {
      setError(userFacingErrorMessage(issue, "Bitte deine Angaben prüfen."));
    }
  }

  const title =
    edit?.kind === "premium"
      ? (TYPES.find(([type]) => type === edit.rule.type)?.[2] ?? "Zeitzuschlag")
      : edit?.kind === "combination"
        ? "Zusammentreffende Zuschläge"
        : "Feste Zulage";
  const canRemove =
    edit?.kind === "premium"
      ? draft.premiums.some((rule) => rule.id === edit.rule.id)
      : edit?.kind === "allowance" && draft.allowances.some((item) => item.id === edit.item.id);
  const value = (text: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.xs, flexShrink: 1 }}>
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={{ ...TYPOGRAPHY.body, color: palette.text, textAlign: "right", flexShrink: 1 }}
      >
        {text}
      </Text>
      <Ionicons
        accessibilityElementsHidden
        color={palette.textMuted}
        name="chevron-forward"
        size={16}
      />
    </View>
  );
  return (
    <View style={{ gap: SPACING.sm }}>
      <SectionHeader title="Zuschläge und Zulagen" />
      <SurfaceCard>
        <View style={{ padding: SPACING.md }}>
          <SectionHeader title="Zeitzuschläge" />
        </View>
        {TYPES.map(([type, label]) => {
          const rule = draft.premiums.find((candidate) => candidate.type === type);
          return (
            <View key={type}>
              <CardSeparator />
              <RowButton
                title={label}
                subtitle={rule ? windowLabel(rule) : undefined}
                trailing={value(rule ? formattedRate(rule) : "Einrichten")}
                accessibilityLabel={
                  rule
                    ? `${label}, ${formattedRate(rule)}, ${windowLabel(rule)}`
                    : `${label} einrichten`
                }
                disabled={disabled}
                onPress={() => open({ kind: "premium", rule: rule ?? premiumDraft(type) })}
              />
            </View>
          );
        })}
        {draft.premiums.length > 1 ? (
          <>
            <CardSeparator />
            <LunaChoiceMenu
              compact
              label="Wenn Zuschläge zusammenfallen"
              options={combinationOptions}
              value={draft.combination || null}
              displayValue={draft.combination ? undefined : "Festlegen"}
              disabled={disabled}
              testPrefix="own-premium-combination"
              onChange={(combination) => onChange({ ...draft, combination })}
              fallback={
                <RowButton
                  title="Wenn Zuschläge zusammenfallen"
                  subtitle={
                    combinationOptions.find((option) => option.value === draft.combination)?.label
                  }
                  trailing={draft.combination ? undefined : value("Festlegen")}
                  disabled={disabled}
                  onPress={() => open({ kind: "combination", choice: draft.combination })}
                />
              }
            />
          </>
        ) : null}
      </SurfaceCard>
      <SurfaceCard style={{ marginTop: SCREEN_LAYOUT.sectionGap - SPACING.sm }}>
        <View style={{ padding: SPACING.md }}>
          <SectionHeader title="Feste Zulagen" />
        </View>
        {draft.allowances.map((item) => (
          <View key={item.id}>
            <CardSeparator />
            <RowButton
              title={item.title}
              trailing={value(`${euro.format(Number(item.amount.replace(",", ".")))}/Monat`)}
              disabled={disabled}
              onPress={() => open({ kind: "allowance", item })}
            />
          </View>
        ))}
        <CardSeparator />
        <RowButton
          title="Zulage hinzufügen"
          titleColor={palette.accent}
          leading={
            <Ionicons accessibilityElementsHidden name="add" size={20} color={palette.accent} />
          }
          disabled={disabled}
          onPress={() =>
            open({
              kind: "allowance",
              item: {
                id: nextOwnId(draft.allowances, "allowance"),
                title: "",
                amount: "",
                partialMonth: "unconfirmed",
                validFrom: "1900-01-01",
                validTo: "",
              },
            })
          }
        />
      </SurfaceCard>
      {edit ? (
        <SelectionSheet
          luna
          visible
          keyboardAware
          closeInHeader="always"
          title={title}
          onClose={() => setEdit(null)}
        >
          {(dismiss) => (
            <View
              style={{
                paddingHorizontal: SPACING.lg,
                paddingVertical: SPACING.sm,
                gap: SPACING.md,
              }}
            >
              {edit.kind === "premium" ? (
                <>
                  {edit.rule.type !== "night" ? (
                    <SelectionControl
                      highContrast
                      centered
                      density="compact"
                      accessibilityLabel="Zeitraum"
                      value={edit.rule.limited ? "window" : "day"}
                      items={[
                        { value: "day", label: "Ganztägig" },
                        { value: "window", label: "Zeitfenster" },
                      ]}
                      onChange={(option) => {
                        const rule = edit.rule;
                        const defaults = premiumDraft(rule.type);
                        editPremium({
                          limited: option === "window",
                          start: rule.start || defaults.start,
                          end: rule.end || defaults.end,
                        });
                      }}
                    />
                  ) : null}
                  {edit.rule.limited ? (
                    <>
                      <TimePickerField
                        label="Beginn"
                        value={edit.rule.start}
                        onChange={(start) => editPremium({ start })}
                      />
                      <TimePickerField
                        label="Ende"
                        value={edit.rule.end}
                        onChange={(end) => editPremium({ end })}
                      />
                    </>
                  ) : null}
                  <SelectionControl
                    highContrast
                    centered
                    density="compact"
                    accessibilityLabel="Berechnung"
                    value={edit.rule.rate.kind}
                    items={rateOptions}
                    onChange={(kind) => {
                      if (kind === edit.rule.rate.kind) return;
                      setError(null);
                      editPremium({ rate: { kind, amount: "" } });
                    }}
                  />
                  <View
                    style={{
                      flexDirection: stackFields ? "column" : "row",
                      justifyContent: "space-between",
                      gap: SPACING.md,
                    }}
                  >
                    <View testID="own-premium-amount-column" style={numericColumn}>
                      <Field
                        label={
                          edit.rule.rate.kind === "percent" ? "Zuschlag (%)" : "Zuschlag (€/Std.)"
                        }
                        accessibilityLabel={
                          edit.rule.rate.kind === "percent"
                            ? "Zuschlag in Prozent"
                            : "Zuschlag in Euro pro Stunde"
                        }
                        keyboardType="decimal-pad"
                        style={{ fontVariant: ["tabular-nums"] }}
                        numberEditor={
                          edit.rule.rate.kind === "percent"
                            ? { unit: "%", title: "Zuschlag" }
                            : { unit: "€", period: "pro Stunde", title: "Zuschlag" }
                        }
                        value={edit.rule.rate.amount}
                        onChangeText={(amount) =>
                          editPremium({ rate: { ...edit.rule.rate, amount } })
                        }
                      />
                    </View>
                    {showPercentageBasis ? (
                      <View testID="own-premium-reference-column" style={numericColumn}>
                        <Field
                          label="Bezugslohn (€/h)"
                          accessibilityLabel="Bezugsstundenlohn in Euro"
                          accessibilityHint="Gilt für alle deine Prozentzuschläge."
                          keyboardType="decimal-pad"
                          style={{ fontVariant: ["tabular-nums"] }}
                          numberEditor={{ title: "Bezugslohn", unit: "€", period: "pro Stunde" }}
                          value={basis}
                          onChangeText={setBasis}
                        />
                      </View>
                    ) : null}
                  </View>
                  {showPercentageBasis ? (
                    <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted }}>
                      Der Bezugslohn gilt für alle deine Prozentzuschläge.
                    </Text>
                  ) : null}
                </>
              ) : edit.kind === "allowance" ? (
                <>
                  <Field
                    label="Bezeichnung"
                    textEditorTitle="Bezeichnung"
                    placeholder="Funktionszulage"
                    maxLength={100}
                    value={edit.item.title}
                    onChangeText={(title) => editAllowance({ title })}
                  />
                  <Field
                    label="Betrag pro Monat in Euro"
                    numberEditor={{ title: "Zulage", unit: "€", period: "pro Monat" }}
                    keyboardType="decimal-pad"
                    value={edit.item.amount}
                    onChangeText={(amount) => editAllowance({ amount })}
                  />
                </>
              ) : (
                <SelectionControl
                  highContrast
                  centered
                  density="compact"
                  accessibilityLabel="Berechnung"
                  value={edit.choice}
                  items={combinationOptions.map(({ value, label, shortLabel }) => ({
                    value,
                    label: shortLabel,
                    accessibilityLabel: label,
                  }))}
                  onChange={(choice) => setEdit({ kind: "combination", choice })}
                />
              )}
              <FormStatus error={error} />
              <AmountApplyButton
                disabled={edit.kind === "combination" && !edit.choice}
                onPress={() => save(dismiss)}
              />
              {canRemove ? (
                <RowButton
                  title={edit.kind === "allowance" ? "Zulage entfernen" : "Zuschlag entfernen"}
                  destructive
                  onPress={() => save(dismiss, true)}
                />
              ) : null}
            </View>
          )}
        </SelectionSheet>
      ) : null}
    </View>
  );
}
