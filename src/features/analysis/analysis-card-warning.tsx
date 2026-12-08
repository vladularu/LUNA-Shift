import { Pressable, useWindowDimensions } from "react-native";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { selectionFeedback } from "@/ui/haptics";
import Ionicons from "@/ui/icon";
import { Text } from "@/ui/text";

export function AnalysisCardWarning({
  label,
  hint,
  onPress,
  disabled = false,
  testID,
}: {
  readonly label: string;
  readonly hint: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly testID?: string;
}) {
  const palette = usePalette();
  const { fontScale } = useWindowDimensions();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      disabled={disabled}
      hitSlop={8}
      onPress={() => {
        selectionFeedback();
        onPress();
      }}
      style={({ pressed }) => ({
        minHeight: 24,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACING.xs,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Ionicons
        name="alert-circle-outline"
        color={palette.warning}
        size={16}
        accessibilityElementsHidden
      />
      <Text
        numberOfLines={fontScale < 1.3 ? 1 : undefined}
        style={{ ...TYPOGRAPHY.footnote, color: palette.textMuted, flex: 1 }}
      >
        {label}
      </Text>
      <Ionicons
        name="chevron-forward"
        size={14}
        color={palette.textMuted}
        accessibilityElementsHidden
      />
    </Pressable>
  );
}
