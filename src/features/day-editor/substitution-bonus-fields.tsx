import { View } from "react-native";
import { ENTRY_EDIT_FIELD_STYLES, EntryEditGroup, EntryEditValueRow } from "./entry-edit-fields";
import { openEntryTextEditor } from "./entry-text-editor-session";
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
          onPress={
            busy ? undefined : () => openEntryTextEditor("substitution-bonus", value, onChange)
          }
        />
      )}
    </EntryEditGroup>
  );
}
