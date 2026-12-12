import { QUICK_PLANNER_METRICS } from "./quick-planner-appearance";
import { SCREEN_LAYOUT } from "@/theme/tokens";

export const QUICK_ENTRY_VISIBLE_SLOTS = 5;

export function quickEntryStripLayout({
  viewportWidth,
  actionCount,
  activeIndex,
  fontScale,
}: {
  readonly viewportWidth: number;
  readonly actionCount: number;
  readonly activeIndex: number;
  readonly fontScale: number;
}) {
  const width = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 320;
  const scale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  const preferredWidth = QUICK_PLANNER_METRICS.activeDetailWidth * scale;
  const visibleSlots =
    scale >= SCREEN_LAYOUT.headerAccessoryStackFontScale
      ? Math.max(2, Math.min(QUICK_ENTRY_VISIBLE_SLOTS, Math.floor(width / preferredWidth)))
      : QUICK_ENTRY_VISIBLE_SLOTS;
  const slotWidth = width / visibleSlots;
  const detailSlots = Math.min(visibleSlots - 1, Math.ceil(preferredWidth / slotWidth));
  const detailWidth = detailSlots * slotWidth;
  const active = activeIndex >= 0 && activeIndex < actionCount;
  const overflowSlots = Math.max(0, actionCount + (active ? detailSlots : 0) - visibleSlots);
  // Reserve disclosure space before it animates. Native content bounds therefore
  // stay fixed when selecting/deselecting and cannot clamp the user's offset.
  return {
    viewportWidth: width,
    slotWidth,
    detailWidth,
    contentWidth: Math.max(width, (actionCount + detailSlots) * slotWidth),
    maximumOffset: overflowSlots * slotWidth,
    snapToOffsets: Array.from({ length: overflowSlots + 1 }, (_, slot) => slot * slotWidth),
  };
}

/** Center the open service/time pair, or the service alone when it closes. */
export function quickEntryCenteredOffset({
  layout,
  activeIndex,
  expanded,
}: {
  readonly layout: Pick<
    ReturnType<typeof quickEntryStripLayout>,
    "slotWidth" | "detailWidth" | "viewportWidth" | "maximumOffset"
  >;
  readonly activeIndex: number;
  readonly expanded: boolean;
}) {
  if (activeIndex < 0) return null;
  const { slotWidth, detailWidth, viewportWidth, maximumOffset } = layout;
  const center = activeIndex * slotWidth + (slotWidth + (expanded ? detailWidth : 0)) / 2;
  return Math.min(maximumOffset, Math.max(0, center - viewportWidth / 2));
}
