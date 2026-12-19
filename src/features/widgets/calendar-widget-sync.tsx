import Constants from "expo-constants";
import { startupPresentation } from "@/infrastructure/startup-presentation";
import { useVisibleSharedCalendars } from "@/application/shared-calendars-context";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { widgetCalendarHighlightSteps } from "./widget-calendar-highlights";
import { createWidgetWorkPause, prepareWidgetWork } from "./calendar-widget-preparation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { calendarWidgetDeferral } from "@/application/calendar-widget-deferral";
import { calendarPerformance } from "@/application/calendar-performance";

import { useCalendarPreferences } from "@/features/calendar/calendar-preferences";
import { resolveSickHeader } from "@/features/calendar/calendar-shift-header";
import { useCalendarBackground } from "@/features/settings/calendar-background-context";
import { useAppearancePreferences } from "@/features/settings/appearance-preferences";
import {
  prepareCalendarWidgetBackground,
  pruneCalendarWidgetBackgrounds,
} from "./calendar-widget-background";

import type { PflegeShiftPorts } from "@/application/pflegeshift-ports";
import {
  usePflegeShiftEntries,
  usePflegeShiftProfile,
  usePflegeShiftStatus,
  usePflegeShiftTemplates,
} from "@/application/pflegeshift-provider";
import {
  calendarWidgetTimelineSteps,
  type CalendarWidgetTimelineEntry,
  nextWidgetMidnight,
  widgetEntryRange,
} from "./calendar-widget-data";
import { calendarWidgetsAvailable, publishCalendarWidgetTimeline } from "./native-calendar-widget";
import { nextShiftWidgetSteps } from "./next-shift-widget-data";

export function CalendarWidgetSync({ ports }: { readonly ports: PflegeShiftPorts }) {
  // Unsupported binaries/platforms do not depend on display providers or photos.
  if (!calendarWidgetsAvailable()) return null;
  return <SupportedCalendarWidgetSync ports={ports} />;
}

function SupportedCalendarWidgetSync({ ports }: { readonly ports: PflegeShiftPorts }) {
  const deferred = useSyncExternalStore(
    calendarWidgetDeferral.subscribe,
    calendarWidgetDeferral.getSnapshot,
    calendarWidgetDeferral.getSnapshot,
  );
  const { ready, error } = usePflegeShiftStatus();
  const { profile: savedProfile, calculationProfile } = usePflegeShiftProfile();
  const profile = calculationProfile ?? savedProfile;
  const { resolver } = useRuleCatalogRuntime();
  const { entries } = usePflegeShiftEntries();
  const { templates } = usePflegeShiftTemplates();
  const sharedCalendars = useVisibleSharedCalendars();
  const sequence = useRef(0);
  const publicationQueue = useRef<Promise<void>>(Promise.resolve());
  const lastPublication = useRef<{
    profile: typeof profile;
    resolver: typeof resolver;
    sharedCalendars: typeof sharedCalendars;
    key: string;
    publishedAt: number;
  } | null>(null);
  const display = useCalendarPreferences();
  const background = useCalendarBackground();
  const appearance = useAppearancePreferences();

  useEffect(() => {
    if (
      !calendarWidgetsAvailable() ||
      !ready ||
      error !== null ||
      !display.ready ||
      !background.ready ||
      !appearance.ready
    ) {
      sequence.current += 1;
      lastPublication.current = null;
      return;
    }
    let active = true;
    let appState = AppState.currentState;
    // The effect owns one input revision. New entries, profile, photo, settings or
    // calendars tear it down. Never resume the preceding effect's queued work.
    const idle = createWidgetWorkPause();
    let inFlight: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeZone = profile?.timeZone ?? "Europe/Berlin";
    const sickHeader = resolveSickHeader(templates);
    const configuredScheme = Constants.expoConfig?.scheme;
    const scheme =
      (Array.isArray(configuredScheme) ? configuredScheme[0] : configuredScheme) ?? "pflegeshift";
    const shouldDefer = () => calendarWidgetDeferral.getSnapshot() && appState !== "background";
    async function refresh() {
      if (!active) return;
      if (shouldDefer()) {
        calendarPerformance.record("widget-work", { phase: 3 });
        return;
      }
      const revision = ++sequence.current;
      inFlight = revision;
      idle.wake();
      const elapsed = calendarPerformance.span("widget-work", { phase: 5 });
      const isCurrent = () => active && revision === sequence.current && !shouldDefer();
      try {
        const now = new Date();
        const range = widgetEntryRange(now, timeZone);
        // Include duties that started before the first visible calendar day.
        const loaded =
          profile === null
            ? []
            : await ports.repository.listCalendarEntries(range.queryStartDate, range.endDate);
        if (!isCurrent()) return;
        // Serialize photo-copy + publication so an older pending photo cannot
        // overwrite or remove a newer snapshot during rapid settings changes.
        const publication = publicationQueue.current.then(async () => {
          if (!isCurrent()) return;
          let backgroundFileName: string | null = null;
          try {
            backgroundFileName = await prepareCalendarWidgetBackground(
              profile ? background.uri : null,
            );
          } catch (cause) {
            if (active && revision === sequence.current)
              ports.diagnostics.record("provider", "CALENDAR_WIDGET_BACKGROUND_FAILED", cause);
          }
          if (!isCurrent()) return;
          const publishedAt = new Date();
          const currentRange = widgetEntryRange(publishedAt, timeZone);
          if (
            currentRange.startDate !== range.startDate ||
            currentRange.queryStartDate !== range.queryStartDate ||
            currentRange.endDate !== range.endDate
          ) {
            void refresh();
            return;
          }
          const dayEndsAt = nextWidgetMidnight(publishedAt, timeZone).getTime();
          const key = JSON.stringify({
            entries: loaded,
            sickHeader,
            dayEndsAt,
            timeZone,
            scheme,
            display: [
              display.labelMode,
              display.showShiftTimes,
              display.showShiftDuration,
              display.showShifts,
              display.showAppointments,
              display.pastelColors,
              display.showHolidays,
              display.holidayColor,
            ],
            theme: appearance.mode,
            backgroundFileName,
            backgroundStrength: background.strength,
          });
          const previous = lastPublication.current;
          if (
            previous?.profile === profile &&
            previous.resolver === resolver &&
            previous.key === key &&
            previous.publishedAt <= publishedAt.getTime() &&
            previous.sharedCalendars.length === sharedCalendars.length &&
            previous.sharedCalendars.every((cached, index) => cached === sharedCalendars[index])
          ) {
            calendarPerformance.record("widget-work", { phase: 4 });
            return;
          }
          function* build() {
            const dayLabels =
              profile && display.showHolidays
                ? yield* widgetCalendarHighlightSteps(currentRange, profile, resolver)
                : undefined;
            const timeline = yield* calendarWidgetTimelineSteps({
              entries: loaded,
              sickHeader,
              sharedCalendars,
              now: publishedAt,
              timeZone,
              scheme,
              hasProfile: profile !== null,
              dayLabels,
              display: {
                labelMode: display.labelMode,
                showShiftTimes: display.showShiftTimes,
                showShiftDuration: display.showShiftDuration,
                showShifts: display.showShifts,
                showAppointments: display.showAppointments,
                pastelColors: display.pastelColors,
                showHolidays: display.showHolidays,
                holidayColor: display.holidayColor,
              },
              themeMode: appearance.mode,
              backgroundFileName,
              backgroundStrength: background.strength,
            });
            const nextShiftTimeline = yield* nextShiftWidgetSteps({
              entries: loaded,
              now: publishedAt,
              timeZone,
              scheme,
              hasProfile: profile !== null,
            });
            // Both native kinds read one App Group write. The lock-screen timeline
            // has its own update times, so it only needs to be stored once.
            const [first, ...rest] = timeline;
            return [{ ...first, props: { ...first.props, nextShiftTimeline } }, ...rest];
          }
          let timeline: readonly CalendarWidgetTimelineEntry[] | null = null;
          let cpu = 0,
            maximum = 0,
            count = 0;
          try {
            timeline = await prepareWidgetWork(build(), {
              isCurrent,
              foreground: () => appState !== "background",
              pause: idle.pause,
              onSlice: (duration) => {
                cpu += duration;
                maximum = Math.max(maximum, duration);
                count += 1;
              },
            });
          } finally {
            calendarPerformance.record("widget-work", {
              phase: 1,
              duration: cpu,
              maximum,
              count,
              input: loaded.length,
              state: timeline === null ? 2 : 1,
            });
          }
          if (timeline === null || !isCurrent()) return;
          const finishedAt = new Date();
          if (
            finishedAt < publishedAt ||
            nextWidgetMidnight(finishedAt, timeZone).getTime() !== dayEndsAt
          ) {
            void refresh();
            return;
          }
          const finishPublish = calendarPerformance.span("widget-work", {
            phase: 2,
            count: timeline.length,
          });
          try {
            publishCalendarWidgetTimeline(timeline);
            lastPublication.current = {
              profile,
              resolver,
              sharedCalendars,
              key,
              publishedAt: publishedAt.getTime(),
            };
          } finally {
            finishPublish();
            elapsed();
          }
          try {
            pruneCalendarWidgetBackgrounds(backgroundFileName);
          } catch (cause) {
            ports.diagnostics.record(
              "provider",
              "CALENDAR_WIDGET_BACKGROUND_CLEANUP_FAILED",
              cause,
            );
          }
        });
        publicationQueue.current = publication.catch(() => {});
        await publication;
      } catch (cause) {
        if (active && revision === sequence.current)
          ports.diagnostics.record("provider", "CALENDAR_WIDGET_SYNC_FAILED", cause);
      } finally {
        if (inFlight === revision) inFlight = undefined;
      }
    }
    function schedule() {
      if (timer !== undefined) clearTimeout(timer);
      const now = new Date();
      timer = setTimeout(
        () => {
          void refresh();
          schedule();
        },
        Math.max(1000, nextWidgetMidnight(now, timeZone).getTime() - now.getTime() + 100),
      );
    }
    const cancelStartup = startupPresentation.after(() => {
      void refresh();
      schedule();
    });
    const subscription = AppState.addEventListener("change", (state) => {
      appState = state;
      if (state === "active") {
        if (!startupPresentation.isReady()) return;
        void refresh();
        schedule();
      } else if (state === "background" && startupPresentation.isReady()) {
        // A pending read or sliced preparation already covers this effect.
        // A deferred stamping session, on the other hand, has no running job.
        if (
          inFlight !== undefined &&
          inFlight === sequence.current &&
          !calendarWidgetDeferral.getSnapshot()
        ) {
          idle.wake();
        } else {
          void refresh();
        }
      }
    });
    return () => {
      cancelStartup();
      active = false;
      idle.wake();
      sequence.current += 1;
      if (timer !== undefined) clearTimeout(timer);
      subscription.remove();
    };
  }, [
    ports,
    deferred,
    ready,
    error,
    profile,
    resolver,
    entries,
    templates,
    sharedCalendars,
    display.ready,
    display.labelMode,
    display.showShiftTimes,
    display.showShiftDuration,
    display.showShifts,
    display.showAppointments,
    display.pastelColors,
    display.showHolidays,
    display.holidayColor,
    background.ready,
    background.uri,
    background.strength,
    appearance.ready,
    appearance.mode,
  ]);
  return null;
}
