import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { newSpecialDuty } from "@/domain/special-duty";
import { newStandbyAgreement } from "@/domain/standby-agreement";
import { readLocalBackupSnapshotInTransaction } from "../database/local-backup";
import { LATEST_DATABASE_SCHEMA_VERSION } from "../database/migrations";
import { TariffAnnualTestDatabase } from "../database/tariff-annual-test-database";
import { makePrivateCloudDocument, validatePrivateCloudDocument } from "./cloud-document";

it("keeps the SQL contract compatible with current SQLite exports and supported legacy documents", async () => {
  const sqlite = new TariffAnnualTestDatabase();
  const postgres = new PGlite();
  try {
    await sqlite.setup();
    await sqlite.execAsync(`
      insert into appointments(id,date,title,all_day,start_time,end_time,color,alarm_enabled,alarm_json,revision,created_at,updated_at)
      values('appointment','2026-10-23','Besprechung',0,'12:00','13:00','#527D92',1,'{"time":"08:30"}',1,
        '2026-10-23T12:00:00Z','2026-10-23T12:00:00Z');
    `);
    const snapshot = await readLocalBackupSnapshotInTransaction(sqlite.db);
    const current = makePrivateCloudDocument(snapshot, {
      calendarImage: null,
      calendarImageStrength: "medium",
      calendarImageOpacity: 55,
      accountPhoto: null,
    });
    await postgres.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema luna_private_cloud;
      create table luna_private_cloud.mutations(mutation_id uuid);
    `);
    await postgres.exec(
      await readFile(
        "supabase/migrations/20261201011535_private_cloud_document_validation.sql",
        "utf8",
      ),
    );

    await postgres.exec(
      await readFile(
        "supabase/migrations/20261210225634_private_cloud_entry_alarm_clock.sql",
        "utf8",
      ),
    );

    async function expectSupported(value: typeof current) {
      await validatePrivateCloudDocument(value, LATEST_DATABASE_SCHEMA_VERSION, async (text) =>
        createHash("sha256").update(text).digest("hex"),
      );
      const { rows } = await postgres.query<{ valid: boolean }>(
        "select luna_private_cloud.is_valid_backup_document($1::jsonb) as valid",
        [JSON.stringify(value)],
      );
      expect(rows[0]?.valid).toBe(true);
    }

    await expectSupported(current);
    expect(current.data.appointments).toMatchObject([{ alarm_json: '{"time":"08:30"}' }]);

    const invalidClock = {
      ...current,
      data: {
        ...current.data,
        appointments: snapshot.appointments.map((row) => ({
          ...row,
          alarm_json: '{"time":"24:00"}',
        })),
      },
    };
    const { rows: invalidRows } = await postgres.query<{ valid: boolean }>(
      "select luna_private_cloud.is_valid_backup_document($1::jsonb) as valid",
      [JSON.stringify(invalidClock)],
    );
    expect(invalidRows[0]?.valid).toBe(false);
    for (const [backupVersion, databaseSchemaVersion] of [
      [20, 32],
      [21, 34],
      [22, 35],
      [23, 35],
      [24, 35],
      [25, 36],
      [26, 37],
    ] as const) {
      const data = { ...current.data };
      if (backupVersion === 20) delete data.workingTimeTargetSettings;
      if (backupVersion < 22) {
        data.templates = snapshot.templates.map((source) => {
          const row = { ...source };
          delete row.special_duty_json;
          return row;
        });
      }
      const profile = { ...snapshot.profile };
      delete profile.display_name;
      delete profile.employer_name;
      data.profile = profile;
      data.appointments = snapshot.appointments.map((source) => {
        const row = { ...source };
        delete row.alarm_json;
        if (backupVersion < 26) delete row.alarm_enabled;
        return row;
      });
      await expectSupported({
        ...current,
        backupVersion,
        databaseSchemaVersion,
        data,
        presentation: { calendarImage: null, calendarImageStrength: "medium" },
      });
    }

    const standby = {
      ...newSpecialDuty("STANDBY", "06:00", "14:12", "Europe/Berlin"),
      version: 2,
      standbyAgreement: newStandbyAgreement("TVL_43"),
    };
    const standbyDocument = {
      ...current,
      backupVersion: 23,
      databaseSchemaVersion: 35,
      data: {
        ...current.data,
        appointments: snapshot.appointments.map((row) => ({
          ...row,
          alarm_enabled: 0,
          alarm_json: null,
        })),
        templates: snapshot.templates.map((row) =>
          row.id === "default-early" ? { ...row, special_duty_json: JSON.stringify(standby) } : row,
        ),
      },
    };
    await expectSupported(standbyDocument);
    const older = { ...standbyDocument, backupVersion: 22 };
    const { rows } = await postgres.query<{ valid: boolean }>(
      "select luna_private_cloud.is_valid_backup_document($1::jsonb) as valid",
      [JSON.stringify(older)],
    );
    expect(rows[0]?.valid).toBe(false);
  } finally {
    try {
      await postgres.close();
    } finally {
      sqlite.database.close();
    }
  }
});
