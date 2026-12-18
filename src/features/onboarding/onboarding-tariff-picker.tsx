import { LiquidTrack } from "@/ui/liquid-track";
import { useOnboardingPalette } from "@/theme/onboarding";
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
      <View
        style={[
          form.pill,
          { borderColor: p.control, backgroundColor: p.surface, marginTop: 15, marginBottom: 12 },
        ]}
      >
        <LiquidTrack
          track={{ style: { paddingVertical: 4 } }}
          insetX={4}
          insetY={4}
          gap={3}
          color={p.accent}
          index={Number(training)}
          optionStyle={form.option}
          choices={["Beruf", "Ausbildung"].map((id, i) => ({
            id,
            accessibilityRole: "button",
            accessibilityLabel: id,
            accessibilityState: { selected: Number(training) === i },
          }))}
          onSelect={(i) => setTraining(i === 1)}
          label={(i, active) => (
            <Text style={[form.unit, s.label, { color: active ? p.onAccent : p.text }]}>
              {i === 1 ? "Ausbildung" : "Beruf"}
            </Text>
          )}
        />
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
  label: { fontWeight: "600", textAlign: "center" },
  list: { gap: 8 },
  training: { marginHorizontal: 2, marginTop: 20 },
});
