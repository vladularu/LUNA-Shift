import { describe, expect, it } from "vitest";
import { shift } from "@/domain/confirmation-test-fixtures";
import type { CalendarEntry } from "@/domain/types";
import { redirectAppOpenIntent } from "@/navigation/app-open-intent";
import { nextShiftWidgetSteps, type NextShiftWidgetEntry } from "./next-shift-widget-data";

function timeline(
  entries: readonly CalendarEntry[],
  time = "2026-12-31T12:00:00Z",
  hasProfile = true,
) {
  const steps = nextShiftWidgetSteps({
    entries,
    now: new Date(time),
    hasProfile,
    timeZone: "Europe/Berlin",
    scheme: "pflegeshift-internal",
  });
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

function at(entries: readonly NextShiftWidgetEntry[], time: string) {
  return entries.findLast((entry) => entry.timestamp <= Date.parse(time));
}

describe("next shift on the Lock Screen", () => {
  it("keeps the next personal duty across its start and midnight until it ends", () => {
    const entries = timeline([
      shift({
        date: "2027-01-02",
        symbol: "sunrise",
        title: "Frühdienst",
        startTime: "06:00",
        endTime: "14:00",
      }),
      shift({
        date: "2026-12-31",
        startTime: "06:00",
        endTime: "12:00",
        title: "Schon beendet",
      }),
      shift({
        date: "2027-01-01",
        title: "Nachtdienst",
        symbol: "moon",
        note: "Private Notiz",
        startTime: "21:00",
        endTime: "06:00",
      }),
      shift({ date: "2026-12-31", startTime: "14:00", deletedAt: "2026-12-31T12:00:00Z" }),
      shift({ date: "2026-12-31", type: "VACATION" }),
      shift({ date: "2026-12-31", type: "FREE" }),
      shift({ date: "2026-12-31", type: "SICK" }),
      {
        ...shift({ date: "2026-12-31", title: "Privater Termin" }),
        kind: "APPOINTMENT",
        allDay: false,
      },
    ]);

    const first = entries[0];
    expect(first).toEqual({
      timestamp: Date.parse("2026-12-31T12:00:00Z"),
      state: "ready",
      shift: {
        day: "Morgen",
        daysAway: 1,
        title: "Nachtdienst",
        startTime: "21:00",
        time: "21:00–06:00",
        symbol: "moon",
        url: "pflegeshift-internal:///?month=2027-01",
      },
    });
    if (first.state !== "ready") throw new Error("Missing next shift");
    expect(redirectAppOpenIntent({ path: first.shift.url, initial: true })).toBe("/");
    expect(redirectAppOpenIntent({ path: first.shift.url, initial: false })).toBeNull();
    expect(at(entries, "2026-12-31T23:00:00Z")).toMatchObject({
      shift: { day: "Heute", daysAway: 0 },
    });
    expect(at(entries, "2027-01-01T20:00:00Z")).toMatchObject({
      shift: { day: "Heute", title: "Nachtdienst", startTime: "21:00" },
    });
    expect(at(entries, "2027-01-01T23:00:00Z")).toMatchObject({
      shift: { day: "Läuft", title: "Nachtdienst", time: "21:00–06:00" },
    });
    expect(at(entries, "2027-01-02T05:00:00Z")).toMatchObject({
      shift: { day: "Heute", title: "Frühdienst", startTime: "06:00", symbol: "rise" },
    });
    expect(JSON.stringify(entries)).not.toMatch(/Private Notiz|Privater Termin|Schon beendet/);
  });

  it("keeps an ongoing duty ahead of a later duty with an earlier end", () => {
    const entries = timeline(
      [
        shift({ date: "2026-12-01", title: "Spät", startTime: "13:18", endTime: "21:30" }),
        shift({ date: "2026-12-01", title: "Kurz", startTime: "19:00", endTime: "20:30" }),
        shift({ date: "2026-12-01", title: "Nacht", startTime: "21:00", endTime: "07:30" }),
      ],
      "2026-12-01T19:00:00Z",
    );

    expect(at(entries, "2026-12-01T19:00:00Z")).toMatchObject({
      shift: { title: "Spät", startTime: "13:18" },
    });
    expect(at(entries, "2026-12-01T20:30:00Z")).toMatchObject({
      shift: { title: "Nacht", startTime: "21:00" },
    });
  });

  it.each(["Spät", "Spätdienst auf Station 3"])(
    "keeps the complete title and separate times for %s",
    (title) => {
      const entries = timeline([
        shift({ date: "2026-12-31", title, startTime: "13:18", endTime: "21:30", symbol: "sun" }),
      ]);
      expect(entries[0]).toMatchObject({
        state: "ready",
        shift: { title, startTime: "13:18", time: "13:18–21:30", symbol: "sun" },
      });
    },
  );

  it("uses local midnight for the count through the daylight-saving change", () => {
    const entries = timeline(
      [
        shift({
          date: "2026-03-30",
          startTime: "06:00",
          endTime: "14:00",
          symbol: "Eigenes Symbol",
        }),
      ],
      "2026-03-28T15:00:00Z",
    );
    expect(entries[0]).toMatchObject({
      shift: { day: "30.3.", daysAway: 2, symbol: "calendar", symbolText: "Eigenes Symbol" },
    });
    expect(at(entries, "2026-03-28T23:00:00Z")).toMatchObject({ shift: { day: "Morgen" } });
    expect(at(entries, "2026-03-29T22:00:00Z")).toMatchObject({ shift: { day: "Heute" } });
    expect(at(entries, "2026-03-30T04:00:00Z")).toMatchObject({
      shift: { startTime: "06:00" },
    });
    expect(at(entries, "2026-03-30T12:00:00Z")).toMatchObject({ state: "empty" });
  });

  it("keeps a genuine all-day duty through its calendar day", () => {
    const entries = timeline([
      shift({ date: "2026-12-31", type: "TRAINING", allDay: true, startTime: null, endTime: null }),
    ]);
    expect(entries[0]).toMatchObject({ shift: { day: "Heute", time: "Ganztägig" } });
    expect(at(entries, "2026-12-31T23:00:00Z")).toMatchObject({ state: "empty" });
  });

  it("has distinct setup, empty and expired states without stale duty details", () => {
    expect(timeline([], undefined, false)).toEqual([
      { timestamp: Date.parse("2026-12-31T12:00:00Z"), state: "setup" },
    ]);
    const entries = timeline([shift({ date: "2027-01-28" })]);
    expect(entries.map((entry) => entry.state)).toEqual(["empty", "expired"]);
    expect(entries[0]).toMatchObject({ through: "27.1." });
    expect(at(entries, "2027-01-27T23:00:00Z")).toMatchObject({ state: "expired" });
  });
});
