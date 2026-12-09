import { useEffect, useRef } from "react";
import { findNodeHandle, View, type LayoutChangeEvent } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";

import { useInversePalette } from "@/theme/palette";
import { GlassActionButton } from "@/ui/glass-action-button";
import { ACTION_METRICS, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY, TEXT_MAX_SCALE } from "@/theme/typography";
import { scheduleAccessibilityFocus } from "@/ui/accessibility-focus";
import Ionicons from "@/ui/icon";
import { Text } from "@/ui/text";

const FOOTER_ENTERING = FadeIn.duration(140).reduceMotion(ReduceMotion.System);

export function QuickEntryDeleteConfirmation({
  title,
  busy,
  error,
  minHeight,
  onLayout,
  onCancel,
  onConfirm,
}: {
  readonly title: string;
  readonly busy: boolean;
  readonly error: string | null;
  readonly minHeight: number;
  readonly onLayout: (event: LayoutChangeEvent) => void;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}) {
  const palette = useInversePalette();
  const cancel = useRef<View>(null);
  useEffect(() => {
    scheduleAccessibilityFocus(findNodeHandle(cancel.current));
  }, []);
  return (
    <Animated.View
      testID="quick-entry-delete-confirmation"
      accessibilityViewIsModal
      accessibilityLabel={`${title} löschen?`}
      onAccessibilityEscape={onCancel}
      onLayout={onLayout}
      entering={FOOTER_ENTERING}
      style={{
        backgroundColor: palette.surfaceRaised,
        borderTopWidth: 1,
        borderTopColor: palette.separator,
        flexShrink: 0,
      }}
    >
      {error ? (
        <Text
          accessibilityRole="alert"
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{
            ...TYPOGRAPHY.caption,
            color: palette.danger,
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.sm,
          }}
        >
          {error}
        </Text>
      ) : null}
      <View
        style={{
          flexDirection: "row",
          minHeight: minHeight - 1,
          padding: SPACING.sm,
          gap: SPACING.sm,
        }}
      >
        <GlassActionButton
          style={{ flex: 1 }}
          colorScheme={palette.dark ? "dark" : "light"}
          pressableRef={cancel}
          label="Löschen abbrechen"
          disabled={busy}
          onPress={onCancel}
        >
          Abbrechen
        </GlassActionButton>
        <GlassActionButton
          style={{ flex: 1 }}
          colorScheme={palette.dark ? "dark" : "light"}
          label={`${title} endgültig löschen`}
          busy={busy}
          onPress={onConfirm}
          backgroundColor={palette.dangerAction}
          foregroundColor={palette.onDanger}
          icon={
            <Ionicons
              accessible={false}
              color={palette.onDanger}
              name="trash-outline"
              size={ACTION_METRICS.iconSize}
            />
          }
        >
          {busy ? "Löscht …" : "Löschen"}
        </GlassActionButton>
      </View>
    </Animated.View>
  );
}
