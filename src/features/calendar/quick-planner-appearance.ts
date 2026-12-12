import { SHADCN_COLORS } from "@/theme/shadcn";
import { MINIMUM_TOUCH_TARGET } from "@/theme/tokens";
import { LUNA_LIGHT_BLUE } from "@/theme/palette-values";

export const QUICK_PLANNER_COLORS = Object.freeze({
  onColor: SHADCN_COLORS.white,
  active: LUNA_LIGHT_BLUE,
});

export const QUICK_PLANNER_METRICS = Object.freeze({
  dockHeight: 80,
  dockInset: 5,
  dockRadius: 40,
  closeTargetSize: MINIMUM_TOUCH_TARGET,
  closeVisualSize: 36,
  closeVisualGap: 8,
  badgeSize: 30,
  badgeRingSize: 36,
  tileHeight: 72,
  activeDetailWidth: 60,
});
