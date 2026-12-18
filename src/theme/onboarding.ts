import { RADII } from "./tokens";
import { type TextStyle } from "react-native";
import { TYPOGRAPHY } from "./typography";
import { DARK_PALETTE, LIGHT_PALETTE } from "./palette-values";
export const MONDGLAS = {
  color: {
    hintInk: "#392d38",
    floorLight: "#fff5ee",
    floorShade: "#ffe4d8",
    floorBase: "#ffded1",
    lens: "#fce2de",
    lensEdge: "#fff8df",
    lensLight: "#fffff9",
    rim: "#fff9df",
    rimShade: "#ffe5df",
    blush: "#deb7ae",
    drop: "rgba(255,244,234,.42)",
    dropLine: "rgba(255,255,255,.92)",
    dropShadow: "#915679",
    reflection: "#ffffff",
    ink: "#101018",
    body: "#36384a",
    step: "#303242",
    highlight: "#e1e3ff",
    glass: "#ffffff70",
    glassLine: "#1010181a",
    warning: "#fff5cb",
    bubble: "#fbfcff",
    shadow: "#513c9b",
    heroShadow: "#364295",
    bubbleShadow: "#3a398c",
    warningLine: "#daa82f99",
    voice: "#171636",
    display: "#0e1016",
    slogan: "#15161e",
    webHero: "drop-shadow(0px 15px 14px rgba(54,66,149,0.2))",
    webSmall: "drop-shadow(0px 6px 6px rgba(81,60,155,0.17))",
  },
  font: {
    swipe: 12,
    ready: 47,
    progress: 13,
    caption: 14,
    option: 15,
    subtitle: 15.5,
    body: 16,
    rowTitle: 16.5,
    action: 17,
    greeting: 18,
    form: 29,
    question: 32,
    choice: 33,
    amount: 44,
    hours: 52,
    poster: 91,
  },
  line: {
    ready: 55,
    caption: 18,
    compact: 19,
    note: 20,
    option: 21,
    body: 22,
    voice: 23,
    greeting: 24,
    form: 33,
    question: 36,
    choice: 37,
  },
  radius: { speech: 26, pill: RADII.pill },
  inset: {
    flush: 0,
    number: 3,
    button: 14,
    row: 16,
    field: 18,
    voice: 19,
    answer: 21,
    page: 22,
    poster: 25,
  },
} as const;
export const ONBOARDING_INSET = MONDGLAS.inset.page;

export const GOOGLE_LOGO_COLORS = {
  red: "#EA4335",
  blue: "#4285F4",
  yellow: "#FBBC05",
  green: "#34A853",
} as const;

export function useOnboardingPalette() {
  return {
    dark: false,
    canvas: "#ffffff",
    sheet: "#ffffff",
    planProgressSurface: "#E4EEE7",
    syncOutline: "#615D6C",
    syncSurface: "#EEECF3",
    syncAccent: "#986C0D",
    surface: "#ffffffad",
    text: MONDGLAS.color.ink,
    muted: MONDGLAS.color.body,
    accent: "#101015",
    onAccent: "#ffffff",
    accentText: "#101015",
    selectionBorder: "#101015",
    error: LIGHT_PALETTE.danger,
    border: "#545460",
    control: "#c6c6c6",
    overlay: LIGHT_PALETTE.overlay,
    rose: LIGHT_PALETTE.surfaceMuted,
    apricot: LIGHT_PALETTE.surfaceMuted,
    lavender: LIGHT_PALETTE.surfaceMuted,
    highlight: DARK_PALETTE.salaryAccent,
    highlightSoft: LIGHT_PALETTE.salaryAccentSoft,
    onHighlight: LIGHT_PALETTE.text,
  };
}
export const ONBOARDING_TYPOGRAPHY = {
  brandName: { fontSize: 29, lineHeight: 36, letterSpacing: -1.3, fontWeight: "400" },
  slogan: { fontSize: 16, lineHeight: 24, letterSpacing: -0.3 },
  question: { fontSize: 29, lineHeight: 35, letterSpacing: -0.9, fontWeight: "600" },
  percentage: {
    fontSize: 64,
    lineHeight: 76,
    fontWeight: "600",
    letterSpacing: -3,
    fontVariant: ["tabular-nums"],
  },
  hours: { fontSize: 22, lineHeight: 30 },
  hoursUnit: { fontSize: 13, lineHeight: 20 },
  optionLabel: { ...TYPOGRAPHY.small, fontWeight: "500" },
  salaryLabel: { ...TYPOGRAPHY.compact, fontWeight: "600" },
  smallCaption: { ...TYPOGRAPHY.caption, lineHeight: 18 },
  tariffWordmark: { fontSize: 23, lineHeight: 30, fontWeight: "600", letterSpacing: -1 },
  tariffLabel: { ...TYPOGRAPHY.small, fontWeight: "600" },
  tariffCaption: { ...TYPOGRAPHY.overline, fontSize: 10, fontWeight: "400" },
  checkmark: TYPOGRAPHY.highlightCount,
  body: TYPOGRAPHY.bodyLarge,
  label: {
    fontSize: TYPOGRAPHY.compact.fontSize,
    lineHeight: TYPOGRAPHY.small.lineHeight,
    fontWeight: "500",
  },
  caption: { ...TYPOGRAPHY.highlightSummary, fontWeight: "400" },
  title: TYPOGRAPHY.dialogTitle,
  display: { fontSize: 34, lineHeight: 40, fontWeight: "600", letterSpacing: -1 },
  numericInput: { fontSize: 48, lineHeight: 56, fontWeight: "400", fontVariant: ["tabular-nums"] },
  button: { ...TYPOGRAPHY.highlightTitle, letterSpacing: 0 },
} as const satisfies Readonly<Record<string, TextStyle>>;
export type MondglasTone = "welcome" | "start" | "time" | "salary" | "ready";
type Sky = {
  angle: number;
  stops: [number, string][];
  lights: [number, number, number, number, string][];
};

const morning: Sky = {
  angle: 155,
  stops: [
    [1, "#bac5ff"],
    [23, "#ebedff"],
    [55, "#fff"],
  ],
  lights: [[92, 10, 104, 36, "#a1f8f2"]],
};

export const mondglasSkies: Record<MondglasTone, Sky> = {
  welcome: {
    angle: 170,
    stops: [
      [2, "#ffb5c8"],
      [31, "#9fb5ff"],
      [57, "#c2fff5"],
      [80, "#fff"],
    ],
    lights: [
      [95, 43, 101, 51, "#8dfff4"],
      [7, 14, 95, 40.85, "#d697ff"],
    ],
  },
  start: morning,
  time: morning,
  salary: {
    angle: 150,
    stops: [
      [0, "#fbd994"],
      [26, "#fff2e4"],
      [61, "#fff"],
    ],
    lights: [[88, 7, 102, 32, "#ffb49a"]],
  },
  ready: {
    angle: 155,
    stops: [
      [0, "#ff9cb0"],
      [24, "#ffe8df"],
      [55, "#fff"],
    ],
    lights: [[96, 7, 114, 36, "#ffc9a9"]],
  },
};
