import { validateAbsencePay } from "@/domain/absence-pay";
import { validateSpecialDuty, validateDutyParent } from "@/domain/special-duty";
import { validateDevTraining } from "./dev-training-backup";
import type { ShiftTrainingRow } from "./training-repository";
import {
  validateDevRemunerationBackup,
  type DevRemunerationBackup,
} from "./dev-remuneration-backup";
export const DEV_BACKUP_VERSION = 19;

export interface RawShiftRow {
  id: string;
  date: string;
  template_id: string | null;
  title: string;
  type: string;
  all_day: number;
  start_time: string | null;
  end_time: string | null;
  break_minutes: number;
  color: string;
  symbol: string;
  note: string | null;
  notification_json: string | null;
  alarm_enabled: number;
  alarm_json: string | null;
  location_json: string | null;
  overtime_minutes: number;
  tariff_overtime_confirmed: number;
  holiday_premium_mode: string;
  absence_pay_json?: string | null;
  special_duty_json?: string | null;
  substitution_bonus_cents?: number;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  test_run_id: string | null;
}

export interface RawAppointmentRow {
  id: string;
  date: string;
  title: string;
  all_day: number;
  start_time: string | null;
  end_time: string | null;
  color: string;
  note: string | null;
  recurrence_frequency: string | null;
  recurrence_interval: number | null;
  notification_json: string | null;
  alarm_enabled: number;
  alarm_json: string | null;
  location_json: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  test_run_id: string | null;
}

export interface RawDecisionRow {
  month: string;
  allowance_status: string;
  revision: number;
  confirmed_at: string;
  updated_at: string;
}

export interface BackupPayload {
  version: typeof DEV_BACKUP_VERSION;
  month: string;
  counts: {
    appointments: number;
    decisions: 0 | 1;
    shifts: number;
  };
  shifts: RawShiftRow[];
  appointments: RawAppointmentRow[];
  decision: RawDecisionRow | null;
  remuneration: DevRemunerationBackup;
  training: readonly ShiftTrainingRow[];
}

type UnknownRecord = Record<string, unknown>;

const SHIFT_TYPES = new Set([
  "EARLY",
  "LATE",
  "NIGHT",
  "DAY",
  "TRAINING",
  "VACATION",
  "SICK",
  "FREE",
  "CUSTOM",
]);
const PREMIUM_MODES = new Set(["WITH_TIME_OFF", "WITHOUT_TIME_OFF"]);
const RECURRENCE_FREQUENCIES = new Set(["DAY", "WEEK", "MONTH", "YEAR"]);
const ALLOWANCE_STATUSES = new Set([
  "NONE",
  "SHIFT_MONTHLY",
  "SHIFT_HOURLY",
  "ALTERNATING_MONTHLY",
  "ALTERNATING_HOURLY",
]);

function invalid(reason: string): never {
  throw new Error(`Das Testlabor-Backup ist ungültig: ${reason}.`);
}

function record(value: unknown, label: string): UnknownRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(label);
  }
  return value as UnknownRecord;
}

function stringValue(row: UnknownRecord, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || value.length === 0) invalid(key);
  return value;
}

function nullableString(row: UnknownRecord, key: string): string | null {
  const value = row[key];
  if (value !== null && typeof value !== "string") invalid(key);
  return value;
}

function integerValue(row: UnknownRecord, key: string, minimum = 0): number {
  const value = row[key];
  if (!Number.isSafeInteger(value) || (value as number) < minimum) invalid(key);
  return value as number;
}

function versionedInteger(
  row: UnknownRecord,
  key: string,
  currentPayload: boolean,
  fallback: number,
): number {
  if (!currentPayload && row[key] === undefined) return fallback;
  return integerValue(row, key);
}

function versionedNullableString(
  row: UnknownRecord,
  key: string,
  currentPayload: boolean,
): string | null {
  if (!currentPayload && row[key] === undefined) return null;
  return nullableString(row, key);
}

function assertDateInMonth(date: string, month: string): void {
  if (!/^\d{4}-(0[1-9]|1[0-2])-([012]\d|3[01])$/.test(date) || !date.startsWith(`${month}-`)) {
    invalid("Monatszuordnung");
  }
}

function validateShift(value: unknown, month: string, currentPayload: boolean): RawShiftRow {
  const row = record(value, "Dienst");
  const date = stringValue(row, "date");
  assertDateInMonth(date, month);
  if (!SHIFT_TYPES.has(stringValue(row, "type"))) invalid("Diensttyp");
  if (!PREMIUM_MODES.has(stringValue(row, "holiday_premium_mode"))) {
    invalid("Feiertagsmodus");
  }
  const absenceJson = versionedNullableString(row, "absence_pay_json", false);
  validateAbsencePay(
    absenceJson === null ? null : JSON.parse(absenceJson),
    stringValue(row, "type"),
    date,
  );
  const dutyJson = row.special_duty_json;
  if (dutyJson !== undefined && dutyJson !== null && typeof dutyJson !== "string")
    throw new Error("Ungültige Sonderdienstdaten im Backup.");
  const duty = validateSpecialDuty(dutyJson ? JSON.parse(dutyJson as string) : null);
  validateDutyParent(duty, {
    date: row.date as string,
    type: row.type as string,
    allDay: row.all_day === 1,
    startTime: row.start_time as string,
    endTime: row.end_time as string,
    breakMinutes: row.break_minutes as number,
  });
  const allDay = versionedInteger(row, "all_day", currentPayload, 0);
  if (allDay !== 0 && allDay !== 1) invalid("Ganztagsstatus");
  const alarmEnabled = row.alarm_enabled === undefined ? 0 : integerValue(row, "alarm_enabled");
  if (alarmEnabled !== 0 && alarmEnabled !== 1) invalid("Weckerstatus");
  const tariffOvertimeConfirmed =
    row.tariff_overtime_confirmed === undefined
      ? 0
      : integerValue(row, "tariff_overtime_confirmed");
  if (tariffOvertimeConfirmed !== 0 && tariffOvertimeConfirmed !== 1) {
    invalid("Tarifüberstundenstatus");
  }
  const substitutionBonus =
    row.substitution_bonus_cents == null ? null : integerValue(row, "substitution_bonus_cents", 0);
  if (
    substitutionBonus !== null &&
    (substitutionBonus > 10_000_000 || ["FREE", "SICK", "VACATION"].includes(String(row.type)))
  ) {
    invalid("Einspringzulage");
  }
  return {
    id: stringValue(row, "id"),
    date,
    template_id: nullableString(row, "template_id"),
    title: stringValue(row, "title"),
    type: stringValue(row, "type"),
    all_day: allDay,
    start_time: nullableString(row, "start_time"),
    end_time: nullableString(row, "end_time"),
    break_minutes: integerValue(row, "break_minutes"),
    color: stringValue(row, "color"),
    symbol: stringValue(row, "symbol"),
    note: nullableString(row, "note"),
    notification_json: versionedNullableString(row, "notification_json", currentPayload),
    alarm_enabled: alarmEnabled,
    alarm_json: versionedNullableString(row, "alarm_json", false),
    location_json: versionedNullableString(row, "location_json", currentPayload),
    overtime_minutes: integerValue(row, "overtime_minutes"),
    tariff_overtime_confirmed: tariffOvertimeConfirmed,
    holiday_premium_mode: stringValue(row, "holiday_premium_mode"),
    absence_pay_json: absenceJson,
    special_duty_json: (dutyJson as string | null) ?? null,
    ...(substitutionBonus === null ? {} : { substitution_bonus_cents: substitutionBonus }),
    revision: integerValue(row, "revision", 1),
    created_at: stringValue(row, "created_at"),
    updated_at: stringValue(row, "updated_at"),
    deleted_at: nullableString(row, "deleted_at"),
    test_run_id: nullableString(row, "test_run_id"),
  };
}

function validateAppointment(
  value: unknown,
  month: string,
  currentPayload: boolean,
): RawAppointmentRow {
  const row = record(value, "Termin");
  const date = stringValue(row, "date");
  assertDateInMonth(date, month);
  const allDay = integerValue(row, "all_day");
  if (allDay !== 0 && allDay !== 1) invalid("Ganztagsstatus");
  const alarmEnabled = row.alarm_enabled === undefined ? 0 : integerValue(row, "alarm_enabled");
  if (alarmEnabled !== 0 && (alarmEnabled !== 1 || allDay === 1)) invalid("Weckerstatus");
  const recurrenceFrequency = versionedNullableString(row, "recurrence_frequency", currentPayload);
  const recurrenceInterval =
    !currentPayload && row.recurrence_interval === undefined
      ? null
      : row.recurrence_interval === null
        ? null
        : integerValue(row, "recurrence_interval", 1);
  if (
    (recurrenceFrequency === null) !== (recurrenceInterval === null) ||
    (recurrenceFrequency !== null && !RECURRENCE_FREQUENCIES.has(recurrenceFrequency))
  ) {
    invalid("Terminserie");
  }
  return {
    id: stringValue(row, "id"),
    date,
    title: stringValue(row, "title"),
    all_day: allDay,
    start_time: nullableString(row, "start_time"),
    end_time: nullableString(row, "end_time"),
    color: stringValue(row, "color"),
    note: nullableString(row, "note"),
    alarm_enabled: alarmEnabled,
    alarm_json: versionedNullableString(row, "alarm_json", false),
    recurrence_frequency: recurrenceFrequency,
    recurrence_interval: recurrenceInterval,
    notification_json: versionedNullableString(row, "notification_json", currentPayload),
    location_json: versionedNullableString(row, "location_json", currentPayload),
    revision: integerValue(row, "revision", 1),
    created_at: stringValue(row, "created_at"),
    updated_at: stringValue(row, "updated_at"),
    deleted_at: nullableString(row, "deleted_at"),
    test_run_id: nullableString(row, "test_run_id"),
  };
}

function validateDecision(value: unknown, month: string): RawDecisionRow | null {
  if (value === null) return null;
  const row = record(value, "Tarifentscheidung");
  if (stringValue(row, "month") !== month) invalid("Tarifmonat");
  if (!ALLOWANCE_STATUSES.has(stringValue(row, "allowance_status"))) {
    invalid("Tarifstatus");
  }
  integerValue(row, "revision", 1);
  stringValue(row, "confirmed_at");
  stringValue(row, "updated_at");
  return row as unknown as RawDecisionRow;
}

function assertUniqueIds(rows: readonly { id: string }[], label: string): void {
  if (new Set(rows.map((row) => row.id)).size !== rows.length) invalid(label);
}

function normalizePayload(value: unknown, expectedMonth: string): BackupPayload {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(expectedMonth)) invalid("Monat");
  const payload = record(value, "Format");
  const sourceShifts = payload.shifts;
  const sourceAppointments = payload.appointments;
  if (!Array.isArray(sourceShifts) || !Array.isArray(sourceAppointments)) {
    invalid("Datensatzlisten");
  }
  const hasVersion = (minimum: number) =>
    typeof payload.version === "number" &&
    Number.isInteger(payload.version) &&
    payload.version >= minimum &&
    payload.version <= DEV_BACKUP_VERSION;
  const currentPayload = hasVersion(3);
  const shifts = sourceShifts.map((row) => validateShift(row, expectedMonth, currentPayload));
  if (
    !hasVersion(17) &&
    shifts.some((row) => row.special_duty_json && JSON.parse(row.special_duty_json).version === 2)
  )
    invalid("Bereitschaftsgrundlage passt nicht zur Version");
  if (
    !hasVersion(18) &&
    shifts.some((row) => row.special_duty_json && JSON.parse(row.special_duty_json).version === 3)
  )
    invalid("Pausenlage passt nicht zur Version");
  const appointments = sourceAppointments.map((row) =>
    validateAppointment(row, expectedMonth, currentPayload),
  );
  for (const row of [...shifts, ...appointments]) {
    if (row.alarm_json === null) continue;
    if (!hasVersion(19) || !row.alarm_enabled || row.all_day) invalid("Wecker");
    try {
      const alarm = record(JSON.parse(row.alarm_json), "Wecker");
      if (
        Object.keys(alarm).length !== 1 ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(stringValue(alarm, "time"))
      )
        invalid("Weckzeit");
    } catch {
      invalid("Weckzeit");
    }
  }
  const decision = validateDecision(payload.decision, expectedMonth);
  assertUniqueIds(shifts, "doppelte Dienst-ID");
  assertUniqueIds(appointments, "doppelte Termin-ID");

  if (payload.version !== undefined) {
    if (!hasVersion(1) || payload.month !== expectedMonth) {
      invalid("Version oder Monat");
    }
    const counts = record(payload.counts, "Zeilenanzahlen");
    if (
      counts.shifts !== shifts.length ||
      counts.appointments !== appointments.length ||
      counts.decisions !== (decision === null ? 0 : 1)
    ) {
      invalid("Zeilenanzahlen");
    }
  }

  if (!hasVersion(4) && payload.remuneration !== undefined)
    invalid("Vergütungsformat passt nicht zur Version");
  if (!hasVersion(6) && payload.training !== undefined)
    invalid("Schul-/Pausenformat passt nicht zur Version");
  const remuneration = validateDevRemunerationBackup(
    hasVersion(4) ? payload.remuneration : { allowanceDecision: null, overtimeAllocations: [] },
    shifts,
    expectedMonth,
    hasVersion(5),
    hasVersion(7),
    hasVersion(8),
    hasVersion(9),
    hasVersion(10),
    hasVersion(11),
    hasVersion(12),
    hasVersion(13),
    hasVersion(14),
    hasVersion(15),
    hasVersion(16),
  );
  const training = validateDevTraining(hasVersion(6) ? payload.training : [], shifts);
  return {
    version: DEV_BACKUP_VERSION,
    month: expectedMonth,
    counts: {
      appointments: appointments.length,
      decisions: decision === null ? 0 : 1,
      shifts: shifts.length,
    },
    shifts,
    appointments,
    decision,
    remuneration,
    training,
  };
}

export function createDevBackupPayload(
  month: string,
  data: Pick<BackupPayload, "appointments" | "decision" | "shifts" | "remuneration" | "training">,
): BackupPayload {
  return normalizePayload(
    {
      ...data,
      counts: {
        appointments: data.appointments.length,
        decisions: data.decision === null ? 0 : 1,
        shifts: data.shifts.length,
      },
      month,
      version: DEV_BACKUP_VERSION,
    },
    month,
  );
}

export function parseDevBackupPayload(serialized: string, expectedMonth: string): BackupPayload {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    invalid("JSON");
  }
  return normalizePayload(value, expectedMonth);
}
