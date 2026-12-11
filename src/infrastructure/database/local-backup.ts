import {
  WORKING_TIME_TARGET_COLUMNS,
  mapWorkingTimeTargetRow,
} from "./working-time-target-repository";
import { NET_PAY_PROFILE_COLUMNS, mapNetPayProfileRow } from "./net-pay-profile-repository";
import {
  DRK_TRAINING_MONTH_CONFIRMATION_COLUMNS,
  mapDrkTrainingMonthConfirmationRow,
} from "./drk-training-month-confirmation-repository";
import {
  DRK_EMPLOYEE_MONTH_CONFIRMATION_COLUMNS,
  mapDrkEmployeeMonthConfirmationRow,
} from "./drk-employee-month-confirmation-repository";
import { TVOED_ANNEX_A_PREMIUM_FACTS_COLUMNS } from "./tvoed-annex-a-premium-facts-repository";
import { TVOED_SUE_ALLOWANCE_CONFIRMATION_COLUMNS } from "./tvoed-sue-allowance-confirmation-repository";
import { TVOED_SUE_MONTH_CONFIRMATION_COLUMNS } from "./tvoed-sue-month-confirmation-repository";
import { TVOED_ANNEX_A_MONTH_CONFIRMATION_COLUMNS } from "./tvoed-annex-a-month-confirmation-repository";
import { CARITAS_OVERTIME_COLUMNS } from "./caritas-overtime-repository";
import { CARITAS_MONTH_FACTS_COLUMNS } from "./caritas-month-facts-repository";
import { CARITAS_WORK_DAY_COLUMNS } from "./caritas-work-day-repository";
import { TVL_SHIFT_WORK_COLUMNS } from "./tvl-shift-work-repository";
import {
  TARIFF_ANNUAL_CLAIM_COLUMNS,
  mapTariffAnnualClaimRow,
} from "./tariff-annual-claim-repository";
import { validateSavedTariffAnnualClaims } from "@/domain/saved-tariff-annual-claim";
import { ANNUAL_PAYMENT_COLUMNS, mapAnnualPaymentRow } from "./annual-payment-repository";
import { validateSavedActualOwnAnnualPayments } from "@/domain/saved-annual-payment";
import { TRAINING_PROFILE_COLUMNS, SHIFT_TRAINING_COLUMNS } from "./training-repository";
import { PAID_ABSENCE_COLUMNS } from "./paid-absence-repository";
import { ALLOWANCE_DECISION_COLUMNS } from "./allowance-decision-repository";
import { OVERTIME_ALLOCATION_COLUMNS } from "./overtime-allocation-repository";
import canonicalize from "canonicalize";
import type { SQLiteDatabase } from "expo-sqlite";

import { USER_DATA_PREFERENCE_KEYS } from "@/infrastructure/database/preferences-repository";
import { withImmediateTransaction } from "@/infrastructure/database/transaction";
import { REMUNERATION_PROFILE_COLUMNS } from "./remuneration-profile-repository";

export const LOCAL_BACKUP_FORMAT = "lunashift-local-backup";
export const LOCAL_BACKUP_VERSION = 27;

type BackupScalar = string | number | null;
type BackupRow = Readonly<Record<string, BackupScalar>>;

export interface LocalBackupSnapshot {
  readonly databaseSchemaVersion: number;
  readonly workingTimeTargetSettings: readonly BackupRow[];
  readonly netPayProfiles: readonly BackupRow[];
  readonly profile: BackupRow | null;
  readonly remunerationProfiles: readonly BackupRow[];
  readonly allowanceDecisions: readonly BackupRow[];
  readonly overtimeAllocations: readonly BackupRow[];
  readonly paidAbsences: readonly BackupRow[];
  readonly trainingProfiles: readonly BackupRow[];
  readonly shiftTrainingDetails: readonly BackupRow[];
  readonly actualAnnualPayments: readonly BackupRow[];
  readonly tariffAnnualClaims: readonly BackupRow[];
  readonly tvlShiftWork: readonly BackupRow[];
  readonly caritasWorkDays: readonly BackupRow[];
  readonly caritasMonthFacts: readonly BackupRow[];
  readonly caritasOvertime: readonly BackupRow[];
  readonly tvoedAnnexAMonthConfirmations: readonly BackupRow[];
  readonly tvoedSueMonthConfirmations: readonly BackupRow[];
  readonly tvoedSueAllowanceConfirmations: readonly BackupRow[];
  readonly tvoedAnnexAPremiumFacts: readonly BackupRow[];
  readonly drkEmployeeMonthConfirmations: readonly BackupRow[];
  readonly drkTrainingMonthConfirmations: readonly BackupRow[];
  readonly templates: readonly BackupRow[];
  readonly shifts: readonly BackupRow[];
  readonly appointments: readonly BackupRow[];
  readonly monthlyTariffDecisions: readonly BackupRow[];
  readonly preferences: readonly BackupRow[];
}

interface UnsignedLocalBackupDocument {
  readonly format: typeof LOCAL_BACKUP_FORMAT;
  readonly version:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | 16
    | 17
    | 18
    | 19
    | 20
    | 21
    | 22
    | 23
    | 24
    | 25
    | 26
    | typeof LOCAL_BACKUP_VERSION;
  readonly createdAt: string;
  readonly appVersion: string | null;
  readonly databaseSchemaVersion: number;
  readonly data: {
    readonly workingTimeTargetSettings: readonly BackupRow[];
    readonly netPayProfiles: readonly BackupRow[];
    readonly profile: BackupRow | null;
    readonly remunerationProfiles: readonly BackupRow[];
    readonly allowanceDecisions: readonly BackupRow[];
    readonly overtimeAllocations: readonly BackupRow[];
    readonly paidAbsences: readonly BackupRow[];
    readonly trainingProfiles: readonly BackupRow[];
    readonly shiftTrainingDetails: readonly BackupRow[];
    readonly actualAnnualPayments: readonly BackupRow[];
    readonly tariffAnnualClaims: readonly BackupRow[];
    readonly tvlShiftWork: readonly BackupRow[];
    readonly caritasWorkDays: readonly BackupRow[];
    readonly caritasMonthFacts: readonly BackupRow[];
    readonly caritasOvertime: readonly BackupRow[];
    readonly tvoedAnnexAMonthConfirmations: readonly BackupRow[];
    readonly tvoedSueMonthConfirmations: readonly BackupRow[];
    readonly tvoedSueAllowanceConfirmations: readonly BackupRow[];
    readonly tvoedAnnexAPremiumFacts: readonly BackupRow[];
    readonly drkEmployeeMonthConfirmations: readonly BackupRow[];
    readonly drkTrainingMonthConfirmations: readonly BackupRow[];
    readonly templates: readonly BackupRow[];
    readonly shifts: readonly BackupRow[];
    readonly appointments: readonly BackupRow[];
    readonly monthlyTariffDecisions: readonly BackupRow[];
    readonly preferences: readonly BackupRow[];
  };
}

export interface LocalBackupDocument extends UnsignedLocalBackupDocument {
  readonly integrity: {
    readonly algorithm: "SHA-256";
    readonly canonicalization: "RFC8785";
    readonly scope: "document-without-integrity";
    readonly value: string;
  };
}

export interface CreatedLocalBackup {
  readonly document: LocalBackupDocument;
  readonly fileName: string;
  readonly serialized: string;
}

export class LocalBackupBlockedError extends Error {
  constructor() {
    super(
      "Im Testlabor ist noch ein Testlauf offen. Stelle zuerst das Original wieder her oder übernimm die Testdaten.",
    );
    this.name = "LocalBackupBlockedError";
  }
}

export async function loadLocalBackupSnapshot(db: SQLiteDatabase): Promise<LocalBackupSnapshot> {
  return withImmediateTransaction(db, readLocalBackupSnapshotInTransaction);
}

/** Caller owns the immediate transaction; used for atomic cloud compare-and-apply. */
export async function readLocalBackupSnapshotInTransaction(
  transaction: SQLiteDatabase,
): Promise<LocalBackupSnapshot> {
  const openTestRun = await transaction.getFirstAsync<{ readonly month: string }>(
    "SELECT month FROM dev_test_backups ORDER BY month LIMIT 1",
  );
  if (openTestRun !== null) throw new LocalBackupBlockedError();

  const schema = await transaction.getFirstAsync<{ readonly version: number }>(
    "SELECT MAX(version) AS version FROM schema_migrations",
  );
  if (schema === null || !Number.isInteger(schema.version) || schema.version < 1) {
    throw new Error("Die lokale Datenbankversion konnte nicht bestimmt werden.");
  }

  const profile = await transaction.getFirstAsync<BackupRow>(
    `SELECT id,federal_state,weekly_minutes,time_zone,pay_group,pay_level,tariff_sector,
              full_time_weekly_minutes,holiday_region,tariff_region,
              regular_rotating_night_work,sunday_holiday_work_eligible,
              all_employment_work_recorded,industry,manual_monthly_gross_cents,
              display_name,employer_name,
              created_at,updated_at
         FROM user_profile
        WHERE id='singleton'`,
  );
  const workingTimeTargetSettings = await transaction.getAllAsync<BackupRow>(
    `SELECT ${WORKING_TIME_TARGET_COLUMNS.join(",")} FROM working_time_target_settings`,
  );
  workingTimeTargetSettings.forEach(mapWorkingTimeTargetRow);
  if (profile === null && workingTimeTargetSettings.length > 0)
    throw new Error("Das Arbeitsprofil zu den Sollzeitangaben fehlt.");
  const netPayProfiles = await transaction.getAllAsync<BackupRow>(
    `SELECT ${NET_PAY_PROFILE_COLUMNS.join(",")} FROM net_pay_profiles ORDER BY month`,
  );
  netPayProfiles.forEach(mapNetPayProfileRow);
  if (profile === null && netPayProfiles.length > 0)
    throw new Error("Das Arbeitsprofil für gespeicherte Netto-Angaben fehlt.");
  const remunerationProfiles = await transaction.getAllAsync<BackupRow>(
    "SELECT " +
      REMUNERATION_PROFILE_COLUMNS.join(",") +
      " FROM remuneration_profiles ORDER BY effective_from",
  );
  const allowanceDecisions = await transaction.getAllAsync<BackupRow>(
    "SELECT " +
      ALLOWANCE_DECISION_COLUMNS.join(",") +
      " FROM scoped_allowance_decisions ORDER BY month",
  );
  const overtimeAllocations = await transaction.getAllAsync<BackupRow>(
    "SELECT " +
      OVERTIME_ALLOCATION_COLUMNS.join(",") +
      " FROM overtime_allocations ORDER BY shift_id",
  );
  const paidAbsences = await transaction.getAllAsync<BackupRow>(
    "SELECT " + PAID_ABSENCE_COLUMNS.join(",") + " FROM paid_absences ORDER BY shift_id",
  );
  const trainingProfiles = await transaction.getAllAsync<BackupRow>(
    "SELECT " +
      TRAINING_PROFILE_COLUMNS.join(",") +
      " FROM training_profiles ORDER BY effective_from",
  );
  const shiftTrainingDetails = await transaction.getAllAsync<BackupRow>(
    "SELECT " + SHIFT_TRAINING_COLUMNS.join(",") + " FROM shift_training_details ORDER BY shift_id",
  );
  const actualAnnualPayments = await transaction.getAllAsync<BackupRow>(
    "SELECT " +
      ANNUAL_PAYMENT_COLUMNS.join(",") +
      " FROM actual_annual_payments ORDER BY entitlement_year,payment_id",
  );
  validateSavedActualOwnAnnualPayments(actualAnnualPayments.map(mapAnnualPaymentRow));
  const tariffAnnualClaims = await transaction.getAllAsync<BackupRow>(
    "SELECT " +
      TARIFF_ANNUAL_CLAIM_COLUMNS.join(",") +
      " FROM tariff_annual_claims ORDER BY entitlement_year,claim_id",
  );
  validateSavedTariffAnnualClaims(tariffAnnualClaims.map(mapTariffAnnualClaimRow));
  const tvlShiftWork = await transaction.getAllAsync<BackupRow>(
    `SELECT ${TVL_SHIFT_WORK_COLUMNS.join(",")} FROM tvl_shift_work ORDER BY shift_id,profile_effective_from`,
  );
  const caritasWorkDays = await transaction.getAllAsync<BackupRow>(
    `SELECT ${CARITAS_WORK_DAY_COLUMNS.join(",")} FROM caritas_work_days ORDER BY shift_id,date`,
  );
  const caritasMonthFacts = await transaction.getAllAsync<BackupRow>(
    `SELECT ${CARITAS_MONTH_FACTS_COLUMNS.join(",")} FROM caritas_month_facts ORDER BY month`,
  );
  const caritasOvertime = await transaction.getAllAsync<BackupRow>(
    `SELECT ${CARITAS_OVERTIME_COLUMNS.join(",")} FROM caritas_overtime ORDER BY shift_id`,
  );
  const tvoedAnnexAMonthConfirmations = await transaction.getAllAsync<BackupRow>(
    `SELECT ${TVOED_ANNEX_A_MONTH_CONFIRMATION_COLUMNS.join(",")} FROM tvoed_annex_a_month_confirmations ORDER BY month`,
  );
  const tvoedSueMonthConfirmations = await transaction.getAllAsync<BackupRow>(
    `SELECT ${TVOED_SUE_MONTH_CONFIRMATION_COLUMNS.join(",")} FROM tvoed_sue_month_confirmations ORDER BY month`,
  );
  const tvoedSueAllowanceConfirmations = await transaction.getAllAsync<BackupRow>(
    `SELECT ${TVOED_SUE_ALLOWANCE_CONFIRMATION_COLUMNS.join(",")} FROM tvoed_sue_allowance_confirmations ORDER BY month`,
  );
  const tvoedAnnexAPremiumFacts = await transaction.getAllAsync<BackupRow>(
    `SELECT ${TVOED_ANNEX_A_PREMIUM_FACTS_COLUMNS.join(",")} FROM tvoed_annex_a_premium_facts ORDER BY month`,
  );
  const drkEmployeeMonthConfirmations = await transaction.getAllAsync<BackupRow>(
    `SELECT ${DRK_EMPLOYEE_MONTH_CONFIRMATION_COLUMNS.join(",")} FROM drk_employee_month_confirmations ORDER BY month`,
  );
  drkEmployeeMonthConfirmations.forEach(mapDrkEmployeeMonthConfirmationRow);
  const drkTrainingMonthConfirmations = await transaction.getAllAsync<BackupRow>(
    `SELECT ${DRK_TRAINING_MONTH_CONFIRMATION_COLUMNS.join(",")} FROM drk_training_month_confirmations ORDER BY month`,
  );
  drkTrainingMonthConfirmations.forEach(mapDrkTrainingMonthConfirmationRow);
  const templates = await transaction.getAllAsync<BackupRow>(
    `SELECT id,name,type,start_time,end_time,break_minutes,color,symbol,sort_order,
              all_day,notification_json,alarm_json,location_json,special_duty_json,revision,created_at,updated_at,deleted_at
         FROM shift_templates
        ORDER BY sort_order,id`,
  );
  const shifts = await transaction.getAllAsync<BackupRow>(
    `SELECT id,date,template_id,title,type,all_day,start_time,end_time,break_minutes,
              color,symbol,note,notification_json,alarm_enabled,alarm_json,location_json,
              overtime_minutes,tariff_overtime_confirmed,holiday_premium_mode,special_duty_json,absence_pay_json,
              substitution_bonus_cents,
              revision,created_at,updated_at,deleted_at
         FROM shift_entries
        ORDER BY date,id`,
  );
  const appointments = await transaction.getAllAsync<BackupRow>(
    `SELECT id,date,title,all_day,start_time,end_time,color,note,
              recurrence_frequency,recurrence_interval,notification_json,alarm_enabled,alarm_json,location_json,
              revision,created_at,updated_at,deleted_at
         FROM appointments
        ORDER BY date,id`,
  );
  const monthlyTariffDecisions = await transaction.getAllAsync<BackupRow>(
    `SELECT month,allowance_status,revision,confirmed_at,updated_at
         FROM monthly_tariff_decisions
        ORDER BY month`,
  );
  const placeholders = USER_DATA_PREFERENCE_KEYS.map(() => "?").join(",");
  const preferences = await transaction.getAllAsync<BackupRow>(
    `SELECT key,value,updated_at
         FROM app_preferences
        WHERE key IN (${placeholders})
        ORDER BY key`,
    ...USER_DATA_PREFERENCE_KEYS,
  );

  return Object.freeze({
    databaseSchemaVersion: schema.version,
    workingTimeTargetSettings: Object.freeze(workingTimeTargetSettings.map(Object.freeze)),
    netPayProfiles: Object.freeze(netPayProfiles.map(Object.freeze)),
    profile: profile === null ? null : Object.freeze(profile),
    remunerationProfiles: Object.freeze(remunerationProfiles.map(Object.freeze)),
    allowanceDecisions: Object.freeze(allowanceDecisions.map(Object.freeze)),
    overtimeAllocations: Object.freeze(overtimeAllocations.map(Object.freeze)),
    paidAbsences: Object.freeze(paidAbsences.map(Object.freeze)),
    trainingProfiles: Object.freeze(trainingProfiles.map(Object.freeze)),
    shiftTrainingDetails: Object.freeze(shiftTrainingDetails.map(Object.freeze)),
    actualAnnualPayments: Object.freeze(actualAnnualPayments.map(Object.freeze)),
    tariffAnnualClaims: Object.freeze(tariffAnnualClaims.map(Object.freeze)),
    tvlShiftWork: Object.freeze(tvlShiftWork.map(Object.freeze)),
    caritasWorkDays: Object.freeze(caritasWorkDays.map(Object.freeze)),
    caritasMonthFacts: Object.freeze(caritasMonthFacts.map(Object.freeze)),
    caritasOvertime: Object.freeze(caritasOvertime.map(Object.freeze)),
    tvoedAnnexAMonthConfirmations: Object.freeze(tvoedAnnexAMonthConfirmations.map(Object.freeze)),
    tvoedSueMonthConfirmations: Object.freeze(tvoedSueMonthConfirmations.map(Object.freeze)),
    tvoedSueAllowanceConfirmations: Object.freeze(
      tvoedSueAllowanceConfirmations.map(Object.freeze),
    ),
    tvoedAnnexAPremiumFacts: Object.freeze(tvoedAnnexAPremiumFacts.map(Object.freeze)),
    drkEmployeeMonthConfirmations: Object.freeze(drkEmployeeMonthConfirmations.map(Object.freeze)),
    drkTrainingMonthConfirmations: Object.freeze(drkTrainingMonthConfirmations.map(Object.freeze)),
    templates: Object.freeze(templates.map(Object.freeze)),
    shifts: Object.freeze(shifts.map(Object.freeze)),
    appointments: Object.freeze(appointments.map(Object.freeze)),
    monthlyTariffDecisions: Object.freeze(monthlyTariffDecisions.map(Object.freeze)),
    preferences: Object.freeze(preferences.map(Object.freeze)),
  });
}

export async function createLocalBackupDocument(
  snapshot: LocalBackupSnapshot,
  input: {
    readonly appVersion: string | null;
    readonly createdAt: Date;
    readonly sha256: (value: string) => Promise<string>;
  },
): Promise<CreatedLocalBackup> {
  snapshot.workingTimeTargetSettings.forEach(mapWorkingTimeTargetRow);
  if (
    snapshot.workingTimeTargetSettings.length > 1 ||
    (snapshot.profile === null && snapshot.workingTimeTargetSettings.length > 0)
  )
    throw new Error("Ungültige Sollzeitangaben im Backup.");
  snapshot.netPayProfiles.forEach(mapNetPayProfileRow);
  const createdAt = input.createdAt.toISOString();
  const unsigned: UnsignedLocalBackupDocument = Object.freeze({
    format: LOCAL_BACKUP_FORMAT,
    version: LOCAL_BACKUP_VERSION,
    createdAt,
    appVersion: input.appVersion,
    databaseSchemaVersion: snapshot.databaseSchemaVersion,
    data: Object.freeze({
      workingTimeTargetSettings: snapshot.workingTimeTargetSettings,
      netPayProfiles: snapshot.netPayProfiles,
      profile: snapshot.profile,
      remunerationProfiles: snapshot.remunerationProfiles,
      allowanceDecisions: snapshot.allowanceDecisions,
      overtimeAllocations: snapshot.overtimeAllocations,
      paidAbsences: snapshot.paidAbsences,
      trainingProfiles: snapshot.trainingProfiles,
      shiftTrainingDetails: snapshot.shiftTrainingDetails,
      actualAnnualPayments: snapshot.actualAnnualPayments,
      tariffAnnualClaims: snapshot.tariffAnnualClaims,
      tvlShiftWork: snapshot.tvlShiftWork,
      caritasWorkDays: snapshot.caritasWorkDays,
      caritasMonthFacts: snapshot.caritasMonthFacts,
      caritasOvertime: snapshot.caritasOvertime,
      tvoedAnnexAMonthConfirmations: snapshot.tvoedAnnexAMonthConfirmations,
      tvoedSueMonthConfirmations: snapshot.tvoedSueMonthConfirmations,
      tvoedSueAllowanceConfirmations: snapshot.tvoedSueAllowanceConfirmations,
      tvoedAnnexAPremiumFacts: snapshot.tvoedAnnexAPremiumFacts,
      drkEmployeeMonthConfirmations: snapshot.drkEmployeeMonthConfirmations,
      drkTrainingMonthConfirmations: snapshot.drkTrainingMonthConfirmations,
      templates: snapshot.templates,
      shifts: snapshot.shifts,
      appointments: snapshot.appointments,
      monthlyTariffDecisions: snapshot.monthlyTariffDecisions,
      preferences: snapshot.preferences,
    }),
  });
  const canonical = canonicalize(unsigned);
  if (canonical === undefined) {
    throw new Error("Das Backup konnte nicht eindeutig serialisiert werden.");
  }
  const checksum = await input.sha256(canonical);
  if (!/^[a-f\d]{64}$/iu.test(checksum)) {
    throw new Error("Der Backup-Prüfwert ist ungültig.");
  }
  const document: LocalBackupDocument = Object.freeze({
    ...unsigned,
    integrity: Object.freeze({
      algorithm: "SHA-256",
      canonicalization: "RFC8785",
      scope: "document-without-integrity",
      value: checksum.toLowerCase(),
    }),
  });
  const fileTimestamp = createdAt.replace(/\.\d{3}Z$/u, "Z").replaceAll(":", "-");

  return Object.freeze({
    document,
    fileName: `LUNA-Shift-Backup-${fileTimestamp}.json`,
    serialized: `${JSON.stringify(document, null, 2)}\n`,
  });
}
