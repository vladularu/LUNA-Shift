import type { ReactNode, Ref } from "react";
import { ActivityIndicator, Pressable, type View, type ViewProps } from "react-native";

import { usePalette } from "@/theme/palette";
import { ACTION_METRICS, CORNER_CURVE, MINIMUM_TOUCH_TARGET, RADII, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { GlassSurface } from "./glass-surface";
import { Text } from "./text";

export function GlassActionButton({
  label,
  children,
  icon,
  iconOnly = false,
  compactLabel = false,
  disabled = false,
  busy = false,
  selected,
  backgroundColor,
  foregroundColor,
  minHeight = ACTION_METRICS.size,
  onPress,
  onLayout,
  testID,
  surfaceTestID,
  style,
  pressableRef,
  colorScheme,
  accessibilityHint,
}: {
  readonly label?: string;
  readonly children?: ReactNode;
  readonly icon?: ReactNode;
  readonly iconOnly?: boolean;
  readonly compactLabel?: boolean;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly selected?: boolean;
  readonly backgroundColor?: string;
  readonly foregroundColor?: string;
  readonly minHeight?: number;
  readonly onPress: () => void;
  readonly onLayout?: ViewProps["onLayout"];
  readonly testID?: string;
  readonly surfaceTestID?: string;
  readonly style?: ViewProps["style"];
  readonly pressableRef?: Ref<View>;
  readonly colorScheme?: "dark" | "light";
  readonly accessibilityHint?: string;
}) {
  const palette = usePalette(colorScheme);
  const blocked = disabled || busy;
  const color = foregroundColor ?? palette.text;
  const labelPadding = compactLabel ? SPACING.sm : ACTION_METRICS.paddingHorizontal;

  return (
    <GlassSurface
      fill={backgroundColor}
      colorScheme={colorScheme}
      tint={backgroundColor}
      interactive={!blocked}
      onLayout={onLayout}
      testID={surfaceTestID}
      style={[style, iconOnly && { width: ACTION_METRICS.size, height: ACTION_METRICS.size }]}
    >
      <Pressable
        ref={pressableRef}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{
          disabled: blocked,
          busy,
          ...(selected === undefined ? {} : { selected }),
        }}
        disabled={blocked}
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => ({
          minWidth: MINIMUM_TOUCH_TARGET,
          minHeight: iconOnly ? ACTION_METRICS.size : Math.max(ACTION_METRICS.size, minHeight),
          ...(iconOnly ? { width: ACTION_METRICS.size, height: ACTION_METRICS.size } : {}),
          paddingHorizontal: iconOnly ? 0 : labelPadding,
          paddingVertical: iconOnly ? 0 : SPACING.sm,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: ACTION_METRICS.gap,
          borderRadius: RADII.pill,
          borderCurve: CORNER_CURVE,
          backgroundColor: pressed ? `${palette.text}0a` : "transparent",
          opacity: blocked ? ACTION_METRICS.disabledOpacity : 1,
        })}
      >
        {busy ? <ActivityIndicator size="small" color={color} accessibilityElementsHidden /> : icon}
        {!iconOnly && (children != null || label != null) ? (
          <Text
            adjustsFontSizeToFit={compactLabel}
            dynamicTypeRamp="headline"
            minimumFontScale={compactLabel ? 0.75 : undefined}
            numberOfLines={compactLabel ? 1 : undefined}
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{ ...TYPOGRAPHY.button, color, flexShrink: 1, textAlign: "center" }}
          >
            {children ?? label}
          </Text>
        ) : null}
      </Pressable>
    </GlassSurface>
  );
}
