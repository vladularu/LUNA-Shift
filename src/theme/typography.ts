import type { TextStyle } from "react-native";

// LUNA's iOS text and layout share the same bounds. Calendar glyphs stay fixed.
export const IOS_TEXT_SCALE = { min: 1, max: 1.12 } as const;

// Native multipliers for platforms using system scaling (0 means unlimited).
export const TEXT_MAX_SCALE = 0;
// Dense calendar glyphs are redundant with complete accessibility labels.
export const COMPACT_TEXT_MAX_SCALE = 2;

// Keep native text metrics in the accessibility sizes. These thresholds
// change layout only, never the user's chosen text size.
export const DYNAMIC_TYPE = {
  nativeLineMetrics: 1.3,
  fullWidthLabels: 2,
} as const;

export const TYPOGRAPHY = {
  // Shared metrics accompany the native system font across screens and submenus.
  hero: { fontSize: 34, lineHeight: 41, fontWeight: "700", letterSpacing: -0.8 },
  salaryHero: { fontSize: 40, lineHeight: 48, fontWeight: "700", letterSpacing: -0.8 },
  screenTitle: { fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.2 },
  sectionTitle: { fontSize: 17, lineHeight: 23, fontWeight: "600" },
  value: { fontSize: 20, lineHeight: 26, fontWeight: "700", letterSpacing: -0.2 },
  pickerValue: { fontSize: 19, fontWeight: "400" },
  metricValue: { fontSize: 18, fontWeight: "700", letterSpacing: -0.3 },
  highlightTitle: { fontSize: 17, lineHeight: 22, fontWeight: "600", letterSpacing: -0.2 },
  highlightValue: { fontSize: 32, lineHeight: 38, fontWeight: "700", letterSpacing: -0.6 },
  highlightCount: { fontSize: 24, lineHeight: 29, fontWeight: "700", letterSpacing: -0.4 },
  highlightCountLabel: { fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 },
  highlightSummary: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  body: { fontSize: 16, lineHeight: 22, fontWeight: "400" },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  button: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: "400" },
  footnote: { fontSize: 12, lineHeight: 17, fontWeight: "400" },
  overline: { fontSize: 11, lineHeight: 15, fontWeight: "600", letterSpacing: 0.4 },
  input: { fontSize: 16, lineHeight: 22, fontWeight: "400" },
  // Original compact calendar, editor and onboarding metrics.
  micro: { fontSize: 11, lineHeight: 14, fontWeight: "400" },
  small: { fontSize: 14, lineHeight: 20, fontWeight: "400" },
  compact: { fontSize: 15, lineHeight: 21, fontWeight: "400" },
  compactCaption: { fontSize: 14, lineHeight: 19, fontWeight: "400" },
  bodyLarge: { fontSize: 17, lineHeight: 24, fontWeight: "400" },
  editorTitle: { fontSize: 23, lineHeight: 28, fontWeight: "600" },
  dialogTitle: { fontSize: 28, lineHeight: 34, fontWeight: "600", letterSpacing: -0.7 },
  editorRow: { fontSize: 16, lineHeight: 21, fontWeight: "500" },
  editorHeading: { fontSize: 22, lineHeight: 28, fontWeight: "700" },
  wheelValue: { fontSize: 19, lineHeight: 24, fontWeight: "400" },
  bodyTight: { fontSize: 16, lineHeight: 22, fontWeight: "400" },
} as const satisfies Readonly<Record<string, TextStyle>>;

/** Native type sizes used by the approved calendar preview's detail page. */
export const CHECK_REFERENCE_TYPOGRAPHY = {
  navigation: { fontSize: 14, lineHeight: 18, fontWeight: "700" },
  back: { fontSize: 14, lineHeight: 18, fontWeight: "600" },
  category: { fontSize: 12, lineHeight: 16, fontWeight: "700" },
  title: { fontSize: 27, lineHeight: 29, fontWeight: "700", letterSpacing: -1.4 },
  section: { fontSize: 15, lineHeight: 19, fontWeight: "700", letterSpacing: -0.225 },
  body: { fontSize: 14, lineHeight: 21 },
  disclosure: { fontSize: 14, lineHeight: 18, fontWeight: "600" },
  timeline: { fontSize: 13, lineHeight: 17 },
  date: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 12, lineHeight: 16 },
  weekday: { fontSize: 10, lineHeight: 13 },
} as const;
