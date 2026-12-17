import { Delete } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { usePalette } from "@/theme/palette";
import { CONTROL_CORNERS, MINIMUM_TOUCH_TARGET, RADII, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { useNumberEditorVisibility } from "./entry-keyboard";
import { SelectionSheet } from "./selection-sheet";
import { Text } from "./text";

export type NumberOptions = {
  readonly title?: string;
  readonly unit?: string;
  readonly period?: string;
  readonly precision?: number;
  readonly steps?: readonly number[];
  readonly maxWholeDigits?: number;
  readonly maximum?: number;
  readonly minimum?: number;
  readonly emptyValue?: string;
};

const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "delete"];

function normalized(value: string, unit: string) {
  const raw = value.trim();
  if (unit === "€" && /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(raw)) return raw.replace(/\./g, "");
  return raw.replace(".", ",");
}

export function NumberSheet({
  title,
  unit = "",
  period,
  precision,
  steps = unit === "€" ? [10, 50, 100] : [1, 5, 10],
  initial,
  maxLength,
  maxWholeDigits,
  maximum,
  minimum,
  emptyValue = "",
  onClose,
}: NumberOptions & {
  readonly title: string;
  readonly initial: string;
  readonly precision: number;
  readonly maxLength?: number;
  readonly onClose: (value?: string) => void;
}) {
  useNumberEditorVisibility();
  const p = usePalette();
  const [draft, setDraft] = useState<string | null>(null);
  const accepted = useRef<string | undefined>(undefined);
  const value = draft ?? normalized(initial, unit);
  const [, fraction] = value.split(",");
  const amount = Number(value.replace(",", "."));
  const valid =
    !value ||
    (/^\d+(,\d+)?$/.test(value) &&
      (fraction?.length ?? 0) <= precision &&
      (minimum === undefined || amount >= minimum) &&
      (maximum === undefined || amount <= maximum) &&
      Number.isSafeInteger(Math.round(amount * 10 ** precision)));
  function fits(text: string) {
    return (
      (maxLength === undefined || text.length <= maxLength) &&
      (maxWholeDigits === undefined || text.split(",")[0].length <= maxWholeDigits)
    );
  }
  function key(k: string) {
    if (k === "delete") {
      setDraft(value.slice(0, -1));
      return;
    }
    const current = draft ?? "";
    if (k === "," && current.includes(",")) return;
    if (current.includes(",") && (fraction?.length ?? 0) >= precision) return;
    const next = k === "," ? (current || "0") + "," : (current === "0" ? "" : current) + k;
    if (fits(next)) setDraft(next);
  }
  function increment(step: number) {
    const scale = 10 ** precision;
    const total = Math.round(amount * scale) + Math.round(step * scale);
    if (!Number.isSafeInteger(total)) return;
    const next = (total / scale).toFixed(precision).replace(".", ",");
    return unit === "€"
      ? next
      : next.includes(",")
        ? next.replace(/0+$/, "").replace(/,$/, "")
        : next;
  }
  const suffix = unit ? " " + unit : "";
  return (
    <SelectionSheet
      visible
      luna
      useModalBottomInset
      title={title}
      closeInHeader="centered"
      onClose={() => onClose(accepted.current)}
    >
      {(dismiss) => (
        <View style={styles.body} testID="luna-number-sheet">
          <Text
            testID="luna-number-value"
            accessibilityLiveRegion="polite"
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={[styles.amount, { color: value ? p.text : p.textMuted }]}
          >
            {value ? value + suffix : "–"}
          </Text>
          {period ? (
            <Text style={[TYPOGRAPHY.caption, styles.caption, { color: p.textMuted }]}>
              {period}
            </Text>
          ) : null}
          {!valid && !value.endsWith(",") ? (
            <Text
              accessibilityRole="alert"
              style={[TYPOGRAPHY.caption, styles.caption, { color: p.danger }]}
            >
              {minimum !== undefined && maximum !== undefined
                ? "Gib einen Wert von " + minimum + " bis " + maximum + " ein."
                : "Bitte prüfe deine Eingabe."}
            </Text>
          ) : null}
          <View style={styles.quick}>
            {steps.map((step) => {
              const next = increment(step);
              const locked =
                !next ||
                !fits(next) ||
                !valid ||
                (maximum !== undefined && amount + step > maximum);
              return (
                <Pressable
                  key={step}
                  disabled={locked}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: locked }}
                  onPress={() => {
                    if (next) setDraft(next);
                  }}
                  style={({ pressed }) => [
                    styles.step,
                    {
                      backgroundColor: p.dark ? p.surfaceRaised : p.surface,
                      opacity: locked ? 0.35 : pressed ? 0.65 : 1,
                    },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.label, { color: p.text, textAlign: "center" }]}>
                    {"+ " + String(step).replace(".", ",") + suffix}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[styles.grid, { backgroundColor: p.dark ? p.surfaceRaised : p.surface }]}>
            {digits.map((k) =>
              k === "," && !precision ? (
                <View key={k} style={styles.key} />
              ) : (
                <Pressable
                  key={k}
                  testID={"luna-key-" + k}
                  accessibilityRole="button"
                  accessibilityLabel={k === "delete" ? "Löschen" : k === "," ? "Komma" : k}
                  accessibilityHint={
                    k === "delete" ? "Gedrückt halten, um alles zu löschen." : undefined
                  }
                  onPress={() => key(k)}
                  onLongPress={k === "delete" ? () => setDraft("") : undefined}
                  style={({ pressed }) => [
                    styles.key,
                    { backgroundColor: pressed ? p.surfaceMuted : "transparent" },
                  ]}
                >
                  {k === "delete" ? (
                    <Delete color={p.text} size={23} strokeWidth={1.8} accessible={false} />
                  ) : (
                    <Text
                      maxFontSizeMultiplier={TEXT_MAX_SCALE}
                      style={[styles.digit, { color: p.text }]}
                    >
                      {k}
                    </Text>
                  )}
                </Pressable>
              ),
            )}
          </View>
          <AmountApplyButton
            disabled={!valid}
            onPress={() => {
              if (draft !== null) accepted.current = draft || emptyValue;
              dismiss();
            }}
          />
        </View>
      )}
    </SelectionSheet>
  );
}

export function AmountApplyButton({
  disabled,
  onPress,
}: {
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.apply,
        { backgroundColor: p.text, opacity: disabled ? 0.4 : pressed ? 0.78 : 1 },
      ]}
    >
      <Text style={[TYPOGRAPHY.button, { color: p.background }]}>Übernehmen</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  body: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm },
  amount: { ...TYPOGRAPHY.hero, textAlign: "center", fontVariant: ["tabular-nums"] },
  caption: { textAlign: "center", marginTop: SPACING.xxs },
  quick: {
    flexWrap: "wrap",
    flexDirection: "row",
    justifyContent: "center",
    gap: SPACING.sm,
    marginVertical: SPACING.md,
  },
  step: {
    flexShrink: 1,
    minHeight: MINIMUM_TOUCH_TARGET,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.lg,
    justifyContent: "center",
    alignItems: "center",
  },
  grid: {
    ...CONTROL_CORNERS,
    borderRadius: RADII.card,
    flexDirection: "row",
    flexWrap: "wrap",
    padding: SPACING.xxs,
  },
  key: {
    ...CONTROL_CORNERS,
    width: "33.33%",
    minHeight: MINIMUM_TOUCH_TARGET + 2,
    alignItems: "center",
    justifyContent: "center",
  },
  digit: { ...TYPOGRAPHY.screenTitle, fontWeight: "500", fontVariant: ["tabular-nums"] },
  apply: {
    minHeight: MINIMUM_TOUCH_TARGET + 2,
    paddingVertical: SPACING.sm,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: RADII.pill,
    marginTop: SPACING.md,
  },
});
