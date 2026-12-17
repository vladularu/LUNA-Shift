import { SalaryFold } from "@/features/salary/salary-summary-ui";
import { quantityText } from "@/ui/quantity-text";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { WarningSymbol } from "@/ui/warning-symbol";
import { useMemo, useState, type ReactNode } from "react";
import { provisionalTariffCaption } from "@/features/salary/provisional-tariff-caption";

import {
  usePflegeShiftEntries,
  usePflegeShiftProfile,
  usePflegeShiftStatus,
  usePflegeShiftTariff,
  usePflegeShiftTestData,
} from "@/application/pflegeshift-provider";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { employmentProfileAt } from "@/domain/employment-history";
import { formatDateTitle, formatMonthTitle } from "@/engine/calendar";
import { prepareAutomaticNetPay } from "@/features/salary/automatic-net-pay-preparation";
import { useOptionalRustAutomaticNetPay } from "@/features/salary/use-rust-automatic-net-pay";
import { classifyServicesWithOpenAbsence } from "@/features/salary/net-from-known-absence-pay";
import { NetPayServiceDetails } from "@/features/salary/net-pay-service-details";
import { NetPayText } from "@/features/salary/net-pay-controls";
import { salaryMonthInput } from "@/features/salary/salary-month-input";
import { SalaryAmountRow, SalaryPage } from "@/features/salary/salary-ui";
import { netPayEuro } from "@/features/salary/net-pay-format";
import { useNetPayProfile } from "@/features/salary/use-net-pay-profile";
import {
  captureRuleComputation,
  RuleComputationNotice,
} from "@/features/analysis/rule-computation";
import { parseMonthRouteParam, type RouteParam } from "@/navigation/route-params";
import { LoadFailureView, LoadingView } from "@/ui/loading-view";
import { useReportMonth } from "@/navigation/use-report-month";
import { EmptyState, SurfaceCard } from "@/ui/design-system";
import { incompleteSpecialDuties } from "@/domain/special-duty-review";
import { SpecialDutyReviewRow } from "@/features/salary/special-duty-review-row";

export function PremiumDetailsScreen() {
  const params = useLocalSearchParams<{ month?: RouteParam }>();
  const { error, ready, reload } = usePflegeShiftStatus();
  const { profile: savedProfile, calculationProfile } = usePflegeShiftProfile();
  const profile = calculationProfile ?? savedProfile;
  const { entries } = usePflegeShiftEntries();
  const { tariffDecisions, workPatternSettings } = usePflegeShiftTariff();
  const { testMonths } = usePflegeShiftTestData();
  const { resolver } = useRuleCatalogRuntime();
  const [ruleRetryRevision, setRuleRetryRevision] = useState(0);
  const parsedMonth = parseMonthRouteParam(params.month);
  const { month } = useReportMonth(parsedMonth.status === "valid" ? parsedMonth.value : null);
  const valid = parsedMonth.status === "valid";
  const blocked = testMonths.includes(month);
  const enabled = valid && ready && !error && profile !== null && !blocked;
  const data = useNetPayProfile(month, enabled);
  const settings = data.saved?.settings ?? null;
  const context = useMemo(
    () => ({ entries, tariffDecisions, workPatternSettings, resolver, testMonths }),
    [entries, tariffDecisions, workPatternSettings, resolver, testMonths],
  );
  const calculation = useMemo(() => {
    void ruleRetryRevision;
    if (!valid || !ready || error || profile === null) return null;
    return captureRuleComputation(() => ({
      ...salaryMonthInput(month, profile, context),
      profile: employmentProfileAt(profile, `${month}-01`),
    }));
  }, [context, error, month, profile, ready, ruleRetryRevision, valid]);
  const nativeForecast = useOptionalRustAutomaticNetPay(
    month,
    settings,
    enabled &&
      calculation?.ok === true &&
      calculation.value.pay.available &&
      data.status === "ready" &&
      settings?.version === 2,
    testMonths,
    data.timeline,
    "EARNED",
  );
  const classification = useMemo(() => {
    if (
      !enabled ||
      !profile ||
      !calculation?.ok ||
      data.status !== "ready" ||
      settings?.version !== 2
    )
      return null;
    if (!calculation.value.pay.available) {
      return classifyServicesWithOpenAbsence(
        { month, profile, settings, pay: calculation.value.pay, shifts: calculation.value.shifts },
        context.resolver,
      );
    }
    // Keep original service dates and ignore payment preferences on this earned-month page.
    const forecast =
      process.env.EXPO_PUBLIC_RUST_NET_BRIDGE === "1"
        ? nativeForecast
        : prepareAutomaticNetPay(month, settings, profile, context);
    return forecast?.result.status === "available" ? forecast.result.classification : null;
  }, [calculation, context, data.status, enabled, month, profile, settings, nativeForecast]);
  const page = (content: ReactNode, attention = false) => (
    <SalaryPage
      title="Zuschläge je Dienst"
      month={valid ? formatMonthTitle(month) : undefined}
      backLabel="Zurück zur Auswertung"
      action={
        attention ? (
          <View
            accessible
            accessibilityLabel="Offene Dienstangaben"
            style={{ alignSelf: "center" }}
          >
            <WarningSymbol />
          </View>
        ) : undefined
      }
    >
      {content}
    </SalaryPage>
  );

  if (parsedMonth.status !== "valid") {
    return page(
      <LoadFailureView
        actionLabel="Schließen"
        message="Der Link zu den Zuschlagsdetails enthält keinen gültigen Monat."
        onRetry={() => router.back()}
        title="Zuschlagsdetails können nicht geöffnet werden"
      />,
    );
  }
  if (ready && error) {
    return page(<LoadFailureView message={error} onRetry={() => void reload()} />);
  }
  if (calculation !== null && !calculation.ok) {
    return page(
      <RuleComputationNotice
        failure={calculation}
        onRetry={() => setRuleRetryRevision((value) => value + 1)}
        title="Zuschlagsdetails nicht verfügbar"
      />,
    );
  }
  if (!ready || profile === null || calculation === null) return page(<LoadingView />);

  const { shifts, pay, profile: sourceProfile } = calculation.value;
  const substitutionCard = pay.substitutionBonuses?.length ? (
    <SurfaceCard>
      <SalaryFold
        icon="calendar-outline"
        title="Einspringzulagen"
        summary={
          pay.substitutionBonuses.length +
          (pay.substitutionBonuses.length === 1 ? " Dienst" : " Dienste") +
          " · zusätzlich"
        }
        amount={netPayEuro(pay.substitutionBonuses.reduce((sum, b) => sum + b.amountCents, 0))}
      >
        {pay.substitutionBonuses.map((bonus) => (
          <SalaryAmountRow
            key={bonus.shiftId}
            label={formatDateTitle(bonus.date)}
            value={netPayEuro(bonus.amountCents)}
            quiet
          />
        ))}
      </SalaryFold>
    </SurfaceCard>
  ) : null;
  if (
    !pay.ownSalary &&
    !sourceProfile.tariff &&
    !sourceProfile.nursingTrainingTariff &&
    !sourceProfile.vkaETariff &&
    !sourceProfile.tvlKrTariff &&
    !sourceProfile.tvUkNursingTariff &&
    !sourceProfile.tvhKrTariff &&
    !sourceProfile.tvalPflegeTariff
  )
    return page(
      substitutionCard ?? (
        <EmptyState
          title="Keine tarifliche Berechnung"
          message="Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet."
        />
      ),
    );
  const pendingAbsence =
    !pay.available && pay.knownGrossAmount != null && !!pay.absencePayNotes?.length;
  const duties = incompleteSpecialDuties(pay);
  if (
    !pay.ownSalary &&
    !pay.available &&
    !pendingAbsence &&
    !(duties.length && pay.knownGrossAmount != null)
  ) {
    return page(
      <>
        {substitutionCard}
        <EmptyState
          message={
            duties.length
              ? "Die Bereitschaftsabrechnung ist noch offen."
              : "Für diesen Zeitraum fehlen geprüfte Tarifdaten."
          }
          title="Nicht verfügbar"
        />
        <SpecialDutyReviewRow duties={duties} inline />
      </>,
      duties.length > 0,
    );
  }
  const provisional = provisionalTariffCaption(pay.provisionalTariffMonths);
  return page(
    <>
      <SpecialDutyReviewRow duties={duties} inline />
      {pendingAbsence ? (
        <NetPayText>
          Der Aufschlag für Urlaub oder Krankheit ist noch offen. Hier siehst du die Zuschläge der
          erfassten Dienste. {quantityText(pay.absencePayNotes?.[0]?.slice(13) ?? "")}
        </NetPayText>
      ) : null}
      {provisional ? <NetPayText>{provisional}</NetPayText> : null}
      {pay.ownSalary && pay.assessment.estimateNote ? (
        <NetPayText>{pay.assessment.estimateNote}</NetPayText>
      ) : null}
      <NetPayServiceDetails
        key={month}
        classification={classification}
        pay={pay}
        shifts={shifts}
        includeSpecialDutyPay
      >
        {substitutionCard}
        {blocked ? (
          <NetPayText>Für Testdaten wird keine steuerliche Aufteilung berechnet.</NetPayText>
        ) : data.status === "error" ? (
          <NetPayText>
            Die Angaben für die steuerliche Aufteilung konnten nicht geladen werden.
          </NetPayText>
        ) : null}
      </NetPayServiceDetails>
      {(pay.nightCompensatoryMinutes ?? 0) > 0 ? (
        <NetPayText>
          Zusätzlich{" "}
          {new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(
            pay.nightCompensatoryMinutes!,
          )}{" "}
          Min. Freizeitausgleich für Nachtarbeit.
        </NetPayText>
      ) : null}
    </>,
    duties.length > 0,
  );
}
