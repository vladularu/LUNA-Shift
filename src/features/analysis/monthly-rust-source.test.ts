import { overtimeReferenceFacts } from "@/domain/absence-pay";
import { it, expect } from "vitest";
import { asSickOutage } from "@/domain/sick-outage";
import { TariffAnnualTestDatabase } from "@/infrastructure/database/tariff-annual-test-database";
import { saveShift } from "@/infrastructure/database/calendar-entry-repository";
import { work, shift } from "@/engine/remuneration-test-fixtures";
import { createStoredMonthlyRustInputReader } from "./monthly-rust-source";

it("prepares the loaded calendar window while rejecting changed revisions inside it", async () => {
  const adapter = new TariffAnnualTestDatabase();
  try {
    await adapter.setup();
    const read = createStoredMonthlyRustInputReader(adapter.db, {
      source: "APP_EMBEDDED",
      activeGeneration: null,
      selectedGeneration: null,
      keyId: null,
      fallbackReason: null,
    });
    const current = await saveShift(adapter.db, {
      ...shift({ date: "2026-11-20" }),
      overtimeMinutes: 30,
      tariffOvertimeConfirmed: true,
      absencePay: overtimeReferenceFacts(false),
      id: undefined,
    });
    const request = { entries: [current], profile: work };
    const initial = await read(request);
    expect(initial.sources.CALENDAR_ENTRIES).toMatchObject({
      shiftRows: [{ id: current.id, absence_pay_json: null }],
    });
    expect(current.absencePay?.rosteredOvertime).toBe(false);
    const missed = await saveShift(
      adapter.db,
      asSickOutage({
        ...shift({ date: "2026-12-12", type: "NIGHT", startTime: "21:00", endTime: "07:00" }),
        id: undefined,
      }),
    );
    const window = await read({ ...request, entries: [current, missed] });
    const rows = window.sources.CALENDAR_ENTRIES as {
      shiftRows: { id: string; absence_pay_json: string }[];
    };
    const projected = JSON.parse(
      rows.shiftRows.find((row) => row.id === missed.id)!.absence_pay_json,
    );
    expect(projected.plannedShift).toEqual(missed.absencePay?.plannedShift);
    expect(projected).not.toHaveProperty("sickRestore");
    expect(missed.absencePay?.sickRestore).toBeDefined();
    const school = await saveShift(
      adapter.db,
      asSickOutage({
        ...shift({ date: "2026-12-14", type: "TRAINING", startTime: "08:00", endTime: "16:00" }),
        id: undefined,
      }),
    );
    const next = await read({ ...request, entries: [current, missed, school] });
    const nextRows = next.sources.CALENDAR_ENTRIES as typeof rows;
    const native = JSON.parse(
      nextRows.shiftRows.find((row) => row.id === school.id)!.absence_pay_json,
    );
    expect(native.plannedShift).toEqual({ ...school.absencePay?.plannedShift, type: "CUSTOM" });
    expect(native).not.toHaveProperty("sickRestore");
    expect(school.absencePay?.plannedShift?.type).toBe("TRAINING");
    const currentReader = createStoredMonthlyRustInputReader(
      adapter.db,
      {
        source: "APP_EMBEDDED",
        activeGeneration: null,
        selectedGeneration: null,
        keyId: null,
        fallbackReason: null,
      },
      "ABSENCE_PAYROLL",
    );
    const currentWindow = await currentReader({ ...request, entries: [current, missed, school] });
    const raw = currentWindow.sources.CALENDAR_ENTRIES as typeof rows;
    for (const entry of [current, missed, school]) {
      expect(
        JSON.parse(raw.shiftRows.find((row) => row.id === entry.id)!.absence_pay_json),
      ).toEqual(entry.absencePay);
    }
    expect(currentWindow.sources).toHaveProperty("NET_PAY_SETTINGS_TIMELINE");
    await saveShift(adapter.db, { ...shift({ date: "2020-01-10" }), id: undefined });
    expect((await read(request)).sources.CALENDAR_ENTRIES).toEqual(
      initial.sources.CALENDAR_ENTRIES,
    );
    await saveShift(adapter.db, {
      ...current,
      expectedRevision: current.revision,
      endTime: "04:00",
    });
    await expect(read(request)).rejects.toThrow("RUST_MONTH_INPUT_CHANGED");
  } finally {
    adapter.database.close();
  }
});
