import { StyleSheet } from "react-native";
import { LiquidTrack } from "@/ui/liquid-track";
import Ionicons from "@/ui/icon";
import type { AppearanceMode } from "@/domain/appearance";
import { usePalette } from "@/theme/palette";
import { CORNER_CURVE, RADII, SELECTION_METRICS, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { Text } from "@/ui/text";
import { selectionFeedback } from "@/ui/haptics";
import { GlassSurface } from "@/ui/glass-surface";

const MODES = [
  { id: "light", label: "Hell", icon: "sunny-outline", selectedIcon: "sunny" },
  { id: "dark", label: "Dunkel", icon: "moon-outline", selectedIcon: "moon" },
  { id: "system", label: "System", icon: "phone-portrait-outline", selectedIcon: "phone-portrait" },
] as const;

const INSET = SELECTION_METRICS.trackInset;
function ModeLabel({ mode, active }: { mode: (typeof MODES)[number]; active: boolean }) {
  const palette = usePalette();
  const color = active ? palette.onPrimary : palette.textSecondary;
  return (
    <>
      <Ionicons
        name={active ? mode.selectedIcon : mode.icon}
        size={SELECTION_METRICS.iconSize}
        color={color}
        accessible={false}
      />
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={[active ? TYPOGRAPHY.bodyStrong : TYPOGRAPHY.body, styles.label, { color }]}
      >
        {mode.label}
      </Text>
    </>
  );
}

export function AppearanceModeControl({
  value,
  onChange,
  disabled = false,
}: {
  readonly value: AppearanceMode;
  readonly onChange: (mode: AppearanceMode) => void;
  readonly disabled?: boolean;
}) {
  const palette = usePalette();
  const index = MODES.findIndex((mode) => mode.id === value);
  return (
    <LiquidTrack
      track={{
        testID: "appearance-mode-track",
        accessibilityRole: "radiogroup",
        accessibilityLabel: "Erscheinungsbild",
        style: {
          paddingVertical: INSET,
          borderRadius: RADII.pill,
          borderCurve: CORNER_CURVE,
          opacity: disabled ? SELECTION_METRICS.disabledOpacity : 1,
        },
      }}
      panID="appearance-mode-pan"
      pillID="appearance-mode-active-surface"
      color={palette.primary}
      insetX={INSET}
      insetY={INSET}
      disabled={disabled}
      background={
        <GlassSurface
          style={StyleSheet.absoluteFill}
          fill={palette.selectionTrack}
          pointerEvents="none"
        />
      }
      index={index}
      choices={MODES.map((mode, i) => ({
        id: mode.id,
        accessibilityRole: "radio",
        accessibilityLabel: mode.label,
        accessibilityHint: mode.id === "system" ? "Folgt der Darstellung deines Geräts" : undefined,
        accessibilityState: { checked: i === index, disabled },
      }))}
      optionStyle={styles.option}
      label={(i, active) => <ModeLabel mode={MODES[i]} active={active} />}
      onSelect={(i) => {
        if (disabled || i === index) return;
        selectionFeedback();
        onChange(MODES[i].id);
      }}
    />
  );
}
const styles = StyleSheet.create({
  option: {
    flex: 1,
    minWidth: 0,
    minHeight: SELECTION_METRICS.optionHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.pill,
  },
  label: { flexShrink: 1, textAlign: "center" },
});
