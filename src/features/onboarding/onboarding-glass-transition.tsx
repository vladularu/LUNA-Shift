import { MONDGLAS as M } from "@/theme/onboarding";
import { useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  measure,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import Svg, { Path } from "react-native-svg";
import { INTER_FONTS } from "@/theme/shadcn";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { GlassSurface, Pearls } from "./onboarding-glass-art";
import {
  edge,
  pullProgress,
  radius,
  releaseCurve,
  shouldOpen,
  smooth,
} from "./onboarding-glass-motion";

const moon = require("../../../assets/brand/lunashift/mondglas.png");
const ink = M.color.hintInk;

export function useGlassMotion(landing: boolean) {
  const progress = useSharedValue(0);
  const source = useAnimatedRef<View>();
  const target = useAnimatedRef<View>();
  const summary = useAnimatedStyle(() => {
    const fade = smooth(0.012, 0.22, progress.get());
    return { opacity: 1 - fade, transform: [{ translateY: -19 * fade }] };
  });
  const start = useAnimatedStyle(() => ({ opacity: smooth(0.68, 0.884, progress.get()) }));
  return { progress, source, target, summary, start, landing };
}

export type GlassMotion = ReturnType<typeof useGlassMotion>;

export function MoonAnchor({
  motion,
  end,
  children,
}: {
  motion: GlassMotion;
  end: boolean;
  children: ReactNode;
}) {
  const { progress, source, target } = motion;
  const style = useAnimatedStyle(() => ({
    opacity: (end ? progress.get() >= 1 : progress.get() <= 0) ? 1 : 0,
  }));
  return (
    <Animated.View
      collapsable={false}
      ref={end ? target : source}
      style={end && !motion.landing ? { opacity: 1 } : style}
    >
      {children}
    </Animated.View>
  );
}

function Arrow({ reduced, progress }: { reduced: boolean; progress: SharedValue<number> }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.set(0);
    if (reduced) return;
    const easing = Easing.bezier(0.36, 0, 0.24, 1);
    lift.set(
      withDelay(
        380,
        withRepeat(
          withSequence(
            withTiming(-6, { duration: 608, easing }),
            withTiming(0, { duration: 800, easing }),
            withDelay(1792, withTiming(0, { duration: 0 })),
          ),
          -1,
        ),
      ),
    );
    return () => cancelAnimation(lift);
  }, [lift, reduced]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.get() * (1 - smooth(0, 0.045, progress.get())) }],
  }));
  return (
    <Animated.View style={style}>
      <Svg width={23} height={14} viewBox="0 0 23 14">
        <Path
          d="M3 11l8.5-8 8.5 8"
          stroke={ink}
          strokeWidth={1.85}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

export function GlassTransition({
  motion,
  bottom,
  reduced,
  onCommit,
  onFinish,
  onLock,
}: {
  motion: GlassMotion;
  bottom: number;
  reduced: boolean;
  onCommit: () => void;
  onFinish: () => void;
  onLock: (locked: boolean) => void;
}) {
  const { progress, source, target } = motion;
  const { width, height } = useLunaWindowDimensions();
  const scale = Math.min(width / 390, height / 686, 1.22);
  const rise = Math.max(0, height - 157 * scale);
  const side = useSharedValue(0);
  const flex = useSharedValue(0);
  const origin = useSharedValue({ x: width - 68.5, y: 178.5, d: 93 });
  const committed = useSharedValue(false);
  const dragging = useSharedValue(false);
  const pulled = useSharedValue(false);
  const root = useAnimatedRef<View>();

  function captureMoon() {
    "worklet";
    const start = measure(source),
      frame = measure(root);
    if (start && frame)
      origin.set({
        x: start.pageX - frame.pageX + start.width / 2,
        y: start.pageY - frame.pageY + start.height / 2,
        d: start.width,
      });
  }

  useAnimatedReaction(
    () => dragging.get(),
    (active) => {
      if (active && !reduced) captureMoon();
    },
  );

  function settle(open: boolean, velocity: number) {
    "worklet";
    if (committed.get()) return;
    committed.set(open);
    if (reduced) {
      if (open) scheduleOnRN(onFinish);
      else scheduleOnRN(onLock, false);
      return;
    }
    if (open) scheduleOnRN(onCommit);
    const { duration, slope } = releaseCurve(progress.get(), open, velocity);
    const easing = Easing.bezier(1 / 3, slope / 3, 2 / 3, 1);
    side.set(withTiming(0, { duration: duration * 0.61 }));
    flex.set(withTiming(0, { duration: duration * 0.35 }));
    progress.set(
      withTiming(Number(open), { duration, easing }, (finished) => {
        if (!finished) return;
        if (open) scheduleOnRN(onFinish);
        else scheduleOnRN(onLock, false);
      }),
    );
  }

  function tap() {
    "worklet";
    if (pulled.get() || committed.get()) return;
    captureMoon();
    settle(true, 0);
  }

  const pan = Gesture.Pan()
    .withTestId("onboarding-glass-pan")
    .minDistance(4)
    .maxPointers(1)
    .onBegin(() => {
      pulled.set(false);
    })
    .onStart(() => {
      if (committed.get()) return;
      pulled.set(true);
      dragging.set(true);
      if (!reduced) {
        cancelAnimation(progress);
      }
      scheduleOnRN(onLock, true);
    })
    .onUpdate((e) => {
      if (reduced || !dragging.get()) return;
      const t = Math.min(0.67, pullProgress(-e.translationY / scale));
      progress.set(t);
      side.set(40 * Math.tanh(e.translationX / 80) * smooth(0, 0.14, t));
      flex.set(-0.023 * Math.tanh(-e.velocityY / 950) * smooth(0, 0.06, t));
    })
    .onFinalize((e, success) => {
      if (!dragging.get()) return;
      dragging.set(false);
      const distance = -e.translationY / scale;
      const speed = -e.velocityY / scale;
      const velocity = (pullProgress(distance + speed * 0.01) - pullProgress(distance)) / 10;
      settle(success && shouldOpen(distance, speed), velocity);
    });

  const orb = useAnimatedStyle(() => {
    const t = progress.get(),
      r = radius(t) * scale;
    const y = (rise * edge(t)) / 687 + r;
    const squash = 1 + flex.get();
    return {
      opacity: 1 - smooth(0.647, 0.815, t),
      transform: [
        { translateX: side.get() },
        { translateY: y },
        { scaleX: (r / 235) * squash },
        { scaleY: r / 235 / squash },
      ],
    };
  });
  const cue = useAnimatedStyle(() => {
    const t = progress.get();
    return {
      opacity: 1 - smooth(0.034, 0.169, t),
      transform: [{ translateX: side.get() }, { translateY: rise * (edge(t) / 687 - 1) }],
    };
  });
  const words = useAnimatedStyle(() => {
    const t = progress.get(),
      r = radius(t) * scale;
    const y = (rise * edge(t)) / 687 + r;
    const bend = Math.max(-1, Math.min(1, (0.526 * height - y) / r));
    return {
      opacity: smooth(0.224, 0.37, t) * (1 - smooth(0.563, 0.711, t)),
      transform: [
        { translateX: side.get() * 0.42 },
        { translateY: y + bend * r * 0.64 },
        { scaleX: scale * (1 - 0.32 * bend * bend) },
        { scaleY: scale * (1 - 0.56 * bend * bend) },
      ],
    };
  });
  const flight = useAnimatedStyle(() => {
    const t = progress.get();
    if (t <= 0 || t >= 1) return { opacity: 0 };
    const a = origin.get(),
      q = smooth(0.016, 0.44, t),
      m = smooth(0.485, 0.886, t);
    // Read the real landing position, including safe area, text size and available sign-in options.
    const end = m > 0 && committed.get() ? measure(target) : null,
      frame = end ? measure(root) : null;
    const dest = end && frame ? end.pageY - frame.pageY + end.height / 2 : height * 0.404;
    const arc = Math.sin(q * Math.PI),
      landing = Math.sin(m * Math.PI);
    const x = a.x + (width / 2 - a.x) * q + side.get() * 0.22 * Math.sin(Math.PI * t) + 9 * arc;
    const middle = (height * 251) / 844;
    const y = (a.y + (middle - a.y) * q) * (1 - m) + dest * m - 15 * arc + 5 * landing;
    const d = a.d + (153 * scale - a.d) * q + ((end?.width ?? 186 * scale) - 153 * scale) * m;
    return {
      opacity: 1,
      transform: [
        { translateX: x },
        { translateY: y },
        { scale: d / 186 },
        { rotate: -8 * arc + 4 * landing + "deg" },
      ],
    };
  });
  return (
    <Animated.View ref={root} collapsable={false} pointerEvents="box-none" style={styles.scene}>
      {!reduced && (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        >
          <Pearls side={side} progress={progress} width={width} height={height} />
          <Animated.View style={[styles.glass, { left: width / 2 - 235 }, orb]}>
            <GlassSurface progress={progress} />
          </Animated.View>
          <Animated.View style={[styles.words, words]}>
            <Text allowFontScaling={false} style={styles.line}>
              Dein Plan ist
            </Text>
            <Text allowFontScaling={false} style={styles.ready}>
              bereit!
            </Text>
          </Animated.View>
          <Animated.Image source={moon} resizeMode="contain" style={[styles.moon, flight]} />
        </View>
      )}
      {reduced && (
        <View
          pointerEvents="none"
          style={[
            styles.glass,
            { left: width / 2 - 235, top: rise + 235 * scale - 235, transform: [{ scale }] },
          ]}
        >
          <GlassSurface progress={progress} />
        </View>
      )}
      <GestureDetector gesture={pan}>
        <View collapsable={false} style={[styles.touch, { height: Math.max(138, 166 * scale) }]}>
          <Pressable
            testID="onboarding-primary-action"
            accessibilityRole="button"
            accessibilityLabel="Weiter zum Start"
            accessibilityHint="Nach oben wischen oder doppeltippen, um zur Startauswahl zu gelangen."
            onPress={() => {
              if (reduced) {
                if (!pulled.get()) onFinish();
              } else scheduleOnUI(tap);
            }}
            style={StyleSheet.absoluteFill}
          >
            <Animated.View
              pointerEvents="none"
              style={[styles.hint, { paddingBottom: Math.max(42, bottom + 22) }, cue]}
            >
              <Arrow reduced={reduced} progress={progress} />
              <Text allowFontScaling={false} style={styles.caption}>
                NACH OBEN WISCHEN
              </Text>
            </Animated.View>
          </Pressable>
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scene: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  touch: { position: "absolute", bottom: 0, left: 0, right: 0 },
  hint: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 12 },
  caption: {
    fontFamily: INTER_FONTS.semibold,
    fontSize: M.font.swipe,
    lineHeight: M.line.caption,
    letterSpacing: 1.75,
    color: ink,
  },
  glass: { position: "absolute", width: 470, height: 470, top: -235, borderRadius: M.radius.pill },
  words: { position: "absolute", top: -48, left: 0, right: 0, alignItems: "center" },
  line: {
    fontFamily: INTER_FONTS.semibold,
    color: M.color.ink,
    fontSize: M.font.form,
    lineHeight: M.line.question,
    letterSpacing: -1.1,
  },
  ready: {
    fontFamily: INTER_FONTS.extraBold,
    color: M.color.ink,
    fontSize: M.font.ready,
    lineHeight: M.line.ready,
    letterSpacing: -2.4,
  },
  moon: {
    position: "absolute",
    width: 186,
    height: 186,
    top: -93,
    left: -93,
    shadowColor: M.color.dropShadow,
    shadowOpacity: 0.17,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 6,
  },
});
