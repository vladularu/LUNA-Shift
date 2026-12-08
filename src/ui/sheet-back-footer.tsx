import { usePalette } from "@/theme/palette";
import { ACTION_METRICS } from "@/theme/tokens";
import { GlassActionButton } from "@/ui/glass-action-button";
import Ionicons from "@/ui/icon";
import type { ViewProps } from "react-native";

export function SheetBackFooter({
  accessibilityLabel,
  busy = false,
  disabled = false,
  icon = "chevron-back",
  label = "Zurück",
  onLayout,
  onPress,
  tone = "neutral",
}: {
  readonly accessibilityLabel?: string;
  readonly busy?: boolean;
  readonly disabled?: boolean;
  readonly icon?: "chevron-back" | "chevron-up" | "close" | "checkmark";
  readonly label?: string;
  readonly onLayout?: ViewProps["onLayout"];
  readonly onPress: () => void;
  readonly tone?: "neutral" | "primary";
}) {
  const palette = usePalette();
  const primary = tone === "primary";
  const color = primary ? palette.onPrimaryAction : palette.text;
  return (
    <GlassActionButton
      label={accessibilityLabel ?? label}
      busy={busy}
      disabled={disabled}
      backgroundColor={primary ? palette.primaryAction : undefined}
      foregroundColor={color}
      onLayout={onLayout}
      onPress={onPress}
      surfaceTestID="back-footer-surface"
      icon={
        <Ionicons
          accessibilityElementsHidden
          name={icon}
          size={ACTION_METRICS.iconSize}
          color={color}
        />
      }
    >
      {label}
    </GlassActionButton>
  );
}
