import { Temporal } from "@js-temporal/polyfill";
import type { CalendarEntry, ShiftEntry } from "@/domain/types";
import { compareCalendarEntries } from "@/engine/calendar-entry-order";
import { calculateTimedShiftBounds } from "@/engine/working-time";
import { isShiftSymbolId } from "@/theme/shift-symbols";
import { calendarWidgetMonthUrl, WIDGET_VISIBLE_DAYS } from "./calendar-widget-data";

interface NextShiftWidgetShift {
  readonly day: string;
  readonly daysAway: number;
  readonly title: string;
  readonly startTime: string | null;
  readonly time: string;
  readonly symbol: string;
  readonly symbolText?: string;
  readonly url: string;
}

export type NextShiftWidgetEntry = { readonly timestamp: number } & (
  | { readonly state: "ready"; readonly shift: NextShiftWidgetShift }
  | { readonly state: "empty"; readonly through: string }
  | { readonly state: "setup" | "expired" }
);

function shortDate(day: Temporal.PlainDate): string {
  return `${day.day}.${day.month}.`;
}

export function* nextShiftWidgetSteps({
  entries,
  now,
  timeZone,
  scheme,
  hasProfile,
}: {
  readonly entries: readonly CalendarEntry[];
  readonly now: Date;
  readonly timeZone: string;
  readonly scheme: string;
  readonly hasProfile: boolean;
}): Generator<void, readonly NextShiftWidgetEntry[]> {
  const timestamp = now.getTime();
  if (!hasProfile) return [{ timestamp, state: "setup" }];

  const localDay = (at: number) =>
    Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(timeZone).toPlainDate();
  const today = localDay(timestamp);
  const afterLastDay = today.add({ days: WIDGET_VISIBLE_DAYS });
  const expiration = afterLastDay.toZonedDateTime(timeZone).epochMilliseconds;
  const finalDate = afterLastDay.toString();
  const through = shortDate(afterLastDay.subtract({ days: 1 }));
  const candidates: { entry: ShiftEntry; sortTimestamp: number; endsAt: number; time: string }[] =
    [];
  for (const entry of entries) {
    yield;
    if (
      entry.kind !== "SHIFT" ||
      entry.deletedAt !== null ||
      entry.date >= finalDate ||
      entry.type === "FREE" ||
      entry.type === "VACATION" ||
      entry.type === "SICK"
    )
      continue;

    const bounds = calculateTimedShiftBounds(entry, timeZone);
    if (bounds === null && !entry.allDay) continue;
    const endsAt = bounds
      ? bounds.endEpochMinutes * 60_000
      : Temporal.PlainDate.from(entry.date).add({ days: 1 }).toZonedDateTime(timeZone)
          .epochMilliseconds;
    if (endsAt <= timestamp) continue;
    candidates.push({
      entry,
      sortTimestamp: bounds ? bounds.startEpochMinutes * 60_000 : endsAt,
      endsAt,
      time: bounds ? `${entry.startTime}–${entry.endTime}` : "Ganztägig",
    });
  }
  candidates.sort(
    (a, b) => a.sortTimestamp - b.sortTimestamp || compareCalendarEntries(a.entry, b.entry),
  );

  const timeline: NextShiftWidgetEntry[] = [];
  let at = timestamp;
  for (const { entry, endsAt, time } of candidates) {
    if (at >= expiration) break;
    if (endsAt <= at) continue;
    const shiftDay = Temporal.PlainDate.from(entry.date);
    const url = calendarWidgetMonthUrl(scheme, shiftDay);
    const symbolId =
      entry.symbol === "sunrise" ? "rise" : entry.symbol === "clock" ? "time" : entry.symbol;
    const symbol = isShiftSymbolId(symbolId) ? symbolId : null;
    do {
      const currentDay = localDay(at);
      const daysAway = currentDay.until(shiftDay).days;
      timeline.push({
        timestamp: at,
        state: "ready",
        shift: {
          day:
            daysAway < 0
              ? "Läuft"
              : daysAway === 0
                ? "Heute"
                : daysAway === 1
                  ? "Morgen"
                  : shortDate(shiftDay),
          daysAway: Math.max(0, daysAway),
          title: entry.title,
          startTime: entry.allDay ? null : entry.startTime,
          time,
          symbol: symbol ?? "calendar",
          ...(symbol === null && entry.symbol ? { symbolText: entry.symbol } : {}),
          url,
        },
      });
      at = Math.min(
        endsAt,
        currentDay.add({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds,
      );
      yield;
    } while (at < endsAt && at < expiration);
  }
  if (at < expiration) timeline.push({ timestamp: at, state: "empty", through });
  timeline.push({ timestamp: expiration, state: "expired" });
  return timeline;
}
