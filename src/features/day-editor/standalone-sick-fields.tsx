import { View } from "react-native";
import { EMPTY_ABSENCE_PAY, type AbsencePayFacts } from "@/domain/absence-pay";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { Switch } from "@/ui/switch";
import { Text } from "@/ui/text";
import { EntryEditGroup, EntryEditValueRow, ENTRY_EDIT_FIELD_STYLES } from "./entry-edit-fields";

export function StandaloneSickFields({
  busy,
  minutes,
  value,
  onChange,
}: {
  busy: boolean;
  minutes: number | null;
  value: AbsencePayFacts | null;
  onChange: (value: AbsencePayFacts) => void;
}) {
  const palette = usePalette();
  const day = value?.day ?? "AUTO";
  if (day === "UNPAID" || day === "EXCUSED_UNPAID") return null;
  const planned = day === "AUTO" ? (minutes ?? 0) > 0 : day === "PAID";
  return (
    <EntryEditGroup>
      <View style={ENTRY_EDIT_FIELD_STYLES.row}>
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={[ENTRY_EDIT_FIELD_STYLES.label, { color: palette.text }]}
        >
          Dienst war geplant
        </Text>
        <Switch
          accessibilityLabel="Dienst war geplant"
          value={planned}
          disabled={busy}
          onValueChange={(next) =>
            onChange({ ...(value ?? EMPTY_ABSENCE_PAY), day: next ? "PAID" : "FREE" })
          }
        />
      </View>
      <EntryEditValueRow
        label="Zeitgutschrift"
        value={minutes === null ? "–" : Math.floor(minutes / 60) + " h " + (minutes % 60) + " min"}
        separator={false}
      />
      <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted, padding: SPACING.md }}>
        {planned
          ? "LUNA rechnet mit deiner durchschnittlichen Tagesarbeitszeit. Deaktiviere diese Einstellung, wenn du dienstfrei hattest."
          : "Dienstfrei. Die Krankheit bleibt im Kalender. Zeitgutschrift und U/K-Aufschlag entfallen."}
      </Text>
    </EntryEditGroup>
  );
}
