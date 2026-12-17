import { View } from "react-native";
import { ENTRY_EDIT_FIELD_STYLES, EntryEditGroup, EntryEditValueRow } from "./entry-edit-fields";
import { useState } from "react";
import { NumberSheet } from "@/ui/number-sheet";
import { formatEuro } from "@/features/analysis/salary-summary-state";
import { usePalette } from "@/theme/palette";
import { TEXT_MAX_SCALE } from "@/theme/typography";
import { Switch } from "@/ui/switch";
import { Text } from "@/ui/text";

export function SubstitutionBonusFields({
  busy,
  value,
  onChange,
}: {
  readonly busy: boolean;
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
}) {
  const palette = usePalette();
  const [editing, setEditing] = useState(false);
  return (
    <EntryEditGroup testID="shift-edit-substitution-bonus">
      <View style={ENTRY_EDIT_FIELD_STYLES.row}>
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={[ENTRY_EDIT_FIELD_STYLES.label, { color: palette.text }]}
        >
          Eingesprungen
        </Text>
        <Switch
          accessibilityLabel="Eingesprungen"
          disabled={busy}
          value={value !== null}
          onValueChange={(enabled) => onChange(enabled ? "" : null)}
        />
      </View>
      {value !== null && (
        <EntryEditValueRow
          label="Einspringzulage brutto"
          value={value.trim() ? formatEuro(Number(value.replace(",", "."))) : "Betrag hinzufügen"}
          onPress={busy ? undefined : () => setEditing(true)}
        />
      )}
      {editing && value !== null ? (
        <NumberSheet
          title="Einspringzulage brutto"
          unit="€"
          precision={2}
          minimum={0}
          maximum={100_000}
          initial={value}
          onClose={(next) => {
            setEditing(false);
            if (next !== undefined && !busy) onChange(next);
          }}
        />
      ) : null}
    </EntryEditGroup>
  );
}
