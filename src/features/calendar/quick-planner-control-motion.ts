import { MOTION } from "@/theme/motion";
import { Easing } from "react-native-reanimated";

const PLUS_EXIT_END = 0.3;
const DOCK_ARRIVAL_END = 5 / 6;
export const QUICK_PLANNER_EASING = Easing.linear;

export function quickPlannerTransitionDuration(
  open: boolean,
  reduceMotion: boolean,
  glide = false,
): number {
  if (reduceMotion) return MOTION.duration.instant;
  if (glide) return open ? 310 : 270;
  return open ? 480 : 360;
}

export function quickPlannerButtonDuration(open: boolean, reduceMotion: boolean, glide: boolean) {
  if (!glide || reduceMotion) return quickPlannerTransitionDuration(open, reduceMotion, glide);
  return open ? 410 : 360;
}

function smoothStep(value: number) {
  "worklet";
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function plannerProfileOpacity(progress: number) {
  "worklet";
  return 1 - smoothStep(progress / 0.49);
}

export function plannerGridOffset(progress: number, distance: number, reduceMotion: boolean) {
  "worklet";
  if (progress <= 0 || distance <= 0) return 0;
  if (reduceMotion) return progress >= 0.5 ? -distance : 0;
  return -distance * smoothStep((progress - 0.075) / 0.925);
}

// Keep the iOS close button at a fixed distance above the tray throughout the glide.
function trayTransform(progress: number, reduceMotion: boolean) {
  "worklet";
  return reduceMotion ? [] : [{ translateY: 74 * (1 - smoothStep((progress - 0.135) / 0.865)) }];
}

export function quickPlannerDockMotion(
  progress: number,
  reduceMotion: boolean,
  distance?: number,
  glide = false,
) {
  "worklet";
  if (glide) {
    return {
      opacity: smoothStep((progress - 0.185) / 0.43),
      transform: trayTransform(progress, reduceMotion),
    };
  }
  // Captured values are bound in the worklet body, after parameter initialization.
  const travelDistance = distance === undefined ? MOTION.distance.scene : distance;
  const rise = Math.min(
    1,
    Math.max(0, (progress - PLUS_EXIT_END) / (DOCK_ARRIVAL_END - PLUS_EXIT_END)),
  );
  const visibility = 1 - Math.pow(1 - rise, 3);
  return {
    opacity: visibility,
    transform: reduceMotion ? [] : [{ translateY: (1 - visibility) * travelDistance }],
  };
}

/** Reverse the same path on close, including when opening was interrupted. */
export function quickPlannerControlMotion(
  progress: number,
  control: "add" | "close",
  reduceMotion: boolean,
  glide = false,
) {
  "worklet";
  if (glide) {
    if (control === "close") {
      return {
        opacity: smoothStep((progress - 0.38) / 0.255),
        transform: trayTransform(progress, reduceMotion),
      };
    }
    return {
      opacity: 1 - smoothStep((progress - 0.12) / 0.265),
      transform: reduceMotion ? [] : [{ translateY: 52 * smoothStep(progress / 0.43) }],
    };
  }
  if (control === "close") return quickPlannerDockMotion(progress, reduceMotion);
  const phase = Math.min(1, Math.max(0, progress / PLUS_EXIT_END));
  const smooth = phase * phase * (3 - 2 * phase);
  return {
    opacity: 1 - smooth,
    transform: reduceMotion ? [] : [{ translateY: smooth * MOTION.distance.scene }],
  };
}
