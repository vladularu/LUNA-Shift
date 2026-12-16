import type { GlassViewProps } from "expo-glass-effect";
import { memo, useContext, useState } from "react";
import { Platform, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import Animated, {
  Extrapolation,
  FadeInDown,
  FadeInUp,
  FadeOutDown,
  FadeOutUp,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";

import type { CalendarViewMode } from "@/domain/types";
import { formatMonthTitle } from "@/engine/calendar";
import {
  calendarHeaderFadeIn,
  calendarHeaderFadeOut,
} from "@/features/calendar/calendar-view-transition";
import { usePalette } from "@/theme/palette";
import { useCalendarBackground } from "@/features/settings/calendar-background-context";
import { MOTION } from "@/theme/motion";
import { RADII, SCREEN_LAYOUT, SPACING } from "@/theme/tokens";
import { nativeScrollEdge } from "@/ui/native-scroll-edge";
import { TabScreenHeader } from "@/ui/screen-layout";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { GlassToolbar, GlassToolbarButton, GlassToolbarSeparator } from "@/ui/glass-toolbar";

/** Measure the full overlap when iOS draws the edge behind the status bar. */
export function useCalendarHeaderOverlap() {
  const safeTop = useContext(SafeAreaInsetsContext)?.top ?? 0;
  const [height, setHeight] = useState(0);
  const safeInset = process.env.EXPO_OS === "web" ? SCREEN_LAYOUT.contentTopPadding : safeTop;
  const top = nativeScrollEdge ? 0 : safeInset;
  return {
    headerHeight: height,
    headerOverlap: Math.max(0, height - top),
    measureHeader: (event: LayoutChangeEvent) => setHeight(event.nativeEvent.layout.height),
  };
}

export const CalendarHeader = memo(function CalendarHeader({
  month,
  referenceMonth,
  viewMode,
  onOpenYear,
  onOpenDisplay,
  onOpenSharing,
  onMoveYear,
  plannerActive,
  plannerTransition,
  direction = "NEXT",
  transition = "SPATIAL",
  synchronized = false,
  pageTitle = false,
  notice,
}: {
  readonly month: string;
  readonly referenceMonth: string;
  readonly viewMode: CalendarViewMode;
  readonly onOpenYear: () => void;
  readonly onOpenSharing?: () => void;
  readonly onOpenDisplay: () => void;
  readonly onMoveYear: (amount: number) => void;
  readonly plannerActive: boolean;
  readonly plannerTransition: SharedValue<number>;
  readonly direction?: "NEXT" | "PREVIOUS";
  readonly transition?: "SPATIAL" | "CROSSFADE";
  readonly synchronized?: boolean;
  readonly pageTitle?: boolean;
  readonly notice?: string;
}) {
  const palette = usePalette();
  const background = useCalendarBackground();
  const { fontScale } = useLunaWindowDimensions();
  const showPageTitle = pageTitle && viewMode === "MONTH";
  const omitPlannerToolbar =
    Platform.OS !== "ios" &&
    showPageTitle &&
    plannerActive &&
    fontScale >= SCREEN_LAYOUT.headerAccessoryStackFontScale;
  const year = month.slice(0, 4);
  const monthName = formatMonthTitle(month).replace(/\s+\d{4}$/, "");
  const title =
    viewMode === "YEAR"
      ? year
      : year === referenceMonth.slice(0, 4)
        ? monthName
        : formatMonthTitle(month);
  const titleEntering =
    transition === "CROSSFADE"
      ? calendarHeaderFadeIn()
      : (direction === "NEXT" ? FadeInDown : FadeInUp)
          .duration(MOTION.duration.normal)
          .easing(MOTION.easing.calm)
          .withInitialValues({
            translateY: direction === "NEXT" ? MOTION.distance.small : -MOTION.distance.small,
          })
          .reduceMotion(MOTION.reduceMotion);
  const titleExiting =
    transition === "CROSSFADE"
      ? calendarHeaderFadeOut()
      : (direction === "NEXT" ? FadeOutUp : FadeOutDown)
          .duration(MOTION.duration.normal)
          .easing(MOTION.easing.calm)
          .withTargetValues({
            translateY: direction === "NEXT" ? -MOTION.distance.small : MOTION.distance.small,
          })
          .reduceMotion(MOTION.reduceMotion);
  const actionGroupMotionStyle = useAnimatedStyle(() => ({
    opacity: interpolate(plannerTransition.value, [0, 0.5], [1, 0], Extrapolation.CLAMP),
  }));
  // Reapply the native effect after quick planning: a zero-opacity ancestor otherwise loses it.
  const glassProps = useAnimatedProps<GlassViewProps>(() => ({
    glassEffectStyle:
      interpolate(plannerTransition.value, [0, 0.5], [1, 0], Extrapolation.CLAMP) > 0.01
        ? "regular"
        : "none",
  }));

  return (
    <View pointerEvents="box-none" testID="calendar-header-position">
      <TabScreenHeader
        testID="calendar-header"
        rightInset={SPACING.xs}
        transparent={pageTitle || Boolean(background.uri)}
        compactTitleArea={pageTitle}
        titleHidden={showPageTitle}
        titleHeightMode={showPageTitle ? "content" : "fixed"}
        minimumTitleScale={showPageTitle ? 0.75 : undefined}
        surface="calendarBackground"
        accessory={
          omitPlannerToolbar ? undefined : (
            <GlassToolbar
              hidden={plannerActive}
              style={actionGroupMotionStyle}
              glassAnimatedProps={glassProps}
              testID="calendar-header-actions"
              materialTestID="calendar-header-glass"
            >
              <Animated.View
                key={synchronized ? "calendar-controls" : viewMode}
                entering={synchronized ? undefined : calendarHeaderFadeIn()}
                exiting={synchronized ? undefined : calendarHeaderFadeOut()}
                style={styles.modeActions}
                testID="calendar-header-mode-actions"
              >
                {viewMode === "MONTH" ? (
                  <>
                    {onOpenSharing ? (
                      <>
                        <GlassToolbarButton
                          label="Kalender teilen"
                          name="account-multiple"
                          onPress={onOpenSharing}
                        />
                        <GlassToolbarSeparator />
                      </>
                    ) : null}
                    <GlassToolbarButton
                      label={`${year}, Jahresansicht öffnen`}
                      name="calendar-number-outline"
                      onPress={onOpenYear}
                    />
                    <GlassToolbarSeparator />
                    <GlassToolbarButton
                      label={
                        notice
                          ? `Kalender gestalten öffnen. Hinweis: ${notice}`
                          : "Kalender gestalten öffnen"
                      }
                      name="options-outline"
                      onPress={onOpenDisplay}
                    />
                  </>
                ) : (
                  <>
                    <GlassToolbarButton
                      label="Vorheriges Jahr"
                      name="chevron-back"
                      onPress={() => onMoveYear(-1)}
                    />
                    <GlassToolbarSeparator />
                    <GlassToolbarButton
                      label="Nächstes Jahr"
                      name="chevron-forward"
                      onPress={() => onMoveYear(1)}
                    />
                  </>
                )}
              </Animated.View>
              {notice && viewMode === "MONTH" ? (
                <View
                  pointerEvents="none"
                  accessible={false}
                  testID="calendar-notice-badge"
                  style={{
                    position: "absolute",
                    right: 8,
                    top: 8,
                    width: 6,
                    height: 6,
                    borderRadius: RADII.pill,
                    backgroundColor: palette.accent,
                  }}
                />
              ) : null}
            </GlassToolbar>
          )
        }
        title={title}
        stableTitle={synchronized}
        titleColor={viewMode === "YEAR" ? palette.calendarYearAccent : undefined}
        titleEntering={synchronized ? undefined : titleEntering}
        titleExiting={synchronized ? undefined : titleExiting}
        titleKey={synchronized ? "calendar-title" : `${viewMode}-${title}`}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  modeActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 0,
  },
});
