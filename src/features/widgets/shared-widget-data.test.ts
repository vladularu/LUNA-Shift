import { describe, expect, it } from "vitest";
import type { CachedSharedCalendar } from "@/domain/calendar-sharing";
import type { ShiftEntry } from "@/domain/types";
import { calendarChipPalette, sharedCalendarChipPalette } from "@/theme/color-contrast";
import { buildCalendarWidgetTimeline } from "./calendar-widget-data";
const cache: CachedSharedCalendar = {
  accountId: "reader",
  visible: true,
  fetchedAt: "2026-10-31T11:00:00Z",
  calendar: {
    id: "plan",
    ownerId: "other",
    name: "Loni",
    color: "#0088CC",
    visibility: "DETAILS",
    revision: 2,
    isOwner: false,
    publishedAt: "2026-10-31T11:00:00Z",
  },
  entries: [
    {
      id: "night",
      title: "Nacht",
      color: "#CCAA33",
      symbol: "moon",
      startsAt: "2026-11-01T20:00:00Z",
      endsAt: "2026-11-02T06:00:00Z",
      allDay: false,
      breakMinutes: 60,
      timeZone: "Europe/Berlin",
    },
  ],
};
const ownShift: ShiftEntry = {
  kind: "SHIFT",
  id: "own",
  date: "2026-11-01",
  templateId: null,
  title: "Eigener Dienst",
  type: "EARLY",
  startTime: "06:00",
  endTime: "14:00",
  breakMinutes: 30,
  color: "#123456",
  symbol: "sun",
  note: "PRIVATE",
  overtimeMinutes: 0,
  holidayPremiumMode: "WITH_TIME_OFF",
  revision: 1,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  deletedAt: null,
};
function timeline(
  sharedCalendars: readonly CachedSharedCalendar[],
  options: Partial<Parameters<typeof buildCalendarWidgetTimeline>[0]> = {},
) {
  return buildCalendarWidgetTimeline({
    entries: [],
    now: new Date("2026-10-31T12:00:00Z"),
    timeZone: "Europe/Berlin",
    scheme: "lunashift",
    hasProfile: true,
    sharedCalendars,
    ...options,
  });
}
describe("geteilte Dienste im Widget", () => {
  it.each([
    [true, false, "21:00"],
    [false, true, "9:00 h"],
    [true, true, "21:00 · 9:00 h"],
    [false, false, null],
  ] as const)(
    "applies time=%s and duration=%s in every grid",
    (showShiftTimes, showShiftDuration, detail) => {
      const props = timeline([cache], {
        display: { labelMode: "FULL", showShifts: true, showShiftTimes, showShiftDuration },
      })[0].props;
      for (const grid of [props.days, props.weekDays, props.monthDays]) {
        expect(grid.find((day) => day.date === "2026-11-01")!.shifts[0]).toMatchObject({
          detail,
          ownerName: "Loni",
          ownerColor: "#0088CC",
        });
      }
    },
  );
  it.each([
    ["FULL", "Nacht", null],
    ["SHORT", "N", null],
    ["SYMBOL", "moon", "moon"],
  ] as const)("uses the viewer's %s label setting", (labelMode, displayLabel, symbol) => {
    const day = timeline([cache], {
      display: { labelMode, showShiftTimes: true, showShiftDuration: false, showShifts: true },
    })[0].props.weekDays.find((item) => item.date === "2026-11-01")!;
    expect(day.shifts[0]).toMatchObject({
      displayLabel,
      symbol,
      detail: "21:00",
      ownerName: "Loni",
    });
  });
  it.each([
    ["sunrise", "sunrise", "rise"],
    ["clock", "clock", "time"],
    ["calendar", "calendar", undefined],
    ["unavailable", "xmark.circle", undefined],
  ] as const)("renders the shared %s symbol", (symbol, nativeSymbol, symbolId) => {
    const shared = { ...cache, entries: [{ ...cache.entries[0], symbol }] };
    const day = timeline([shared], {
      display: {
        labelMode: "SYMBOL",
        showShiftTimes: false,
        showShiftDuration: false,
        showShifts: true,
      },
    })[0].props.weekDays.find((item) => item.date === "2026-11-01")!;
    expect(day.shifts[0].symbol).toBe(nativeSymbol);
    expect(day.shifts[0].symbolId).toBe(symbolId);
    expect(day.shifts[0].symbolColor).toBeDefined();
    expect(day.shifts[0].ownerColor).toBe(cache.calendar.color);
    expect(day.shifts[0].sickOutage).toBeUndefined();
    expect(day.shifts[0].plannedTitle).toBeUndefined();
  });
  it("preserves the shift color and a separate person marker across months", () => {
    const day = timeline([cache])[0].props.days.find((item) => item.date === "2026-11-01")!;
    expect(day.shifts[0]).toMatchObject({
      title: "Nacht",
      color: "#CCAA33",
      ownerName: "Loni",
      ownerColor: "#0088CC",
      start: "21:00",
      end: "07:00",
      nextDay: true,
    });
    expect(day.url).toBe("lunashift:///?month=2026-10");
  });
  it("removes hidden, revoked/removed and owner caches", () => {
    for (const caches of [
      [],
      [{ ...cache, visible: false }],
      [{ ...cache, calendar: { ...cache.calendar, isOwner: true } }],
    ])
      expect(timeline(caches)[0].props.days.flatMap((day) => day.shifts)).toEqual([]);
  });
  it("expires shared entries at the exact cache deadline while keeping the local timeline usable", () => {
    const entries = timeline([cache]);
    const expiry = entries.find(
      (entry) => entry.date.toISOString() === "2026-11-01T11:00:00.000Z",
    )!;
    expect(expiry.props.state).toBe("ready");
    expect(expiry.props.days.flatMap((day) => day.shifts)).toEqual([]);
    expect(entries[1].props.days.flatMap((day) => day.shifts)).toHaveLength(1);
  });
  it("projects only explicit public fields, including availability-only entries", () => {
    const publicCache = {
      ...cache,
      calendar: { ...cache.calendar, visibility: "AVAILABILITY" as const },
      entries: [
        {
          ...cache.entries[0],
          title: "Nicht verfügbar",
          color: "#777777",
          symbol: "unavailable",
          note: "SECRET",
          salary: 12345,
        },
      ],
    };
    const result = JSON.stringify(timeline([publicCache]));
    expect(result).toContain("Nicht verfügbar");
    expect(result).not.toMatch(/SECRET|salary|Nacht/);
  });
});

describe("widget priority across all calendar grids", () => {
  const grids = ["days", "weekDays", "monthDays"] as const;
  it.each(grids)("keeps own shifts first and includes a shared companion in %s", (grid) => {
    const day = timeline([cache], { entries: [ownShift] })[0].props[grid].find(
      (day) => day.date === ownShift.date,
    )!;
    expect(day.shifts.map((shift) => shift.id)).toEqual(["own"]);
    expect(day.companion).toMatchObject({ title: "Nacht", ownerName: "Loni" });
    expect(JSON.stringify(day)).not.toContain("PRIVATE");
  });
  it.each(grids)("shows two shared shifts in app calendar order in %s", (grid) => {
    const earlier = {
      ...cache.entries[0],
      id: "early",
      title: "Früh",
      startsAt: "2026-11-01T06:00:00Z",
      endsAt: "2026-11-01T14:00:00Z",
    };
    const second = {
      ...cache,
      calendar: { ...cache.calendar, id: "another", name: "Andere Person" },
      entries: [earlier],
    };
    for (const shared of [
      [cache, second],
      [second, cache],
    ]) {
      const day = timeline(shared)[0].props[grid].find((day) => day.date === ownShift.date)!;
      expect(day.shifts).toHaveLength(1);
      expect(day.shifts[0].ownerName).toBe(shared[0].calendar.name);
      expect(day.companion?.ownerName).toBe(shared[1].calendar.name);
      expect([day.shifts[0].title, day.companion?.title]).toEqual(
        shared.map((c) => c.entries[0].title),
      );
    }
  });
  it("uses stable IDs for both equally early shared shifts", () => {
    const second = { ...cache, calendar: { ...cache.calendar, id: "aaa" } };
    for (const shared of [
      [cache, second],
      [second, cache],
    ]) {
      const day = timeline(shared)[0].props.days.find((day) => day.date === ownShift.date)!;
      expect([day.shifts[0].id, day.companion?.id]).toEqual(
        shared.map((c) => "shared:" + c.calendar.id + ":night"),
      );
    }
  });
  it.each(["SYMBOL", "FULL", "SHORT"] as const)(
    "limits %s shared payloads to visible shifts and overflow colors",
    (labelMode) => {
      const second = {
        ...cache,
        calendar: { ...cache.calendar, id: "other", name: "Hidden person" },
        entries: [{ ...cache.entries[0], title: "Hidden service" }],
      };
      const entries = timeline([{ ...cache, localColor: "#B922A3" }, second], {
        entries: [ownShift],
        display: { labelMode, showShiftTimes: true, showShiftDuration: false, showShifts: true },
      });
      for (const grid of grids) {
        const day = entries[0].props[grid].find((item) => item.date === ownShift.date)!;
        expect(day.companion).toMatchObject({
          ownerColor: "#B922A3",
          displayLabel: labelMode === "SHORT" ? "N" : labelMode === "FULL" ? "Nacht" : "moon",
          detail: "21:00",
        });
        expect(day.hiddenSharedCount).toBe(1);
        expect(day.hiddenSharedColors).toEqual(["#CCAA33"]);
        expect(JSON.stringify(day)).not.toMatch(/Hidden|PRIVATE/);
        const expired = entries
          .find((item) => item.date.toISOString() === "2026-11-01T11:00:00.000Z")!
          .props[grid].find((item) => item.date === ownShift.date)!;
        expect(expired.companion).toBeUndefined();
        expect(expired.hiddenSharedCount).toBeUndefined();
        expect(expired.shifts[0].id).toBe("own");
      }
    },
  );
  it.each(grids)("allows shared fallback after an own shift is deleted in %s", (grid) => {
    const day = timeline([cache], { entries: [{ ...ownShift, deletedAt: "2026-10-31" }] })[0].props[
      grid
    ].find((day) => day.date === ownShift.date)!;
    expect(day.shifts).toHaveLength(1);
    expect(day.shifts[0].ownerName).toBe("Loni");
  });
  it("shows a companion before another own shift and removes it when sharing is hidden", () => {
    const entries = [ownShift, { ...ownShift, id: "other", startTime: "15:00", endTime: "19:00" }];
    const mixed = timeline([cache], { entries })[0].props;
    const hidden = timeline([{ ...cache, visible: false }], { entries })[0].props;
    for (const grid of grids) {
      const day = mixed[grid].find((day) => day.date === ownShift.date)!;
      expect(day.shifts.map((shift) => shift.id)).toEqual(["own", "other"]);
      expect(day.companion?.ownerName).toBe("Loni");
      expect(hidden[grid].find((day) => day.date === ownShift.date)?.companion).toBeUndefined();
    }
  });
  it("hides shared-only days when services are off", () => {
    const props = timeline([cache], {
      display: {
        labelMode: "SYMBOL",
        showShiftTimes: false,
        showShiftDuration: false,
        showShifts: false,
      },
    })[0].props;
    for (const grid of grids) expect(JSON.stringify(props[grid])).not.toMatch(/Nacht|Loni/);
  });
  it("does not mistake a hidden own shift for an empty day", () => {
    const props = timeline([cache], {
      entries: [ownShift],
      display: {
        labelMode: "SHORT",
        showShiftTimes: true,
        showShiftDuration: false,
        showShifts: false,
      },
    })[0].props;
    for (const grid of grids) {
      expect(props[grid].find((day) => day.date === ownShift.date)!.shifts).toEqual([]);
    }
  });
  it("treats an explicitly entered free day as an own entry", () => {
    const day = timeline([cache], {
      entries: [{ ...ownShift, type: "FREE", title: "Frei", startTime: null, endTime: null }],
    })[0].props.days.find((day) => day.date === ownShift.date)!;
    expect(day.shifts.map((shift) => shift.title)).toEqual(["Frei"]);
    expect(day.companion?.ownerName).toBe("Loni");
  });
  it("keeps own entries at the exact shared cache expiry", () => {
    const result = timeline([cache], { entries: [ownShift] });
    const expired = result.find(
      (entry) => entry.date.toISOString() === "2026-11-01T11:00:00.000Z",
    )!;
    for (const grid of grids) {
      expect(
        expired.props[grid]
          .find((day) => day.date === ownShift.date)!
          .shifts.map((shift) => shift.id),
      ).toEqual(["own"]);
    }
  });
});

describe("shared widget colors match the app calendar", () => {
  it.each(["days", "weekDays", "monthDays"] as const)(
    "uses muted shared text without changing own shift colors in %s",
    (grid) => {
      const color = "#FF526D";
      const shared = { ...cache, entries: [{ ...cache.entries[0], color }] };
      const sharedShift = timeline([shared])[0].props[grid].find(
        (day) => day.date === ownShift.date,
      )!.shifts[0];
      const own = timeline([shared], { entries: [{ ...ownShift, color }] })[0].props[grid].find(
        (day) => day.date === ownShift.date,
      )!.shifts[0];
      for (const mode of ["light", "dark"] as const) {
        const dark = mode === "dark";
        expect(sharedShift[mode]).toEqual(sharedCalendarChipPalette(color, dark));
        expect(sharedShift[mode].onDetail).not.toBe(calendarChipPalette(color, dark).onDetail);
        expect(own[mode]).toEqual(calendarChipPalette(color, dark));
      }
      expect(sharedShift.ownerColor).toBe(cache.calendar.color);
      expect(sharedShift.color).toBe(color);
    },
  );
});

it("keeps shared appointments separate from the shift fallback and respects visibility and expiry", () => {
  const shared = {
    ...cache,
    entries: [
      cache.entries[0],
      {
        ...cache.entries[0],
        id: "appt",
        kind: "APPOINTMENT" as const,
        title: "Besprechung",
        note: "SECRET",
      },
    ],
  };
  const result = timeline([shared], { entries: [ownShift] });
  for (const grid of ["days", "weekDays", "monthDays"] as const) {
    const day = result[0].props[grid].find((day) => day.date === ownShift.date)!;
    expect(day.shifts.map((item) => item.id)).toEqual(["own"]);
    expect(day.appointments).toEqual([
      expect.objectContaining({
        title: "Besprechung",
        ownerName: "Loni",
        ownerColor: "#0088CC",
        start: "21:00",
      }),
    ]);
  }
  expect(JSON.stringify(result)).not.toMatch(/SECRET|PRIVATE/);
  const hidden = timeline([shared], {
    display: {
      labelMode: "FULL",
      showShifts: true,
      showShiftTimes: true,
      showShiftDuration: false,
      showAppointments: false,
    },
  });
  expect(hidden[0].props.days.flatMap((day) => day.appointments ?? [])).toEqual([]);
  const expired = result.find((entry) => entry.date.toISOString() === "2026-11-01T11:00:00.000Z")!;
  expect(expired.props.days.flatMap((day) => day.appointments ?? [])).toEqual([]);
});
it("uses the viewer's pastel palette for shared entries without recoloring the person", () => {
  const props = timeline([cache], {
    display: {
      labelMode: "FULL",
      showShifts: true,
      showShiftTimes: true,
      showShiftDuration: false,
      pastelColors: true,
    },
  })[0].props;
  for (const grid of [props.days, props.weekDays, props.monthDays]) {
    const shift = grid.find((day) => day.date === ownShift.date)!.shifts[0];
    expect(shift.light).toEqual(sharedCalendarChipPalette(shift.color, false, true));
    expect(shift.dark).toEqual(sharedCalendarChipPalette(shift.color, true, true));
    expect(shift.ownerColor).toBe(cache.calendar.color);
  }
});
