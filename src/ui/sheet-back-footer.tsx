import { Text } from "@/ui/text";
import Ionicons from "@/ui/icon";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";

import { usePalette } from "@/theme/palette";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { CORNER_CURVE, RADII, SPACING } from "@/theme/tokens";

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
  const contentColor = primary ? palette.onPrimaryAction : palette.text;
  const blocked = disabled || busy;
  const contentOpacity = blocked && !primary ? 0.45 : 1;
  const [reduceTransparency, setReduceTransparency] = useState(false);
  useEffect(() => {
    let active = true;
    const update = (enabled: boolean) => {
      if (active) setReduceTransparency(enabled);
    };
    const subscription = AccessibilityInfo.addEventListener("reduceTransparencyChanged", update);
    void AccessibilityInfo.isReduceTransparencyEnabled()
      .then(update)
      .catch(() => update(true));
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  const nativeGlass =
    !primary &&
    Platform.OS === "ios" &&
    isGlassEffectAPIAvailable() &&
    isLiquidGlassAvailable() &&
    !reduceTransparency;
  const Surface = nativeGlass ? GlassView : View;
  return (
    <Surface
      onLayout={onLayout}
      testID="back-footer-surface"
      {...(nativeGlass
        ? {
            colorScheme: palette.dark ? ("dark" as const) : ("light" as const),
            isInteractive: !blocked,
          }
        : {})}
      style={{
        borderCurve: CORNER_CURVE,
        borderRadius: RADII.pill,
        borderWidth: primary || nativeGlass ? 0 : StyleSheet.hairlineWidth,
        borderColor: palette.separator,
        backgroundColor: primary
          ? palette.primaryAction
          : nativeGlass
            ? "transparent"
            : reduceTransparency
              ? palette.surface
              : `${palette.surface}ed`,
        opacity: primary && blocked ? 0.5 : 1,
      }}
    >
      <Pressable
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityRole="button"
        accessibilityState={{ disabled: blocked, busy }}
        disabled={blocked}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: 48,
          justifyContent: "center",
          paddingHorizontal: SPACING.xl * 2,
          paddingVertical: SPACING.sm,
          borderCurve: CORNER_CURVE,
          borderRadius: RADII.pill,
          backgroundColor: pressed ? `${contentColor}0a` : "transparent",
        })}
      >
        <View
          pointerEvents="none"
          style={{ position: "absolute", left: SPACING.lg, opacity: contentOpacity }}
        >
          {busy ? (
            <ActivityIndicator color={contentColor} size="small" />
          ) : (
            <Ionicons accessibilityElementsHidden name={icon} size={20} color={contentColor} />
          )}
        </View>
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{
            color: contentColor,
            ...TYPOGRAPHY.body,
            textAlign: "center",
            opacity: contentOpacity,
          }}
        >
          {label}
        </Text>
      </Pressable>
    </Surface>
  );
}
