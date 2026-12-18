import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  clamp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Ionicons from "@/ui/icon";
import type { AppearanceMode } from "@/domain/appearance";
import { usePalette } from "@/theme/palette";
import { MOTION } from "@/theme/motion";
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
const LAST = MODES.length - 1;
const GLIDE = {
  duration: MOTION.duration.deliberate,
  dampingRatio: 0.78,
  reduceMotion: MOTION.reduceMotion,
};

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
  const [width, setWidth] = useState(0);
  const index = MODES.findIndex((mode) => mode.id === value);
  const position = useSharedValue(index);
  const grabOffset = useSharedValue(0);
  const segmentWidth = Math.max(0, width - INSET * 2) / MODES.length;

  const select = useCallback(
    (next: number) => {
      const mode = MODES[next];
      if (disabled || !mode || mode.id === value) return;
      selectionFeedback();
      onChange(mode.id);
    },
    [disabled, onChange, value],
  );

  useEffect(() => {
    position.set(withSpring(index, GLIDE));
  }, [index, position]);

  const pan = useMemo(() => {
    function cursor(x: number) {
      "worklet";
      return (x - INSET) / segmentWidth - 0.5;
    }
    function follow(x: number) {
      "worklet";
      return clamp(cursor(x) - grabOffset.get(), 0, LAST);
    }
    return Gesture.Pan()
      .withTestId("appearance-mode-pan")
      .enabled(!disabled && segmentWidth > 0)
      .maxPointers(1)
      .activeOffsetX([-6, 6])
      .failOffsetY([-8, 8])
      .shouldCancelWhenOutside(false)
      .onStart((event) => {
        // Keep the grab point when picking up the pill, including mid-glide.
        const offset = cursor(event.x - event.translationX) - position.get();
        grabOffset.set(Math.abs(offset) <= 0.5 ? offset : 0);
        position.set(follow(event.x));
      })
      .onUpdate((event) => {
        position.set(follow(event.x));
      })
      .onEnd((event, success) => {
        const next = success ? Math.round(follow(event.x)) : index;
        position.set(withSpring(next, GLIDE));
        if (next !== index) scheduleOnRN(select, next);
      });
  }, [disabled, grabOffset, index, position, segmentWidth, select]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: clamp(position.get(), 0, LAST) * segmentWidth }],
  }));
  // Counter-translate the labels so only the clipped foreground moves across them.
  const foregroundStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -clamp(position.get(), 0, LAST) * segmentWidth }],
  }));

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View
        testID="appearance-mode-track"
        accessibilityRole="radiogroup"
        accessibilityLabel="Erscheinungsbild"
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        style={[styles.track, disabled && { opacity: SELECTION_METRICS.disabledOpacity }]}
      >
        <GlassSurface
          style={StyleSheet.absoluteFill}
          fill={palette.selectionTrack}
          pointerEvents="none"
        />
        {MODES.map((mode, i) => {
          const selected = mode.id === value;
          const initial = selected && segmentWidth === 0;
          return (
            <Pressable
              key={mode.id}
              accessibilityRole="radio"
              accessibilityLabel={mode.label}
              accessibilityHint={
                mode.id === "system" ? "Folgt der Darstellung deines Geräts" : undefined
              }
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => select(i)}
              style={({ pressed }) => [
                styles.option,
                initial && { backgroundColor: palette.primary },
                pressed && { opacity: SELECTION_METRICS.pressedOpacity },
              ]}
            >
              <ModeLabel mode={mode} active={initial} />
            </Pressable>
          );
        })}
        {segmentWidth > 0 ? (
          <Animated.View
            testID="appearance-mode-active-surface"
            accessible={false}
            pointerEvents="none"
            style={[
              styles.pill,
              { width: segmentWidth, backgroundColor: palette.primary },
              indicatorStyle,
            ]}
          >
            <Animated.View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.foreground, { width: segmentWidth * MODES.length }, foregroundStyle]}
            >
              {MODES.map((mode) => (
                <View key={mode.id} style={styles.option}>
                  <ModeLabel mode={mode} active />
                </View>
              ))}
            </Animated.View>
          </Animated.View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: INSET,
    borderRadius: RADII.pill,
    borderCurve: CORNER_CURVE,
  },
  pill: {
    position: "absolute",
    left: INSET,
    top: INSET,
    bottom: INSET,
    overflow: "hidden",
    borderRadius: RADII.pill,
    borderCurve: CORNER_CURVE,
  },
  foreground: { flexDirection: "row", height: "100%" },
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
