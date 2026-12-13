import { overtimeReferenceFacts } from "@/domain/absence-pay";
import { describe, expect, it } from "vitest";
import {
  asSickOutage,
  restoreSickOutage,
  isSickOutage,
  sickOutageMinutes,
} from "@/domain/sick-outage";
import { validateShift } from "@/domain/validation";
import { listCalendarEntries, saveShift } from "./calendar-entry-repository";
import { restoreLocalBackup } from "./local-backup-restore";
import {
  setupTvlShiftWork,
  exportTvlBackup,
  validateTvlBackup,
} from "./tvl-shift-work-test-fixtures";
import { forecastShift } from "@/engine/net-pay-tvoed-forecast-test-fixtures";

const night = {
  ...forecastShift({ date: "2026-12-12", breakMinutes: 30 }),
  id: undefined,
  alarmEnabled: true,
  alarm: { time: "19:30" },
  substitutionBonusCents: 15000,
  overtimeMinutes: 20,
  tariffOvertimeConfirmed: true,
  notification: { amount: 45, unit: "MINUTE", direction: "BEFORE", reference: "START" } as const,
};

describe("Krankheitsausfall in der Tageskarte", () => {
  it("sichert Plan und pausierte Angaben und stellt denselben Dienst nach Backup wieder her", async () => {
    const source = await setupTvlShiftWork();
    const target = await setupTvlShiftWork();
    try {
      const saved = await saveShift(source.db, {
        ...night,
        absencePay: overtimeReferenceFacts(true),
      });
      expect(saved.absencePay?.rosteredOvertime).toBe(true);
      const off = await saveShift(
        source.db,
        asSickOutage({ ...saved, expectedRevision: saved.revision }),
      );
      expect(off).toMatchObject({
        id: saved.id,
        type: "SICK",
        title: saved.title,
        alarmEnabled: false,
        notification: null,
        overtimeMinutes: 0,
      });
      expect(off.substitutionBonusCents).toBeUndefined();
      expect(sickOutageMinutes(off, "Europe/Berlin")).toBe(570);
      const worked = await saveShift(source.db, {
        ...night,
        date: "2026-10-22",
        absencePay: overtimeReferenceFacts(false),
      });
      const file = await exportTvlBackup(source);
      await restoreLocalBackup(target.db, await validateTvlBackup(file.serialized));
      const entries = await listCalendarEntries(target.db);
      expect(entries.find((row) => row.id === worked.id)).toMatchObject({
        absencePay: { rosteredOvertime: false },
        tariffOvertimeConfirmed: true,
        overtimeMinutes: 20,
      });
      const entry = entries.find((row) => row.id === off.id);
      if (!entry || entry.kind !== "SHIFT") throw Error("Dienst fehlt");
      expect(isSickOutage(entry)).toBe(true);
      const restored = await saveShift(target.db, {
        ...restoreSickOutage(entry),
        expectedRevision: entry.revision,
      });
      expect(restored).toEqual({
        ...saved,
        revision: restored.revision,
        updatedAt: restored.updatedAt,
      });
    } finally {
      source.adapter.database.close();
      target.adapter.database.close();
    }
  });
  it("blockiert doppelte Einträge in der Schnellplanung und erlaubt einen getrennten zweiten Dienst", async () => {
    const source = await setupTvlShiftWork();
    try {
      const sick = {
        ...night,
        type: "SICK" as const,
        allDay: true,
        startTime: null,
        endTime: null,
        breakMinutes: 0,
        alarm: null,
        alarmEnabled: false,
      };
      const off = await saveShift(source.db, asSickOutage(night));
      await expect(saveShift(source.db, sick)).rejects.toThrow(/Krank/);
      await expect(saveShift(source.db, night)).rejects.toThrow(/Krank/);
      await saveShift(
        source.db,
        asSickOutage({ ...night, startTime: "09:00", endTime: "12:00", type: "DAY" }),
      );
      await saveShift(source.db, { ...restoreSickOutage(off), expectedRevision: off.revision });
      await saveShift(source.db, { ...night, date: "2026-12-13" });
      await expect(saveShift(source.db, { ...sick, date: "2026-12-13" })).rejects.toThrow(
        /geplanten Dienst/,
      );
    } finally {
      source.adapter.database.close();
    }
  });
  it("verwirft ungültige Wiederherstellungsdaten und belässt Urlaub unverändert", () => {
    const off = asSickOutage(night);
    const facts = off.absencePay!;
    expect(() => validateShift({ ...off, type: "VACATION" })).toThrow();
    for (const invalid of [
      { alarm: { time: "25:65" } },
      { notification: {} },
      { substitutionBonusCents: -1 },
      { overtimeMinutes: 1.5 },
    ]) {
      expect(() =>
        validateShift({
          ...off,
          absencePay: {
            ...facts,
            sickRestore: { ...facts.sickRestore!, ...invalid } as typeof facts.sickRestore,
          },
        }),
      ).toThrow();
    }
  });
});
