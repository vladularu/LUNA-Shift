import { NumberInput } from "@/ui/number-input";
import { SelectionControl } from "@/ui/selection-control";
import type { ShiftEditOverlayProps } from "./shift-edit-overlay.types";
import { Text, TextInput } from "@/ui/text";
import type { Ref } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { usePalette } from "@/theme/palette";
import { CORNER_CURVE, RADII, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";

export function ShiftOvertimeFields({
  confirmed,
  inputRef,
  onConfirmedChange,
  onMinutesChange,
  overtimeMinutes,
  compact = false,
}: {
  readonly confirmed: boolean;
  readonly inputRef: Ref<TextInput>;
  readonly onConfirmedChange: (value: boolean) => void;
  readonly onMinutesChange: (value: string) => void;
  readonly overtimeMinutes: string;
  readonly compact?: boolean;
}) {
  const palette = usePalette();
  return (
    <>
      <View
        style={[styles.row, compact && styles.compact, { borderBottomColor: palette.separator }]}
      >
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={[
            styles.label,
            compact && TYPOGRAPHY.small,
            { color: compact ? palette.textMuted : palette.text },
          ]}
        >
          Überstunden (Min.)
        </Text>
        <NumberInput
          numberEditor={{ title: "Überstunden", unit: "Min.", steps: [5, 15, 30] }}
          ref={inputRef}
          accessibilityLabel="Überstunden in Minuten"
          keyboardType="number-pad"
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          onChangeText={onMinutesChange}
          selectTextOnFocus
          style={[
            styles.input,
            compact && styles.compactInput,
            {
              color: palette.text,
              backgroundColor: compact ? "transparent" : palette.surfaceMuted,
            },
          ]}
          value={overtimeMinutes}
        />
      </View>
      {!compact && Number(overtimeMinutes) > 0 ? (
        <ShiftOvertimeConfirmation confirmed={confirmed} onConfirmedChange={onConfirmedChange} />
      ) : null}
    </>
  );
}

export function ShiftOvertimeConfirmation({
  rosteredOvertime,
  confirmed,
  onConfirmedChange,
}: {
  readonly rosteredOvertime?: ShiftEditOverlayProps["rosteredOvertime"];
  readonly confirmed: boolean;
  readonly onConfirmedChange: (value: boolean) => void;
}) {
  const palette = usePalette();
  const status = confirmed ? "Ja" : "Nein";
  return (
    <>
      <Pressable
        accessibilityLabel={`Überstunden tariflich bestätigt: ${status}`}
        accessibilityRole="button"
        onPress={() => onConfirmedChange(!confirmed)}
        style={({ pressed }) => [
          styles.row,
          {
            borderBottomColor: palette.separator,
            backgroundColor: pressed ? palette.surfaceMuted : "transparent",
          },
        ]}
      >
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={[styles.label, { color: palette.text }]}
        >
          Tariflich bestätigt
        </Text>
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={[styles.value, { color: palette.text }]}
        >
          {status}
        </Text>
      </Pressable>
      {confirmed && rosteredOvertime && (
        <View style={styles.plan}>
          <Text style={[styles.label, { color: palette.text }]}>Im Dienstplan vorgesehen?</Text>
          <SelectionControl
            accessibilityLabel="Überstunden im Dienstplan vorgesehen"
            items={[
              {
                value: "YES",
                label: "Ja",
                accessibilityLabel: "Überstunden im Dienstplan vorgesehen",
              },
              { value: "NO", label: "Nein", accessibilityLabel: "Überstunden ungeplant" },
              { value: "UNKNOWN", label: "Unklar", accessibilityLabel: "Weiß ich nicht" },
            ]}
            value={
              rosteredOvertime[0] === undefined ? "UNKNOWN" : rosteredOvertime[0] ? "YES" : "NO"
            }
            onChange={(choice) =>
              rosteredOvertime[1](choice === "UNKNOWN" ? undefined : choice === "YES")
            }
          />
          <Text style={[TYPOGRAPHY.small, { color: palette.textSecondary }]}>
            {rosteredOvertime[0] === undefined
              ? "Bei „Unklar“ bleibt der U/K-Aufschlag für betroffene Urlaubs- und Krankheitstage offen."
              : rosteredOvertime[0]
                ? "Die Vergütung dieser Überstunden zählt beim U/K-Aufschlag mit."
                : "Die Überstunden bleiben vergütet. Sie zählen beim U/K-Aufschlag nicht mit."}
          </Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  plan: { gap: SPACING.sm, paddingBottom: SPACING.md },
  row: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    borderBottomWidth: 0,
  },
  label: { flexShrink: 0, ...TYPOGRAPHY.bodyStrong },
  compact: { flexDirection: "column", alignItems: "flex-start", borderBottomWidth: 0, gap: 0 },
  compactInput: {
    minWidth: 44,
    minHeight: 44,
    textAlign: "left",
    padding: 0,
    ...TYPOGRAPHY.body,
  },
  value: {
    flex: 1,
    textAlign: "right",
    ...TYPOGRAPHY.bodyStrong,
  },
  input: {
    borderCurve: CORNER_CURVE,
    minWidth: 92,
    borderRadius: RADII.control,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
    ...TYPOGRAPHY.bodyStrong,
  },
});
