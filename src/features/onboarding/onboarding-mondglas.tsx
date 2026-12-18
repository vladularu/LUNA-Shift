import { MONDGLAS as M } from "@/theme/onboarding";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { type MondglasTone as Tone, mondglasSkies as skies } from "@/theme/onboarding";
import { useEffect, useState } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import { INTER_FONTS } from "../../theme/shadcn";
import { useOnboardingReducedMotion } from "./onboarding-motion";

import { MoonAnchor, type GlassMotion } from "./onboarding-glass-transition";

const moon = require("../../../assets/brand/lunashift/mondglas.png");

export function MondglasBackground({ tone }: { readonly tone: Tone }) {
  const { width, height } = useLunaWindowDimensions();
  const { angle, stops, lights } = skies[tone];
  // CSS gradient angles are measured clockwise from vertical.
  const radians = (angle * Math.PI) / 180;
  const x = Math.sin(radians);
  const y = -Math.cos(radians);
  const radius = (width * x + height * y) / 2;
  const dx = (radius * x * 100) / width;
  const dy = (radius * y * 100) / height;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient
            id="sky"
            gradientUnits="userSpaceOnUse"
            x1={50 - dx}
            x2={50 + dx}
            y1={50 - dy}
            y2={50 + dy}
          >
            {stops.map(([offset, color]) => (
              <Stop key={offset} offset={offset / 100} stopColor={color} />
            ))}
          </LinearGradient>
          {lights.map(([cx, cy, rx, ry, color], i) => (
            <RadialGradient
              key={color}
              id={`light${i}`}
              gradientUnits="userSpaceOnUse"
              cx={cx}
              cy={cy}
              rx={rx}
              ry={ry}
              fx={cx}
              fy={cy}
            >
              <Stop offset={0} stopColor={color} />
              <Stop offset={1} stopColor={color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        <Rect width={100} height={100} fill="url(#sky)" />
        {lights.map(([, , , , color], i) => (
          <Rect key={color} width={100} height={100} fill={`url(#light${i})`} />
        ))}
      </Svg>
    </View>
  );
}

type HintSize = "medium" | "compact" | "regular" | "end";
type Size = HintSize | "welcome";

function useArrival(welcome: boolean, settled = false) {
  const reduced = useOnboardingReducedMotion() || settled;
  const [arrival] = useState(() => new Animated.Value(1));
  const [speech] = useState(() => new Animated.Value(1));
  useEffect(() => {
    arrival.setValue(reduced ? 1 : 0);
    speech.setValue(reduced ? 1 : 0);
    if (reduced) return;
    const animation = Animated.parallel([
      Animated.timing(arrival, {
        toValue: 1,
        duration: welcome ? 620 : 400,
        easing: Easing.bezier(0.23, 0.82, 0.16, 1),
        useNativeDriver: true,
      }),
      Animated.timing(speech, {
        toValue: 1,
        duration: 330,
        delay: 160,
        easing: Easing.bezier(0.15, 0.83, 0.31, 1.3),
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [arrival, reduced, speech, welcome]);
  return { arrival, speech, reduced };
}

function Luna({ size, width, progress }: { size: Size; width: number; progress: Animated.Value }) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        Platform.OS === "web"
          ? {
              filter: size === "welcome" ? M.color.webHero : M.color.webSmall,
            }
          : size === "welcome"
            ? styles.heroMoon
            : styles.moon,
        {
          width,
          height: width,
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
            { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ["6deg", "0deg"] }) },
          ],
        },
      ]}
    >
      <Image source={moon} accessible={false} style={styles.picture} resizeMode="contain" />
    </Animated.View>
  );
}

// Only the words spoken by Luna use this emphasis, including validation hints.
const speechFocus = new RegExp(
  "(" +
    [
      /Luna|Schritt für Schritt|angemeldet|Profil|Angaben noch ändern|Tippe|ändern/,
      /Arbeitsvertrag|Tarif|Monatsbrutto|Brutto|Abrechnung/,
      /Regeln|Arbeitsplatz|regelmäßige Wechsel|ganze Bereich|fest eingeteilt|manchmal/,
      /ausprobieren|Melde dich|bereit/,
      /gültige Wochenstunden|1 und 80 Stunden|0,01 € und 100\.000 €|eine Antwort|Weiß ich nicht/,
    ]
      .map((pattern) => pattern.source)
      .join("|") +
    ")",
);

function Speech({
  text,
  size,
  error,
  progress,
}: {
  text: string;
  size: Size;
  error?: boolean;
  progress: Animated.Value;
}) {
  const down = size === "welcome" || size === "end";
  const fill = error ? M.color.warning : M.color.bubble;
  return (
    <Animated.View
      style={[
        styles.speech,
        !down && styles.expand,
        size === "compact" && styles.compact,
        size === "welcome" && styles.greeting,
        error && styles.notice,
        {
          backgroundColor: fill,
          opacity: progress,
          transform: [
            { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) },
          ],
        },
      ]}
    >
      <Svg
        width={26}
        height={23}
        style={[styles.tail, down && styles.down, size === "end" && styles.endTail]}
      >
        <Path fill={fill} d="M0 0 C8 12 16 17 26 19 Q19 24 0 20 Z" />
      </Svg>
      <Text
        accessibilityLabel={text}
        accessibilityRole={error ? "alert" : undefined}
        style={[
          styles.message,
          size === "compact" && styles.smallMessage,
          size === "medium" && { fontSize: M.font.body },
          size === "welcome" && styles.hello,
        ]}
      >
        {text.split(speechFocus).map((part, index) =>
          index % 2 ? (
            <Text key={index} style={styles.emphasis}>
              {part}
            </Text>
          ) : (
            part
          ),
        )}
      </Text>
    </Animated.View>
  );
}

export function LunaHint({
  text,
  size = "regular",
  glass,
  error,
}: {
  readonly text: string;
  readonly size?: HintSize;
  readonly glass?: GlassMotion;
  readonly error?: boolean;
}) {
  const { width, fontScale } = useLunaWindowDimensions();
  const { arrival, speech } = useArrival(false, !!glass && size === "end");
  const scale = Math.min(1, width / 390, 1.4 / fontScale);
  const diameter = size === "end" ? 186 : size === "compact" ? 68 : size === "medium" ? 93 : 126;
  const luna = <Luna size={size} width={diameter * scale} progress={arrival} />;
  return (
    <View
      style={[
        styles.talk,
        size === "compact" && styles.shortTalk,
        size === "medium" && { minHeight: 101, marginBottom: 14 },
        size === "end" && styles.endTalk,
      ]}
    >
      <Speech text={text} error={error} size={size} progress={speech} />
      {glass ? (
        <MoonAnchor motion={glass} end={size === "end"}>
          {luna}
        </MoonAnchor>
      ) : (
        luna
      )}
    </View>
  );
}

const stars = [
  { x: 323, y: 201, size: 18 },
  { x: 36, y: 304, size: 25 },
  { x: 23, y: 347, size: 11 },
];

function Stars({ scale, reduced }: { scale: number; reduced: boolean }) {
  const [shine] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.timing(shine, {
        toValue: 1,
        duration: 3000,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, shine]);
  return stars.map(({ x, y, size }, index) => {
    const inputRange = [0, 0.25, 0.5, 0.75, 1];
    const strength = inputRange.map((t) => 0.5 - 0.5 * Math.cos((t + index * 0.25) * 2 * Math.PI));
    return (
      <Animated.View
        key={x}
        pointerEvents="none"
        style={{
          position: "absolute",
          left: (x - size / 2) * scale,
          top: (y - size / 2) * scale,
          opacity: reduced
            ? 1
            : shine.interpolate({ inputRange, outputRange: strength.map((s) => 0.55 + s * 0.45) }),
          transform: reduced
            ? undefined
            : [
                {
                  scale: shine.interpolate({
                    inputRange,
                    outputRange: strength.map((s) => 0.8 + s * 0.32),
                  }),
                },
              ],
        }}
      >
        <Svg width={size * scale} height={size * scale} viewBox="0 0 18 18">
          <Path fill="#fff" d="M9 0 Q10 8 18 9 Q10 10 9 18 Q8 10 0 9 Q8 8 9 0" />
        </Svg>
      </Animated.View>
    );
  });
}

export function MondglasWelcome() {
  const { width, height } = useLunaWindowDimensions();
  const { arrival, speech, reduced } = useArrival(true);
  const scale = Math.min(1.13, (width - 50) / 340, Math.max(0.75, height / 850));
  const title = { fontSize: M.font.poster * scale, letterSpacing: -7.1 * scale };
  return (
    <View style={[styles.poster, { width: 340 * scale }]}>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel="Deine Zeit."
        style={{ height: 179 * scale }}
      >
        <Text allowFontScaling={false} style={[styles.title, title, { top: -16 * scale }]}>
          DEINE
        </Text>
        <Text allowFontScaling={false} style={[styles.title, title, { top: 63 * scale, right: 2 }]}>
          ZEIT.
        </Text>
      </View>
      <Stars scale={scale} reduced={reduced} />
      <Speech text="Hi, ich bin Luna!" size="welcome" progress={speech} />
      <View style={{ alignSelf: "flex-end", marginRight: 13 * scale, marginTop: -31 * scale }}>
        <Luna size="welcome" width={259 * scale} progress={arrival} />
      </View>
      <Text style={styles.subtitle}>Plane deine Schichten und sieh, wie viel Zeit dir bleibt.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { width: "100%", height: "100%" },
  moon: {
    shadowColor: M.color.shadow,
    shadowOpacity: 0.17,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 6 },
  },
  heroMoon: {
    shadowColor: M.color.heroShadow,
    shadowOpacity: 0.2,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 19 },
  },
  talk: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    minHeight: 155,
    marginBottom: 16,
    gap: 12,
  },
  shortTalk: { minHeight: 68, marginBottom: 9, gap: 16 },
  endTalk: { flexDirection: "column", marginBottom: 12 },
  speech: {
    borderRadius: M.radius.speech,
    paddingVertical: 16,
    paddingHorizontal: M.inset.voice,
    shadowColor: M.color.bubbleShadow,
    shadowOpacity: 0.07,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 19,
  },
  expand: { flex: 1 },
  compact: { paddingVertical: 12, paddingHorizontal: M.inset.row },
  greeting: {
    marginLeft: 2,
    alignSelf: "flex-start",
    paddingVertical: 13,
    paddingHorizontal: M.inset.page,
    zIndex: 1,
  },
  notice: { borderWidth: 1, borderColor: M.color.warningLine },
  tail: { position: "absolute", right: -12, bottom: 15 },
  down: { right: 12, bottom: -12, transform: [{ rotate: "33deg" }] },
  endTail: { right: 32, transform: [{ rotate: "38deg" }] },
  message: {
    fontFamily: INTER_FONTS.medium,
    color: M.color.voice,
    fontSize: M.font.action,
    lineHeight: M.line.voice,
    letterSpacing: -0.44,
  },
  smallMessage: { fontSize: M.font.caption, lineHeight: M.line.compact, letterSpacing: -0.36 },
  emphasis: { fontFamily: INTER_FONTS.bold },
  hello: {
    fontFamily: INTER_FONTS.semibold,
    fontSize: M.font.greeting,
    lineHeight: M.line.greeting,
    letterSpacing: -0.63,
  },
  poster: { alignSelf: "center", maxWidth: "100%" },
  title: {
    position: "absolute",
    fontFamily: INTER_FONTS.extraBold,
    color: M.color.display,
    includeFontPadding: false,
  },
  subtitle: {
    marginTop: 6,
    maxWidth: 240,
    color: M.color.slogan,
    fontFamily: INTER_FONTS.medium,
    fontSize: M.font.greeting,
    letterSpacing: -0.45,
    lineHeight: M.line.greeting,
  },
});
