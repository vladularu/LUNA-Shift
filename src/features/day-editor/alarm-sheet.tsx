import { useState } from "react";
import { View } from "react-native";

import type { EntryAlarm } from "@/domain/types";
import { SPACING } from "@/theme/tokens";
import { ScheduleCard, ScheduleDone, ScheduleSegments } from "./schedule-controls";
import { TimePickerField } from "@/ui/form-controls";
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
      schedule
      visible
      title="Wecker"
      cancelLabel="Schließen"
      onClose={onClose}
      footer={
        draft === null ? undefined : (
          <ScheduleDone
            disabled={!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)}
            onPress={() => {
              onChange(draft);
              onClose();
            }}
          />
        )
      }
    >
      {(dismiss) => (
        <View style={{ padding: SPACING.lg, gap: SPACING.md }} testID="entry-alarm-sheet">
          <ScheduleSegments
            alarm
            accessibilityLabel="Wecker"
            options={[
              { label: "Aus", value: "off" },
              { label: "Uhrzeit", value: "time" },
            ]}
            value={draft === null ? "off" : "time"}
            onChange={(option) => {
              if (option === "off") {
                onChange(null);
                dismiss();
              } else if (draft === null) {
                setDraft({ time });
              }
            }}
          />
          {draft !== null ? (
            <ScheduleCard>
              <TimePickerField
                accessibilityLabel="Weckzeit wählen"
                iosDisplay="spinner"
                label="Weckzeit"
                layout="stacked"
                onChange={(next) => setDraft({ time: next })}
                value={time}
              />
            </ScheduleCard>
          ) : null}
        </View>
      )}
    </SelectionSheet>
  );
}
