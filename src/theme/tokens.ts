export const SPACING = {
  none: 0,
  xxs: 4,
  xs: 6,
  sm: 8,
  md: 12,
  inset: 14,
  lg: 16,
  dialog: 20,
  location: 22,
  xl: 24,
  xxl: 32,
} as const;

export const RADII = {
  none: 0,
  indicator: 2,
  small: 8,
  control: 16,
  card: 24,
  sheet: 24,
  large: 24,
  pill: 999,
} as const;

export const CORNER_CURVE = "continuous" as const;

export const CONTROL_CORNERS = {
  borderRadius: RADII.control,
  borderCurve: CORNER_CURVE,
} as const;

export const MINIMUM_TOUCH_TARGET = 44;

export const ACTION_METRICS = {
  size: 48,
  iconSize: 24,
  rowIconSize: 20,
  paddingHorizontal: SPACING.lg,
  gap: SPACING.sm,
  pressedOpacity: 0.72,
  disabledOpacity: 0.5,
} as const;

export const SELECTION_METRICS = {
  trackRadius: RADII.pill,
  stackedTrackRadius: RADII.sheet,
  optionRadius: RADII.pill,
  trackInset: SPACING.xxs,
  centeredWidth: 216,
  optionHeight: ACTION_METRICS.size,
  iconSize: 18,
  stackFontScale: 1.2,
  narrowWidth: 360,
  maxInlineOptions: 3,
  inlineLabelLimit: 24,
  pressedOpacity: 0.72,
  disabledOpacity: 0.5,
} as const;

export const SHADCN_METRICS = {
  tabItemHeight: 32,
  tabPadding: 5,
  switchWidth: 44,
  switchHeight: 24,
  switchThumbSize: 20,
  switchInset: 2,
} as const;

export const CONTROL_HEIGHT = {
  compact: MINIMUM_TOUCH_TARGET,
  regular: 40,
  large: 40,
} as const;

export const SCREEN_LAYOUT = {
  horizontalPadding: SPACING.lg + SPACING.xxs,
  contentTopPadding: SPACING.md,
  contentBottomPadding: 48,
  contentGap: SPACING.xl,
  sectionGap: SPACING.xl,
  headerMinHeight: 84,
  headerTopPadding: SPACING.sm,
  headerBottomPadding: SPACING.lg,
  headerAccessoryStackFontScale: 1.6,
} as const;

export const REPORT_CARD_GAP = SCREEN_LAYOUT.sectionGap;

export const CARD_HEADER_INSET = 0;

export const SHADOWS = {
  card: "0 0 0 rgba(0, 0, 0, 0)",
  cardLight: "0 6px 20px rgba(42, 35, 65, 0.07)",
  raised: "0 4px 6px rgba(0, 0, 0, 0.09)",
  overlay: "0 4px 6px rgba(0, 0, 0, 0.09)",
} as const;

export const CALENDAR_METRICS = {
  headerActionHeight: ACTION_METRICS.size,
  chipRadius: 2,
  compactEntryRadius: 4,
  compactEntryInset: 3,
  monthCellInset: 5,
  overflowFontSize: 9,
  dayRadius: 3,
  dayNumberRadius: 12,
  chipGap: 1,
  sharedCalendarStripeWidth: 6,
  chipHorizontalInset: 1,
  chipTextColor: "#FFFFFF",
  horizontalInset: 0,
  weekdayHeight: 30,
  weekdayFontSize: 12,
  weekNumberFontSize: 9,
  weekNumberInset: 1,
  dayNumberHeight: 38,
  dayNumberFontSize: 16,
  dayMarkerWidth: 30,
  dayMarkerHeight: 18,
  weekRowHeight: 118,
  entryRowHeight: 17,
  symbolBadgeSize: 26,
  entryFontSize: 12,
  entryDotSize: 5,
  entryLineHeight: 15,
  cardRadius: RADII.card,
  floatingActionSize: 40,
} as const;

// Mirrors the medium native widget's LUNAWidgetLayout. Keep this preview local:
// no WidgetKit/native code or full-month calendar geometry changes are needed.
export const CALENDAR_WIDGET_PREVIEW_METRICS = {
  height: 168,
  horizontalInset: 12,
  verticalInset: 10,
  dayFont: 14,
  dayWidth: 28,
  dayHeight: 20,
  dateGap: 8,
  chipFont: 11,
  lineHeight: 13,
} as const;

export const CALENDAR_MINI_METRICS = {
  rowHeight: 21,
  daySize: 18,
  fontSize: 10,
} as const;

// Muted colors for names of separate, read-only calendar layers.
export const SHARED_CALENDAR_COLORS = [
  { color: "#527D92", name: "Blau" },
  { color: "#4D8C64", name: "Grün" },
  { color: "#A27447", name: "Braun" },
  { color: "#7666A4", name: "Violett" },
] as const;

/** QR contrast must remain black on white in every appearance mode. */
export const QR_COLORS = { ink: "#000000", paper: "#FFFFFF" } as const;

export const INFO_COLORS = {
  moon: "#FFDA69",
  moonShadow: "#685426",
  cardDark: "#232326",
} as const;

export const INFO_ICON_SHADOW = {
  shadowColor: INFO_COLORS.moonShadow,
  shadowOffset: { width: 0, height: 0.45 },
  shadowRadius: 0.4,
  shadowOpacity: 0.5,
} as const;
