import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { MOTION } from "@/theme/motion";
import { useInversePalette } from "@/theme/palette";
import { ACTION_METRICS } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { selectionFeedback } from "@/ui/haptics";
import { Text } from "@/ui/text";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";

const ACTION_MIN_WIDTH = 88;
const OPEN_THRESHOLD = 40;
const ROW_SPRING = { ...MOTION.spring.settle, reduceMotion: MOTION.reduceMotion };
const LABEL_TRANSITION = {
  duration: MOTION.duration.instant,
  easing: MOTION.easing.calm,
  reduceMotion: MOTION.reduceMotion,
};

export function QuickEntrySwipeRow({
  children,
  entryKey,
  title,
  enabled,
  open,
  onOpen,
  onClose,
  onRequestDelete,
}: {
  readonly children: ReactNode;
  readonly entryKey: string;
  readonly title: string;
  readonly enabled: boolean;
  readonly open: boolean;
  readonly onOpen: () => void;
  readonly onClose: () => void;
  readonly onRequestDelete: () => void;
}) {
  const palette = useInversePalette();
  const { fontScale } = useLunaWindowDimensions();
  const actionWidth = Math.ceil(ACTION_MIN_WIDTH * Math.max(1, fontScale));
  const rowWidth = useSharedValue(0);
  const reveal = useSharedValue(0);
  const settleTarget = useSharedValue(0);
  const dragOrigin = useSharedValue(0);
  const readyToRelease = useSharedValue(false);
  const thresholdFelt = useSharedValue(false);
  const fullSwipeThreshold = useDerivedValue(() => rowWidth.get() / 2);
  const openOffset = useDerivedValue(() =>
    Math.min(actionWidth, Math.max(0, fullSwipeThreshold.get() - 1)),
  );
  const restingOffset = useDerivedValue(() => (enabled && open ? openOffset.get() : 0));
  const releaseLabelOpacity = useDerivedValue(() =>
    withTiming(readyToRelease.get() ? 1 : 0, LABEL_TRANSITION),
  );

  function settleRow(offset: number) {
    "worklet";
    settleTarget.set(offset);
    reveal.set(withSpring(offset, ROW_SPRING));
  }

  useAnimatedReaction(
    () => restingOffset.get(),
    (offset) => {
      if (offset !== settleTarget.get()) settleRow(offset);
    },
  );

  const testID = `swipe-entry-${entryKey}`;
  const drag = Gesture.Pan()
    .withTestId(testID)
    .enabled(enabled)
    .maxPointers(1)
    .activeOffsetX(open ? [-10, 10] : -10)
    .failOffsetY([-10, 10])
    .onStart(() => {
      cancelAnimation(reveal);
      dragOrigin.set(reveal.get());
      thresholdFelt.set(false);
    })
    .onUpdate(({ translationX }) => {
      const width = rowWidth.get();
      const offset = Math.min(width, Math.max(0, dragOrigin.get() - translationX));
      const ready = width > 0 && offset >= fullSwipeThreshold.get();
      reveal.set(offset);
      readyToRelease.set(ready);
      if (ready && !thresholdFelt.get()) {
        thresholdFelt.set(true);
        scheduleOnRN(selectionFeedback);
      }
    })
    .onEnd(({ translationX }, success) => {
      readyToRelease.set(false);
      if (!success) {
        settleRow(restingOffset.get());
        return;
      }

      const releaseOffset = dragOrigin.get() - translationX;
      if (rowWidth.get() > 0 && releaseOffset >= fullSwipeThreshold.get()) {
        settleRow(0);
        if (!thresholdFelt.get()) scheduleOnRN(selectionFeedback);
        scheduleOnRN(onRequestDelete);
        return;
      }

      const shouldOpen = releaseOffset >= OPEN_THRESHOLD;
      settleRow(shouldOpen ? openOffset.get() : 0);
      if (shouldOpen !== open) scheduleOnRN(shouldOpen ? onOpen : onClose);
    });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -reveal.get() }],
  }));
  const actionStyle = useAnimatedStyle(() => ({
    width: Math.max(openOffset.get(), reveal.get()),
  }));
  const deleteLabelStyle = useAnimatedStyle(() => ({
    opacity: 1 - releaseLabelOpacity.get(),
  }));
  const releaseLabelStyle = useAnimatedStyle(() => ({
    opacity: releaseLabelOpacity.get(),
  }));
  const labelStyle = { ...TYPOGRAPHY.label, color: palette.onDanger };

  return (
    <GestureDetector gesture={drag} touchAction="pan-y">
      <View
        testID={testID}
        onLayout={({ nativeEvent }) => rowWidth.set(nativeEvent.layout.width)}
        style={{ overflow: "hidden" }}
      >
        <Animated.View
          style={[
            {
              position: "absolute",
              top: 0,
              bottom: 0,
              right: 0,
              backgroundColor: palette.dangerAction,
            },
            actionStyle,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title} löschen`}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? "auto" : "no-hide-descendants"}
            disabled={!enabled || !open}
            onPress={() => {
              selectionFeedback();
              onRequestDelete();
            }}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? ACTION_METRICS.pressedOpacity : 1,
            })}
          >
            <Animated.View pointerEvents="none" style={[styles.label, deleteLabelStyle]}>
              <Text style={labelStyle}>Löschen</Text>
            </Animated.View>
            <Animated.View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.label, releaseLabelStyle]}
            >
              <Text style={labelStyle}>Loslassen</Text>
            </Animated.View>
          </Pressable>
        </Animated.View>
        <Animated.View style={rowStyle}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  label: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
});
