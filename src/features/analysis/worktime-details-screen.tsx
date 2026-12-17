import { MonthWorkChart } from "./month-work-chart";
import { BackFooterLayout } from "@/ui/back-footer-layout";
import { targetCalculationCaption } from "./target-calculation-caption";
import { ShiftAnalysisDetails } from "./shift-analysis-details";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMemo, type PropsWithChildren } from "react";
import {
  usePflegeShiftEntries,
  usePflegeShiftProfile,
  usePflegeShiftStatus,
  usePflegeShiftTariff,
} from "@/application/pflegeshift-provider";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { currentMonth, formatMonthTitle } from "@/engine/calendar";
import { formatMinutes } from "@/engine/working-time";
import {
  parseMonthRouteParam,
  parseEnumRouteParam,
  type RouteParam,
} from "@/navigation/route-params";
import { usePalette } from "@/theme/palette";
import { calendarRoute } from "@/navigation/routes";
import { EmptyState, SurfaceCard } from "@/ui/design-system";
import { PrimaryButton } from "@/ui/form-controls";
import { LoadFailureView, LoadingView } from "@/ui/loading-view";
import { ReportScrollView } from "@/ui/report-layout";
import { CheckPeriod } from "./check-summary-card";
import { AnalysisDetailSummaryCard } from "./analysis-detail-layout";
import { AnalysisCoverageNote } from "./analysis-coverage-note";
import { WorktimeCard } from "./analysis-report-cards";
import { calculateMonthlyAnalysis } from "./monthly-analysis";
import {
  timeAccountActual,
  timeAccountBalance,
  timeAccountCaption,
} from "./special-duty-time-presentation";

function WorktimePage({ children }: PropsWithChildren) {
  return (
    <BackFooterLayout label="Zurück zur Auswertung" onPress={() => router.back()}>
      {(bottomPadding) => (
        <ReportScrollView bottomPadding={bottomPadding}>{children}</ReportScrollView>
      )}
    </BackFooterLayout>
  );
}
export function WorktimeDetailsScreen() {
  const palette = usePalette();
  const params = useLocalSearchParams<{ month?: RouteParam; section?: RouteParam }>();
  const parsed = parseMonthRouteParam(params.month);
  const parsedSection = parseEnumRouteParam(params.section, ["WORK", "SHIFTS", "MONTH_WORK"]);
  const monthly = parsedSection.status === "valid" && parsedSection.value === "MONTH_WORK";
  const shiftsOnly = parsedSection.status === "valid" && parsedSection.value === "SHIFTS";
  const { profile: savedProfile, calculationProfile } = usePflegeShiftProfile();
  const profile = calculationProfile ?? savedProfile;
  const { entries } = usePflegeShiftEntries();
  const { ready, error, reload } = usePflegeShiftStatus();
  const { tariffDecisions, workPatternSettings } = usePflegeShiftTariff();
  const { resolver } = useRuleCatalogRuntime();
  const month = parsed.status === "valid" ? parsed.value : currentMonth(profile?.timeZone);
  const data = useMemo(
    () =>
      parsed.status === "valid" && ready && !error && profile
        ? calculateMonthlyAnalysis(
            month,
            entries,
            profile,
            tariffDecisions,
            workPatternSettings,
            resolver,
          )
        : null,
    [
      parsed.status,
      ready,
      error,
      month,
      entries,
      profile,
      tariffDecisions,
      workPatternSettings,
      resolver,
    ],
  );
  if (parsed.status !== "valid" || parsedSection.status === "invalid")
    return (
      <LoadFailureView
        title="Stunden können nicht geöffnet werden"
        message="Der Link enthält keinen gültigen Monat."
        actionLabel="Schließen"
        onRetry={() => router.back()}
      />
    );
  if (ready && error) return <LoadFailureView message={error} onRetry={() => void reload()} />;
  if (!data) return <LoadingView />;
  const { summary, shiftTypeAnalysis } = data;
  if (shiftsOnly)
    return (
      <>
        <Stack.Screen options={{ title: "Schichten" }} />
        <WorktimePage>
          <AnalysisDetailSummaryCard
            title="Deine Schichten"
            period={formatMonthTitle(month)}
            caption="Anzahl und Stunden pro Schichtart."
          />
          <ShiftAnalysisDetails
            analysis={shiftTypeAnalysis}
            creditsAvailable={summary.ok}
            timeCredits={summary.ok ? summary.value.specialDutyTimeCredits : undefined}
          />
        </WorktimePage>
      </>
    );
  const balanceMinutes =
    summary.ok &&
    summary.value.timeAccountMinutes !== null &&
    !summary.value.specialDutyNotes?.length
      ? summary.value.balanceMinutes
      : null;
  const balanceAccent =
    balanceMinutes === null
      ? palette.textMuted
      : balanceMinutes < 0
        ? palette.danger
        : balanceMinutes > 0
          ? palette.positiveBalance
          : palette.success;

  return (
    <WorktimePage>
      <Stack.Screen
        options={{
          title: "Stunden",
          ...(monthly ? { gestureResponseDistance: { start: 0, end: 32 } } : {}),
        }}
      />
      <CheckPeriod period={formatMonthTitle(month)} />
      <WorktimeCard
        detail
        actualLabel={
          summary.ok && summary.value.timeAccountMinutes !== undefined ? "Zeitkonto" : undefined
        }
        caption={
          summary.ok
            ? (timeAccountCaption(summary.value) ??
              targetCalculationCaption(summary.value.targetCalculation))
            : undefined
        }
        actual={
          summary.ok
            ? timeAccountActual(summary.value)
            : formatMinutes(shiftTypeAnalysis.totalMinutes)
        }
        target={summary.ok ? formatMinutes(summary.value.targetMinutes) : "Nicht verfügbar"}
        balance={
          summary.ok
            ? summary.value.specialDutyNotes?.length
              ? "Noch offen"
              : timeAccountBalance(summary.value)
            : "Nicht verfügbar"
        }
        balanceAccent={balanceAccent}
      />
      {monthly && profile && summary.ok ? (
        <MonthWorkChart
          key={month}
          summary={summary.value}
          entries={data.monthShifts}
          profile={profile}
          resolver={resolver}
        />
      ) : null}
      {summary.ok && summary.value.specialDutyNotes?.length ? (
        <AnalysisCoverageNote message={summary.value.specialDutyNotes.join(" ")} />
      ) : null}
      {!summary.ok ? (
        <AnalysisCoverageNote message="Für Soll, Saldo und Abwesenheitsgutschriften fehlen Berechnungsgrundlagen." />
      ) : null}
      {shiftTypeAnalysis.totalCount === 0 ? (
        <SurfaceCard>
          <EmptyState
            title="Noch keine Dienste"
            message="Trage Dienste ein, um den Monat auszuwerten."
            action={
              <PrimaryButton onPress={() => router.push(calendarRoute(month))}>
                Kalender öffnen
              </PrimaryButton>
            }
          />
        </SurfaceCard>
      ) : (
        <>
          <ShiftAnalysisDetails
            detail
            analysis={shiftTypeAnalysis}
            creditsAvailable={summary.ok}
            timeCredits={summary.ok ? summary.value.specialDutyTimeCredits : undefined}
          />
        </>
      )}
    </WorktimePage>
  );
}
