import { employmentProfileAt } from "@/domain/employment-history";
import { useDayPreview } from "@/features/analysis/use-day-preview";
import { readDayMetrics } from "./day-metrics";
import {
  captureRuleComputation,
  RuleComputationNotice,
} from "@/features/analysis/rule-computation";
import { Text } from "@/ui/text";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";

import {
  usePflegeShiftEntries,
  usePflegeShiftProfile,
  usePflegeShiftStatus,
} from "@/application/pflegeshift-provider";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { type CalendarEntry } from "@/domain/types";
import { formatDateTitle, today } from "@/engine/calendar";
import { compareCalendarEntries } from "@/engine/calendar-entry-order";
import { expandCalendarEntries } from "@/engine/recurrence";
import { getPublicHolidays } from "@/engine/holidays";
import { formatMinutes, formatSignedMinutes } from "@/engine/working-time";
import { calculateDailySummary } from "@/features/calendar/calendar-metrics";
import { dayEditorRoute, sharedDayEditorRoute, quickAddRoute } from "@/navigation/routes";
import { parseLocalDateRouteParam, type RouteParam } from "@/navigation/route-params";
import { usePalette } from "@/theme/palette";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { SCREEN_LAYOUT, SPACING } from "@/theme/tokens";
import {
  CardSeparator,
  InlineNotice,
  ColorBadge,
  EmptyState,
  MetricCard,
  RowButton,
  SectionHeader,
  SurfaceCard,
} from "@/ui/design-system";
import { PrimaryButton, SecondaryButton } from "@/ui/form-controls";
import { LoadFailureView, LoadingView } from "@/ui/loading-view";
import { ScreenScrollView } from "@/ui/screen-layout";
import { BackFooterLayout } from "@/ui/back-footer-layout";
import { useVisibleSharedCalendars } from "@/application/shared-calendars-context";
import { sharedCalendarDays } from "@/features/calendar/shared-calendar-display";

function timeLabel(entry: CalendarEntry): string {
  if (entry.kind === "APPOINTMENT") {
    return entry.allDay ? "Ganztägig" : `${entry.startTime}–${entry.endTime}`;
  }
  if (entry.allDay || entry.startTime === null) return "Ganztägig";
  return `${entry.startTime}–${entry.endTime} · ${entry.breakMinutes} Min. Pause`;
}

export function DayDetailsScreen() {
  const palette = usePalette();
  const { fontScale } = useLunaWindowDimensions();
  const params = useLocalSearchParams<{ date?: RouteParam }>();
  const { entries } = usePflegeShiftEntries();
  const { profile: savedProfile, calculationProfile } = usePflegeShiftProfile();
  const profile = calculationProfile ?? savedProfile;
  const { calendarRange, error, ready, reload } = usePflegeShiftStatus();
  const { resolver: ruleResolver } = useRuleCatalogRuntime();
  const parsedDate = parseLocalDateRouteParam(params.date);
  const date = parsedDate.status === "valid" ? parsedDate.value : today();
  function close() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }
  const sharedCalendars = useVisibleSharedCalendars();
  const shared = useMemo(
    () =>
      sharedCalendarDays(sharedCalendars, profile?.timeZone ?? "Europe/Berlin", null).get(date) ??
      [],
    [sharedCalendars, profile?.timeZone, date],
  );
  const dayEntries = useMemo(
    () => [...expandCalendarEntries(entries, date, date)].sort(compareCalendarEntries),
    [date, entries],
  );
  const enabled =
    parsedDate.status === "valid" &&
    ready &&
    !error &&
    profile !== null &&
    (!calendarRange || (calendarRange.startDate <= date && date <= calendarRange.endDate));
  const request = useMemo(() => ({ kind: "METRICS" as const, date }), [date]);
  const preview = useDayPreview(request, entries, profile, enabled);
  const metrics = useMemo(() => {
    if (!enabled || !profile) return null;
    if (preview !== undefined) {
      return preview.pending || preview.failed ? null : readDayMetrics(preview.value, date);
    }
    const employment = employmentProfileAt(profile, date);
    const summary = captureRuleComputation(() =>
      calculateDailySummary(date, dayEntries, profile, ruleResolver),
    );
    const holiday =
      getPublicHolidays(
        Number(date.slice(0, 4)),
        employment.federalState,
        ruleResolver,
        employment.holidayRegion,
      ).find((item) => item.date === date)?.name ?? null;
    return { summary, holiday };
  }, [enabled, profile, preview, date, dayEntries, ruleResolver]);
  const summaryCalculation = metrics?.summary;
  const summary = summaryCalculation?.ok ? summaryCalculation.value : null;

  if (parsedDate.status !== "valid") {
    return (
      <LoadFailureView
        actionLabel="Schließen"
        message="Der Link zu den Tagesdetails enthält kein gültiges Datum."
        onRetry={close}
        title="Tagesdetails können nicht geöffnet werden"
      />
    );
  }
  if (ready && error) {
    return <LoadFailureView message={error} onRetry={() => void reload()} />;
  }
  if (!enabled) return <LoadingView />;

  return (
    <BackFooterLayout onPress={close}>
      {(bottomPadding) => (
        <ScreenScrollView
          bottomPadding={bottomPadding}
          contentContainerStyle={{ flexGrow: 1 }}
          surface="sheetBackground"
          testID="day-details-screen"
        >
          <Stack.Screen options={{ title: formatDateTitle(date) }} />
          {metrics?.holiday ? (
            <SurfaceCard style={{ padding: SPACING.lg, backgroundColor: palette.primarySoft }}>
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={{ color: palette.primary, ...TYPOGRAPHY.label }}
              >
                {metrics.holiday}
              </Text>
            </SurfaceCard>
          ) : null}
          {preview && !preview.pending && !metrics ? (
            <InlineNotice message="Die Tageswerte konnten nicht berechnet werden." />
          ) : null}
          {summaryCalculation && !summaryCalculation.ok ? (
            <RuleComputationNotice
              title="Sollzeit noch offen"
              failure={summaryCalculation}
              onRetry={() => void reload()}
            />
          ) : null}
          {summary?.targetStatus === "PROVISIONAL" ? (
            <InlineNotice message="Sollzeit vorläufig · aus deinen bisherigen Angaben berechnet." />
          ) : null}
          {summary ? (
            <View
              style={{
                flexDirection:
                  fontScale >= SCREEN_LAYOUT.headerAccessoryStackFontScale ? "column" : "row",
                gap: SPACING.sm,
              }}
            >
              <MetricCard compact label="Soll" value={formatMinutes(summary.targetMinutes)} />
              <MetricCard compact label="Ist" value={formatMinutes(summary.actualMinutes)} />
              <MetricCard
                compact
                label="Saldo"
                value={formatSignedMinutes(summary.balanceMinutes)}
                accent={summary.balanceMinutes < 0 ? palette.danger : palette.success}
              />
            </View>
          ) : null}
          <View style={{ gap: SPACING.md }}>
            <SectionHeader title="Einträge" caption={`${dayEntries.length} an diesem Tag`} />
            <SurfaceCard>
              {dayEntries.length === 0 ? (
                <EmptyState
                  title="Noch nichts geplant"
                  message="Füge einen Dienst, Termin oder eine Abwesenheit hinzu."
                />
              ) : (
                dayEntries.map((entry, index) => (
                  <View key={`${entry.kind}-${entry.id}`}>
                    {index > 0 ? <CardSeparator inset={70} /> : null}
                    <RowButton
                      leading={
                        <ColorBadge
                          color={entry.color}
                          label={entry.kind === "SHIFT" ? entry.symbol : "T"}
                        />
                      }
                      onPress={() => router.push(dayEditorRoute(date, entry.kind, entry.id))}
                      subtitle={timeLabel(entry)}
                      title={entry.title}
                    />
                  </View>
                ))
              )}
            </SurfaceCard>
          </View>
          <View style={{ gap: SPACING.md }}>
            {shared.length ? (
              <>
                <SectionHeader title="Geteilte Dienste" caption="Nur ansehen" />
                <SurfaceCard>
                  {shared.map((row) => (
                    <RowButton
                      key={`${row.calendarId}:${row.entry.id}`}
                      title={row.entry.title}
                      subtitle={`${row.calendarName} · ${row.when}`}
                      onPress={() =>
                        router.push(sharedDayEditorRoute(date, row.calendarId, row.entry.id))
                      }
                      leading={
                        <ColorBadge color={row.entry.color} label={row.entry.title.slice(0, 1)} />
                      }
                    />
                  ))}
                </SurfaceCard>
              </>
            ) : null}
            <PrimaryButton onPress={() => router.push(quickAddRoute(date))}>
              Dienst hinzufügen
            </PrimaryButton>
            <SecondaryButton onPress={() => router.push(dayEditorRoute(date, "APPOINTMENT"))}>
              Termin hinzufügen
            </SecondaryButton>
          </View>
          <View style={{ flex: 1 }} />
        </ScreenScrollView>
      )}
    </BackFooterLayout>
  );
}
