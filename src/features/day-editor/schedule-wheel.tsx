import { useCallback, useRef, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { usePalette } from "@/theme/palette";
import { CORNER_CURVE, RADII, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY as FONT } from "@/theme/typography";
import { Text } from "@/ui/text";
import { ScheduleCard, type WheelColumnProps } from "./schedule-controls";
const WHEEL_ITEM_HEIGHT = 44;
const WHEEL_PADDING = WHEEL_ITEM_HEIGHT * 2;

export function WheelCard({ children }: { readonly children: ReactNode }) {
  const p = usePalette();
  return (
    <ScheduleCard>
      <View style={styles.wheelCard}>
        <View
          testID="schedule-wheel-band"
          pointerEvents="none"
          style={[styles.wheelSelection, { backgroundColor: p.dark ? p.border : p.surfaceMuted }]}
        />
        {children}
      </View>
    </ScheduleCard>
  );
}

export function WheelColumn<T extends string | number>({
  accessibilityLabel,
  onChange,
  options,
  value,
}: WheelColumnProps<T>) {
  const palette = usePalette();
  const scrollRef = useRef<ScrollView>(null);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const selectIndex = useCallback(
    (index: number) => {
      const nextIndex = Math.max(0, Math.min(options.length - 1, index));
      const option = options[nextIndex];
      if (option) onChange(option.value);
    },
    [onChange, options],
  );

  const handleMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      selectIndex(Math.round(event.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT));
    },
    [selectIndex],
  );

  return (
    <View accessibilityLabel={accessibilityLabel} style={styles.wheelColumn}>
      <ScrollView
        contentContainerStyle={styles.wheelContent}
        contentOffset={{ x: 0, y: selectedIndex * WHEEL_ITEM_HEIGHT }}
        decelerationRate="fast"
        nestedScrollEnabled
        onMomentumScrollEnd={handleMomentumEnd}
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToAlignment="start"
        snapToInterval={WHEEL_ITEM_HEIGHT}
      >
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={`${option.value}`}
              accessibilityLabel={`${accessibilityLabel}: ${option.label}`}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                selectIndex(index);
                scrollRef.current?.scrollTo?.({
                  animated: true,
                  y: index * WHEEL_ITEM_HEIGHT,
                });
              }}
              style={styles.wheelItem}
            >
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={[
                  styles.wheelItemText,
                  {
                    color: selected ? palette.text : palette.textMuted,
                    fontWeight: selected ? "600" : "400",
                    opacity: selected ? 1 : Math.abs(index - selectedIndex) === 1 ? 0.75 : 0.28,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wheelCard: { height: 5 * WHEEL_ITEM_HEIGHT, flexDirection: "row" },
  wheelColumn: { flex: 1, overflow: "hidden" },
  wheelSelection: {
    position: "absolute",
    top: WHEEL_PADDING,
    right: 0,
    left: 0,
    height: WHEEL_ITEM_HEIGHT,
    borderRadius: RADII.control,
    borderCurve: CORNER_CURVE,
  },
  wheelContent: { paddingVertical: WHEEL_PADDING },
  wheelItem: {
    height: WHEEL_ITEM_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.xs,
  },
  wheelItemText: { ...FONT.wheelValue, fontVariant: ["tabular-nums"], textAlign: "center" },
});
