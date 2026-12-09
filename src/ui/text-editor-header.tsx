import { StyleSheet, View } from "react-native";

import { usePalette } from "@/theme/palette";
import { ACTION_METRICS, SCREEN_LAYOUT, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { GlassIconButton } from "@/ui/glass-icon-button";
import { Text } from "@/ui/text";

export function TextEditorHeader({
  canConfirm,
  onCancel,
  onConfirm,
  testID,
  title,
}: {
  readonly canConfirm: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly testID?: string;
  readonly title: string;
}) {
  const palette = usePalette();

  return (
    <View style={styles.header} testID={testID}>
      <GlassIconButton label="Abbrechen" iconName="close" onPress={onCancel} />
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={[styles.title, { color: palette.text }]}
      >
        {title}
      </Text>
      <GlassIconButton
        label={`${title} übernehmen`}
        iconName="checkmark"
        disabled={!canConfirm}
        onPress={onConfirm}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: ACTION_METRICS.size + 2 * SPACING.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
  },
  title: { flex: 1, textAlign: "center", ...TYPOGRAPHY.sectionTitle },
});
