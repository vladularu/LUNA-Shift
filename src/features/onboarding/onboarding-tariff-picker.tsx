import { OnboardingOption } from "./onboarding-motion";
import { MONDGLAS as M, useOnboardingPalette } from "@/theme/onboarding";
import { useState } from "react";
import { FileText } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import { SALARY_BASIS_OPTIONS } from "@/features/settings/salary-basis-options";
import { isTrainingTariff, type OnboardingTariffMode } from "./onboarding-tariff-values";
import { PillRow } from "./onboarding-controls";
import { form, FormInfo } from "./onboarding-form";
import { LunaHint } from "./onboarding-mondglas";

const providers: Record<OnboardingTariffMode, string> = {
  TVOED_P: "Kommunen · Pflege",
  TVOED_E: "Kommunen · Allgemein",
  TVL_KR: "Länder · TdL",
  TVH_KR: "Land Hessen",
  TVUK_NURSING: "Baden-Württemberg",
  TVAOED_PFLEGE: "Kommunen · VKA",
  TVAL_PFLEGE: "Länder · TdL",
};

export function OnboardingTariffPicker({
  selected,
  onChange,
}: {
  readonly selected: OnboardingTariffMode | null;
  readonly onChange: (mode: OnboardingTariffMode) => void;
}) {
  const p = useOnboardingPalette();
  const [training, setTraining] = useState(isTrainingTariff(selected));
  return (
    <View>
      <LunaHint text="Dein Tarif steht meist im Arbeitsvertrag." size="compact" />
      <Text accessibilityRole="header" style={[form.title, { color: p.text }]}>
        Welcher Tarif gilt für dich?
      </Text>
      <View style={[form.pill, s.filters, { borderColor: p.control, backgroundColor: p.surface }]}>
        {[false, true].map((value) => (
          <OnboardingOption
            key={String(value)}
            accessibilityRole="button"
            accessibilityState={{ selected: training === value }}
            onPress={() => setTraining(value)}
            style={[form.option, s.filter, training === value && { backgroundColor: p.accent }]}
          >
            <Text style={[form.unit, s.label, { color: training === value ? p.onAccent : p.text }]}>
              {value ? "Ausbildung" : "Beruf"}
            </Text>
          </OnboardingOption>
        ))}
      </View>
      <View style={s.list}>
        {SALARY_BASIS_OPTIONS.map((option) => {
          const mode = option.value;
          if (mode === "MANUAL" || mode === "UNSET" || isTrainingTariff(mode) !== training)
            return null;
          return (
            <PillRow
              key={mode}
              selected={selected === mode}
              compact
              title={option.label}
              value={providers[mode]}
              icon={FileText}
              accessibilityLabel={"selectionLabel" in option ? option.selectionLabel : option.label}
              onPress={() => onChange(mode)}
            />
          );
        })}
      </View>
      {training ? (
        <View style={s.training}>
          <FormInfo text="Im nächsten Schritt wählst du dein Ausbildungsjahr." />
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  filters: { flexDirection: "row", padding: 4, marginTop: 15, marginBottom: 12, gap: 3 },
  filter: { borderRadius: M.radius.pill },
  label: { fontWeight: "600", textAlign: "center" },
  list: { gap: 8 },
  training: { marginHorizontal: 2, marginTop: 20 },
});
