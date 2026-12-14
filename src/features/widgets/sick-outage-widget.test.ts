import { describe, expect, it } from "vitest";
import { shift } from "@/domain/confirmation-test-fixtures";
import { asSickOutage, restoreSickOutage } from "@/domain/sick-outage";
import { calendarChipPalette } from "@/theme/color-contrast";
import { buildCalendarWidgetTimeline } from "./calendar-widget-data";
import { nextShiftWidgetSteps } from "./next-shift-widget-data";

const options = {
  now: new Date("2026-12-13T10:00:00Z"),
  timeZone: "Europe/Berlin",
  scheme: "pflegeshift",
  hasProfile: true,
};
const sickHeader = { title: "Krank", symbol: "med", color: "#7755AA" };
const types = ["EARLY", "LATE", "NIGHT", "DAY", "CUSTOM", "TRAINING", "FREE", "VACATION"] as const;
const plan = shift({
  id: "sick-late",
  date: "2026-12-13",
  title: "Spätdienst",
  type: "LATE",
  startTime: "13:18",
  endTime: "21:30",
  color: "#E74C55",
  symbol: "sun",
});

function mark(item: ReturnType<typeof shift>) {
  return shift({ ...item, ...asSickOutage(item) });
}
function outageFor(type: (typeof types)[number], date = plan.date) {
  const allDay = type === "FREE" || type === "VACATION";
  return mark(
    shift({
      ...plan,
      id: type,
      date,
      type,
      allDay,
      startTime: allDay ? null : plan.startTime,
      endTime: allDay ? null : plan.endTime,
    }),
  );
}
function next(entries: readonly ReturnType<typeof shift>[], now = options.now) {
  const steps = nextShiftWidgetSteps({ ...options, entries, now });
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

describe("sick outage widget plans", () => {
  it.each(["FULL", "SHORT", "SYMBOL"] as const)(
    "keeps plan data in %s calendar labels",
    (labelMode) => {
      const regular = shift({ ...plan, id: "regular", date: "2026-12-14" });
      const rostered = shift({
        id: "rostered",
        date: "2026-12-15",
        type: "CUSTOM",
        title: "BR",
        color: "#924ABB",
        symbol: "tool",
        startTime: "08:00",
        endTime: "12:00",
      });
      const entries = [mark(plan), regular, mark(rostered)];
      expect(next(entries)[0]).toMatchObject({
        state: "ready",
        shift: { day: "Morgen", title: regular.title, symbol: "sun" },
      });
      const props = buildCalendarWidgetTimeline({
        ...options,
        entries,
        sickHeader,
        display: { labelMode, showShifts: true, showShiftTimes: true, showShiftDuration: false },
      })[0].props;
      for (const grid of [props.days, props.weekDays, props.monthDays]) {
        const byDate = (date: string) => grid.find((day) => day.date === date)!.shifts;
        const sick = byDate("2026-12-13")[0];
        expect(sick).toMatchObject({
          sickOutage: true,
          title: "Krank",
          plannedTitle: "Spätdienst",
          start: "13:18",
          end: "21:30",
          color: sickHeader.color,
          detail: "13:18",
        });
        expect(sick.light.main).toBe(sickHeader.color);
        expect(sick.light.detail).toBe(calendarChipPalette(plan.color, false).detail);
        expect(sick.displayLabel).toBe(
          labelMode === "FULL" ? "Krank" : labelMode === "SHORT" ? "K" : "med",
        );
        const other = byDate("2026-12-15")[0];
        expect(other).toMatchObject({ title: "Krank", plannedTitle: "BR", detail: "08:00" });
        expect(other.dark.detail).toBe(calendarChipPalette(rostered.color, true).detail);
        expect(byDate("2026-12-14")[0].title).toBe(regular.title);
        if (labelMode === "SYMBOL") {
          expect([sick, byDate("2026-12-14")[0], other].map((item) => item.symbolId)).toEqual([
            "med",
            "sun",
            "med",
          ]);
        }
      }
    },
  );

  it("keeps all-day vacation/free plans and standalone sickness semantics", () => {
    const props = buildCalendarWidgetTimeline({
      ...options,
      entries: [
        outageFor("VACATION", "2026-12-14"),
        outageFor("FREE", "2026-12-15"),
        shift({
          id: "sick",
          type: "SICK",
          title: "Eigene Meldung",
          allDay: true,
          startTime: null,
          endTime: null,
          date: "2026-12-16",
        }),
      ],
    })[0].props;
    for (const day of props.days.slice(1, 3)) {
      expect(day.shifts[0]).toMatchObject({ title: "Krank", detail: "GT", sickOutage: true });
    }
    const standalone = props.days[3].shifts[0];
    expect(standalone.title).toBe("Eigene Meldung");
    expect(standalone.sickOutage).toBeUndefined();
  });

  it("returns empty then expired with all eight outages and no selected duties", () => {
    const outages = types.map((type, index) => outageFor(type, `2026-12-${13 + index}`));
    expect(next(outages).map((entry) => entry.state)).toEqual(["empty", "expired"]);
    expect(next([]).map((entry) => entry.state)).toEqual(["empty", "expired"]);
  });

  it.each(types)("restores %s to its Lock Screen behavior", (type) => {
    const marked = outageFor(type);
    expect(next([marked]).some((entry) => entry.state === "ready")).toBe(false);
    const restored = restoreSickOutage(marked);
    const entries = next([restored]);
    if (type === "FREE" || type === "VACATION")
      expect(entries.map((entry) => entry.state)).toEqual(["empty", "expired"]);
    else
      expect(entries[0]).toMatchObject({
        state: "ready",
        shift: { title: "Spätdienst", startTime: "13:18" },
      });
  });

  it("skips an ongoing night shift until the outage is undone", () => {
    const night = shift({
      date: "2026-12-12",
      title: "Nacht",
      startTime: "21:00",
      endTime: "08:00",
    });
    const now = new Date("2026-12-13T06:00:00Z");
    const marked = mark(night);
    expect(next([marked], now).some((entry) => entry.state === "ready")).toBe(false);
    expect(next([restoreSickOutage(marked)], now)[0]).toMatchObject({
      state: "ready",
      shift: { day: "Läuft", title: "Nacht" },
    });
  });
});
