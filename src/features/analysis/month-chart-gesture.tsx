import { useMemo, useCallback, useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { RADII } from "@/theme/tokens";
import { MOTION } from "@/theme/motion";
import { usePalette } from "@/theme/palette";
import { selectionFeedback } from "@/ui/haptics";

// These are SVG viewBox coordinates. Touch coordinates use the measured plot width.
export const PLOT_WIDTH = 320;
export const INSET = 6;
export const SPAN = PLOT_WIDTH - 2 * INSET;

export function useMonthCursor(count: number) {
  const last = count - 1;
  const [selected, setSelected] = useState(last);
  const width = useSharedValue(0);
  const position = useSharedValue(last);
  const current = useSharedValue(last);
  const commit = useCallback((day: number) => {
    selectionFeedback();
    setSelected(day);
  }, []);

  const gesture = useMemo(() => {
    function track(x: number, tap: boolean) {
      "worklet";
      const w = width.get();
      if (w <= 0) return;
      // Always use finger position, even after leaving the plot and reversing direction.
      const raw = (((x * PLOT_WIDTH) / w - INSET) * last) / SPAN;
      const cursor = Math.min(last, Math.max(0, raw));
      const next = Math.round(cursor);
      position.set(tap ? next : cursor);
      if (next !== current.get()) {
        current.set(next);
        scheduleOnRN(commit, next);
      }
    }
    const pan = Gesture.Pan()
      .withTestId("month-work-pan")
      .maxPointers(1)
      .activeOffsetX([-4, 4])
      .failOffsetY([-7, 7])
      .shouldCancelWhenOutside(false)
      .onStart((e) => track(e.x, false))
      .onUpdate((e) => track(e.x, false))
      .onEnd((e, success) => {
        if (success) track(e.x, false);
        position.set(
          withTiming(current.get(), {
            duration: MOTION.duration.instant,
            easing: MOTION.easing.calm,
            reduceMotion: MOTION.reduceMotion,
          }),
        );
      });
    const tap = Gesture.Tap()
      .withTestId("month-work-tap")
      .maxDistance(7)
      .maxDuration(60000)
      .onEnd((e, success) => {
        if (success) track(e.x, true);
      });
    return Gesture.Race(pan, tap);
  }, [last, width, position, current, commit]);
  function adjust(delta: number) {
    const next = selected + delta;
    if (next < 0 || next > last) return;
    current.set(next);
    position.set(next);
    commit(next);
  }
  return { gesture, selected, position, width, adjust };
}

export function MonthCursor({
  points,
  position,
}: {
  readonly points: readonly { y: number; positive: boolean }[];
  readonly position: SharedValue<number>;
}) {
  const p = usePalette();
  const normal = p.text,
    positive = p.positiveBalance;
  const guide = useAnimatedStyle(() => {
    const at = position.get();
    const first = Math.floor(at),
      next = Math.ceil(at);
    const y = points[first].y + (points[next].y - points[first].y) * (at - first);
    return { left: `${((INSET + (SPAN * at) / (points.length - 1)) * 100) / PLOT_WIDTH}%`, top: y };
  });
  const dot = useAnimatedStyle(() => ({
    backgroundColor: points[Math.round(position.get())].positive ? positive : normal,
  }));
  return (
    <Animated.View
      testID="month-work-guide"
      pointerEvents="none"
      style={[{ position: "absolute", bottom: 8, width: 1, marginLeft: -0.5 }, guide]}
    >
      <Animated.View style={{ flex: 1, backgroundColor: p.textMuted, opacity: 0.45 }} />
      <Animated.View
        style={[
          {
            position: "absolute",
            width: 11,
            height: 11,
            borderRadius: RADII.pill,
            borderWidth: 2,
            borderColor: p.surface,
            left: -5,
            top: -5.5,
          },
          dot,
        ]}
      />
    </Animated.View>
  );
}
