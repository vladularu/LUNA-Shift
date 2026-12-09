import { GlassPillPressable } from "@/ui/glass-surface";
import { useEffect, useRef, type ReactNode } from "react";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { ReduceMotion } from "react-native-reanimated";

import { useInversePalette } from "@/theme/palette";
import { CORNER_CURVE, RADII, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { Text } from "@/ui/text";

// Follow the finger directly, then settle with a small, damped overshoot.
const SWIPE_SPRING = {
  mass: 0.9,
  damping: 26,
  stiffness: 300,
  overshootClamping: false,
  energyThreshold: 0.00001,
  reduceMotion: ReduceMotion.System,
};

/** Revealing the action never deletes an entry, including a full swipe. */
export function QuickEntrySwipeRow({
  children,
  entryKey,
  title,
  enabled,
  open,
  onOpen,
  onClose,
  onDelete,
}: {
  readonly children: ReactNode;
  readonly entryKey: string;
  readonly title: string;
  readonly enabled: boolean;
  readonly open: boolean;
  readonly onOpen: () => void;
  readonly onClose: () => void;
  readonly onDelete: () => void;
}) {
  const palette = useInversePalette();
  const swipe = useRef<SwipeableMethods>(null);
  useEffect(() => {
    if (!open) swipe.current?.close();
  }, [open]);

  return (
    <Swipeable
      ref={swipe}
      testID={`swipe-entry-${entryKey}`}
      enabled={enabled}
      friction={1}
      animationOptions={SWIPE_SPRING}
      rightThreshold={40}
      overshootLeft={false}
      overshootRight={false}
      onSwipeableWillOpen={onOpen}
      onSwipeableClose={onClose}
      renderRightActions={() => (
        <GlassPillPressable
          accessibilityRole="button"
          accessibilityLabel={`${title} löschen`}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? "auto" : "no-hide-descendants"}
          disabled={!enabled || !open}
          onPress={onDelete}
          style={({ pressed }) => ({
            minWidth: 88,
            minHeight: 44,
            marginVertical: SPACING.xxs,
            marginRight: SPACING.xs,
            borderRadius: RADII.control,
            borderCurve: CORNER_CURVE,
            paddingHorizontal: SPACING.lg,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: palette.dangerAction,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text style={{ ...TYPOGRAPHY.label, color: palette.onDanger }}>Löschen</Text>
        </GlassPillPressable>
      )}
    >
      {children}
    </Swipeable>
  );
}
