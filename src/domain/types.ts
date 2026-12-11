import type { SpecialDuty } from "./special-duty";
import type { TvalPflegeTariff } from "./tval-pflege-tariff";
import type { TvhKrTariff } from "./tvh-kr-tariff";
import type { TvUkNursingTariff } from "./tvuk-nursing-tariff";
import type { TvlKrSalaryTariff } from "./tvl-kr-tariff";
import type { ComplianceIssueFacts } from "./compliance-issue-facts";
import type { TariffComplianceEvidence } from "./tariff-compliance";
import type { PlanningWeekendAssessment } from "./planning-weekend-policy";

export const FEDERAL_STATES = [
  "BW",
  "BY",
  "BE",
  "BB",
  "HB",
  "HH",
  "HE",
  "MV",
  "NI",
  "NW",
  "RP",
  "SL",
  "SN",
  "ST",
  "SH",
  "TH",
] as const;

export type FederalState = (typeof FEDERAL_STATES)[number];

export const FEDERAL_STATE_LABELS: Readonly<Record<FederalState, string>> = {
  BW: "Baden-Württemberg",
  BY: "Bayern",
  BE: "Berlin",
  BB: "Brandenburg",
  HB: "Bremen",
  HH: "Hamburg",
  HE: "Hessen",
  MV: "Mecklenburg-Vorpommern",
  NI: "Niedersachsen",
  NW: "Nordrhein-Westfalen",
  RP: "Rheinland-Pfalz",
  SL: "Saarland",
  SN: "Sachsen",
  ST: "Sachsen-Anhalt",
  SH: "Schleswig-Holstein",
  TH: "Thüringen",
};

export const SHIFT_TYPES = [
  "EARLY",
  "LATE",
  "NIGHT",
  "DAY",
  "TRAINING",
  "VACATION",
  "SICK",
  "FREE",
  "CUSTOM",
] as const;

export type ShiftType = (typeof SHIFT_TYPES)[number];
export type TimedShiftType = Exclude<ShiftType, "VACATION" | "SICK" | "FREE">;

export const PAY_GROUPS = [
  "P5",
  "P6",
  "P7",
  "P8",
  "P9",
  "P10",
  "P11",
  "P12",
  "P13",
  "P14",
  "P15",
  "P16",
] as const;
export type PayGroup = (typeof PAY_GROUPS)[number];
export const PAY_LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type PayLevel = (typeof PAY_LEVELS)[number];
const QUALIFIED_PAY_LEVELS = [2, 3, 4, 5, 6] as const;

export function payLevelsForGroup(group: PayGroup): readonly PayLevel[] {
  return group === "P5" || group === "P6" ? PAY_LEVELS : QUALIFIED_PAY_LEVELS;
}

export type TariffSector = "BT_K" | "BT_B";
export const TARIFF_REGIONS = ["KAV_BW", "OTHER"] as const;
export type TariffRegion = (typeof TARIFF_REGIONS)[number];
export const TARIFF_REGION_LABELS: Readonly<Record<TariffRegion, string>> = {
  KAV_BW: "KAV Baden-Württemberg",
  OTHER: "Übrige VKA-Tarifgebiete",
};
export const INDUSTRIES = [
  "HEALTHCARE",
  "EMERGENCY_SERVICES",
  "SOCIAL_SERVICES",
  "OTHER_SHIFT_WORK",
] as const;
export type Industry = (typeof INDUSTRIES)[number];
export const INDUSTRY_LABELS: Readonly<Record<Industry, string>> = {
  HEALTHCARE: "Pflege & Gesundheitswesen",
  EMERGENCY_SERVICES: "Rettungsdienst",
  SOCIAL_SERVICES: "Soziale Dienste",
  OTHER_SHIFT_WORK: "Andere Schichtarbeit",
};
export const HOLIDAY_REGIONS = [
  "UNKNOWN",
  "NONE",
  "BY_MARIA_HIMMELFAHRT",
  "BY_AUGSBURG",
  "SN_FRONLEICHNAM",
  "TH_FRONLEICHNAM",
] as const;
export type HolidayRegion = (typeof HOLIDAY_REGIONS)[number];
export const HOLIDAY_REGION_LABELS: Readonly<Record<HolidayRegion, string>> = {
  UNKNOWN: "Bitte auswählen",
  NONE: "Keine regionale Sonderregel",
  BY_MARIA_HIMMELFAHRT: "Mariä Himmelfahrt gilt am Arbeitsort",
  BY_AUGSBURG: "Stadt Augsburg",
  SN_FRONLEICHNAM: "Sächsische Fronleichnamsregion",
  TH_FRONLEICHNAM: "Thüringer Fronleichnamsregion",
};
export type HolidayPremiumMode = "WITH_TIME_OFF" | "WITHOUT_TIME_OFF";
export const ALLOWANCE_STATUSES = [
  "NONE",
  "SHIFT_MONTHLY",
  "SHIFT_HOURLY",
  "ALTERNATING_MONTHLY",
  "ALTERNATING_HOURLY",
] as const;
export type AllowanceStatus = (typeof ALLOWANCE_STATUSES)[number];

export interface TariffProfile {
  readonly payGroup: PayGroup;
  readonly payLevel: PayLevel;
  readonly sector: TariffSector;
  readonly tariffRegion: TariffRegion;
  readonly fullTimeWeeklyMinutes: number;
}

export const SHIFT_TYPE_LABELS: Readonly<Record<ShiftType, string>> = {
  EARLY: "Früh",
  LATE: "Spät",
  NIGHT: "Nacht",
  DAY: "Tag",
  TRAINING: "Fortbildung",
  VACATION: "Urlaub",
  SICK: "Krank",
  FREE: "Frei",
  CUSTOM: "Dienst",
};

export interface VkaETariff {
  readonly payGroup:
    | "E1"
    | "E2"
    | "E3"
    | "E4"
    | "E5"
    | "E6"
    | "E7"
    | "E8"
    | "E9a"
    | "E9b"
    | "E9c"
    | "E10"
    | "E11"
    | "E12"
    | "E13"
    | "E14"
    | "E15";
  readonly payLevel: PayLevel;
  readonly sector: TariffSector;
  readonly tariffRegion: TariffRegion;
}

export interface NursingTrainingTariff {
  readonly trainingYear: 1 | 2 | 3;
  readonly sector: TariffSector;
  readonly tariffRegion: TariffRegion;
}

export type SalaryBasisDrafts = Pick<
  SaveProfileInput,
  | "tariff"
  | "manualMonthlyGrossCents"
  | "nursingTrainingTariff"
  | "vkaETariff"
  | "tvlKrTariff"
  | "tvUkNursingTariff"
  | "tvhKrTariff"
  | "tvalPflegeTariff"
>;

export interface UserProfile {
  readonly ownRemuneration?: import("./own-remuneration").OwnRemunerationConfiguration | null;
  /** Dated local check settings, attached only to the calculation profile. */
  readonly workplaceHistory?: import("./workplace-rules").WorkplaceData["history"];
  /** Dated shift-model answers; legacy preferences remain the fallback. */
  readonly workPattern?: SaveTvoedWorkPatternSettingsInput | null;
  /** Read-only dated inputs, loaded from the existing remuneration history. */
  readonly employmentTimeline?: readonly import("./remuneration-profile").DatedRemunerationProfile[];
  /** Read-only recovery drafts; no salary is active until an explicit selection is saved. */
  readonly salaryBasisConflict?: SalaryBasisDrafts;
  readonly displayName?: string | null;
  readonly employerName?: string | null;
  readonly federalState: FederalState;
  readonly holidayRegion: HolidayRegion;
  readonly weeklyMinutes: number;
  readonly timeZone: string;
  readonly industry?: Industry | null;
  readonly manualMonthlyGrossCents?: number | null;
  readonly nursingTrainingTariff?: NursingTrainingTariff | null;
  readonly vkaETariff?: VkaETariff | null;
  readonly tvlKrTariff?: TvlKrSalaryTariff | null;
  readonly tvUkNursingTariff?: TvUkNursingTariff | null;
  readonly tvhKrTariff?: TvhKrTariff | null;
  readonly tvalPflegeTariff?: TvalPflegeTariff | null;
  readonly regularRotatingNightWork: boolean | null;
  readonly sundayHolidayWorkEligible: boolean | null;
  readonly allEmploymentWorkRecorded: boolean | null;
  readonly tariff: TariffProfile | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const RECURRENCE_FREQUENCIES = ["DAY", "WEEK", "MONTH", "YEAR"] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export interface RecurrenceRule {
  readonly interval: number;
  readonly frequency: RecurrenceFrequency;
}

export const NOTIFICATION_UNITS = ["MINUTE", "HOUR", "DAY", "WEEK"] as const;
export type NotificationUnit = (typeof NOTIFICATION_UNITS)[number];
export type NotificationDirection = "BEFORE" | "AFTER";
export type NotificationReference = "START" | "END";

export interface EntryNotification {
  readonly amount: number;
  readonly unit: NotificationUnit;
  readonly direction: NotificationDirection;
  readonly reference: NotificationReference;
}

export interface EntryLocation {
  readonly name: string;
  readonly address?: string;
  readonly latitude?: number;
  readonly longitude?: number;
}

export interface GeocodedEntryLocation extends EntryLocation {
  readonly latitude: number;
  readonly longitude: number;
}

export interface EntryAlarm {
  readonly time: string;
}

export interface ShiftTemplate {
  readonly specialDuty?: SpecialDuty | null;
  readonly id: string;
  readonly name: string;
  readonly type: ShiftType;
  readonly allDay?: boolean;
  readonly startTime: string | null;
  readonly endTime: string | null;
  readonly breakMinutes: number;
  readonly color: string;
  readonly symbol: string;
  readonly notification?: EntryNotification | null;
  readonly alarm?: EntryAlarm | null;
  readonly location?: EntryLocation | null;
  readonly sortOrder: number;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
}

export interface ShiftEntry {
  /** Null or missing means off. Zero records that the shift was covered without a bonus. */
  readonly substitutionBonusCents?: number | null;
  readonly absencePay?: import("./absence-pay").AbsencePayFacts | null;
  readonly specialDuty?: SpecialDuty | null;
  readonly kind: "SHIFT";
  readonly id: string;
  readonly date: string;
  readonly templateId: string | null;
  readonly title: string;
  readonly type: ShiftType;
  readonly allDay?: boolean;
  readonly startTime: string | null;
  readonly endTime: string | null;
  readonly breakMinutes: number;
  readonly color: string;
  readonly symbol: string;
  readonly note: string | null;
  readonly notification?: EntryNotification | null;
  readonly alarm?: EntryAlarm | null;
  readonly alarmEnabled?: boolean;
  readonly location?: EntryLocation | null;
  readonly overtimeMinutes: number;
  readonly tariffOvertimeConfirmed?: boolean;
  readonly holidayPremiumMode: HolidayPremiumMode;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
}

export interface Appointment {
  readonly kind: "APPOINTMENT";
  readonly id: string;
  readonly date: string;
  readonly title: string;
  readonly allDay: boolean;
  readonly startTime: string | null;
  readonly endTime: string | null;
  readonly color: string;
  readonly note: string | null;
  readonly recurrence?: RecurrenceRule | null;
  readonly notification?: EntryNotification | null;
  readonly alarm?: EntryAlarm | null;
  readonly alarmEnabled?: boolean;
  readonly location?: EntryLocation | null;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
}

export type CalendarEntry = ShiftEntry | Appointment;

export type CalendarViewMode = "MONTH" | "YEAR";
export type CalendarLabelMode = "FULL" | "SHORT" | "SYMBOL";
export type CalendarHolidayColor = "RED" | "BLUE" | "ORANGE";

export interface CalendarPreferencesData {
  readonly viewMode: CalendarViewMode;
  readonly showShifts: boolean;
  readonly showAppointments: boolean;
  readonly showHolidays: boolean;
  readonly holidayColor: CalendarHolidayColor;
  readonly pastelColors: boolean;
  readonly labelMode: CalendarLabelMode;
  readonly showShiftTimes: boolean;
  readonly showShiftDuration: boolean;
}

export interface MonthlySummaryCategory {
  readonly minutes: number;
  readonly entryCount: number;
}

export interface MonthlySummary {
  readonly specialDutyNotes?: readonly string[];
  /** Planned account credit, separately from recorded work and absence credits. */
  readonly timeAccountMinutes?: number | null;
  readonly specialDutyTimeCredits?: readonly import("./special-duty-pay").SpecialDutyTimeCredit[];
  readonly month: string;
  readonly targetMinutes: number;
  readonly actualMinutes: number;
  readonly balanceMinutes: number;
  readonly overlapMinutes: number;
  readonly work: MonthlySummaryCategory;
  readonly training: MonthlySummaryCategory;
  readonly vacation: MonthlySummaryCategory;
  readonly sick: MonthlySummaryCategory;
  readonly free: MonthlySummaryCategory;
}

export interface SaveShiftTemplateInput {
  readonly specialDuty?: SpecialDuty | null;
  readonly id?: string;
  readonly expectedRevision?: number;
  readonly name: string;
  readonly type: ShiftType;
  readonly allDay?: boolean;
  readonly startTime: string | null;
  readonly endTime: string | null;
  readonly breakMinutes: number;
  readonly color: string;
  readonly symbol: string;
  readonly notification?: EntryNotification | null;
  readonly alarm?: EntryAlarm | null;
  readonly location?: EntryLocation | null;
  readonly sortOrder: number;
}

export interface SaveShiftInput {
  readonly substitutionBonusCents?: number | null;
  readonly absencePay?: import("./absence-pay").AbsencePayFacts | null;
  readonly specialDuty?: SpecialDuty | null;
  readonly id?: string;
  readonly expectedRevision?: number;
  readonly date: string;
  readonly templateId?: string | null;
  readonly title: string;
  readonly type: ShiftType;
  readonly allDay?: boolean;
  readonly startTime?: string | null;
  readonly endTime?: string | null;
  readonly breakMinutes?: number;
  readonly color: string;
  readonly symbol: string;
  readonly note?: string | null;
  readonly notification?: EntryNotification | null;
  readonly alarm?: EntryAlarm | null;
  readonly alarmEnabled?: boolean;
  readonly location?: EntryLocation | null;
  readonly overtimeMinutes?: number;
  readonly tariffOvertimeConfirmed?: boolean;
  readonly holidayPremiumMode?: HolidayPremiumMode;
}

export interface MonthlyTariffDecision {
  readonly month: string;
  readonly allowanceStatus: AllowanceStatus;
  readonly revision: number;
  readonly confirmedAt: string;
  readonly updatedAt: string;
}

export interface SaveMonthlyTariffDecisionInput {
  readonly month: string;
  readonly allowanceStatus: AllowanceStatus;
  readonly expectedRevision?: number;
}

export interface SaveProfileInput {
  readonly ownRemuneration?: import("./own-remuneration").OwnRemunerationConfiguration | null;
  readonly workPattern?: SaveTvoedWorkPatternSettingsInput | null;
  /** Present only for edits in existing profile forms; null explicitly corrects the baseline. */
  readonly validity?: {
    readonly effectiveFrom: string | null;
    /** Explicit date selection may declare unchanged visible values for that date. */
    readonly declarePeriod?: boolean;
    /** Internal guarded undo of the last explicit save; never a new dated change. */
    readonly restoreTimeline?: readonly import("./remuneration-profile").DatedRemunerationProfile[];
    readonly expectedTimeline: string;
    readonly expectedProfileUpdatedAt: string;
    /** Explicit correction applies only to fields shown in the existing form. */
    readonly correctionFields?: readonly string[];
    readonly fields?: readonly string[];
    readonly baseline?: import("./employment-history").EmploymentProfileData;
  };
  readonly displayName?: string | null;
  readonly employerName?: string | null;
  readonly federalState: FederalState;
  readonly holidayRegion?: HolidayRegion;
  readonly weeklyMinutes: number;
  readonly timeZone: string;
  readonly industry?: Industry | null;
  readonly manualMonthlyGrossCents?: number | null;
  readonly nursingTrainingTariff?: NursingTrainingTariff | null;
  readonly vkaETariff?: VkaETariff | null;
  readonly tvlKrTariff?: TvlKrSalaryTariff | null;
  readonly tvUkNursingTariff?: TvUkNursingTariff | null;
  readonly tvhKrTariff?: TvhKrTariff | null;
  readonly tvalPflegeTariff?: TvalPflegeTariff | null;
  readonly regularRotatingNightWork?: boolean | null;
  readonly sundayHolidayWorkEligible?: boolean | null;
  readonly allEmploymentWorkRecorded?: boolean | null;
  readonly tariff?: TariffProfile | null;
}

export type ComplianceSeverity = "info" | "warning" | "critical";
export type ComplianceKind = "LEGAL" | "PLANNING";

/** Inclusive calendar-day bounds of the evidence used by a calculation. */
export interface ComplianceAssessmentRange {
  readonly from: string;
  readonly through: string;
}

export interface ComplianceIssue {
  readonly workplaceRestMinimum?: number;
  readonly id: string;
  readonly severity: ComplianceSeverity;
  readonly kind: ComplianceKind;
  readonly rule: string;
  readonly title: string;
  readonly description: string;
  readonly relatedShiftIds: readonly string[];
  readonly date: string;
  readonly assessmentRanges?: readonly ComplianceAssessmentRange[];
  readonly facts?: ComplianceIssueFacts;
  readonly tariff?: TariffComplianceEvidence;
}

export interface MonthlyComplianceResult {
  readonly weekendAssessment?: PlanningWeekendAssessment;
  /** General limits of the check, without a finding or a missing user input. */
  readonly scopeNotes?: readonly ComplianceIssue[];
  readonly scopeCount?: number;
  readonly prerequisites?: readonly ComplianceIssue[];
  readonly prerequisiteCount?: number;
  readonly month: string;
  readonly issues: readonly ComplianceIssue[];
  readonly criticalCount: number;
  readonly warningCount: number;
  readonly infoCount: number;
  readonly affectedDates: readonly string[];
  /** Includes dependencies of checks that produced no finding. Not a clearance. */
  readonly assessmentRange?: ComplianceAssessmentRange;
}

export interface PremiumLine {
  /** Present on the dated calculation path for exact rule provenance. */
  readonly ruleId?: string;
  readonly key: string;
  readonly label: string;
  readonly minutes: number;
  readonly percentage: number;
  readonly hourlyRate: number;
  readonly flatHourlyRate?: boolean;
  readonly amount: number;
}

export interface ShiftPremiumBreakdown {
  readonly payrollTrace?: import("./net-pay-sfn").SfnShift;
  readonly shiftId: string;
  readonly date: string;
  readonly netMinutes: number;
  readonly premiumLines: readonly PremiumLine[];
  readonly overtimeBaseAmount: number;
  readonly overtimePremiumAmount: number;
  readonly totalAmount: number;
}

export interface TvoedAssessment {
  /** Optional calendar-estimate limitation; not a statutory finding. */
  readonly estimateNote?: string;
  readonly shiftWork: "DETECTED" | "REVIEW" | "NOT_DETECTED";
  readonly alternatingShiftWork: "DETECTED" | "REVIEW" | "NOT_DETECTED";
  readonly suggestedAllowance: AllowanceStatus;
  readonly evidence: readonly string[];
  readonly criteria: readonly TvoedAssessmentCriterion[];
  readonly requiresConfirmation: boolean;
}

export type TvoedWorkplaceCoverage = "UNKNOWN" | "AROUND_THE_CLOCK" | "NOT_AROUND_THE_CLOCK";
export type TvoedAssignment = "UNKNOWN" | "PERMANENT" | "TEMPORARY";

export interface TvoedWorkPatternSettings {
  readonly workplaceCoverage: TvoedWorkplaceCoverage;
  readonly assignment: TvoedAssignment;
  readonly updatedAt: string | null;
}

export interface SaveTvoedWorkPatternSettingsInput {
  readonly workplaceCoverage: TvoedWorkplaceCoverage;
  readonly assignment: TvoedAssignment;
}

export interface TvoedAssessmentCriterion {
  readonly key: "SHIFT_CHANGES" | "NIGHT_SHIFTS" | "AROUND_THE_CLOCK" | "ASSIGNMENT";
  readonly label: string;
  readonly detail: string;
  readonly state: "MET" | "OPEN" | "NOT_MET";
}

export interface SubstitutionBonusLine {
  readonly shiftId: string;
  readonly date: string;
  readonly amountCents: number;
}

export interface MonthlyPayEstimate {
  readonly substitutionBonuses?: readonly SubstitutionBonusLine[];
  readonly ownSalary?: {
    readonly basis: "monthly" | "hourly";
    readonly open?: Readonly<Partial<Record<"BASE" | "PREMIUMS", string>>>;
    readonly allowances: readonly {
      readonly id: string;
      readonly label: string;
      readonly amount: number;
    }[];
  };
  /** Explicit subtotal when only special-duty billing is incomplete; never a full gross/net basis. */
  readonly knownGrossAmount?: number;
  /** Tariff months used where rules for the payroll date are still missing. */
  readonly provisionalTariffMonths?: readonly string[];
  readonly absencePayAmount?: number;
  readonly absencePayNotes?: readonly string[];
  readonly absencePayDays?: readonly {
    readonly date: string;
    readonly type: string;
    readonly eventStart: string;
    readonly dailyRateCents: number;
    readonly manual: boolean;
  }[];
  readonly specialDutyAmount?: number;
  readonly specialDutyBreakdowns?: readonly import("./special-duty-pay").SpecialDutyPayLine[];
  readonly specialDutyNotes?: readonly string[];
  /** TV-UK compulsory time credit; excluded from the salary estimate. */
  readonly nightCompensatoryMinutes?: number;
  readonly month: string;
  readonly tariffLabel: string | null;
  readonly available: boolean;
  readonly fullTimeTableAmount: number | null;
  readonly personalBaseAmount: number | null;
  readonly shiftBreakdowns: readonly ShiftPremiumBreakdown[];
  readonly timePremiumAmount: number;
  readonly overtimeAmount: number;
  readonly allowanceAmount: number;
  readonly tvoedAllowanceAmount: number;
  readonly careAllowanceAmount: number;
  readonly estimatedGrossAmount: number | null;
  readonly assessment: TvoedAssessment;
  readonly confirmedAllowance: AllowanceStatus | null;
}

export interface SaveAppointmentInput {
  readonly id?: string;
  readonly expectedRevision?: number;
  readonly date: string;
  readonly title: string;
  readonly allDay: boolean;
  readonly startTime?: string | null;
  readonly endTime?: string | null;
  readonly color: string;
  readonly note?: string | null;
  readonly recurrence?: RecurrenceRule | null;
  readonly notification?: EntryNotification | null;
  readonly alarm?: EntryAlarm | null;
  readonly alarmEnabled?: boolean;
  readonly location?: EntryLocation | null;
}

export const TEST_SCENARIOS = [
  "NORMAL_ROTATION",
  "PREMIUM_MONTH",
  "COMPLIANCE_CASES",
  "UI_STRESS",
] as const;

export type TestScenario = (typeof TEST_SCENARIOS)[number];
export type TestRange = 1 | 3 | 12;

export interface TestRunRequest {
  readonly startMonth: string;
  readonly range: TestRange;
  readonly scenario: TestScenario;
}

export interface TestRunPreview {
  readonly request: TestRunRequest;
  readonly months: readonly string[];
  readonly existingEntryCount: number;
  readonly plannedShiftCount: number;
  readonly plannedAppointmentCount: number;
  readonly plannedDecisionCount: number;
  readonly backedUpMonths: readonly string[];
  readonly warnings: readonly string[];
}

export interface TestRunResult {
  readonly runId: string;
  readonly months: readonly string[];
  readonly shiftCount: number;
  readonly appointmentCount: number;
}

export interface TestBackupSummary {
  readonly month: string;
  readonly runId: string;
  readonly createdAt: string;
  readonly currentEntryCount: number;
}
