import { useCallback, useContext, useRef } from "react";
import { Platform, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import {
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { SPACING } from "@/theme/tokens";
import { calendarPlannerLift } from "./calendar-layout";
import { QUICK_PLANNER_METRICS } from "./quick-planner-appearance";
import { plannerGridOffset } from "./quick-planner-control-motion";

export function useCalendarPlannerMotion(month: boolean, active: boolean) {
  const safeArea = useContext(SafeAreaInsetsContext);
  const safeBottom = safeArea?.bottom ?? 0;
  const plannerTransition = useSharedValue(0);
  const reduced = useReducedMotion();
  const ios = Platform.OS === "ios";
  const calendarBottomReserve = ios ? 55 : 0;
  const screenRef = useRef<View>(null);
  const profileSpace = useSharedValue(0);
  const dockLift = useSharedValue(
    calendarPlannerLift(0, 0, QUICK_PLANNER_METRICS.dockHeight, calendarBottomReserve, safeBottom),
  );
  const measureDock = useCallback(
    (top: number, height: number) => {
      screenRef.current?.measureInWindow((_x, y, _width, screenHeight) => {
        if (screenHeight > 0) {
          dockLift.set(
            calendarPlannerLift(y + screenHeight, top, height, calendarBottomReserve, safeBottom),
          );
        }
      });
    },
    [calendarBottomReserve, dockLift, safeBottom],
  );
  const glide = ios && month;
  const plannerOffset = useDerivedValue(() =>
    glide
      ? plannerGridOffset(
          plannerTransition.get(),
          Math.min(profileSpace.get(), dockLift.get()),
          reduced,
        )
      : 0,
  );
  const noticeMotion = useAnimatedStyle(() => ({
    transform: [{ translateY: plannerOffset.get() }],
  }));

  return {
    screenRef,
    plannerOffset,
    plannerTransition,
    reduced,
    noticeMotion,
    topEffectHeight: Math.max(0, (safeArea?.top ?? 0) - SPACING.xxs),
    bottomReserve: calendarBottomReserve,
    filters: {
      plannerActive: glide && active,
      plannerProgress: glide ? plannerTransition : undefined,
      plannerOffset,
      profileSpace,
    },
    dock: { onDockLayout: ios ? measureDock : undefined, transitionProgress: plannerTransition },
  };
}
