import { useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import {
  PixelRatio,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type ViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  type SharedValue,
  clamp,
  useDerivedValue,
  useReducedMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { MOTION } from "@/theme/motion";
import { CORNER_CURVE, RADII, SELECTION_METRICS } from "@/theme/tokens";
import { AppearanceTransition, surfaceTransition } from "@/theme/appearance-transition";
import { liquidPillFrame } from "./liquid-pill";

const FLOW = { stiffness: 595, damping: 42, mass: 1, reduceMotion: MOTION.reduceMotion };
const SETTLE = { stiffness: 190, damping: 20, mass: 1, reduceMotion: MOTION.reduceMotion };
const FOLLOW = { stiffness: 420, damping: 32, mass: 0.65, reduceMotion: MOTION.reduceMotion };

type Choice = Pick<
  PressableProps,
  | "accessibilityRole"
  | "accessibilityLabel"
  | "accessibilityHint"
  | "accessibilityState"
  | "hitSlop"
> & { id: string };
type TrackProps = {
  choices: readonly Choice[];
  index: number;
  onSelect: (index: number) => void;
  label: (index: number, active: boolean) => ReactNode;
  optionStyle: StyleProp<ViewStyle>;
  track: ViewProps;
  background?: ReactNode;
  color: string;
  border?: string;
  insetX: number;
  insetY: number;
  gap?: number;
  disabled?: boolean;
  live?: boolean;
  panID?: string;
  pillID?: string;
};

export function LiquidTrack({
  choices,
  index,
  onSelect,
  label,
  optionStyle,
  track,
  background,
  color,
  border,
  insetX,
  insetY,
  gap = 0,
  disabled = false,
  live = false,
  panID,
  pillID,
}: TrackProps) {
  const [width, setWidth] = useState(0);
  const last = choices.length - 1;
  const step = Math.max(0, width - 2 * insetX + gap) / Math.max(1, choices.length);
  const measured = step > gap;
  const reduced = useReducedMotion();

  const position = useSharedValue(Math.max(index, 0));
  const tail = useSharedValue(Math.max(index, 0));
  const grabOffset = useSharedValue(0);
  const target = useSharedValue(index);
  const dragging = useSharedValue(false);
  const notify = onSelect;
  const glide = useCallback(
    (next: number) => {
      "worklet";
      const snap = reduced || target.get() < 0;
      target.set(next);
      position.set(snap ? next : withSpring(next, FLOW));
      tail.set(snap ? next : withSpring(next, SETTLE));
    },
    [position, tail, target, reduced],
  );
  // External changes (including a failed save) must still move the indicator.
  // Don't restart an in-flight spring when React confirms a tap or drag.
  useLayoutEffect(() => {
    scheduleOnUI(() => {
      "worklet";
      if (index < 0) target.set(-1);
      else if (!dragging.get() && target.get() !== index) glide(index);
    });
  }, [index, target, dragging, glide]);

  const pan = useMemo(() => {
    function cursor(x: number) {
      "worklet";
      return (x - insetX + gap / 2) / step - 0.5;
    }
    function follow(x: number) {
      "worklet";
      return clamp(cursor(x) - grabOffset.get(), 0, last);
    }
    function drag(x: number) {
      "worklet";
      const next = follow(x);
      position.set(next);
      tail.set(reduced ? next : withSpring(next, FOLLOW));
      const nearest = Math.round(next);
      if (live && nearest !== target.get()) {
        target.set(nearest);
        scheduleOnRN(notify, nearest);
      }
    }
    const gesture = Gesture.Pan()
      .enabled(!disabled && measured && last > 0 && index >= 0)
      .maxPointers(1)
      .activeOffsetX([-6, 6])
      .failOffsetY([-8, 8])
      .shouldCancelWhenOutside(false)
      .onStart((event) => {
        dragging.set(true);
        const delta = cursor(event.x - event.translationX) - position.get();
        grabOffset.set(Math.abs(delta) <= 0.5 ? delta : 0);
        drag(event.x);
      })
      .onUpdate((event) => drag(event.x))
      .onEnd((event, success) => {
        const previous = target.get();
        const next = success ? Math.round(follow(event.x)) : previous;
        dragging.set(false);
        glide(next);
        if (next !== previous) scheduleOnRN(notify, next);
      });
    return panID ? gesture.withTestId(panID) : gesture;
  }, [
    disabled,
    measured,
    last,
    index,
    dragging,
    glide,
    panID,
    insetX,
    gap,
    step,
    position,
    tail,
    grabOffset,
    reduced,
    notify,
    target,
    live,
  ]);

  const fill = { backgroundColor: color, borderRadius: RADII.pill, borderCurve: CORNER_CURVE };
  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View
        {...track}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={[styles.row, { gap, paddingHorizontal: insetX }, track.style]}
      >
        {background}
        {choices.map(({ id, ...props }, i) => {
          const initial = !measured && i === index;
          return (
            <Pressable
              key={id}
              {...props}
              disabled={disabled}
              onPress={() => {
                if (disabled) return;
                if (i !== index) scheduleOnUI(glide, i);
                notify(i);
              }}
              style={({ pressed }) => [
                optionStyle,
                pressed && { opacity: SELECTION_METRICS.pressedOpacity },
              ]}
            >
              {initial ? (
                <View
                  pointerEvents="none"
                  testID={pillID}
                  style={[
                    StyleSheet.absoluteFill,
                    fill,
                    { top: insetY, bottom: insetY },
                    border ? { borderWidth: 1, borderColor: border } : null,
                  ]}
                />
              ) : null}
              {label(i, initial)}
            </Pressable>
          );
        })}
        {measured && index >= 0 ? (
          <LiquidIndicator
            position={position}
            tail={tail}
            step={step}
            gap={gap}
            insetX={insetX}
            insetY={insetY}
            fill={fill}
            pillID={pillID}
            border={border}
            choices={choices}
            label={label}
            optionStyle={optionStyle}
          />
        ) : null}
      </View>
    </GestureDetector>
  );
}

function LiquidIndicator({
  position,
  tail,
  step,
  gap,
  insetX,
  insetY,
  fill,
  pillID,
  border,
  choices,
  label,
  optionStyle,
}: Pick<
  TrackProps,
  "insetX" | "insetY" | "pillID" | "border" | "choices" | "label" | "optionStyle"
> & {
  position: SharedValue<number>;
  tail: SharedValue<number>;
  step: number;
  gap: number;
  fill: ViewStyle;
}) {
  const fade = useContext(AppearanceTransition);
  const last = choices.length - 1;
  const scale = PixelRatio.get();
  const frame = useDerivedValue(() => {
    const { left, width, inset } = liquidPillFrame(position.get(), tail.get(), Math.max(0, last));
    // Round once so the clip and its inverse agree even at half-pixel edges.
    const offset = Math.round((insetY + inset) * scale) / scale;
    return { left, width, offset };
  });
  const indicatorStyle = useAnimatedStyle(() => {
    const { left, width: span, offset } = frame.get();
    return {
      width: Math.max(0, span * step - gap),
      top: offset,
      bottom: offset,
      transform: [{ translateX: left * step }],
    };
  });
  const foregroundStyle = useAnimatedStyle(() => {
    const { left, offset } = frame.get();
    // Keep the label row as tall as the full track. Only the clip shrinks,
    // even when a 44-point touch target surrounds a 32-point pill.
    return { top: -offset, bottom: -offset, transform: [{ translateX: -left * step }] };
  });
  return (
    <Animated.View
      testID={pillID}
      accessible={false}
      pointerEvents="none"
      style={[styles.pill, { left: insetX }, fill, fade && surfaceTransition, indicatorStyle]}
    >
      {border ? (
        <View style={[StyleSheet.absoluteFill, styles.outline, { borderColor: border }]} />
      ) : null}
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.foreground, { width: step * choices.length - gap, gap }, foregroundStyle]}
      >
        {choices.map(({ id }, i) => (
          <View key={id} style={optionStyle}>
            {label(i, true)}
          </View>
        ))}
      </Animated.View>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  pill: { position: "absolute", overflow: "hidden" },
  foreground: { position: "absolute", left: 0, flexDirection: "row" },
  outline: { borderWidth: 1, borderRadius: RADII.pill, borderCurve: CORNER_CURVE },
});
