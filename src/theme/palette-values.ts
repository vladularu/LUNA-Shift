import { SHADCN_COLORS } from "./shadcn";

export interface Palette {
  readonly dark: boolean;
  readonly background: string;
  readonly calendarBackground: string;
  readonly onboardingBackground: string;
  readonly groupedBackground: string;
  readonly sheetBackground: string;
  readonly surface: string;
  readonly surfaceRaised: string;
  readonly surfaceMuted: string;
  readonly planningBorder: string;
  readonly tariffCheckBorder: string;
  readonly legalCheckBorder: string;
  readonly selectionTrack: string;
  readonly selectionActiveSurface: string;
  readonly selectionActiveBorder: string;
  readonly selectionContrastSurface: string;
  readonly selectionContrastText: string;
  readonly cardHeader: string;
  readonly text: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly border: string;
  readonly separator: string;
  readonly cardSeparator: string;
  /** Action fill; use primary for readable standalone text. */
  readonly accent: string;
  readonly onAccent: string;
  /** Filled primary actions; independent of neutral navigation and selections. */
  readonly primaryAction: string;
  readonly onPrimaryAction: string;
  /** Filled destructive actions; danger remains the readable text color. */
  readonly dangerAction: string;
  readonly primary: string;
  readonly primarySoft: string;
  readonly secondarySoft: string;
  readonly tertiarySoft: string;
  readonly salaryAccent: string;
  readonly salaryAccentSoft: string;
  readonly netPaySettingsSurface: string;
  readonly netPaySettingsAction: string;
  readonly onPrimary: string;
  readonly sortAction: string;
  readonly onSortAction: string;
  readonly onDanger: string;
  readonly info: string;
  readonly success: string;
  readonly positiveBalance: string;
  /** Shared warning hue. Use warningText on untinted surfaces. */
  readonly warning: string;
  readonly warningText: string;
  readonly danger: string;
  readonly weekend: string;
  readonly outsideMonth: string;
  readonly tabBar: string;
  readonly calendarToday: string;
  readonly calendarYearAccent: string;
  readonly onCalendarToday: string;
  readonly calendarSelection: string;
  readonly onCalendarSelection: string;
  readonly floatingAction: string;
  readonly onFloatingAction: string;
  readonly overlay: string;
  readonly overlaySubtle: string;
  readonly shadow: string;
}

export const LUNA_LIGHT_BLUE = SHADCN_COLORS.slate900;

const WARNING_RED = "#B91C1C";

export const LIGHT_PALETTE: Palette = {
  dark: false,
  calendarBackground: "#F3F2F8",
  background: "#F3F2F8",
  onboardingBackground: "#F3F2F8",
  groupedBackground: "#F3F2F8",
  sheetBackground: "#F3F2F8",
  surface: SHADCN_COLORS.white,
  surfaceRaised: "#F8F7FB",
  surfaceMuted: "#EDEDEF",
  planningBorder: "#2E7D87",
  tariffCheckBorder: "#3971AA",
  legalCheckBorder: "#B2603D",
  selectionTrack: "#EDEDEF",
  selectionActiveSurface: "#FFFFFF",
  selectionActiveBorder: "#E4E4E7",
  selectionContrastSurface: "#000000",
  selectionContrastText: SHADCN_COLORS.white,
  cardHeader: "#FFFFFF",
  text: "#18181B",
  textSecondary: "#3F3F46",
  textMuted: "#66636F",
  border: "#D4D4D8",
  separator: "#E4E4E7",
  cardSeparator: "#E4E4E7",
  accent: "#18181B",
  onAccent: "#FAFAFA",
  primaryAction: "#2F6FED",
  onPrimaryAction: "#FFFFFF",
  dangerAction: WARNING_RED,
  primary: "#18181B",
  primarySoft: "#EDEDEF",
  secondarySoft: "#F4F4F5",
  tertiarySoft: "#F8F8FA",
  salaryAccent: "#C48A00",
  salaryAccentSoft: "#FFF8E8",
  netPaySettingsSurface: "#EDEDFB",
  netPaySettingsAction: "#344685",
  onPrimary: "#FAFAFA",
  sortAction: "#18181B",
  onSortAction: "#FAFAFA",
  onDanger: SHADCN_COLORS.white,
  info: "#3F3F46",
  success: "#3F3F46",
  positiveBalance: "#15803D",
  warning: WARNING_RED,
  warningText: WARNING_RED,
  danger: "#B91C1C",
  weekend: "#EDEDEF",
  outsideMonth: "#F4F4F5",
  tabBar: SHADCN_COLORS.white,
  calendarToday: "#18181B",
  calendarYearAccent: "#B91C1C",
  onCalendarToday: "#FAFAFA",
  calendarSelection: "#EDEDEF",
  onCalendarSelection: "#18181B",
  floatingAction: "#18181B",
  onFloatingAction: "#FAFAFA",
  overlay: "rgba(9, 9, 11, 0.5)",
  overlaySubtle: "rgba(9, 9, 11, 0.06)",
  shadow: SHADCN_COLORS.shadow,
};

// Dark surfaces retain the same quiet Wallet hierarchy.
const DARK_SCREEN_BACKGROUND = "#000000";
const DARK_CARD_SURFACE = "#19191C";

export const DARK_PALETTE: Palette = {
  dark: true,
  calendarBackground: DARK_SCREEN_BACKGROUND,
  background: DARK_SCREEN_BACKGROUND,
  onboardingBackground: DARK_SCREEN_BACKGROUND,
  groupedBackground: DARK_SCREEN_BACKGROUND,
  sheetBackground: "#1A1A1A",
  surface: DARK_CARD_SURFACE,
  surfaceRaised: "#2C2C2E",
  surfaceMuted: "#2C2C2E",
  planningBorder: "#6AB7C2",
  tariffCheckBorder: "#83ACDD",
  legalCheckBorder: "#DD9C7B",
  selectionTrack: "#202023",
  selectionActiveSurface: "#303035",
  selectionActiveBorder: "#3F3F46",
  selectionContrastSurface: SHADCN_COLORS.white,
  selectionContrastText: DARK_SCREEN_BACKGROUND,
  cardHeader: DARK_CARD_SURFACE,
  text: "#FAFAFA",
  textSecondary: "#D4D4D8",
  textMuted: "#A1A1AA",
  border: "#3F3F46",
  separator: "#121214",
  cardSeparator: "#121214",
  accent: "#FAFAFA",
  onAccent: "#18181B",
  primaryAction: "#2F6FED",
  onPrimaryAction: "#FFFFFF",
  dangerAction: WARNING_RED,
  primary: "#FAFAFA",
  primarySoft: "#27272A",
  secondarySoft: "#202023",
  tertiarySoft: "#19191C",
  salaryAccent: "#F1C767",
  salaryAccentSoft: "#292419",
  netPaySettingsSurface: "#24263A",
  netPaySettingsAction: "#B5BFFF",
  onPrimary: "#18181B",
  sortAction: "#FAFAFA",
  onSortAction: "#18181B",
  onDanger: SHADCN_COLORS.white,
  info: "#D4D4D8",
  success: "#D4D4D8",
  positiveBalance: "#4ADE80",
  warning: WARNING_RED,
  warningText: "#FAFAFA",
  danger: "#FCA5A5",
  weekend: "#141416",
  outsideMonth: "#111113",
  tabBar: DARK_SCREEN_BACKGROUND,
  calendarToday: "#FAFAFA",
  calendarYearAccent: "#EF4444",
  onCalendarToday: "#18181B",
  calendarSelection: "#303035",
  onCalendarSelection: "#FAFAFA",
  floatingAction: "#FAFAFA",
  onFloatingAction: "#18181B",
  overlay: "rgba(0, 0, 0, 0.62)",
  overlaySubtle: "rgba(250, 250, 250, 0.06)",
  shadow: "rgba(0, 0, 0, 0.35)",
};

/** Colors from the approved calendar preview for standalone check details. */
export const CHECK_REFERENCE_LIGHT_PALETTE = {
  background: "#f3f5f5",
  paper: "#ffffff",
  text: "#24233a",
  secondary: "#59596c",
  line: "#e1e7e6",
  legal: "#a74031",
  legalLine: "#c66b5d",
  tariff: "#285587",
  tariffLine: "#6e97c5",
  tariffSoft: "#eaf1f9",
  neutral: "#4c5063",
  dot: "#a4b5b2",
  track: "#c8d5d2",
};
