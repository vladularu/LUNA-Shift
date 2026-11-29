import { GlassView } from "expo-glass-effect";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { usePalette } from "@/theme/palette";
import { CORNER_CURVE, MINIMUM_TOUCH_TARGET, RADII, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { useGlassAppearance } from "./glass-appearance";
import { Text } from "./text";

export function GlassActionButton({
  label,
  icon,
  iconOnly = false,
  disabled = false,
  busy = false,
  backgroundColor,
  foregroundColor,
  minHeight = 48,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly iconOnly?: boolean;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly backgroundColor?: string;
  readonly foregroundColor?: string;
  readonly minHeight?: number;
  readonly onPress: () => void;
  readonly testID?: string;
}) {
  const palette = usePalette();
  const { nativeGlass } = useGlassAppearance();
  const Surface = nativeGlass ? GlassView : View;
  const blocked = disabled || busy;
  const fill = backgroundColor ?? palette.surface;
  const color = foregroundColor ?? palette.text;

  return (
    <Surface
      {...(nativeGlass && {
        glassEffectStyle: "regular" as const,
        tintColor: fill,
        colorScheme: palette.dark ? ("dark" as const) : ("light" as const),
        isInteractive: !blocked,
      })}
      style={{
        width: iconOnly ? MINIMUM_TOUCH_TARGET : undefined,
        borderRadius: RADII.pill,
        borderCurve: CORNER_CURVE,
        borderWidth: nativeGlass ? 0 : StyleSheet.hairlineWidth,
        borderColor: palette.separator,
        backgroundColor: nativeGlass ? "transparent" : fill,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: blocked, busy }}
        disabled={blocked}
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => ({
          minHeight: iconOnly ? MINIMUM_TOUCH_TARGET : minHeight,
          paddingHorizontal: iconOnly ? 0 : SPACING.lg,
          paddingVertical: SPACING.sm,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: SPACING.sm,
          borderRadius: RADII.pill,
          backgroundColor: pressed ? `${palette.text}0a` : "transparent",
          opacity: blocked ? 0.5 : 1,
        })}
      >
        {busy ? <ActivityIndicator size="small" color={color} /> : icon}
        {!iconOnly && (
          <Text
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{ ...TYPOGRAPHY.button, color, flexShrink: 1, textAlign: "center" }}
          >
            {label}
          </Text>
        )}
      </Pressable>
    </Surface>
  );
}
