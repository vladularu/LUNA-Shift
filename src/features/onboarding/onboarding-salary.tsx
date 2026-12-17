import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { NumberInput } from "@/ui/number-input";
import { MONDGLAS as M, useOnboardingPalette } from "@/theme/onboarding";
import type { RefObject } from "react";
import { Banknote, FileText } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { Text, TextInput } from "@/ui/text";
import type { FederalState } from "@/domain/types";
import { SALARY_BASIS_OPTIONS } from "@/features/settings/salary-basis-options";
import { PillRow } from "./onboarding-controls";
import { form, FormInfo, type NumberField } from "./onboarding-form";
import { LunaHint } from "./onboarding-mondglas";
import { OnboardingTariffFields } from "./onboarding-tariff-fields";
import { OnboardingTariffPicker } from "./onboarding-tariff-picker";
import { OnboardingReveal } from "./onboarding-motion";
import {
  isTrainingTariff,
  type OnboardingTariffSelection,
  type OnboardingTariffErrors,
  type OnboardingTariffMode,
} from "./onboarding-tariff-values";

export type OnboardingSalaryView = "choice" | "tariffs" | "details" | "manual";
export function OnboardingSalary({
  view,
  reduced,
  selection,
  onTariffChange,
  onSelectionChange,
  onModeChange,
  onTariffPicker,
  gross,
  onGrossChange,
  grossRef,
  field,
  errors,
  federalState,
}: {
  readonly view: OnboardingSalaryView;
  readonly reduced: boolean;
  readonly selection: OnboardingTariffSelection;
  readonly onTariffChange: (mode: OnboardingTariffMode) => void;
  readonly onSelectionChange: (value: OnboardingTariffSelection) => void;
  readonly onModeChange: (mode: "TARIFF" | "MANUAL") => void;
  readonly onTariffPicker: () => void;
  readonly gross: string;
  readonly onGrossChange: (value: string) => void;
  readonly field: NumberField;
  readonly grossRef: RefObject<TextInput | null>;
  readonly errors: OnboardingTariffErrors & { readonly gross?: string };
  readonly federalState: FederalState | null;
}) {
  const p = useOnboardingPalette();
  const { width, fontScale } = useLunaWindowDimensions();
  const fontSize = Math.min(
    M.font.amount,
    Math.max(16, Math.floor((width - 90) / (Math.max(8, gross.length) * 0.62 * fontScale))),
  );
  const amountStyle = { fontSize, letterSpacing: -fontSize * 0.04, fontWeight: "700" as const };

  return (
    <OnboardingReveal key={view} reduced={reduced} variant="page">
      {view === "choice" ? (
        <>
          <LunaHint
            text="Für die Schätzung reicht dein Tarif oder dein Monatsbrutto."
            size="regular"
          />
          <Text accessibilityRole="header" style={[s.choiceTitle, { color: p.text }]}>
            {"Wie wird dein\nGehalt festgelegt?"}
          </Text>
          <View style={s.methods}>
            <PillRow
              icon={FileText}
              title="Nach Tarif"
              value="Beruf oder Ausbildung"
              accessibilityLabel="Nach Tarif"
              onPress={() => onModeChange("TARIFF")}
            />
            <PillRow
              icon={Banknote}
              title="Fester Betrag"
              value="Monatsbrutto in Euro"
              accessibilityLabel="Fester Betrag"
              onPress={() => onModeChange("MANUAL")}
            />
          </View>
          <Text style={[form.caption, s.later, { color: p.muted }]}>
            Du kannst dein Gehalt später ergänzen.
          </Text>
        </>
      ) : null}
      {view === "tariffs" ? (
        <OnboardingTariffPicker selected={selection.mode} onChange={onTariffChange} />
      ) : null}
      {view === "details" && selection.mode ? (
        <>
          <LunaHint text="Vergleiche deine Angaben mit der Abrechnung." size="compact" />
          <Text accessibilityRole="header" style={[form.title, { color: p.text }]}>
            {isTrainingTariff(selection.mode) ? "Deine Ausbildung" : "Deine Tarifangaben"}
          </Text>
          <Text style={[form.subtitle, { color: p.muted }]}>Du kannst den Tarif wechseln.</Text>
          <View style={s.details}>
            <PillRow
              icon={FileText}
              title={
                SALARY_BASIS_OPTIONS.find((option) => option.value === selection.mode)?.label ??
                "Tarif"
              }
              value="Tarif wechseln"
              accessibilityLabel="Tarif wechseln"
              onPress={onTariffPicker}
            />
            <OnboardingTariffFields
              selection={selection}
              onChange={onSelectionChange}
              errors={errors}
              federalState={federalState}
              showTariffSelector={false}
            />
          </View>
        </>
      ) : null}
      {view === "manual" ? (
        <>
          <LunaHint
            text={errors.gross ?? "Dein Brutto findest du auf der Abrechnung."}
            size="medium"
            error={Boolean(errors.gross)}
          />
          <Text accessibilityRole="header" style={[form.title, { color: p.text }]}>
            {"Wie hoch ist\ndein Monatsbrutto?"}
          </Text>
          <Text style={[form.subtitle, { color: p.muted }]}>
            Trage den Betrag für deine vereinbarte Arbeitszeit ein.
          </Text>
          <View style={form.panel}>
            <View {...field.group}>
              <View style={[form.numberRow, { alignItems: "center" }]}>
                <View style={s.amount}>
                  {!gross ? (
                    <Text
                      testID="gross-example"
                      accessible={false}
                      pointerEvents="none"
                      style={[amountStyle, { color: p.muted }]}
                    >
                      3.450,50
                    </Text>
                  ) : null}
                  <NumberInput
                    numberEditor={{ title: "Monatsbrutto", unit: "€", period: "pro Monat" }}
                    ref={grossRef}
                    testID="onboarding-manual-gross"
                    accessibilityLabel="Monatsbrutto in Euro"
                    aria-invalid={Boolean(errors.gross)}
                    {...field.input}
                    value={gross}
                    onChangeText={onGrossChange}
                    accessibilityHint={errors.gross ?? "Beispiel 3.450,50 Euro"}
                    style={[
                      amountStyle,
                      !gross && StyleSheet.absoluteFill,
                      {
                        padding: 0,
                        minHeight: Math.max(74, Math.ceil(fontSize * fontScale * 1.5)),
                        color: errors.gross ? p.error : p.text,
                      },
                    ]}
                  />
                </View>
                <Text style={[form.unit, { color: p.muted }]}>€</Text>
              </View>
              <Text style={[form.caption, { color: p.muted }]}>Brutto pro Monat</Text>
            </View>

            <View style={s.manualHint}>
              <FormInfo text="Du kannst später zu einem Tarif wechseln." />
            </View>
          </View>
        </>
      ) : null}
    </OnboardingReveal>
  );
}

const s = StyleSheet.create({
  choiceTitle: {
    fontSize: M.font.choice,
    lineHeight: M.line.choice,
    letterSpacing: -1.75,
    fontWeight: "700",
    marginBottom: 21,
  },
  methods: { gap: 11 },
  later: { marginTop: 22 },
  details: { gap: 12 },
  amount: { justifyContent: "center", minHeight: 74, minWidth: 54, flexShrink: 1 },
  manualHint: { marginTop: 32 },
});
