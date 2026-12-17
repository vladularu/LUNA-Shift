import { ChevronDown } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, type ScrollViewProps } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useAnimatedScrollHandler,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { MOTION } from "@/theme/motion";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";

const glide = Easing.bezier(0.28, 0.02, 0.22, 1);
const opening = { duration: 450, easing: glide, reduceMotion: MOTION.reduceMotion };
const closing = { ...opening, duration: 365 };

// Keep the visible bottom edge within the content while a section collapses.
// Scrolling back releases the space without moving the reader programmatically.
export function InfoScrollView({ children, contentContainerStyle, ...props }: ScrollViewProps) {
  const visibleBottom = useSharedValue(0);
  const track = useAnimatedScrollHandler(
    ({ contentOffset, layoutMeasurement, contentSize, contentInset }) => {
      const y = contentOffset.y;
      const bottom = y + layoutMeasurement.height - (contentInset?.bottom ?? 0);
      // Never let an iOS bounce grow the content beyond its actual bounds.
      visibleBottom.set(y > 0 ? Math.min(contentSize.height, Math.ceil(bottom)) : 0);
    },
  );
  const held = useAnimatedStyle(() => ({ minHeight: visibleBottom.get() }));
  return (
    <Animated.ScrollView {...props} onScroll={track} scrollEventThrottle={16}>
      <Animated.View testID="info-scroll-content" style={[contentContainerStyle, held]}>
        {children}
      </Animated.View>
    </Animated.ScrollView>
  );
}

export function InfoDisclosure({
  title,
  summary,
  initialOpen,
  label,
  children,
  monochrome = false,
}: {
  title: string;
  summary?: string;
  initialOpen: boolean;
  label: ReactNode | ((chevron: ReactNode) => ReactNode);
  children: ReactNode;
  monochrome?: boolean;
}) {
  const palette = usePalette();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(initialOpen);
  const [height, setHeight] = useState<number | null>(null);
  const progress = useSharedValue(initialOpen ? 1 : 0);
  const viewport = useAnimatedStyle(() => ({
    height: height === null && initialOpen ? ("auto" as const) : (height ?? 0) * progress.get(),
  }));
  const content = useAnimatedStyle(() => {
    const value = progress.get();
    return {
      opacity: Math.min(1, value * 1.6),
      transform: [{ translateY: (value - 1) * 5 }],
    };
  });
  const arrow = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.get() * 180}deg` }],
  }));
  const inline = typeof label === "function";
  const chevron = (
    <Animated.View
      style={[!inline && styles.arrow, arrow, !inline && monochrome && { marginRight: SPACING.lg }]}
      testID={`info-chevron-${title}`}
    >
      <ChevronDown
        size={18}
        color={monochrome ? palette.text : palette.selectionContrastSurface}
        accessible={false}
      />
    </Animated.View>
  );
  function toggle() {
    const next = !open;
    setOpen(next);
    const target = next ? 1 : 0;
    progress.set(reduced ? target : withTiming(target, next ? opening : closing));
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={summary}
        accessibilityState={{ expanded: open }}
        onPress={toggle}
        style={({ pressed }) => [styles.trigger, { opacity: pressed ? 0.65 : 1 }]}
      >
        {typeof label === "function" ? (
          label(chevron)
        ) : (
          <>
            {label}
            {chevron}
          </>
        )}
      </Pressable>
      <Animated.View
        testID={`info-viewport-${title}`}
        style={[styles.clip, viewport]}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? "auto" : "no-hide-descendants"}
        pointerEvents={open ? "auto" : "none"}
      >
        <Animated.View
          testID={`info-content-${title}`}
          collapsable={false}
          onLayout={({ nativeEvent }) => {
            const measured = nativeEvent.layout.height;
            if (Number.isFinite(measured) && measured > 0) setHeight(measured);
          }}
          style={[
            styles.content,
            monochrome && { gap: 0, paddingBottom: 0 },
            (height !== null || !initialOpen) && styles.measure,
            height !== null && content,
          ]}
        >
          {children}
        </Animated.View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.md },
  arrow: { marginTop: SPACING.lg },
  clip: { overflow: "hidden" },
  content: { gap: SPACING.md, paddingBottom: SPACING.lg },
  measure: { position: "absolute", left: 0, right: 0, top: 0 },
});
