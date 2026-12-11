import { useState } from "react";
import { View } from "react-native";

import type { EntryAlarm } from "@/domain/types";
import { SPACING } from "@/theme/tokens";
import { SurfaceCard } from "@/ui/design-system";
import { PrimaryButton, TimePickerField } from "@/ui/form-controls";
import { SelectionRow } from "@/ui/selection-option";
import { SelectionSheet } from "@/ui/selection-sheet";

type AlarmSelection = EntryAlarm | "START" | null;

export function AlarmSheet({
  onChange,
  onClose,
  startTime,
  value,
}: {
  readonly onChange: (value: AlarmSelection) => void;
  readonly onClose: () => void;
  readonly startTime: string;
  readonly value: AlarmSelection;
}) {
  const [draft, setDraft] = useState(value);
  const time = draft === null || draft === "START" ? startTime : draft.time;

  return (
    <SelectionSheet
      luna
      visible
      title="Wecker"
      cancelLabel="Schließen"
      onClose={onClose}
      footer={
        draft === null ? undefined : (
          <PrimaryButton
            disabled={!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)}
            onPress={() => {
              onChange(draft);
              onClose();
            }}
          >
            Fertig
          </PrimaryButton>
        )
      }
    >
      {(dismiss) => (
        <View style={{ padding: SPACING.lg, gap: SPACING.md }} testID="entry-alarm-sheet">
          <SurfaceCard>
            <View accessibilityRole="radiogroup">
              <SelectionRow
                label="Aus"
                onPress={() => {
                  onChange(null);
                  dismiss();
                }}
                selected={draft === null}
                separator
              />
              <SelectionRow
                label="Uhrzeit"
                onPress={() => setDraft({ time })}
                selected={draft !== null}
              />
            </View>
          </SurfaceCard>
          {draft !== null ? (
            <SurfaceCard style={{ padding: SPACING.md }}>
              <TimePickerField
                accessibilityLabel="Weckzeit wählen"
                iosDisplay="spinner"
                label="Weckzeit"
                layout="stacked"
                onChange={(next) => setDraft({ time: next })}
                value={time}
              />
            </SurfaceCard>
          ) : null}
        </View>
      )}
    </SelectionSheet>
  );
}
