import { AlarmClock, AlarmClockOff, Bell, Repeat2 } from "lucide-react-native";
import { type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { LiquidTrack } from "@/ui/liquid-track";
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
  const index = options[1].value === value ? 1 : 0;
  return (
    <LiquidTrack
      track={{
        accessibilityLabel,
        accessibilityRole: "radiogroup",
        style: [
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
        ],
      }}
      insetX={SPACING.xxs}
      insetY={SPACING.xxs}
      index={index}
      color={p.text}
      optionStyle={[styles.segment, { minHeight: alarm ? 40 : 36 }]}
      choices={options.map(({ value: option, label }, i) => ({
        id: option,
        accessibilityRole: "radio",
        accessibilityLabel: alarm ? label : accessibilityLabel + ": " + label,
        accessibilityState: { selected: i === index, checked: i === index },
        hitSlop: { top: SPACING.xxs, bottom: SPACING.xxs },
      }))}
      onSelect={(i) => onChange(options[i].value)}
      label={(i, active) => {
        const color = active ? p.background : p.textSecondary;
        const Icon = i === 0 ? AlarmClockOff : AlarmClock;
        const label = options[i].label;
        return (
          <>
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
          </>
        );
      }}
    />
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
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
});
