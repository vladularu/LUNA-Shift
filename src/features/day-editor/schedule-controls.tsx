import { AlarmClock, AlarmClockOff, Bell, Repeat2 } from "lucide-react-native";
import { useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { MOTION } from "@/theme/motion";
import { usePalette } from "@/theme/palette";
import { MINIMUM_TOUCH_TARGET, RADII, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY as FONT } from "@/theme/typography";
import { SurfaceCard } from "@/ui/design-system";
import { Text } from "@/ui/text";

export function ScheduleDone({
  onPress,
  disabled = false,
}: {
  readonly onPress: () => void;
  readonly disabled?: boolean;
}) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.done,
        { backgroundColor: p.text, opacity: disabled ? 0.4 : pressed ? 0.78 : 1 },
      ]}
    >
      <Text style={[FONT.button, { color: p.background }]}>Fertig</Text>
    </Pressable>
  );
}

export function ScheduleSummary({
  children,
  repeat = false,
}: {
  readonly children: string;
  readonly repeat?: boolean;
}) {
  const p = usePalette();
  const Icon = repeat ? Repeat2 : Bell;
  return (
    <View style={styles.summary}>
      <Icon accessible={false} color={p.textSecondary} size={16} strokeWidth={1.7} />
      <Text
        accessibilityLiveRegion="polite"
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={[
          FONT.bodyTight,
          {
            fontSize: FONT.small.fontSize,
            fontWeight: "600",
            color: p.text,
            flexShrink: 1,
            textAlign: "center",
          },
        ]}
      >
        {children}
      </Text>
    </View>
  );
}

type Segment<T> = { readonly value: T; readonly label: string };
export function ScheduleSegments<T extends string>({
  accessibilityLabel,
  options,
  value,
  onChange,
  alarm = false,
}: {
  readonly accessibilityLabel: string;
  readonly options: readonly [Segment<T>, Segment<T>];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly alarm?: boolean;
}) {
  const p = usePalette();
  const second = options[1].value === value;
  const progress = useSharedValue(second ? 1 : 0);
  useEffect(() => {
    progress.set(
      withTiming(second ? 1 : 0, {
        duration: MOTION.duration.scene,
        easing: MOTION.easing.calm,
        reduceMotion: MOTION.reduceMotion,
      }),
    );
  }, [progress, second]);
  const slide = useAnimatedStyle(() => ({ left: `${progress.get() * 50}%` as const }));
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="radiogroup"
      style={[
        styles.track,
        {
          backgroundColor: alarm
            ? p.dark
              ? p.surfaceRaised
              : p.surface
            : p.dark
              ? p.border
              : p.surfaceMuted,
        },
      ]}
    >
      <View style={styles.segments}>
        <Animated.View
          pointerEvents="none"
          style={[styles.selection, { backgroundColor: p.text }, slide]}
        />
        {options.map(({ value: option, label }, index) => {
          const selected = option === value;
          const color = selected ? p.background : p.textSecondary;
          const Icon = index === 0 ? AlarmClockOff : AlarmClock;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={alarm ? label : `${accessibilityLabel}: ${label}`}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => onChange(option)}
              hitSlop={{ top: SPACING.xxs, bottom: SPACING.xxs }}
              style={({ pressed }) => [
                styles.segment,
                { minHeight: alarm ? 40 : 36, opacity: pressed ? 0.76 : 1 },
              ]}
            >
              {alarm ? <Icon accessible={false} size={17} color={color} strokeWidth={1.8} /> : null}
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={[
                  FONT.button,
                  {
                    fontSize: alarm ? FONT.small.fontSize : FONT.compact.fontSize,
                    color,
                    flexShrink: 1,
                    textAlign: "center",
                  },
                ]}
              >
                {label.charAt(0).toUpperCase() + label.slice(1)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function ScheduleCard({ children }: { readonly children: ReactNode }) {
  const p = usePalette();
  return (
    <SurfaceCard
      style={{
        padding: SPACING.md,
        borderWidth: 0,
        backgroundColor: p.dark ? p.surfaceRaised : p.surface,
        gap: SPACING.md,
      }}
    >
      {children}
    </SurfaceCard>
  );
}

export type WheelColumnProps<T extends string | number> = {
  readonly accessibilityLabel: string;
  readonly onChange: (value: T) => void;
  readonly options: readonly { readonly label: string; readonly value: T }[];
  readonly value: T;
};

const styles = StyleSheet.create({
  done: {
    minHeight: MINIMUM_TOUCH_TARGET + 2,
    borderRadius: RADII.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.lg,
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 32,
    gap: SPACING.sm,
  },
  track: { padding: SPACING.xxs, borderRadius: RADII.pill },
  segments: { flexDirection: "row" },
  selection: { position: "absolute", top: 0, bottom: 0, width: "50%", borderRadius: RADII.pill },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
});
