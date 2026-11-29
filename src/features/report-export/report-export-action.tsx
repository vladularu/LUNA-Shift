import Ionicons from "@/ui/icon";
import { GlassActionButton } from "@/ui/glass-action-button";
import { usePalette } from "@/theme/palette";

export function ReportExportAction({
  variant,
  busy,
  disabled,
  onPress,
}: {
  readonly variant: "button" | "icon";
  readonly busy: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  const palette = usePalette();
  const iconOnly = variant === "icon";
  const foregroundColor = iconOnly ? palette.text : palette.onPrimary;
  return (
    <GlassActionButton
      backgroundColor={iconOnly ? palette.surface : palette.primary}
      foregroundColor={foregroundColor}
      label={busy && variant === "button" ? "Bericht wird erstellt …" : "Bericht exportieren"}
      icon={
        <Ionicons
          name="share-outline"
          size={22}
          color={foregroundColor}
          accessibilityElementsHidden
        />
      }
      iconOnly={iconOnly}
      busy={busy}
      disabled={disabled}
      onPress={onPress}
    />
  );
}
