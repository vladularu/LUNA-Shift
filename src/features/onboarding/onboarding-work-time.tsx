import { NumberInput } from "@/ui/number-input";
import { OnboardingOption } from "./onboarding-motion";
import { MONDGLAS as M, useOnboardingPalette } from "@/theme/onboarding";
import type { ReactNode, RefObject } from "react";
import { Pencil } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { Text, TextInput } from "@/ui/text";
import { SelectField } from "./onboarding-controls";
import { form, FormInfo, type NumberField } from "./onboarding-form";
import { LunaHint } from "./onboarding-mondglas";
import { weeklyMinutesFromPercentage, weeklyPercentage } from "./percentage-slider";

export function OnboardingWorkTime({
  hours,
  basis,
  onHoursChange,
  onBasisChange,
  inputRef,
  field,
  error,
  children,
}: {
  readonly hours: string;
  readonly basis: number;
  readonly onHoursChange: (value: string) => void;
  readonly onBasisChange: (value: number) => void;
  readonly field: NumberField;
  readonly inputRef: RefObject<TextInput | null>;
  readonly error?: string;
  readonly children: ReactNode;
}) {
  const p = useOnboardingPalette();
  const { width, fontScale } = useLunaWindowDimensions();
  const percentage = weeklyPercentage(hours, basis);
  const display = percentage == null ? "–" : Number(percentage.toFixed(1)).toLocaleString("de-DE");
  const stack = width / fontScale < 320;
  function choose(value: number, fullTime = basis) {
    const minutes = weeklyMinutesFromPercentage(fullTime, value);
    onHoursChange(String(Number((minutes / 60).toFixed(2))).replace(".", ","));
  }
  return (
    <View>
      <LunaHint
        text={error ?? "Schau dafür in deinen Arbeitsvertrag."}
        size="compact"
        error={Boolean(error)}
      />
      <Text accessibilityRole="header" style={[form.title, { color: p.text }]}>
        {"Wie viele Stunden\npro Woche?"}
      </Text>
      <Text style={[form.subtitle, { color: p.muted }]}>
        Gib die Stunden ein oder wähle deinen Anteil an einer Vollzeitstelle.
      </Text>
      <View {...field.group}>
        <View style={form.panel}>
          <View style={form.numberRow}>
            <NumberInput
              numberEditor={{ unit: "h", period: "pro Woche", steps: [0.5, 1, 5] }}
              ref={inputRef}
              testID="onboarding-weekly-hours"
              accessibilityLabel="Wochenstunden"
              accessibilityHint={error}
              aria-invalid={Boolean(error)}
              {...field.input}
              value={hours}
              onChangeText={onHoursChange}
              placeholder="38,5"
              placeholderTextColor={p.muted}
              style={[form.number, { width: 140 * fontScale, color: error ? p.error : p.text }]}
            />
            <Text style={[form.unit, { color: p.muted }]}>h / Woche</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Wochenstunden bearbeiten"
              onPress={() => inputRef.current?.focus()}
              style={s.edit}
            >
              <Pencil size={21} color={p.text} strokeWidth={1.8} />
            </Pressable>
          </View>

          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Teilzeit in Prozent"
            accessibilityHint="In Schritten von 1 % anpassen. Die Wochenstunden werden daraus berechnet."
            accessibilityValue={{
              text: `${display} % von ${basis.toLocaleString("de-DE")} h Vollzeit`,
            }}
            accessibilityActions={[
              { name: "increment", label: "1 % mehr" },
              { name: "decrement", label: "1 % weniger" },
            ]}
            onAccessibilityAction={({ nativeEvent }) => {
              const current = Math.round(percentage ?? 10);
              if (nativeEvent.actionName === "increment") choose(current + 1);
              if (nativeEvent.actionName === "decrement") choose(current - 1);
            }}
            style={[s.percentageRow, { borderTopColor: p.control }]}
          >
            <Text testID="onboarding-percentage-value" style={[s.percentage, { color: p.text }]}>
              {display} %
            </Text>
            <Text style={[form.caption, { color: p.muted }]}>
              von {basis.toLocaleString("de-DE")} h Vollzeit
            </Text>
          </View>
        </View>
        <View style={s.presets}>
          {[50, 75, 80, 100].map((value) => {
            const selected = percentage !== null && Math.abs(percentage - value) < 0.05;
            return (
              <OnboardingOption
                key={value}
                accessibilityRole="button"
                accessibilityLabel={`${value} Prozent auswählen`}
                accessibilityState={{ selected }}
                onPress={() => choose(value)}
                style={[
                  form.option,
                  form.pill,
                  stack && s.wide,
                  {
                    backgroundColor: selected ? p.accent : p.surface,
                    borderColor: selected ? p.accent : p.control,
                  },
                ]}
              >
                <Text
                  style={[form.caption, s.presetLabel, { color: selected ? p.onAccent : p.text }]}
                >
                  {value} %
                </Text>
              </OnboardingOption>
            );
          })}
        </View>
      </View>
      <View style={s.fields}>
        <SelectField
          label="Wochenstunden bei Vollzeit"
          value={basis}
          options={[38.5, 39, 40].map((value) => ({ value, label: value.toLocaleString("de-DE") }))}
          onChange={(value) => {
            onBasisChange(value);
            if (percentage != null && percentage >= 10 && percentage <= 100)
              choose(percentage, value);
          }}
        />
        {percentage != null && (percentage < 10 || percentage > 100) ? (
          <FormInfo text="Deine Stunden liegen außerhalb von 10–100 %." />
        ) : null}
        {children}
        <FormInfo text="Für die Feiertage zählt dein Arbeitsort." />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  edit: {
    alignSelf: "center",
    marginTop: 14,
    marginLeft: "auto",
    minHeight: 44,
    minWidth: 44,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  percentageRow: {
    borderTopWidth: 1,
    marginTop: 8,
    paddingTop: 8,
    marginBottom: 20,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
  },
  percentage: {
    fontSize: M.font.body,
    lineHeight: M.line.body,
    fontWeight: "600",
    letterSpacing: -0.3,
  },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  wide: { flexBasis: "45%" },
  presetLabel: { fontWeight: "600" },
  fields: { gap: 13, marginTop: 13 },
});
