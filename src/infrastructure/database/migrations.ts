import { migrateSpecialDuties } from "./migration-35-special-duties";
import { migrateWorkingTimeTarget } from "./migration-34-working-time-target";
import { migrateCalendarSharing } from "./calendar-sharing-repository";
import { migrateNetPayProfiles } from "./migration-32-net-pay-profiles";
import { migrateDrkTrainingMonthConfirmations } from "./migration-31-drk-training-month-confirmations";
import { migrateDrkEmployeeMonthConfirmations } from "./migration-30-drk-employee-month-confirmations";
import { migrateTvoedAnnexAPremiumFacts } from "./migration-29-tvoed-annex-a-premium-facts";
import { migrateTvoedSueAllowanceConfirmations } from "./migration-28-tvoed-sue-allowance-confirmations";
import { migrateTvoedSueMonthConfirmations } from "./migration-27-tvoed-sue-month-confirmations";
import { migrateTvoedAnnexAMonthConfirmations } from "./migration-26-tvoed-annex-a-month-confirmations";
import { migrateCaritasOvertime } from "./migration-25-caritas-overtime";
import { migrateCaritasMonthFacts } from "./migration-24-caritas-month-facts";
import { migrateCaritasWorkDay } from "./migration-23-caritas-work-day";
import { migrateTvlShiftWork } from "./migration-22-tvl-shift-work";
import { migrateTariffAnnualClaims } from "./migration-21-tariff-annual-claims";
import type { SQLiteDatabase } from "expo-sqlite";
import { withImmediateTransaction } from "./transaction";

export const LATEST_DATABASE_SCHEMA_VERSION = 39;

const MIGRATION_1 = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_profile (
  id TEXT PRIMARY KEY NOT NULL CHECK (id = 'singleton'),
  federal_state TEXT NOT NULL,
  weekly_minutes INTEGER NOT NULL CHECK (weekly_minutes BETWEEN 60 AND 4800),
  time_zone TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shift_templates (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  type TEXT NOT NULL CHECK (type IN ('EARLY','LATE','NIGHT','DAY','TRAINING','CUSTOM')),
  start_time TEXT NOT NULL CHECK (length(start_time) = 5),
  end_time TEXT NOT NULL CHECK (length(end_time) = 5),
  break_minutes INTEGER NOT NULL CHECK (break_minutes BETWEEN 0 AND 1440),
  color TEXT NOT NULL CHECK (length(color) = 7),
  symbol TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS shift_entries (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL CHECK (length(date) = 10),
  template_id TEXT,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  type TEXT NOT NULL CHECK (type IN ('EARLY','LATE','NIGHT','DAY','TRAINING','VACATION','SICK','FREE','CUSTOM')),
  start_time TEXT,
  end_time TEXT,
  break_minutes INTEGER NOT NULL CHECK (break_minutes BETWEEN 0 AND 1440),
  color TEXT NOT NULL CHECK (length(color) = 7),
  symbol TEXT NOT NULL,
  note TEXT,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  FOREIGN KEY (template_id) REFERENCES shift_templates(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK (
    (type IN ('VACATION','SICK','FREE') AND start_time IS NULL AND end_time IS NULL AND break_minutes = 0)
    OR
    (type IN ('EARLY','LATE','NIGHT','DAY','TRAINING','CUSTOM') AND length(start_time) = 5 AND length(end_time) = 5 AND start_time <> end_time)
  )
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL CHECK (length(date) = 10),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  all_day INTEGER NOT NULL CHECK (all_day IN (0,1)),
  start_time TEXT,
  end_time TEXT,
  color TEXT NOT NULL CHECK (length(color) = 7),
  note TEXT,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK (
    (all_day = 1 AND start_time IS NULL AND end_time IS NULL)
    OR
    (all_day = 0 AND length(start_time) = 5 AND length(end_time) = 5 AND end_time > start_time)
  )
);

CREATE INDEX IF NOT EXISTS idx_shift_entries_date_active
  ON shift_entries(date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_appointments_date_active
  ON appointments(date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shift_templates_order_active
  ON shift_templates(sort_order) WHERE deleted_at IS NULL;
`;

const DEFAULT_TEMPLATES = [
  ["default-early", "Früh", "EARLY", "06:00", "14:12", 30, "#4FCB68", "rise", 10],
  ["default-late", "Spät", "LATE", "13:18", "21:30", 30, "#F05C68", "sun", 20],
  ["default-night", "Nacht", "NIGHT", "21:00", "07:30", 60, "#F2A93B", "moon", 30],
  ["default-day", "Tag", "DAY", "08:00", "16:12", 30, "#31A7C3", "home", 40],
  ["default-vacation", "Urlaub", "VACATION", null, null, 0, "#858A8E", "palm", 50],
  ["default-sick", "Krank", "SICK", null, null, 0, "#F09A3E", "med", 60],
  ["default-free", "Frei", "FREE", null, null, 0, "#858A8E", "star", 70],
] as const;

const DEFAULT_APPEARANCE_UPDATES = [
  ["default-early", "#7E57C2", "#4FCB68", "F", "rise"],
  ["default-late", "#2FA36B", "#F05C68", "S", "sun"],
  ["default-night", "#EA5B55", "#F2A93B", "N", "moon"],
  ["default-day", "#2F80ED", "#31A7C3", "T", "home"],
  ["default-vacation", "#25A9A4", "#858A8E", "U", "palm"],
  ["default-sick", "#F09A3E", "#F09A3E", "K", "med"],
  ["default-free", "#8A9490", "#858A8E", "–", "star"],
] as const;

const MIGRATION_4 = `
BEGIN IMMEDIATE;
CREATE TABLE shift_templates_v4 (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  type TEXT NOT NULL CHECK (type IN ('EARLY','LATE','NIGHT','DAY','TRAINING','VACATION','SICK','FREE','CUSTOM')),
  start_time TEXT,
  end_time TEXT,
  break_minutes INTEGER NOT NULL CHECK (break_minutes BETWEEN 0 AND 1440),
  color TEXT NOT NULL CHECK (length(color) = 7),
  symbol TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK (
    (type IN ('VACATION','SICK','FREE') AND start_time IS NULL AND end_time IS NULL AND break_minutes = 0)
    OR
    (type IN ('EARLY','LATE','NIGHT','DAY','TRAINING','CUSTOM') AND length(start_time) = 5 AND length(end_time) = 5 AND start_time <> end_time)
  )
);
INSERT INTO shift_templates_v4(
  id,name,type,start_time,end_time,break_minutes,color,symbol,sort_order,
  revision,created_at,updated_at,deleted_at
)
SELECT id,name,type,start_time,end_time,break_minutes,color,symbol,sort_order,
  revision,created_at,updated_at,deleted_at
FROM shift_templates;
DROP TABLE shift_templates;
ALTER TABLE shift_templates_v4 RENAME TO shift_templates;
CREATE INDEX idx_shift_templates_order_active
  ON shift_templates(sort_order) WHERE deleted_at IS NULL;
COMMIT;
`;

const MIGRATION_2 = `
CREATE TABLE IF NOT EXISTS monthly_tariff_decisions (
  month TEXT PRIMARY KEY NOT NULL CHECK (length(month) = 7),
  allowance_status TEXT NOT NULL CHECK (allowance_status IN (
    'NONE','SHIFT_MONTHLY','SHIFT_HOURLY','ALTERNATING_MONTHLY','ALTERNATING_HOURLY'
  )),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  confirmed_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

const MIGRATION_3 = `
CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dev_test_backups (
  month TEXT PRIMARY KEY NOT NULL CHECK (length(month) = 7),
  payload TEXT NOT NULL,
  run_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shift_entries_test_run
  ON shift_entries(test_run_id);
CREATE INDEX IF NOT EXISTS idx_appointments_test_run
  ON appointments(test_run_id);
CREATE INDEX IF NOT EXISTS idx_dev_test_backups_run
  ON dev_test_backups(run_id);
`;

const MIGRATION_6 = `
CREATE INDEX IF NOT EXISTS idx_shift_entries_deleted_at
  ON shift_entries(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_appointments_deleted_at
  ON appointments(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_shift_templates_deleted_at
  ON shift_templates(deleted_at) WHERE deleted_at IS NOT NULL;
`;

const MIGRATION_7 = `
CREATE TABLE IF NOT EXISTS scheduled_entry_notifications (
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('SHIFT','APPOINTMENT')),
  entry_id TEXT NOT NULL,
  occurrence_date TEXT NOT NULL CHECK (length(occurrence_date) = 10),
  notification_id TEXT NOT NULL,
  PRIMARY KEY (entry_kind, entry_id, occurrence_date, notification_id)
);
CREATE INDEX IF NOT EXISTS idx_scheduled_entry_notifications_entry
  ON scheduled_entry_notifications(entry_kind, entry_id);
`;

const MIGRATION_10 = `
CREATE TABLE IF NOT EXISTS rule_catalog_generations (
  generation INTEGER PRIMARY KEY NOT NULL CHECK (generation >= 1),
  manifest_json TEXT NOT NULL CHECK (length(manifest_json) > 0),
  activated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rule_catalog_packages (
  generation INTEGER NOT NULL,
  package_id TEXT NOT NULL CHECK (length(package_id) > 0),
  version_id TEXT NOT NULL CHECK (length(version_id) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('TARIFF','LEGAL','HOLIDAY')),
  payload_json TEXT NOT NULL CHECK (length(payload_json) > 0),
  PRIMARY KEY (generation, package_id, version_id),
  FOREIGN KEY (generation) REFERENCES rule_catalog_generations(generation)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS rule_catalog_state (
  id TEXT PRIMARY KEY NOT NULL CHECK (id = 'active'),
  active_generation INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (active_generation) REFERENCES rule_catalog_generations(generation)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TRIGGER IF NOT EXISTS prevent_rule_catalog_generation_update
BEFORE UPDATE ON rule_catalog_generations
BEGIN SELECT RAISE(ABORT, 'rule catalog generations are immutable'); END;

CREATE TRIGGER IF NOT EXISTS prevent_rule_catalog_generation_delete
BEFORE DELETE ON rule_catalog_generations
BEGIN SELECT RAISE(ABORT, 'rule catalog generations are immutable'); END;

CREATE TRIGGER IF NOT EXISTS prevent_rule_catalog_package_update
BEFORE UPDATE ON rule_catalog_packages
BEGIN SELECT RAISE(ABORT, 'rule catalog packages are immutable'); END;

CREATE TRIGGER IF NOT EXISTS prevent_rule_catalog_package_delete
BEFORE DELETE ON rule_catalog_packages
BEGIN SELECT RAISE(ABORT, 'rule catalog packages are immutable'); END;

CREATE TRIGGER IF NOT EXISTS prevent_rule_catalog_package_late_insert
BEFORE INSERT ON rule_catalog_packages
WHEN EXISTS (
  SELECT 1 FROM rule_catalog_state WHERE active_generation >= NEW.generation
)
BEGIN SELECT RAISE(ABORT, 'active rule catalog generations are sealed'); END;

CREATE TRIGGER IF NOT EXISTS prevent_rule_catalog_state_rollback
BEFORE UPDATE OF active_generation ON rule_catalog_state
WHEN NEW.active_generation <= OLD.active_generation
BEGIN SELECT RAISE(ABORT, 'active rule catalog generation must increase'); END;

CREATE TRIGGER IF NOT EXISTS prevent_rule_catalog_state_delete
BEFORE DELETE ON rule_catalog_state
BEGIN SELECT RAISE(ABORT, 'active rule catalog state cannot be deleted'); END;
`;

async function addColumnIfMissing(
  db: SQLiteDatabase,
  table: string,
  column: string,
  declaration: string,
): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!columns.some((item) => item.name === column)) {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${declaration}`);
  }
}

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(
    "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;",
  );
  await db.execAsync(MIGRATION_1);
  const now = new Date().toISOString();
  await db.runAsync(
    "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?, ?)",
    1,
    now,
  );

  const migration2 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=2",
  );
  if (migration2 === null) {
    await addColumnIfMissing(db, "user_profile", "pay_group", "TEXT");
    await addColumnIfMissing(db, "user_profile", "pay_level", "INTEGER");
    await addColumnIfMissing(db, "user_profile", "tariff_sector", "TEXT");
    await addColumnIfMissing(db, "user_profile", "full_time_weekly_minutes", "INTEGER");
    await addColumnIfMissing(db, "shift_entries", "overtime_minutes", "INTEGER NOT NULL DEFAULT 0");
    await addColumnIfMissing(
      db,
      "shift_entries",
      "holiday_premium_mode",
      "TEXT NOT NULL DEFAULT 'WITH_TIME_OFF'",
    );
    await db.execAsync(MIGRATION_2);
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 2, now);
  }

  const migration3 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=3",
  );
  if (migration3 === null) {
    await addColumnIfMissing(db, "shift_entries", "test_run_id", "TEXT");
    await addColumnIfMissing(db, "appointments", "test_run_id", "TEXT");
    await db.execAsync(MIGRATION_3);
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 3, now);
  }

  const migration4 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=4",
  );
  if (migration4 === null) {
    const templateColumns = await db.getAllAsync<{ name: string; notnull: number }>(
      "PRAGMA table_info(shift_templates)",
    );
    const startTimeColumn = templateColumns.find((column) => column.name === "start_time");
    if (startTimeColumn?.notnull === 1) {
      await db.execAsync("PRAGMA foreign_keys = OFF;");
      try {
        await db.execAsync(MIGRATION_4);
      } finally {
        await db.execAsync("PRAGMA foreign_keys = ON;");
      }
    }
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 4, now);
  }

  for (const template of DEFAULT_TEMPLATES) {
    await db.runAsync(
      `INSERT OR IGNORE INTO shift_templates(
        id,name,type,start_time,end_time,break_minutes,color,symbol,sort_order,
        revision,created_at,updated_at,deleted_at
      ) VALUES (?,?,?,?,?,?,?,?,?,1,?,?,NULL)`,
      ...template,
      now,
      now,
    );
  }
  await db.runAsync(
    `UPDATE shift_entries SET template_id=CASE type
      WHEN 'VACATION' THEN 'default-vacation'
      WHEN 'SICK' THEN 'default-sick'
      WHEN 'FREE' THEN 'default-free'
      ELSE template_id END
     WHERE template_id IS NULL AND type IN ('VACATION','SICK','FREE')`,
  );

  const migration5 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=5",
  );
  if (migration5 === null) {
    await db.runAsync(
      "UPDATE shift_templates SET symbol=? WHERE id='default-free' AND symbol=?",
      "–",
      "\u00e2\u20ac\u201c",
    );
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 5, now);
  }

  const migration6 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=6",
  );
  if (migration6 === null) {
    await db.execAsync(MIGRATION_6);
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 6, now);
  }

  const migration7 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=7",
  );
  if (migration7 === null) {
    await addColumnIfMissing(db, "shift_templates", "notification_json", "TEXT");
    await addColumnIfMissing(db, "shift_templates", "location_json", "TEXT");
    await addColumnIfMissing(db, "shift_templates", "all_day", "INTEGER NOT NULL DEFAULT 0");
    await addColumnIfMissing(db, "shift_entries", "notification_json", "TEXT");
    await addColumnIfMissing(db, "shift_entries", "location_json", "TEXT");
    await addColumnIfMissing(db, "shift_entries", "all_day", "INTEGER NOT NULL DEFAULT 0");
    await addColumnIfMissing(db, "appointments", "recurrence_frequency", "TEXT");
    await addColumnIfMissing(db, "appointments", "recurrence_interval", "INTEGER");
    await addColumnIfMissing(db, "appointments", "notification_json", "TEXT");
    await addColumnIfMissing(db, "appointments", "location_json", "TEXT");
    await db.execAsync(MIGRATION_7);
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 7, now);
  }

  const migration8 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=8",
  );
  if (migration8 === null) {
    for (const [id, oldColor, nextColor, oldSymbol, nextSymbol] of DEFAULT_APPEARANCE_UPDATES) {
      if (oldColor !== nextColor) {
        await db.runAsync(
          `UPDATE shift_templates
             SET color=?, revision=revision+1, updated_at=?
           WHERE id=? AND color=?`,
          nextColor,
          now,
          id,
          oldColor,
        );
      }
      await db.runAsync(
        `UPDATE shift_templates
           SET symbol=?, revision=revision+1, updated_at=?
         WHERE id=? AND symbol=?`,
        nextSymbol,
        now,
        id,
        oldSymbol,
      );
    }
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 8, now);
  }

  const migration9 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=9",
  );
  if (migration9 === null) {
    await addColumnIfMissing(
      db,
      "shift_entries",
      "alarm_enabled",
      "INTEGER NOT NULL DEFAULT 0 CHECK (alarm_enabled IN (0,1))",
    );
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 9, now);
  }

  const migration10 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=10",
  );
  if (migration10 === null) {
    await db.execAsync(MIGRATION_10);
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 10, now);
  }

  const migration11 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=11",
  );
  if (migration11 === null) {
    await addColumnIfMissing(
      db,
      "user_profile",
      "holiday_region",
      "TEXT NOT NULL DEFAULT 'UNKNOWN'",
    );
    await addColumnIfMissing(db, "user_profile", "tariff_region", "TEXT NOT NULL DEFAULT 'OTHER'");
    await addColumnIfMissing(
      db,
      "user_profile",
      "regular_rotating_night_work",
      "INTEGER CHECK (regular_rotating_night_work IN (0,1))",
    );
    await addColumnIfMissing(
      db,
      "user_profile",
      "sunday_holiday_work_eligible",
      "INTEGER CHECK (sunday_holiday_work_eligible IN (0,1))",
    );
    await addColumnIfMissing(
      db,
      "user_profile",
      "all_employment_work_recorded",
      "INTEGER CHECK (all_employment_work_recorded IN (0,1))",
    );
    await addColumnIfMissing(
      db,
      "shift_entries",
      "tariff_overtime_confirmed",
      "INTEGER NOT NULL DEFAULT 0 CHECK (tariff_overtime_confirmed IN (0,1))",
    );
    await db.execAsync(`
      UPDATE user_profile
      SET holiday_region=CASE
        WHEN federal_state IN ('BY','SN','TH') THEN 'UNKNOWN'
        ELSE 'NONE'
      END,
      tariff_region=CASE WHEN federal_state='BW' THEN 'KAV_BW' ELSE 'OTHER' END,
      full_time_weekly_minutes=CASE
        WHEN tariff_sector='BT_B' OR federal_state='BW' THEN 2340
        WHEN tariff_sector='BT_K' THEN 2310
        ELSE full_time_weekly_minutes
      END;
    `);
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 11, now);
  }

  const migration12 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=12",
  );
  if (migration12 === null) {
    await addColumnIfMissing(
      db,
      "user_profile",
      "industry",
      "TEXT CHECK (industry IN ('HEALTHCARE','EMERGENCY_SERVICES','SOCIAL_SERVICES','OTHER_SHIFT_WORK'))",
    );
    await addColumnIfMissing(
      db,
      "user_profile",
      "manual_monthly_gross_cents",
      "INTEGER CHECK (manual_monthly_gross_cents BETWEEN 1 AND 10000000)",
    );
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 12, now);
  }
  const migration13 = await db.getFirstAsync<{ version: number }>(
    "SELECT version FROM schema_migrations WHERE version=13",
  );
  if (migration13 === null) {
    await addColumnIfMissing(
      db,
      "user_profile",
      "display_name",
      "TEXT CHECK (length(display_name) <= 80)",
    );
    await addColumnIfMissing(
      db,
      "user_profile",
      "employer_name",
      "TEXT CHECK (length(employer_name) <= 160)",
    );
    await db.runAsync("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", 13, now);
  }
  await withImmediateTransaction(db, async (transaction) => {
    const migration14 = await transaction.getFirstAsync<{ version: number }>(
      "SELECT version FROM schema_migrations WHERE version=14",
    );
    if (migration14 !== null) return;
    await transaction.execAsync(`
      CREATE TABLE remuneration_profiles (
        id TEXT PRIMARY KEY NOT NULL,
        effective_from TEXT UNIQUE,
        data_json TEXT NOT NULL CHECK (json_valid(data_json)),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK ((id='legacy' AND effective_from IS NULL) OR
          (effective_from IS NOT NULL AND id='from:' || effective_from))
      );
    `);
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      14,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const migration15 = await transaction.getFirstAsync<{ version: number }>(
      "SELECT version FROM schema_migrations WHERE version=15",
    );
    if (migration15 !== null) return;
    // Frozen data migration: unknown start stays NULL, not created_at or today's date.
    await transaction.runAsync(`
      INSERT INTO remuneration_profiles(id,effective_from,data_json,revision,created_at,updated_at)
      SELECT 'legacy',NULL,
        json_object('version',1,'weeklyMinutes',weekly_minutes,'selection',json(
          CASE WHEN pay_group IS NOT NULL THEN
            json_object('kind','tariff','packageId','tvoed-vka-bt-k',
              'variant',tariff_sector,'region',tariff_region,'group',pay_group,
              'level',CAST(pay_level AS TEXT),'fullTimeWeeklyMinutes',full_time_weekly_minutes)
          WHEN manual_monthly_gross_cents IS NOT NULL THEN
            json_object('kind','own-monthly','monthlyGrossCents',manual_monthly_gross_cents)
          ELSE json_object('kind','unconfigured') END)),
        1,created_at,updated_at
      FROM user_profile WHERE id='singleton'
    `);
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      15,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const migration16 = await transaction.getFirstAsync<{ version: number }>(
      "SELECT version FROM schema_migrations WHERE version=16",
    );
    if (migration16 !== null) return;
    await transaction.execAsync(`
      CREATE TABLE scoped_allowance_decisions (
        month TEXT PRIMARY KEY NOT NULL,
        decisions_json TEXT NOT NULL CHECK (json_valid(decisions_json)),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        updated_at TEXT NOT NULL
      );
    `);
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      16,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const applied = await transaction.getFirstAsync<{ version: number }>(
      "SELECT version FROM schema_migrations WHERE version=17",
    );
    if (applied !== null) return;
    await transaction.execAsync(`
      CREATE TABLE overtime_allocations (
        shift_id TEXT PRIMARY KEY NOT NULL REFERENCES shift_entries(id) ON DELETE CASCADE,
        shift_revision INTEGER NOT NULL CHECK (shift_revision >= 1),
        time_zone TEXT NOT NULL,
        allocations_json TEXT NOT NULL CHECK (json_valid(allocations_json)),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        confirmed_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      17,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const applied = await transaction.getFirstAsync<{ version: number }>(
      "SELECT version FROM schema_migrations WHERE version=18",
    );
    if (applied !== null) return;
    await transaction.execAsync(`
      CREATE TABLE paid_absences (
        shift_id TEXT PRIMARY KEY NOT NULL REFERENCES shift_entries(id) ON DELETE CASCADE,
        shift_revision INTEGER NOT NULL CHECK (shift_revision >= 1),
        shift_date TEXT NOT NULL,
        shift_updated_at TEXT NOT NULL,
        time_zone TEXT NOT NULL,
        paid_minutes INTEGER CHECK (paid_minutes IS NULL OR (typeof(paid_minutes)='integer' AND paid_minutes BETWEEN 0 AND 1500)),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        confirmed_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      18,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const applied = await transaction.getFirstAsync<{ version: number }>(
      "SELECT version FROM schema_migrations WHERE version=19",
    );
    if (applied !== null) return;
    await transaction.execAsync(`
      CREATE TABLE training_profiles (
        effective_from TEXT PRIMARY KEY NOT NULL,
        data_json TEXT NOT NULL CHECK (json_valid(data_json)),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        updated_at TEXT NOT NULL
      );
      CREATE TABLE shift_training_details (
        shift_id TEXT PRIMARY KEY NOT NULL REFERENCES shift_entries(id) ON DELETE CASCADE,
        shift_revision INTEGER NOT NULL CHECK (shift_revision >= 1),
        shift_date TEXT NOT NULL,
        shift_updated_at TEXT NOT NULL,
        time_zone TEXT NOT NULL,
        data_json TEXT NOT NULL CHECK (json_valid(data_json)),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        updated_at TEXT NOT NULL
      );
    `);
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      19,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const applied = await transaction.getFirstAsync<{ version: number }>(
      "SELECT version FROM schema_migrations WHERE version=20",
    );
    if (applied !== null) return;
    await transaction.execAsync(`
      CREATE TABLE actual_annual_payments (
        payment_id TEXT NOT NULL,
        entitlement_year INTEGER NOT NULL CHECK (typeof(entitlement_year)='integer' AND entitlement_year BETWEEN 1900 AND 4099),
        payment_json TEXT NOT NULL CHECK (json_valid(payment_json)),
        revoked INTEGER NOT NULL CHECK (revoked IN (0,1)),
        updated_at TEXT NOT NULL,
        PRIMARY KEY(payment_id,entitlement_year)
      );
    `);
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      20,
      now,
    );
  });
  await migrateTariffAnnualClaims(db, now);
  await migrateTvlShiftWork(db, now);
  await migrateCaritasWorkDay(db, now);
  await migrateCaritasMonthFacts(db, now);
  await migrateCaritasOvertime(db, now);
  await migrateTvoedAnnexAMonthConfirmations(db, now);
  await migrateTvoedSueMonthConfirmations(db, now);
  await migrateTvoedSueAllowanceConfirmations(db, now);
  await migrateTvoedAnnexAPremiumFacts(db, now);
  await migrateDrkEmployeeMonthConfirmations(db, now);
  await migrateDrkTrainingMonthConfirmations(db, now);
  await migrateNetPayProfiles(db, now);
  await migrateCalendarSharing(db, now);
  await migrateWorkingTimeTarget(db, now);
  await migrateSpecialDuties(db, now);
  await withImmediateTransaction(db, async (transaction) => {
    const applied = await transaction.getFirstAsync(
      "SELECT version FROM schema_migrations WHERE version=36",
    );
    if (applied !== null) return;
    const columns = await transaction.getAllAsync<{ name: string }>(
      "PRAGMA table_info(shift_entries)",
    );
    if (!columns.some((column) => column.name === "absence_pay_json"))
      await transaction.execAsync(
        "ALTER TABLE shift_entries ADD COLUMN absence_pay_json TEXT CHECK (absence_pay_json IS NULL OR json_valid(absence_pay_json))",
      );
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      36,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const applied = await transaction.getFirstAsync(
      "SELECT version FROM schema_migrations WHERE version=37",
    );
    if (applied !== null) return;
    await addColumnIfMissing(
      transaction,
      "appointments",
      "alarm_enabled",
      "INTEGER NOT NULL DEFAULT 0 CHECK (alarm_enabled IN (0,1))",
    );
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      37,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const applied = await transaction.getFirstAsync(
      "SELECT version FROM schema_migrations WHERE version=38",
    );
    if (applied !== null) return;
    for (const table of ["shift_templates", "shift_entries", "appointments"]) {
      await addColumnIfMissing(
        transaction,
        table,
        "alarm_json",
        "TEXT CHECK (alarm_json IS NULL OR json_valid(alarm_json))",
      );
    }
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      38,
      now,
    );
  });
  await withImmediateTransaction(db, async (transaction) => {
    const applied = await transaction.getFirstAsync(
      "SELECT version FROM schema_migrations WHERE version=39",
    );
    if (applied !== null) return;
    await addColumnIfMissing(
      transaction,
      "shift_entries",
      "substitution_bonus_cents",
      "INTEGER CHECK (substitution_bonus_cents IS NULL OR substitution_bonus_cents BETWEEN 0 AND 10000000)",
    );
    await transaction.runAsync(
      "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      39,
      now,
    );
  });
}
