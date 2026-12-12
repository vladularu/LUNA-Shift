import { Pressable } from "react-native";
import { usePalette } from "@/theme/palette";
import { MINIMUM_TOUCH_TARGET, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { selectionFeedback } from "@/ui/haptics";
import Ionicons from "@/ui/icon";
import { Text } from "@/ui/text";
import { WarningSymbol } from "@/ui/warning-symbol";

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
        minHeight: MINIMUM_TOUCH_TARGET,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACING.xs,
        paddingVertical: SPACING.xxs,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <WarningSymbol />
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={{
          ...TYPOGRAPHY.footnote,
          color: palette.textMuted,
          flex: 1,
          flexShrink: 1,
          minWidth: 0,
        }}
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
