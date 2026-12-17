import { SelectionRow } from "@/ui/selection-option";
import { SPACING } from "@/theme/tokens";
import { useState } from "react";
import { View } from "react-native";
import type { RecurrenceFrequency, RecurrenceRule } from "@/domain/types";
import { recurrenceLabel } from "@/features/day-editor/entry-options";
import { SurfaceCard } from "@/ui/design-system";
import { ScheduleDone, ScheduleSummary } from "./schedule-controls";
import { WheelCard, WheelColumn } from "./schedule-wheel";
import { SelectionSheet } from "@/ui/selection-sheet";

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

export function AppointmentRecurrenceOverlay({
  onChange,
  onClose,
  value,
}: {
  readonly onChange: (value: RecurrenceRule | null) => void;
  readonly onClose: () => void;
  readonly value: RecurrenceRule | null;
}) {
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState<RecurrenceRule>(value ?? DEFAULT_RECURRENCE);

  function saveCustom() {
    onChange(draft);
    onClose();
  }

  return (
    <SelectionSheet
      luna
      schedule={custom}
      wheelPicker={custom}
      visible
      title={custom ? "Eigene Wiederholung" : "Wiederholen"}
      cancelLabel="Schließen"
      onClose={onClose}
      onBack={custom ? () => setCustom(false) : undefined}
      backLabel="Zurück zu Wiederholungen"
      contentKey={custom ? "custom" : "presets"}
      footer={custom ? <ScheduleDone onPress={saveCustom} /> : undefined}
    >
      {(dismiss) => (
        <View
          style={{
            paddingHorizontal: SPACING.lg,
            paddingVertical: custom ? SPACING.md : SPACING.lg,
            gap: SPACING.md,
          }}
          testID={custom ? "appointment-recurrence-custom" : "appointment-recurrence-presets"}
        >
          {custom ? (
            <>
              <WheelCard>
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
              </WheelCard>
              <ScheduleSummary repeat>{recurrenceLabel(draft)}</ScheduleSummary>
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
