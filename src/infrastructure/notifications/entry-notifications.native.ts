import { Temporal } from "@js-temporal/polyfill";
import { requireOptionalNativeModule } from "expo-modules-core";
import * as Notifications from "expo-notifications";
import type { SQLiteDatabase } from "expo-sqlite";
import { Platform } from "react-native";

import { PRODUCT_NAME } from "@/brand";
import type { CalendarEntry, EntryNotification } from "@/domain/types";
import { expandAppointmentSeries } from "@/engine/recurrence";
import { calculateTimedShiftBounds } from "@/engine/working-time";
import {
  listAllScheduledNotificationIds,
  listScheduledNotificationIds,
  replaceScheduledNotifications,
} from "@/infrastructure/notifications/notification-schedule-repository";
import {
  captureEntryNotificationGeneration,
  invalidateEntryNotifications,
  writeEntryNotificationSchedule,
} from "./entry-notification-lifecycle";

const MAX_PENDING_FOR_ENTRY = 48;
const SYSTEM_ALARM_PREFIX = "luna-alarm:";

interface EntryAlarmModule {
  isAvailable(): boolean;
  authorize(): Promise<boolean>;
  schedule(epochMilliseconds: number): Promise<string>;
  scheduleConfigured?(epochMilliseconds: number, title: string): Promise<string>;
  cancel(id: string): Promise<void>;
}

const systemAlarm =
  Platform.OS === "ios" ? requireOptionalNativeModule<EntryAlarmModule>("LunaEntryAlarm") : null;

async function cancelScheduledAlert(id: string): Promise<void> {
  if (!id.startsWith(SYSTEM_ALARM_PREFIX)) {
    await Notifications.cancelScheduledNotificationAsync(id);
    return;
  }
  if (!systemAlarm) throw new Error("Der Systemwecker ist nicht verfügbar.");
  await systemAlarm.cancel(id.slice(SYSTEM_ALARM_PREFIX.length));
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => ({
    shouldPlaySound: notification.request.content.data?.reminderKind === "ALARM",
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function offsetMinutes(rule: EntryNotification): number {
  const multiplier =
    rule.unit === "MINUTE" ? 1 : rule.unit === "HOUR" ? 60 : rule.unit === "DAY" ? 1_440 : 10_080;
  const direction = rule.direction === "BEFORE" ? -1 : 1;
  return rule.amount * multiplier * direction;
}

function scheduledInstant(
  entry: CalendarEntry,
  occurrenceDate: string,
  rule: EntryNotification,
  timeZone: string,
): Date {
  if (rule.reference === "END" && isOvernight(entry)) {
    const bounds = calculateTimedShiftBounds(
      {
        date: occurrenceDate,
        startTime: entry.startTime,
        endTime: entry.endTime,
        allDay: entry.allDay,
        breakMinutes: 0,
      },
      timeZone,
    );
    if (bounds) return new Date((bounds.endEpochMinutes + offsetMinutes(rule)) * 60_000);
  }
  const referenceTime = entry.allDay
    ? "00:00"
    : rule.reference === "END"
      ? (entry.endTime ?? entry.startTime ?? "00:00")
      : (entry.startTime ?? "00:00");
  return new Date(
    localInstant(occurrenceDate, referenceTime, timeZone).add({ minutes: offsetMinutes(rule) })
      .epochMilliseconds,
  );
}

function localInstant(occurrenceDate: string, time: string, timeZone: string) {
  const localDate = Temporal.PlainDate.from(occurrenceDate);
  const [hour, minute] = time.split(":").map(Number);
  return Temporal.ZonedDateTime.from({
    timeZone,
    year: localDate.year,
    month: localDate.month,
    day: localDate.day,
    hour,
    minute,
  });
}

type ReminderSpec =
  | { readonly kind: "NOTIFICATION"; readonly rule: EntryNotification }
  | { readonly kind: "ALARM"; readonly time: string };

function entryAlarmTime(entry: CalendarEntry): string | null {
  if (entry.allDay || entry.startTime === null) return null;
  return entry.alarm?.time ?? (entry.alarmEnabled ? entry.startTime : null);
}

function reminderSpecs(entry: CalendarEntry, alarmTime: string | null): readonly ReminderSpec[] {
  const specs: ReminderSpec[] = [];
  if (
    entry.notification &&
    !(
      alarmTime === entry.startTime &&
      alarmTime !== null &&
      entry.notification.amount === 0 &&
      entry.notification.reference === "START"
    )
  ) {
    specs.push({ kind: "NOTIFICATION", rule: entry.notification });
  }
  if (alarmTime !== null) specs.push({ kind: "ALARM", time: alarmTime });
  return specs;
}

function reminderInstant(entry: CalendarEntry, date: string, spec: ReminderSpec, timeZone: string) {
  return spec.kind === "ALARM"
    ? new Date(localInstant(date, spec.time, timeZone).epochMilliseconds)
    : scheduledInstant(entry, date, spec.rule, timeZone);
}

function reminderBody(
  kind: CalendarEntry["kind"],
  allDay: boolean,
  reference: EntryNotification["reference"],
): string {
  if (allDay) return kind === "SHIFT" ? "Erinnerung: Dienst" : "Erinnerung: Termin";
  if (kind === "SHIFT")
    return reference === "END" ? "Erinnerung: Dienstende" : "Erinnerung: Dienstbeginn";
  return reference === "END" ? "Erinnerung: Terminende" : "Erinnerung: Terminbeginn";
}

function isOvernight(entry: CalendarEntry): boolean {
  return (
    !entry.allDay &&
    entry.startTime !== null &&
    entry.endTime !== null &&
    Temporal.PlainTime.compare(entry.endTime, entry.startTime) <= 0
  );
}

function occurrenceDates(
  entry: CalendarEntry,
  startDate: string,
  endDate: string,
): readonly string[] {
  if (entry.kind === "SHIFT")
    return entry.date >= startDate ? Object.freeze([entry.date]) : Object.freeze([]);
  return Object.freeze(
    expandAppointmentSeries(entry, startDate, endDate)
      .slice(0, MAX_PENDING_FOR_ENTRY)
      .map((occurrence) => occurrence.date),
  );
}

export async function cancelAllEntryNotifications(db: SQLiteDatabase): Promise<void> {
  await invalidateEntryNotifications(db);
  const ids = await listAllScheduledNotificationIds(db);
  await Promise.all(ids.map(cancelScheduledAlert));
}

export async function cancelEntryNotifications(
  db: SQLiteDatabase,
  entry: Pick<CalendarEntry, "id" | "kind">,
  current: () => boolean = captureEntryNotificationGeneration(db),
): Promise<void> {
  if (!current()) return;
  const ids = await listScheduledNotificationIds(db, entry);
  if (!current()) return;
  await Promise.all(ids.map(cancelScheduledAlert));
  await writeEntryNotificationSchedule(db, current, () =>
    replaceScheduledNotifications(db, entry, []),
  );
}

export async function syncEntryNotifications(
  db: SQLiteDatabase,
  entry: CalendarEntry,
  timeZone: string,
  current: () => boolean = captureEntryNotificationGeneration(db),
): Promise<void> {
  if (!current()) return;
  await cancelEntryNotifications(db, entry, current);
  if (!current()) return;
  if (entry.deletedAt !== null) return;
  const alarmTime = entryAlarmTime(entry);
  const nativeAlarm =
    alarmTime !== null &&
    ((entry.kind === "APPOINTMENT" && !entry.alarm) || systemAlarm?.scheduleConfigured) &&
    systemAlarm?.isAvailable()
      ? systemAlarm
      : null;
  let alarmFailure: unknown;
  if (nativeAlarm) {
    try {
      if (!(await nativeAlarm.authorize())) {
        alarmFailure = new Error("Bitte erlaube Alarme für LUNA Shift in den iOS-Einstellungen.");
      }
    } catch (error) {
      alarmFailure = error;
    }
    if (!current()) return;
  }
  const specs = reminderSpecs(entry, alarmFailure === undefined ? alarmTime : null);
  if (specs.some((spec) => spec.kind !== "ALARM" || !nativeAlarm)) {
    const currentPermission = await Notifications.getPermissionsAsync();
    if (!current()) return;
    const permission = currentPermission.granted
      ? currentPermission
      : await Notifications.requestPermissionsAsync();
    if (!current()) return;
    if (!permission.granted && !nativeAlarm) return;
    if (!permission.granted && alarmFailure !== undefined) throw alarmFailure;
    return scheduleEntryAlerts(
      db,
      entry,
      timeZone,
      permission.granted ? specs : specs.filter((spec) => spec.kind === "ALARM"),
      nativeAlarm,
      current,
      alarmFailure,
    );
  }
  await scheduleEntryAlerts(db, entry, timeZone, specs, nativeAlarm, current, alarmFailure);
}

async function scheduleEntryAlerts(
  db: SQLiteDatabase,
  entry: CalendarEntry,
  timeZone: string,
  specs: readonly ReminderSpec[],
  nativeAlarm: EntryAlarmModule | null,
  current: () => boolean,
  alarmFailure: unknown,
): Promise<void> {
  if (specs.length === 0) {
    if (alarmFailure !== undefined) throw alarmFailure;
    return;
  }
  const now = Temporal.Now.zonedDateTimeISO(timeZone);
  const today = now.toPlainDate().toString();
  const yesterday = now.toPlainDate().subtract({ days: 1 }).toString();
  const startDate =
    isOvernight(entry) &&
    specs.some(
      (spec) => reminderInstant(entry, yesterday, spec, timeZone).getTime() > now.epochMilliseconds,
    )
      ? yesterday
      : today;
  const endDate = now.add({ years: 2 }).toPlainDate().toString();
  const schedules: { occurrenceDate: string; notificationId: string }[] = [];

  try {
    for (const occurrenceDate of occurrenceDates(entry, startDate, endDate)) {
      if (schedules.length + specs.length > MAX_PENDING_FOR_ENTRY) break;
      for (const spec of specs) {
        const triggerDate = reminderInstant(entry, occurrenceDate, spec, timeZone);
        if (triggerDate.getTime() <= Date.now()) continue;
        const alarm = spec.kind === "ALARM";
        if (alarm && nativeAlarm) {
          if (alarmFailure !== undefined) continue;
          try {
            const alarmTitle = entry.alarm
              ? entry.kind === "SHIFT"
                ? "Dienstwecker"
                : "Terminwecker"
              : entry.kind === "SHIFT"
                ? "Dein Dienst beginnt jetzt"
                : "Dein Termin beginnt jetzt";
            const id = await (nativeAlarm.scheduleConfigured?.(triggerDate.getTime(), alarmTitle) ??
              nativeAlarm.schedule(triggerDate.getTime()));
            schedules.push({ occurrenceDate, notificationId: SYSTEM_ALARM_PREFIX + id });
          } catch (error) {
            alarmFailure = error;
          }
          if (!current()) return;
          continue;
        }
        const notificationId = await Notifications.scheduleNotificationAsync({
          content: {
            title: PRODUCT_NAME,
            body:
              spec.kind === "ALARM"
                ? entry.alarm
                  ? entry.kind === "SHIFT"
                    ? "Dienstwecker"
                    : "Terminwecker"
                  : reminderBody(entry.kind, false, "START")
                : reminderBody(entry.kind, entry.allDay === true, spec.rule.reference),
            sound: alarm ? "default" : undefined,
            data: { reminderKind: spec.kind },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
          },
        });
        schedules.push({ occurrenceDate, notificationId });
        if (!current()) return;
      }
    }
  } finally {
    try {
      await writeEntryNotificationSchedule(db, current, () =>
        replaceScheduledNotifications(db, entry, schedules),
      );
    } finally {
      if (!current()) {
        await Promise.all(
          schedules.map(({ notificationId }) => cancelScheduledAlert(notificationId)),
        );
      }
    }
  }
  if (alarmFailure !== undefined) throw alarmFailure;
}
