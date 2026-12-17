import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useSharedValue, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { GlassSurface } from "@/ui/glass-surface";
import { Text } from "@/ui/text";
import { selectionFeedback } from "@/ui/haptics";
import { usePalette } from "@/theme/palette";
import { MOTION } from "@/theme/motion";
import { SELECTION_METRICS, CORNER_CURVE, RADII } from "@/theme/tokens";
import { TYPOGRAPHY, TEXT_MAX_SCALE } from "@/theme/typography";
import { useAnnualScrub } from "./use-annual-scrub";
import type { YearFilter } from "./annual-check-split";
const filters = [
  ["all", "Alle"],
  ["statutory", "Gesetz"],
  ["tariff", "Tarif"],
  ["workplace", "Betrieb"],
] as const;
export function AnnualCheckFilter({
  area,
  onChange,
}: {
  readonly area: YearFilter;
  readonly onChange: (v: YearFilter) => void;
}) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const index = filters.findIndex(([id]) => area === id);
  const position = useSharedValue(index);
  const inset = SELECTION_METRICS.trackInset;
  const segment = Math.max(0, width - inset * 2) / filters.length;
  useEffect(() => {
    position.set(
      withTiming(index, {
        duration: MOTION.duration.normal,
        easing: MOTION.easing.calm,
        reduceMotion: MOTION.reduceMotion,
      }),
    );
  }, [index, position]);
  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: position.get() * segment }],
  }));
  const choose = (i: number) => {
    selectionFeedback();
    onChange(filters[i][0]);
  };
  const scrub = useAnnualScrub(filters.length, choose);
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="Monatsprüfungen filtern"
      {...scrub.handlers}
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width);
        scrub.layout(e.nativeEvent.layout.width);
      }}
      style={{
        flexDirection: "row",
        padding: inset,
        borderCurve: CORNER_CURVE,
        borderRadius: RADII.pill,
      }}
    >
      <GlassSurface style={StyleSheet.absoluteFill} fill={p.selectionTrack} pointerEvents="none" />
      {width > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              left: inset,
              top: inset,
              bottom: inset,
              width: segment,
              borderRadius: RADII.pill,
              borderCurve: CORNER_CURVE,
              backgroundColor: p.selectionContrastSurface,
            },
            motion,
          ]}
        />
      ) : null}
      {filters.map(([id, label], i) => (
        <Pressable
          key={id}
          accessibilityRole="tab"
          accessibilityState={{ selected: i === index }}
          accessibilityLabel={id === "workplace" ? "Betriebshinweise" : label}
          onTouchStart={() => scrub.begin(i)}
          onPress={() => choose(i)}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 38,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text
            maxFontSizeMultiplier={TEXT_MAX_SCALE}

            style={{
              ...TYPOGRAPHY.caption,
              textAlign: "center",
              fontWeight: "600",
              color: i === index && width ? p.selectionContrastText : p.text,
            }}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
