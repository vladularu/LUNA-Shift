import { useMonthlyRustNetCalculator } from "./use-monthly-rust-net-calculator";
import { useMonthlyRustChecksCalculator } from "./use-monthly-rust-checks-calculator";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useSQLiteContext } from "expo-sqlite";
import {
  usePflegeShiftEntries,
  usePflegeShiftProfile,
  usePflegeShiftStatus,
  usePflegeShiftTariff,
  usePflegeShiftTestData,
} from "@/application/pflegeshift-provider";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { useActiveMonth, useActiveMonthCoordinator } from "@/navigation/active-month";
import { scheduleIdleWork } from "@/ui/schedule-idle-work";
import { recordDiagnostic } from "@/infrastructure/diagnostics";
import { startupPresentation } from "@/infrastructure/startup-presentation";
import { useCheckPreferences } from "@/features/settings/check-preferences";
import { useSalaryPaymentPreferences } from "@/features/salary/salary-payment-preferences";
import { useLocalReferenceDate } from "./use-local-reference-date";
import { useAnalysisPersistentResults } from "./analysis-persistent-results";
import { analysisSalaryInputStore } from "./analysis-salary-input-store";
import { createAnalysisWarmupRuntime } from "./analysis-warmup-runtime";
import { usePreparedAnnualNetPay } from "./use-annual-net-pay";
import type { AnnualNetPayRequest } from "./annual-net-pay";
import { useMonthlyRustCalculator } from "./use-monthly-rust-calculator";

export default function AnalysisBackgroundPreparation() {
  const db = useSQLiteContext();
  const status = usePflegeShiftStatus();
  const { profile: savedProfile, calculationProfile } = usePflegeShiftProfile();
  const profile = calculationProfile ?? savedProfile;
  const { entries } = usePflegeShiftEntries();
  const { tariffDecisions, workPatternSettings } = usePflegeShiftTariff();
  const { testMonths } = usePflegeShiftTestData();
  const { resolver, diagnosis } = useRuleCatalogRuntime();
  const monthlyCalculator = useMonthlyRustCalculator(diagnosis);
  const netCalculator = useMonthlyRustNetCalculator(diagnosis);
  const checksCalculator = useMonthlyRustChecksCalculator();
  const { youthEnabled } = useCheckPreferences();
  const payment = useSalaryPaymentPreferences();
  const referenceDate = useLocalReferenceDate(profile?.timeZone ?? "Europe/Berlin");
  const coordinator = useActiveMonthCoordinator();
  const calendarMonth = useActiveMonth();
  const analysisMonth = useSyncExternalStore(
    coordinator.analysisRequests.subscribe,
    coordinator.analysisRequests.getMonth,
    coordinator.analysisRequests.getMonth,
  );
  const started = useSyncExternalStore(
    startupPresentation.after,
    startupPresentation.isReady,
    startupPresentation.isReady,
  );
  const [active, setActive] = useState(AppState.currentState === "active");
  const inputs = useMemo(() => analysisSalaryInputStore(db), [db]);
  const snapshot = useSyncExternalStore(inputs.subscribe, inputs.getSnapshot, inputs.getSnapshot);
  const persistent = useAnalysisPersistentResults();
  const runtime = useMemo(() => createAnalysisWarmupRuntime(persistent), [persistent]);
  const netYear = Number((analysisMonth ?? calendarMonth ?? referenceDate).slice(0, 4));
  const netRequest = useMemo<AnnualNetPayRequest | null>(
    () =>
      started &&
      status.ready &&
      !status.error &&
      savedProfile &&
      snapshot.status === "ready" &&
      payment.ready
        ? {
            year: netYear,
            profile: savedProfile,
            timeline: snapshot.timeline,
            preferences: payment.preferences,
            context: { entries, tariffDecisions, workPatternSettings, resolver, testMonths },
          }
        : null,
    [
      started,
      status.ready,
      status.error,
      savedProfile,
      snapshot.status,
      snapshot.timeline,
      payment.ready,
      payment.preferences,
      netYear,
      entries,
      tariffDecisions,
      workPatternSettings,
      resolver,
      testMonths,
    ],
  );
  // Visible month work takes precedence; opening annual pages joins and promotes this task.
  usePreparedAnnualNetPay(netRequest, active, 30);
  useEffect(() => () => runtime.stop(), [runtime]);
  // Evaluate the two route modules in separate idle turns after the first calendar frame.
  // Importing the modules does not focus a route or mount another copy of a report.
  const canPreload = active && started && status.ready && !status.error && profile !== null;
  useEffect(() => {
    if (!canPreload) return;
    let cancelled = false;
    const failed = (cause: unknown) =>
      recordDiagnostic("reporting", "ANALYSIS_WARMUP_FAILED", cause);
    let cancel = scheduleIdleWork(
      () => {
        void import("./analysis-screen").catch(failed).then(() => {
          if (!cancelled) {
            cancel = scheduleIdleWork(
              () => {
                void import("@/features/salary/salary-screen").catch(failed);
              },
              { fallbackDelayMs: 16 },
            );
          }
        });
      },
      { fallbackDelayMs: 16 },
    );
    return () => {
      cancelled = true;
      cancel();
    };
  }, [canPreload]);
  const monthsKey = [
    ...new Set([
      analysisMonth ?? referenceDate.slice(0, 7),
      calendarMonth,
      referenceDate.slice(0, 7),
    ]),
  ].join("|");
  const months = useMemo(() => monthsKey.split("|"), [monthsKey]);
  useEffect(() => {
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && previous !== "active") inputs.refresh(true);
      previous = state;
      if (state !== "active") runtime.stop();
      setActive(state === "active");
    });
    return () => subscription.remove();
  }, [inputs, runtime]);
  useEffect(() => {
    if (active && started && status.ready && status.error === null && profile !== null)
      void inputs.ensure();
  }, [active, started, status.ready, status.error, profile, inputs, snapshot.epoch]);
  useEffect(() => {
    if (
      !active ||
      !started ||
      !status.ready ||
      status.error !== null ||
      profile === null ||
      savedProfile === null
    ) {
      runtime.stop();
      return;
    }
    runtime.prepare({
      monthlyCalculator,
      netCalculator,
      checksCalculator: profile.workplaceHistory?.length ? null : checksCalculator,
      months,
      profile,
      savedProfile,
      entries,
      tariffDecisions,
      workPatternSettings,
      testMonths,
      resolver,
      timeline: snapshot.status === "ready" ? snapshot.timeline : null,
      annualPayments: snapshot.status === "ready" ? snapshot.annualPayments : null,
      payment: payment.ready ? { preferences: payment.preferences, perspective: "PAYOUT" } : null,
      referenceDate,
      youthProtection: youthEnabled ?? null,
    });
  }, [
    netCalculator,
    checksCalculator,
    active,
    started,
    status.ready,
    status.error,
    profile,
    savedProfile,
    snapshot,
    payment.ready,
    payment.preferences,
    months,
    entries,
    tariffDecisions,
    workPatternSettings,
    testMonths,
    resolver,
    monthlyCalculator,
    referenceDate,
    youthEnabled,
    runtime,
  ]);
  return null;
}
