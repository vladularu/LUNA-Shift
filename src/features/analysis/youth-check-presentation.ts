import { Temporal } from "@js-temporal/polyfill";
import type { ComplianceIssue, ShiftEntry } from "@/domain/types";
import { calculateTimedShiftBounds } from "@/engine/working-time";
import { youthDutyDays } from "@/engine/simple-youth-duty-time";
import { weekWorkMinutes } from "@/engine/simple-youth-duty-week";
import type { ComparisonRows } from "./check-comparison-rows";
import { comparisonDuration } from "./comparison-duration";

type Finding = {
  title?: string;
  period?: { from: string; until: string };
  rows: ComparisonRows;
  summary: string;
  week?: { dates: string[]; recorded: string[]; dutiesForDate: (date: string) => ShiftEntry[] };
};

export function durationComparison(
  limit: number,
  actual: number,
  minimum = false,
): ComparisonRows | undefined {
  const delta = minimum ? limit - actual : actual - limit;
  if (delta <= 0) return;
  return [
    [minimum ? "Mindestdauer" : "Regulär höchstens", comparisonDuration(limit)],
    ["Eingeplant", comparisonDuration(actual)],
    ["Abweichung", comparisonDuration(delta) + (minimum ? " weniger" : " mehr")],
  ];
}

// Reconstruct the display only for complete, matching simple-duty findings.
export function youthComparison(
  issue: ComplianceIssue,
  shifts: readonly ShiftEntry[],
  zone: string,
): Finding | undefined {
  if (!issue.rule.startsWith("JARBSCHG_") || issue.tariff || issue.kind !== "LEGAL") return;
  const ids = new Set(issue.relatedShiftIds);
  if (!ids.size) return;
  try {
    const at = (minute: number) =>
      Temporal.Instant.fromEpochMilliseconds(minute * 60000).toZonedDateTimeISO(zone);
    const intervals = [];
    for (const shift of shifts) {
      if (!ids.has(shift.id) || shift.deletedAt !== null) continue;
      const bounds = calculateTimedShiftBounds(shift, zone);
      if (!bounds || shift.specialDuty) return;
      intervals.push({
        shift,
        ...bounds,
        start: at(bounds.startEpochMinutes),
        end: at(bounds.endEpochMinutes),
      });
    }
    if (
      intervals.length !== ids.size ||
      new Set(intervals.map((i) => i.shift.id)).size !== ids.size
    )
      return;
    const date = Temporal.PlainDate.from(issue.date);
    const days = youthDutyDays(intervals).filter((d) => d.workMinutes > 0);
    const day = days.find((d) => d.date === issue.date);
    if (!day) return;
    switch (issue.rule) {
      case "JARBSCHG_15_FIVE_DAYS":
      case "JARBSCHG_8_WEEK": {
        const monday = date.subtract({ days: date.dayOfWeek - 1 });
        const dates = Array.from({ length: 7 }, (_, i) => monday.add({ days: i }).toString());
        const week = days.filter((d) => dates.includes(d.date));
        const recorded = week.map((d) => d.date);
        const count = week.length;
        const period = { from: dates[0], until: dates[6] };
        const calendar = {
          dates,
          recorded,
          dutiesForDate: (key: string) =>
            week.find((d) => d.date === key)?.intervals.map((i) => i.shift) ?? [],
        };
        if (issue.rule === "JARBSCHG_8_WEEK") {
          const rows = durationComparison(2400, weekWorkMinutes(week));
          if (rows)
            return {
              rows,
              period,
              week: calendar,
              summary:
                "Weitere Arbeitszeiten und anrechenbare Feiertagsstunden können hinzukommen. Für Feiertagsbrücken gelten besondere Ausgleichsregeln.",
            };
          return;
        }
        if (count < 6) return;
        return {
          period,
          week: calendar,
          title: count + " Arbeitstage in einer Woche",
          rows: [
            ["Regulär höchstens", "5 Tage"],
            ["Eingeplant", count + " Tage"],
            ["Abweichung", count === 6 ? "1 Tag mehr" : "2 Tage mehr"],
          ],
          summary:
            count === 7
              ? "Du bist an allen sieben Tagen eingeteilt."
              : !recorded.includes(dates[6])
                ? "Du bist von Montag bis Samstag eingeteilt."
                : !recorded.includes(dates[0])
                  ? "Du bist von Dienstag bis Sonntag eingeteilt."
                  : "Du hast diese Woche nur einen freien Tag.",
        };
      }
      case "JARBSCHG_17_FREE_SUNDAYS": {
        const from = date.with({ day: 1 });
        const until = date.with({ day: date.daysInMonth });
        const total = Math.floor((date.daysInMonth + from.dayOfWeek - 1) / 7);
        const worked = days.filter(
          (d) =>
            d.date.slice(0, 7) === issue.date.slice(0, 7) &&
            Temporal.PlainDate.from(d.date).dayOfWeek === 7,
        ).length;
        const free = total - worked;
        if (free < 2)
          return {
            period: { from: from.toString(), until: until.toString() },
            rows: [
              ["Mindestens", "2 freie Sonntage"],
              ["Mit Dienst", worked + " von " + total],
              ["Freie Sonntage", String(free)],
            ],
            summary: free
              ? "Du hast diesen Monat nur einen Sonntag frei."
              : "Du hast diesen Monat an jedem Sonntag Dienst.",
          };
        return;
      }
      case "JARBSCHG_8_DAILY": {
        const rows = durationComparison(480, day.workMinutes);
        if (rows)
          return {
            rows,
            summary:
              day.workMinutes <= 510
                ? "Bis zu 8½ Stunden können bei kürzeren Arbeitstagen in derselben Woche zulässig sein. Für Feiertagsbrücken gelten besondere Regeln."
                : "Deine Arbeitszeit liegt auch über 8½ Stunden. Für Feiertagsbrücken gelten besondere Regeln.",
          };
        return;
      }
      case "JARBSCHG_11_BREAK_DURATION": {
        const rows = durationComparison(
          day.workMinutes > 360 ? 60 : day.workMinutes > 270 ? 30 : 0,
          day.breakMinutes,
          true,
        );
        if (rows)
          return {
            rows,
            summary: day.hasGap
              ? "Zwischen deinen Diensten liegt eine Unterbrechung. Prüfe, ob sie eine Ruhepause war."
              : "Bei " +
                comparisonDuration(day.workMinutes) +
                " Arbeitszeit ist zu wenig Pause eingetragen.",
          };
        return;
      }
      case "JARBSCHG_12_SPAN": {
        if (!intervals.every((i) => i.shift.date === issue.date)) return;
        const rows = durationComparison(
          600,
          Math.max(...intervals.map((i) => i.endEpochMinutes)) -
            Math.min(...intervals.map((i) => i.startEpochMinutes)),
        );
        if (rows)
          return {
            rows,
            summary: "Deine Dienstspanne umfasst auch die Pausen zwischen Beginn und Ende.",
          };
      }
    }
  } catch {
    return;
  }
}
