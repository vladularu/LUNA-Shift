import { SelectionRow } from "@/ui/selection-option";
import { Text } from "@/ui/text";
import { CORNER_CURVE, RADII, SPACING } from "@/theme/tokens";
import { INTER_FONTS } from "@/theme/shadcn";
import { useCallback, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import type { RecurrenceFrequency, RecurrenceRule } from "@/domain/types";
import { recurrenceLabel } from "@/features/day-editor/entry-options";
import { SurfaceCard } from "@/ui/design-system";
import { PrimaryButton } from "@/ui/form-controls";
import { SelectionSheet } from "@/ui/selection-sheet";
import { usePalette } from "@/theme/palette";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";

const DEFAULT_RECURRENCE: RecurrenceRule = { frequency: "WEEK", interval: 1 };

const PRESETS = [
  { label: "Nie", value: null },
  { label: "Wöchentlich", value: DEFAULT_RECURRENCE },
  { label: "Alle 2 Wochen", value: { frequency: "WEEK", interval: 2 } },
  { label: "Monatlich", value: { frequency: "MONTH", interval: 1 } },
  { label: "Jährlich", value: { frequency: "YEAR", interval: 1 } },
] as const satisfies readonly {
  readonly label: string;
  readonly value: RecurrenceRule | null;
}[];

const INTERVALS = Array.from({ length: 99 }, (_, index) => ({
  label: String(index + 1),
  value: index + 1,
}));

const FREQUENCIES: readonly {
  readonly label: string;
  readonly value: RecurrenceFrequency;
}[] = [
  { label: "Tage", value: "DAY" },
  { label: "Wochen", value: "WEEK" },
  { label: "Monate", value: "MONTH" },
  { label: "Jahre", value: "YEAR" },
];

const WHEEL_ITEM_HEIGHT = 44;
const WHEEL_PADDING = WHEEL_ITEM_HEIGHT * 2;

function recurrencesEqual(first: RecurrenceRule | null, second: RecurrenceRule | null): boolean {
  if (first === null || second === null) return first === second;
  return first.frequency === second.frequency && first.interval === second.interval;
}

function isPreset(value: RecurrenceRule | null): boolean {
  return PRESETS.some((preset) => recurrencesEqual(preset.value, value));
}

function PresetRow({
  label,
  onPress,
  selected,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly selected: boolean;
}) {
  return <SelectionRow label={label} onPress={onPress} selected={selected} separator />;
}

function WheelColumn<T extends string | number>({
  accessibilityLabel,
  onChange,
  options,
  value,
}: {
  readonly accessibilityLabel: string;
  readonly onChange: (value: T) => void;
  readonly options: readonly { readonly label: string; readonly value: T }[];
  readonly value: T;
}) {
  const palette = usePalette();
  const scrollRef = useRef<ScrollView>(null);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const selectIndex = useCallback(
    (index: number) => {
      const nextIndex = Math.max(0, Math.min(options.length - 1, index));
      const option = options[nextIndex];
      if (option) onChange(option.value);
    },
    [onChange, options],
  );

  const handleMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      selectIndex(Math.round(event.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT));
    },
    [selectIndex],
  );

  return (
    <View accessibilityLabel={accessibilityLabel} style={styles.wheelColumn}>
      <View
        pointerEvents="none"
        style={[styles.wheelSelection, { backgroundColor: palette.surfaceMuted }]}
      />
      <ScrollView
        contentContainerStyle={styles.wheelContent}
        contentOffset={{ x: 0, y: selectedIndex * WHEEL_ITEM_HEIGHT }}
        decelerationRate="fast"
        nestedScrollEnabled
        onMomentumScrollEnd={handleMomentumEnd}
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToAlignment="start"
        snapToInterval={WHEEL_ITEM_HEIGHT}
      >
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={`${option.value}`}
              accessibilityLabel={`${accessibilityLabel}: ${option.label}`}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                selectIndex(index);
                scrollRef.current?.scrollTo?.({
                  animated: true,
                  y: index * WHEEL_ITEM_HEIGHT,
                });
              }}
              style={styles.wheelItem}
            >
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={[
                  styles.wheelItemText,
                  {
                    color: selected ? palette.text : palette.textMuted,
                    fontWeight: selected ? "600" : "400",
                    opacity: selected ? 1 : 0.5,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function AppointmentRecurrenceOverlay({
  onChange,
  onClose,
  value,
}: {
  readonly onChange: (value: RecurrenceRule | null) => void;
  readonly onClose: () => void;
  readonly value: RecurrenceRule | null;
}) {
  const palette = usePalette();
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState<RecurrenceRule>(value ?? DEFAULT_RECURRENCE);

  function saveCustom() {
    onChange(draft);
    onClose();
  }

  return (
    <SelectionSheet
      luna
      visible
      title={custom ? "Eigene Wiederholung" : "Wiederholen"}
      cancelLabel="Schließen"
      onClose={onClose}
      onBack={custom ? () => setCustom(false) : undefined}
      backLabel="Zurück zu Wiederholungen"
      contentKey={custom ? "custom" : "presets"}
      footer={custom ? <PrimaryButton onPress={saveCustom}>Fertig</PrimaryButton> : undefined}
    >
      {(dismiss) => (
        <View
          style={{ padding: SPACING.lg, gap: SPACING.md }}
          testID={custom ? "appointment-recurrence-custom" : "appointment-recurrence-presets"}
        >
          {custom ? (
            <>
              <View style={[styles.wheelCard, { backgroundColor: palette.surface }]}>
                <WheelColumn
                  accessibilityLabel="Intervall"
                  onChange={(interval) => setDraft((current) => ({ ...current, interval }))}
                  options={INTERVALS}
                  value={draft.interval}
                />
                <WheelColumn
                  accessibilityLabel="Einheit"
                  onChange={(frequency) => setDraft((current) => ({ ...current, frequency }))}
                  options={FREQUENCIES}
                  value={draft.frequency}
                />
              </View>
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={[styles.summary, { color: palette.textSecondary }]}
              >
                {recurrenceLabel(draft)}
              </Text>
            </>
          ) : (
            <SurfaceCard>
              <View accessibilityRole="radiogroup">
                {PRESETS.map((preset) => (
                  <PresetRow
                    key={preset.label}
                    label={preset.label}
                    onPress={() => {
                      onChange(preset.value);
                      dismiss();
                    }}
                    selected={recurrencesEqual(value, preset.value)}
                  />
                ))}
                <SelectionRow
                  label="Benutzerdefiniert"
                  selected={value !== null && !isPreset(value)}
                  navigation
                  onPress={() => {
                    setDraft(value ?? DEFAULT_RECURRENCE);
                    setCustom(true);
                  }}
                />
              </View>
            </SurfaceCard>
          )}
        </View>
      )}
    </SelectionSheet>
  );
}

const styles = StyleSheet.create({
  wheelCard: {
    height: 220,
    flexDirection: "row",
    gap: 16,
    borderRadius: RADII.control,
    borderCurve: CORNER_CURVE,
    paddingHorizontal: SPACING.md,
  },
  wheelColumn: { flex: 1, overflow: "hidden" },
  wheelSelection: {
    position: "absolute",
    top: WHEEL_PADDING,
    right: 0,
    left: 0,
    height: WHEEL_ITEM_HEIGHT,
    borderRadius: RADII.control,
    borderCurve: CORNER_CURVE,
  },
  wheelContent: { paddingVertical: WHEEL_PADDING },
  wheelItem: {
    height: WHEEL_ITEM_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.xs,
  },
  wheelItemText: {
    fontFamily: INTER_FONTS.regular,
    fontSize: TYPOGRAPHY.pickerValue.fontSize,
    lineHeight: TYPOGRAPHY.bodyLarge.lineHeight,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
  },
  summary: {
    fontFamily: INTER_FONTS.regular,
    fontSize: TYPOGRAPHY.body.fontSize,
    lineHeight: TYPOGRAPHY.button.lineHeight,
    textAlign: "center",
  },
});
