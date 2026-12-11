import Database from "better-sqlite3";
import type { SQLiteDatabase } from "expo-sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CalendarLabelMode } from "@/domain/types";
import { reorderTemplates } from "@/infrastructure/database/shift-template-order-repository";
import {
  migrateDatabase,
  LATEST_DATABASE_SCHEMA_VERSION,
} from "@/infrastructure/database/migrations";
import {
  loadAppearancePreferences,
  saveAppearancePreferences,
} from "@/infrastructure/database/appearance-repository";
import {
  deleteCalendarEntry,
  deleteTemplate,
  listCalendarEntries,
  listMonthlyTariffDecisions,
  listTemplates,
  loadCalendarPreferences,
  loadProfile,
  loadTvoedWorkPatternSettings,
  restoreCalendarEntry,
  restoreTemplate,
  saveAppointment,
  saveCalendarPreferences,
  saveProfile,
  saveShift,
  saveShifts,
  saveMonthlyTariffDecision,
  saveTemplate,
  saveTvoedWorkPatternSettings,
  swapTemplateSortOrder,
} from "@/infrastructure/database/repository";

const SHORT_LABEL_MODE: CalendarLabelMode = "SHORT";

class TestDatabase {
  readonly database = new Database(":memory:");

  async execAsync(source: string): Promise<void> {
    this.database.exec(source);
  }

  async runAsync(source: string, ...params: unknown[]) {
    const result = this.database.prepare(source).run(...params);
    return {
      changes: result.changes,
      lastInsertRowId: Number(result.lastInsertRowid),
    };
  }

  async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
    return (this.database.prepare(source).get(...params) as T | undefined) ?? null;
  }

  async getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]> {
    return this.database.prepare(source).all(...params) as T[];
  }
}

describe("SQLite repository", () => {
  let testDb: TestDatabase;
  let db: SQLiteDatabase;

  beforeEach(async () => {
    testDb = new TestDatabase();
    db = testDb as unknown as SQLiteDatabase;
    await migrateDatabase(db);
  });

  it("saves a selected correction atomically and rolls back on a stale service revision", async () => {
    const input = {
      date: "2026-07-07",
      title: "Bereitschaft",
      type: "CUSTOM" as const,
      startTime: "08:00",
      endTime: "16:00",
      breakMinutes: 30,
      color: "#123456",
      symbol: "B",
    };
    const first = await saveShift(db, input);
    const second = await saveShift(db, { ...input, date: "2026-07-08" });
    const newer = await saveShift(db, {
      ...second,
      expectedRevision: second.revision,
      note: "Neu",
    });
    await expect(
      saveShifts(db, [
        { ...first, expectedRevision: first.revision, title: "Korrigiert" },
        { ...second, expectedRevision: second.revision, title: "Korrigiert" },
      ]),
    ).rejects.toThrow();
    const after = await listCalendarEntries(db);
    expect(after.find((entry) => entry.id === first.id)).toEqual(first);
    expect(after.find((entry) => entry.id === second.id)).toEqual(newer);
    const saved = await saveShifts(db, [
      { ...first, expectedRevision: first.revision, title: "Korrigiert" },
      { ...newer, expectedRevision: newer.revision, title: "Korrigiert" },
    ]);
    expect(saved.map((entry) => entry.title)).toEqual(["Korrigiert", "Korrigiert"]);
    expect(saved[1]).toMatchObject({
      startTime: "08:00",
      endTime: "16:00",
      breakMinutes: 30,
      note: "Neu",
      revision: newer.revision + 1,
    });
  });

  afterEach(() => {
    testDb.database.close();
  });

  it("preserves identity when legacy profile editors omit it and allows explicit clearing", async () => {
    const input = {
      federalState: "NW" as const,
      weeklyMinutes: 2310,
      timeZone: "Europe/Berlin",
      manualMonthlyGrossCents: 345000,
    };
    await saveProfile(db, { ...input, displayName: "  Alex  ", employerName: "Klinikum am Park" });
    await saveProfile(db, { ...input, weeklyMinutes: 1920 });
    expect(await loadProfile(db)).toMatchObject({
      displayName: "Alex",
      employerName: "Klinikum am Park",
      weeklyMinutes: 1920,
      manualMonthlyGrossCents: 345000,
    });
    await saveProfile(db, { ...input, displayName: "", employerName: null });
    expect(await loadProfile(db)).toMatchObject({ displayName: null, employerName: null });
  });

  it("adds optional identity fields to a version 12 profile without changing its calculation data", async () => {
    await saveProfile(db, {
      federalState: "NW",
      weeklyMinutes: 2310,
      timeZone: "Europe/Berlin",
      manualMonthlyGrossCents: 345000,
    });
    await db.execAsync(
      "ALTER TABLE user_profile DROP COLUMN display_name; ALTER TABLE user_profile DROP COLUMN employer_name; DELETE FROM schema_migrations WHERE version=13;",
    );
    await migrateDatabase(db);
    await migrateDatabase(db);
    expect(await loadProfile(db)).toMatchObject({
      displayName: null,
      employerName: null,
      weeklyMinutes: 2310,
      manualMonthlyGrossCents: 345000,
    });
    expect(
      await db.getFirstAsync("SELECT COUNT(*) AS count FROM schema_migrations WHERE version=13"),
    ).toEqual({ count: 1 });
  });

  it("persists independent appearance selections and defaults older databases to LUNA/system", async () => {
    expect(await loadAppearancePreferences(db)).toEqual({ themeId: "standard", mode: "system" });
    await saveAppearancePreferences(db, { themeId: "mint", mode: "dark" });
    expect(await loadAppearancePreferences(db)).toEqual({ themeId: "standard", mode: "dark" });
    await saveAppearancePreferences(db, { themeId: "mint", mode: "system" });
    expect(await loadAppearancePreferences(db)).toEqual({ themeId: "standard", mode: "system" });
  });

  it("recovers unsupported appearance values without overwriting other preferences", async () => {
    await db.runAsync(
      "INSERT INTO app_preferences VALUES(?,?,?)",
      "appearance_theme",
      "unknown",
      "2026-09-20T00:00:00Z",
    );
    await db.runAsync(
      "INSERT INTO app_preferences VALUES(?,?,?)",
      "appearance_mode",
      "unknown",
      "2026-09-20T00:00:00Z",
    );
    expect(await loadAppearancePreferences(db)).toEqual({ themeId: "standard", mode: "system" });
    await expect(
      saveAppearancePreferences(db, { themeId: "unknown" as never, mode: "dark" }),
    ).rejects.toThrow();
  });

  it("runs migrations and seed data idempotently", async () => {
    await migrateDatabase(db);
    const templates = await listTemplates(db);
    expect(templates).toHaveLength(7);
    expect(templates.find((template) => template.id === "default-free")?.symbol).toBe("star");
    expect(testDb.database.prepare("SELECT COUNT(*) count FROM schema_migrations").get()).toEqual({
      count: LATEST_DATABASE_SCHEMA_VERSION,
    });
    expect(testDb.database.pragma("secure_delete", { simple: true })).toBe(1);
  });

  it("updates only untouched standard colors and symbols", async () => {
    testDb.database.exec(`
      DELETE FROM schema_migrations WHERE version=8;
      UPDATE shift_templates SET color='#7E57C2', symbol='F' WHERE id='default-early';
      UPDATE shift_templates SET color='#123456', symbol='XY' WHERE id='default-late';
    `);

    await migrateDatabase(db);
    const templates = await listTemplates(db);

    expect(templates.find((template) => template.id === "default-early")).toMatchObject({
      color: "#4FCB68",
      symbol: "rise",
    });
    expect(templates.find((template) => template.id === "default-late")).toMatchObject({
      color: "#123456",
      symbol: "XY",
    });
  });

  it("rejects malformed persisted values before they reach engine rendering", async () => {
    testDb.database
      .prepare("UPDATE shift_templates SET start_time='99:00' WHERE id='default-early'")
      .run();

    await expect(listTemplates(db)).rejects.toThrow("Uhrzeiten");

    testDb.database
      .prepare(
        `INSERT INTO user_profile(
        id,federal_state,weekly_minutes,time_zone,created_at,updated_at
       ) VALUES ('singleton','NW',2310,'SQL/Not-A-Time-Zone','now','now')`,
      )
      .run();
    await expect(loadProfile(db)).rejects.toThrow("Zeitzone");
  });

  it("finishes an interrupted second migration without losing existing data", async () => {
    testDb.database.exec("DELETE FROM schema_migrations WHERE version=2");
    testDb.database.exec("DROP TABLE monthly_tariff_decisions");
    testDb.database.exec(
      "INSERT INTO user_profile(id,federal_state,weekly_minutes,time_zone,created_at,updated_at) VALUES ('singleton','NW',2310,'Europe/Berlin','now','now')",
    );
    testDb.database.exec(
      "ALTER TABLE user_profile RENAME COLUMN pay_group TO interrupted_pay_group",
    );
    testDb.database.exec("ALTER TABLE user_profile ADD COLUMN pay_group TEXT");

    await migrateDatabase(db);

    expect(await loadProfile(db)).toMatchObject({
      federalState: "NW",
      weeklyMinutes: 2_310,
      tariff: null,
    });
    expect(
      testDb.database.prepare("SELECT COUNT(*) count FROM schema_migrations WHERE version=2").get(),
    ).toEqual({ count: 1 });
  });

  it("persists the singleton profile", async () => {
    expect(await loadProfile(db)).toBeNull();
    const profile = await saveProfile(db, {
      federalState: "NW",
      weeklyMinutes: 2_310,
      timeZone: "Europe/Berlin",
    });
    expect(profile).toMatchObject({ federalState: "NW", weeklyMinutes: 2_310 });

    const updated = await saveProfile(db, {
      federalState: "BY",
      weeklyMinutes: 2_400,
      timeZone: "Europe/Berlin",
      tariff: {
        payGroup: "P8",
        payLevel: 4,
        sector: "BT_K",
        tariffRegion: "OTHER",
        fullTimeWeeklyMinutes: 2_310,
      },
    });
    expect(updated).toMatchObject({
      federalState: "BY",
      weeklyMinutes: 2_400,
      tariff: { payGroup: "P8", payLevel: 4, sector: "BT_K" },
    });
  });

  it("persists nullable industry and manual gross without losing them through legacy saves", async () => {
    const profile = await saveProfile(db, {
      federalState: "NW",
      holidayRegion: "NONE",
      weeklyMinutes: 2_310,
      timeZone: "Europe/Berlin",
      industry: "SOCIAL_SERVICES",
      manualMonthlyGrossCents: 420_000,
      regularRotatingNightWork: true,
      sundayHolidayWorkEligible: false,
      allEmploymentWorkRecorded: true,
      tariff: null,
    });
    expect(profile).toMatchObject({
      industry: "SOCIAL_SERVICES",
      manualMonthlyGrossCents: 420_000,
      regularRotatingNightWork: true,
      sundayHolidayWorkEligible: false,
      allEmploymentWorkRecorded: true,
    });

    const legacyUpdate = await saveProfile(db, {
      federalState: "NW",
      holidayRegion: "NONE",
      weeklyMinutes: 2_400,
      timeZone: "Europe/Berlin",
      regularRotatingNightWork: true,
      sundayHolidayWorkEligible: false,
      allEmploymentWorkRecorded: true,
      tariff: null,
    });
    expect(legacyUpdate).toMatchObject({
      industry: "SOCIAL_SERVICES",
      manualMonthlyGrossCents: 420_000,
      weeklyMinutes: 2_400,
      holidayRegion: "NONE",
      regularRotatingNightWork: true,
      sundayHolidayWorkEligible: false,
      allEmploymentWorkRecorded: true,
    });

    const tariffUpdate = await saveProfile(db, {
      federalState: "NW",
      holidayRegion: "NONE",
      weeklyMinutes: 2_400,
      timeZone: "Europe/Berlin",
      manualMonthlyGrossCents: null,
      regularRotatingNightWork: true,
      sundayHolidayWorkEligible: false,
      allEmploymentWorkRecorded: true,
      tariff: {
        payGroup: "P8",
        payLevel: 4,
        sector: "BT_K",
        tariffRegion: "OTHER",
        fullTimeWeeklyMinutes: 2_310,
      },
    });
    expect(tariffUpdate).toMatchObject({
      industry: "SOCIAL_SERVICES",
      manualMonthlyGrossCents: null,
      holidayRegion: "NONE",
      regularRotatingNightWork: true,
      sundayHolidayWorkEligible: false,
      allEmploymentWorkRecorded: true,
      tariff: {
        payGroup: "P8",
        payLevel: 4,
        sector: "BT_K",
        tariffRegion: "OTHER",
        fullTimeWeeklyMinutes: 2_310,
      },
    });
  });

  it("upgrades a version 11 profile without inventing industry or salary data", async () => {
    await saveProfile(db, {
      federalState: "BW",
      holidayRegion: "NONE",
      weeklyMinutes: 2_340,
      timeZone: "Europe/Berlin",
      regularRotatingNightWork: true,
      sundayHolidayWorkEligible: true,
      allEmploymentWorkRecorded: false,
      tariff: {
        payGroup: "P9",
        payLevel: 3,
        sector: "BT_K",
        tariffRegion: "KAV_BW",
        fullTimeWeeklyMinutes: 2_340,
      },
    });
    testDb.database.exec(`
      DELETE FROM schema_migrations WHERE version=12;
      ALTER TABLE user_profile DROP COLUMN industry;
      ALTER TABLE user_profile DROP COLUMN manual_monthly_gross_cents;
    `);

    await migrateDatabase(db);

    expect(await loadProfile(db)).toMatchObject({
      federalState: "BW",
      holidayRegion: "NONE",
      weeklyMinutes: 2_340,
      industry: null,
      manualMonthlyGrossCents: null,
      regularRotatingNightWork: true,
      sundayHolidayWorkEligible: true,
      allEmploymentWorkRecorded: false,
      tariff: {
        payGroup: "P9",
        payLevel: 3,
        sector: "BT_K",
        tariffRegion: "KAV_BW",
        fullTimeWeeklyMinutes: 2_340,
      },
    });
    expect(
      testDb.database
        .prepare("SELECT COUNT(*) count FROM schema_migrations WHERE version=12")
        .get(),
    ).toEqual({ count: 1 });
  });

  it("increments template revisions and keeps a tombstone", async () => {
    const created = await saveTemplate(db, {
      name: "Zwischendienst",
      type: "CUSTOM",
      startTime: "10:00",
      endTime: "18:00",
      breakMinutes: 30,
      color: "#21A0A0",
      symbol: "Z",
      sortOrder: 50,
    });
    expect(created.revision).toBe(1);

    const updated = await saveTemplate(db, {
      ...created,
      expectedRevision: created.revision,
      name: "Mittel",
    });
    expect(updated.revision).toBe(2);

    await deleteTemplate(db, updated.id, updated.revision);
    expect((await listTemplates(db)).some((template) => template.id === updated.id)).toBe(false);
    expect(
      testDb.database
        .prepare("SELECT revision,deleted_at FROM shift_templates WHERE id=?")
        .get(updated.id),
    ).toMatchObject({ revision: 3 });

    const restored = await restoreTemplate(db, updated);
    expect(restored).toMatchObject({ id: updated.id, revision: 4, deletedAt: null });
    expect((await listTemplates(db)).some((template) => template.id === updated.id)).toBe(true);
  });

  it("inserts a template across the whole list in one persisted permutation", async () => {
    const before = await listTemplates(db);
    const requested = [...before.slice(1), before[0]];
    const saved = await reorderTemplates(db, requested);
    expect(saved.map((template) => template.id)).toEqual(requested.map((template) => template.id));
    expect(saved.map((template) => template.sortOrder)).toEqual(saved.map((_, index) => index));
    for (const template of saved) {
      const original = before.find((item) => item.id === template.id)!;
      expect(template).toMatchObject({
        name: original.name,
        color: original.color,
        symbol: original.symbol,
        startTime: original.startTime,
        endTime: original.endTime,
        breakMinutes: original.breakMinutes,
        notification: original.notification,
      });
    }
    expect(await listTemplates(db)).toEqual(saved);
    expect(await listCalendarEntries(db)).toEqual([]);
  });

  it("does not write or revise templates for a drop into the original position", async () => {
    const before = await listTemplates(db);
    expect(await reorderTemplates(db, before)).toEqual(before);
    expect(await listTemplates(db)).toEqual(before);
  });

  it("rejects duplicate, incomplete and stale template permutations without overwriting newer data", async () => {
    const before = await listTemplates(db);
    await expect(reorderTemplates(db, [...before.slice(1), before[1]])).rejects.toThrow();
    await expect(reorderTemplates(db, before.slice(1))).rejects.toThrow();
    expect(await listTemplates(db)).toEqual(before);
    const updated = await saveTemplate(db, {
      ...before[0],
      expectedRevision: before[0].revision,
      name: "Aktualisiert",
    });
    const newer = await listTemplates(db);
    await expect(reorderTemplates(db, [...before.slice(1), before[0]])).rejects.toThrow();
    expect(await listTemplates(db)).toEqual(newer);
    expect(newer.find((template) => template.id === updated.id)?.name).toBe("Aktualisiert");
  });

  it("rolls back the complete drop when a later template rank update fails", async () => {
    const before = await listTemplates(db);
    const requested = [...before.slice(1), before[0]];
    testDb.database.exec(
      `CREATE TRIGGER fail_template_drop BEFORE UPDATE OF sort_order ON shift_templates
       WHEN OLD.id = '${requested[1].id}'
       BEGIN SELECT RAISE(ABORT, 'injected drop failure'); END`,
    );
    await expect(reorderTemplates(db, requested)).rejects.toThrow("injected drop failure");
    expect(await listTemplates(db)).toEqual(before);
  });

  it("swaps template sort order atomically", async () => {
    const [first, second] = await listTemplates(db);
    const swapped = await swapTemplateSortOrder(db, first, second);

    expect(swapped.find((template) => template.id === first.id)).toMatchObject({
      sortOrder: second.sortOrder,
      revision: first.revision + 1,
    });
    expect(swapped.find((template) => template.id === second.id)).toMatchObject({
      sortOrder: first.sortOrder,
      revision: second.revision + 1,
    });
  });

  it("rolls back both template order writes when the second update fails", async () => {
    const [first, second] = await listTemplates(db);
    testDb.database.exec(
      `CREATE TRIGGER fail_second_template_move
       BEFORE UPDATE OF sort_order ON shift_templates
       WHEN OLD.id = '${second.id}'
       BEGIN SELECT RAISE(ABORT, 'injected second update failure'); END`,
    );

    await expect(swapTemplateSortOrder(db, first, second)).rejects.toThrow(
      "injected second update failure",
    );

    const unchanged = await listTemplates(db);
    expect(unchanged.find((template) => template.id === first.id)).toMatchObject({
      sortOrder: first.sortOrder,
      revision: first.revision,
    });
    expect(unchanged.find((template) => template.id === second.id)).toMatchObject({
      sortOrder: second.sortOrder,
      revision: second.revision,
    });
  });

  it("projects template presentation changes onto existing entries without changing times", async () => {
    const early = (await listTemplates(db)).find((template) => template.id === "default-early");
    if (!early) throw new Error("Default early template missing");
    await saveShift(db, {
      date: "2026-07-30",
      templateId: early.id,
      title: early.name,
      type: early.type,
      startTime: early.startTime,
      endTime: early.endTime,
      breakMinutes: early.breakMinutes,
      color: early.color,
      symbol: early.symbol,
    });

    await saveTemplate(db, {
      ...early,
      expectedRevision: early.revision,
      name: "Früh neu",
      startTime: "07:00",
      endTime: "15:00",
      color: "#21A0A0",
      symbol: "FN",
    });

    expect((await listCalendarEntries(db))[0]).toMatchObject({
      title: "Früh neu",
      color: "#21A0A0",
      symbol: "FN",
      startTime: "06:00",
      endTime: "14:12",
      breakMinutes: 30,
    });
  });

  it("stores editable absence templates and links new absence entries", async () => {
    const sick = (await listTemplates(db)).find((template) => template.id === "default-sick");
    if (!sick) throw new Error("Default sickness template missing");
    expect(sick).toMatchObject({
      type: "SICK",
      startTime: null,
      endTime: null,
      breakMinutes: 0,
    });
    const saved = await saveShift(db, {
      date: "2026-07-30",
      templateId: sick.id,
      title: sick.name,
      type: sick.type,
      startTime: null,
      endTime: null,
      breakMinutes: 0,
      color: sick.color,
      symbol: sick.symbol,
    });
    expect(saved.templateId).toBe("default-sick");
  });

  it("stores multiple entry kinds, updates them and soft-deletes them", async () => {
    const shift = await saveShift(db, {
      date: "2026-07-30",
      title: "Früh",
      type: "EARLY",
      startTime: "06:00",
      endTime: "14:12",
      breakMinutes: 30,
      color: "#7E57C2",
      symbol: "F",
      notification: {
        amount: 15,
        unit: "MINUTE",
        direction: "BEFORE",
        reference: "START",
      },
      alarmEnabled: true,
      overtimeMinutes: 30,
      holidayPremiumMode: "WITHOUT_TIME_OFF",
    });
    const appointment = await saveAppointment(db, {
      date: "2026-07-30",
      title: "Arzt",
      alarm: { time: "14:30" },
      allDay: false,
      startTime: "16:00",
      endTime: "17:00",
      color: "#F2A93B",
      recurrence: { frequency: "WEEK", interval: 1 },
      notification: {
        amount: 30,
        unit: "MINUTE",
        direction: "BEFORE",
        reference: "START",
      },
      location: { name: "Heppenheim", latitude: 49.6408, longitude: 8.6373 },
    });
    expect(appointment).toMatchObject({
      alarmEnabled: true,
      alarm: { time: "14:30" },
      recurrence: { frequency: "WEEK", interval: 1 },
      notification: { amount: 30, unit: "MINUTE" },
      location: { name: "Heppenheim" },
    });
    expect(await listCalendarEntries(db, "2026-07-30", "2026-07-30")).toHaveLength(2);

    const updated = await saveShift(db, {
      ...shift,
      expectedRevision: shift.revision,
      endTime: "15:00",
    });
    expect(updated.revision).toBe(2);
    expect(updated).toMatchObject({
      notification: { amount: 15, unit: "MINUTE" },
      alarmEnabled: true,
      overtimeMinutes: 30,
      holidayPremiumMode: "WITHOUT_TIME_OFF",
    });

    await deleteCalendarEntry(db, updated);
    const allDayAppointment = await saveAppointment(db, {
      ...appointment,
      expectedRevision: appointment.revision,
      allDay: true,
    });
    expect(allDayAppointment).toMatchObject({ alarmEnabled: false, startTime: null });
    expect(allDayAppointment.alarm).toBeUndefined();
    await deleteCalendarEntry(db, allDayAppointment);
    expect(await listCalendarEntries(db)).toHaveLength(0);
    expect(
      testDb.database
        .prepare("SELECT revision,deleted_at FROM shift_entries WHERE id=?")
        .get(shift.id),
    ).toMatchObject({ revision: 3 });

    const restored = await restoreCalendarEntry(db, updated);
    expect(restored).toMatchObject({ id: updated.id, revision: 4, deletedAt: null });
    expect(await listCalendarEntries(db)).toHaveLength(1);
  });

  it("persists a custom location without synthetic coordinates", async () => {
    const appointment = await saveAppointment(db, {
      date: "2026-07-31",
      title: "Übergabe",
      allDay: false,
      startTime: "10:00",
      endTime: "10:30",
      color: "#F2A93B",
      location: { name: "Station 3" },
    });

    expect(appointment.location).toEqual({ name: "Station 3" });
    const [reloaded] = await listCalendarEntries(db, "2026-07-31", "2026-07-31");
    expect(reloaded?.location).toEqual({ name: "Station 3" });
  });

  it("keeps recurring appointment seeds that begin before a bounded entry window", async () => {
    const recurring = await saveAppointment(db, {
      date: "2025-01-06",
      title: "Wöchentliche Physiotherapie",
      allDay: false,
      startTime: "10:00",
      endTime: "10:30",
      color: "#F2A93B",
      recurrence: { frequency: "WEEK", interval: 1 },
    });
    await saveAppointment(db, {
      date: "2025-01-07",
      title: "Alter Einzeltermin",
      allDay: false,
      startTime: "11:00",
      endTime: "11:30",
      color: "#F2A93B",
    });
    await saveShift(db, {
      date: "2025-01-08",
      title: "Alter Dienst",
      type: "CUSTOM",
      startTime: "08:00",
      endTime: "16:00",
      breakMinutes: 30,
      color: "#2F80ED",
      symbol: "D",
    });

    const entries = await listCalendarEntries(db, "2026-08-01", "2026-08-31");

    expect(entries.map((entry) => entry.id)).toEqual([recurring.id]);
  });

  it("reads legacy shift notifications without enabling the separate alarm", async () => {
    const shift = await saveShift(db, {
      date: "2026-07-31",
      title: "Spät",
      type: "LATE",
      startTime: "13:00",
      endTime: "21:30",
      breakMinutes: 30,
      color: "#F05C68",
      symbol: "S",
    });
    testDb.database.prepare("UPDATE shift_entries SET notification_json=? WHERE id=?").run(
      JSON.stringify({
        amount: 30,
        unit: "MINUTE",
        direction: "BEFORE",
        reference: "START",
      }),
      shift.id,
    );

    expect((await listCalendarEntries(db))[0]).toMatchObject({
      notification: { amount: 30, unit: "MINUTE" },
      alarmEnabled: false,
    });
  });

  it("persists and revises monthly tariff decisions", async () => {
    const created = await saveMonthlyTariffDecision(db, {
      month: "2026-07",
      allowanceStatus: "SHIFT_MONTHLY",
    });
    expect(created.revision).toBe(1);
    const updated = await saveMonthlyTariffDecision(db, {
      month: "2026-07",
      allowanceStatus: "ALTERNATING_MONTHLY",
      expectedRevision: created.revision,
    });
    expect(updated).toMatchObject({
      allowanceStatus: "ALTERNATING_MONTHLY",
      revision: 2,
    });
    expect(await listMonthlyTariffDecisions(db)).toHaveLength(1);
  });

  it("rejects invalid tariff decisions from writes and persisted rows", async () => {
    await expect(
      saveMonthlyTariffDecision(db, {
        month: "2026-99",
        allowanceStatus: "SHIFT_MONTHLY",
      }),
    ).rejects.toThrow("Auswertungsmonat");

    await saveMonthlyTariffDecision(db, {
      month: "2026-08",
      allowanceStatus: "SHIFT_MONTHLY",
    });
    testDb.database
      .prepare(
        "UPDATE monthly_tariff_decisions SET confirmed_at='not-an-instant' WHERE month='2026-08'",
      )
      .run();
    await expect(listMonthlyTariffDecisions(db)).rejects.toThrow("Zeitstempel");
  });

  it("persists calendar visibility, labels and time details", async () => {
    expect(await loadCalendarPreferences(db)).toMatchObject({
      labelMode: "FULL",
      showShiftTimes: false,
      showShiftDuration: false,
    });
    await saveCalendarPreferences(db, {
      viewMode: "YEAR",
      showShifts: true,
      showAppointments: false,
      showHolidays: false,
      holidayColor: "BLUE",
      pastelColors: true,
      labelMode: SHORT_LABEL_MODE,
      showShiftTimes: true,
      showShiftDuration: true,
    });
    expect(await loadCalendarPreferences(db)).toEqual({
      viewMode: "YEAR",
      showShifts: true,
      showAppointments: false,
      showHolidays: false,
      holidayColor: "BLUE",
      pastelColors: true,
      labelMode: "SHORT",
      showShiftTimes: true,
      showShiftDuration: true,
    });

    await saveCalendarPreferences(db, {
      viewMode: "MONTH",
      showShifts: true,
      showAppointments: true,
      showHolidays: true,
      holidayColor: "RED",
      pastelColors: false,
      labelMode: "SYMBOL",
      showShiftTimes: false,
      showShiftDuration: false,
    });
    expect(await loadCalendarPreferences(db)).toMatchObject({
      labelMode: "SYMBOL",
    });
  });

  it("defaults old or malformed pastel preferences to vivid and persists either choice", async () => {
    expect((await loadCalendarPreferences(db)).pastelColors).toBe(false);
    await db.runAsync(
      "INSERT INTO app_preferences(key,value,updated_at) VALUES(?,?,?)",
      "calendar_pastel_colors",
      "invalid",
      new Date().toISOString(),
    );
    expect((await loadCalendarPreferences(db)).pastelColors).toBe(false);
    const original = await loadCalendarPreferences(db);
    await saveCalendarPreferences(db, { ...original, pastelColors: true });
    expect((await loadCalendarPreferences(db)).pastelColors).toBe(true);
    await saveCalendarPreferences(db, { ...original, pastelColors: false });
    expect((await loadCalendarPreferences(db)).pastelColors).toBe(false);
  });

  it("defaults missing or unsupported holiday colors without touching other preferences", async () => {
    expect((await loadCalendarPreferences(db)).holidayColor).toBe("ORANGE");
    await db.runAsync(
      "INSERT INTO app_preferences(key,value,updated_at) VALUES(?,?,?)",
      "calendar_holiday_color",
      "PURPLE",
      new Date().toISOString(),
    );
    expect((await loadCalendarPreferences(db)).holidayColor).toBe("ORANGE");
  });

  it("rolls back every calendar preference when one write fails", async () => {
    const before = await loadCalendarPreferences(db);
    const originalRunAsync = testDb.runAsync.bind(testDb);
    let preferenceWrites = 0;
    const runSpy = vi.spyOn(testDb, "runAsync").mockImplementation(async (source, ...params) => {
      if (source.includes("INSERT INTO app_preferences")) {
        preferenceWrites += 1;
        if (preferenceWrites === 4) throw new Error("injected preference failure");
      }
      return originalRunAsync(source, ...params);
    });

    await expect(
      saveCalendarPreferences(db, {
        viewMode: "YEAR",
        showShifts: false,
        showAppointments: false,
        showHolidays: false,
        holidayColor: "BLUE",
        pastelColors: true,
        labelMode: "SYMBOL",
        showShiftTimes: true,
        showShiftDuration: true,
      }),
    ).rejects.toThrow("injected preference failure");
    runSpy.mockRestore();

    expect(await loadCalendarPreferences(db)).toEqual(before);
  });

  it("persists work-pattern settings on the existing database connection", async () => {
    const saved = await saveTvoedWorkPatternSettings(db, {
      workplaceCoverage: "AROUND_THE_CLOCK",
      assignment: "PERMANENT",
    });

    expect(saved).toMatchObject({
      workplaceCoverage: "AROUND_THE_CLOCK",
      assignment: "PERMANENT",
    });
    expect(await loadTvoedWorkPatternSettings(db)).toEqual(saved);
  });

  it("rejects stale revisions", async () => {
    const shift = await saveShift(db, {
      date: "2026-07-30",
      title: "Tag",
      type: "DAY",
      startTime: "08:00",
      endTime: "16:12",
      breakMinutes: 30,
      color: "#2F80ED",
      symbol: "T",
    });
    await saveShift(db, { ...shift, expectedRevision: shift.revision, title: "Tagdienst" });
    await expect(
      saveShift(db, { ...shift, expectedRevision: shift.revision, title: "Veraltet" }),
    ).rejects.toThrow("zwischenzeitlich geändert");
  });
});
