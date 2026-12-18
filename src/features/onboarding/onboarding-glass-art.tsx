import { MONDGLAS as M } from "@/theme/onboarding";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { smooth } from "./onboarding-glass-motion";

type Progress = { progress: SharedValue<number> };

export function GlassFloor({ progress }: Progress) {
  const fade = useAnimatedStyle(() => ({ opacity: 1 - smooth(0.012, 0.22, progress.get()) }));
  return (
    <Animated.View pointerEvents="none" style={[styles.floor, fade]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="warm" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0.08" stopColor={M.color.floorLight} stopOpacity={0} />
            <Stop offset="0.48" stopColor={M.color.floorLight} />
            <Stop offset="0.74" stopColor={M.color.floorShade} />
            <Stop offset="1" stopColor={M.color.floorBase} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#warm)" />
      </Svg>
    </Animated.View>
  );
}

// Static layers move as textures on the UI thread. Only the warm inner rim fades on lift.
export function GlassSurface({ progress }: Progress) {
  const rim = useAnimatedStyle(() => ({ opacity: 1 - smooth(0.015, 0.35, progress.get()) }));
  return (
    <>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 470 470">
        <Defs>
          <RadialGradient id="lens" cx="50%" cy="50%" r="50%">
            <Stop offset="0.735" stopColor={M.color.lens} stopOpacity={0.102} />
            <Stop offset="0.891" stopColor={M.color.lensEdge} stopOpacity={0.33} />
            <Stop offset="0.99" stopColor={M.color.lensLight} stopOpacity={0.9} />
            <Stop offset="1" stopColor={M.color.reflection} />
          </RadialGradient>
          <RadialGradient id="shine" cx="28%" cy="14%" rx="29%" ry="14%">
            <Stop offset="0" stopColor={M.color.reflection} stopOpacity={0.77} />
            <Stop offset="1" stopColor={M.color.reflection} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="base" cx="64%" cy="93%" rx="23%" ry="10%">
            <Stop offset="0" stopColor={M.color.reflection} />
            <Stop offset="1" stopColor={M.color.reflection} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle
          cx="235"
          cy="235"
          r="234"
          fill="url(#lens)"
          stroke={M.color.reflection}
          strokeWidth="2"
        />
        <Circle cx="235" cy="235" r="233" fill="url(#shine)" />
        <Circle cx="235" cy="235" r="233" fill="url(#base)" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, rim]}>
        <Svg width="100%" height="100%" viewBox="0 0 470 470">
          <Defs>
            <LinearGradient id="cream" x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0" stopColor={M.color.rim} stopOpacity={0.47} />
              <Stop offset="1" stopColor={M.color.rimShade} stopOpacity={0.6} />
            </LinearGradient>
            <RadialGradient id="blush" cx="50%" cy="28%" rx="35%" ry="22%">
              <Stop offset="0" stopColor={M.color.blush} stopOpacity={0.33} />
              <Stop offset="1" stopColor={M.color.blush} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle
            cx="235"
            cy="235"
            r="232"
            fill="url(#cream)"
            stroke={M.color.reflection}
            strokeOpacity={0.72}
            strokeWidth="1.6"
          />
          <Circle cx="235" cy="235" r="232" fill="url(#blush)" />
        </Svg>
      </Animated.View>
    </>
  );
}

const drops = [
  [47, 314, 26],
  [336, 261, 21],
  [296, 171, 13],
  [117, 189, 15],
  [54, 541, 13],
  [327, 582, 21],
  [282, 637, 10],
  [361, 388, 14],
  [34, 233, 10],
  [97, 614, 17],
  [194, 133, 10],
  [28, 441, 8],
] as const;

function Drop({
  index,
  progress,
  side,
  width,
  height,
}: Progress & { index: number; side: SharedValue<number>; width: number; height: number }) {
  const [x, y, d] = drops[index];
  const delay = ((index * 13) % 9) * 0.01;
  const position = useAnimatedStyle(() => {
    const t = progress.get();
    const p = smooth(0.116 + delay, 0.51 + delay, t),
      s = smooth(0.426 + delay, 0.8 + delay, t);
    const xx = (x - 195) * (p + 0.41 * s) + Math.sin((p + s) * Math.PI) * ((index % 3) - 1) * 19;
    const yy =
      655 -
      index * 3 +
      (y - 655 + index * 3) * p -
      s * (y * 0.75 + 61) -
      Math.sin(p * Math.PI) * 38 -
      34 * (t - 0.46);
    return {
      opacity: p * (1 - s) * 0.82,
      transform: [
        { translateX: (xx * width) / 390 + side.get() * (1 - p) },
        { translateY: (yy * height) / 844 },
        { scale: (0.3 + 0.7 * p) * (1 - 0.35 * s) },
      ],
    };
  });
  return (
    <Animated.View
      style={[styles.drop, { width: d, height: d, left: (width - d) / 2, top: -d / 2 }, position]}
    >
      <View style={styles.reflection} />
    </Animated.View>
  );
}

export function Pearls(
  props: Progress & { side: SharedValue<number>; width: number; height: number },
) {
  return drops.map(([x], index) => <Drop key={x} {...props} index={index} />);
}

const styles = StyleSheet.create({
  floor: { position: "absolute", bottom: 0, left: 0, right: 0, height: 260 },
  drop: {
    position: "absolute",
    borderRadius: M.radius.pill,
    backgroundColor: M.color.drop,
    borderColor: M.color.dropLine,
    borderWidth: 1,
    shadowColor: M.color.dropShadow,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
  },
  reflection: {
    position: "absolute",
    top: "12%",
    left: "19%",
    width: "44%",
    height: "18%",
    backgroundColor: M.color.reflection,
    borderRadius: M.radius.pill,
    transform: [{ rotate: "-26deg" }],
  },
});
