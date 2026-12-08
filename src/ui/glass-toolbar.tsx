import { GlassView } from "expo-glass-effect";
import type { ComponentProps, PropsWithChildren } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { usePalette } from "@/theme/palette";
import { ACTION_METRICS, CORNER_CURVE, RADII, SHADOWS, SPACING } from "@/theme/tokens";
import { useGlassAppearance } from "./glass-appearance";
import Icon from "./icon";

const AnimatedGlassView = Animated.createAnimatedComponent(GlassView);

export function GlassToolbar({
  children,
  hidden = false,
  style,
  testID,
  materialTestID,
  glassAnimatedProps,
}: PropsWithChildren<{
  readonly hidden?: boolean;
  readonly style?: ComponentProps<typeof Animated.View>["style"];
  readonly testID?: string;
  readonly materialTestID?: string;
  readonly glassAnimatedProps?: ComponentProps<typeof AnimatedGlassView>["animatedProps"];
}>) {
  const palette = usePalette();
  const { nativeGlass } = useGlassAppearance();
  return (
    <Animated.View
      accessibilityElementsHidden={hidden}
      accessibilityRole="toolbar"
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      pointerEvents={hidden ? "none" : "auto"}
      style={[
        styles.group,
        {
          borderColor: nativeGlass ? "transparent" : palette.separator,
          backgroundColor: nativeGlass ? "transparent" : palette.surfaceRaised,
        },
        style,
      ]}
      testID={testID}
    >
      {nativeGlass ? (
        <AnimatedGlassView
          accessible={false}
          glassEffectStyle={glassAnimatedProps ? undefined : "regular"}
          animatedProps={glassAnimatedProps}
          colorScheme={palette.dark ? "dark" : "light"}
          pointerEvents="none"
          style={styles.material}
          testID={materialTestID}
        />
      ) : null}
      {children}
    </Animated.View>
  );
}

export function GlassToolbarButton({
  label,
  name,
  onPress,
  busy = false,
}: {
  readonly label: string;
  readonly name: ComponentProps<typeof Icon>["name"];
  readonly onPress: () => void;
  readonly busy?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        pressed && { backgroundColor: palette.overlaySubtle },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={palette.text} accessibilityElementsHidden />
      ) : (
        <Icon accessible={false} color={palette.text} name={name} size={ACTION_METRICS.iconSize} />
      )}
    </Pressable>
  );
}

export function GlassToolbarSeparator() {
  const palette = usePalette();
  return (
    <View
      accessible={false}
      pointerEvents="none"
      style={[styles.separator, { backgroundColor: palette.border }]}
      testID="glass-toolbar-divider"
    />
  );
}

const styles = StyleSheet.create({
  group: {
    minHeight: ACTION_METRICS.size,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
    paddingHorizontal: SPACING.xxs / 2,
    paddingVertical: SPACING.xxs / 2 - StyleSheet.hairlineWidth,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.pill,
    borderCurve: CORNER_CURVE,
    boxShadow: SHADOWS.overlay,
  },
  action: {
    width: ACTION_METRICS.size,
    height: ACTION_METRICS.size,
    borderRadius: RADII.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  material: {
    ...StyleSheet.absoluteFill,
    borderRadius: RADII.pill,
    borderCurve: CORNER_CURVE,
  },
  separator: {
    width: StyleSheet.hairlineWidth,
    height: 18,
  },
});
