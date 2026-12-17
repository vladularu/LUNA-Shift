import { WorkplaceCheckSummary } from "@/features/workplace/check-summary";
import { restFindingKeys } from "@/engine/workplace-resolution";
import { incompleteSpecialDuties } from "@/domain/special-duty-review";
import { MonthMeter } from "./month-meter";
import { router } from "expo-router";
import type { MonthlyComplianceResult, UserProfile } from "@/domain/types";
import { formatMinutes, formatPreciseMinutes } from "@/engine/working-time";
import { salaryTariffCaption } from "@/features/salary/provisional-tariff-caption";
import { selectVisibleCompliance } from "./check-visibility";
import type { MonthlyAnalysisCalculation } from "./monthly-analysis";
import {
  complianceDetailsRoute,
  salaryRoute,
  netPayForecastRoute,
  worktimeDetailsRoute,
} from "@/navigation/routes";
import { AnalysisDashboard, PayListCard, WorkListCard, NetListCard } from "./dashboard-cards";
import { MonthlyCheckCard } from "./monthly-check-card";
import { EarnedPremiumsCard } from "./salary-overview-cards";
import { ShiftAnalysisCard } from "./shift-analysis-card";
import { AnalysisNetPayRow, type AnalysisNetPayModel } from "./analysis-net-pay-row";
import { annualSalaryGrossCents, type AnnualSalaryPayment } from "@/domain/annual-salary-payment";
import { useMemo, type ReactNode } from "react";
import {
  pendingTimeAccountDuties,
  timeAccountActual,
  timeAccountBalance,
} from "./special-duty-time-presentation";
import type { SalaryPaymentProjection } from "@/domain/salary-payment";
import { salaryPaymentHint } from "@/features/salary/salary-composition";
import { allowanceInputNotice, SalaryInputWarning } from "./salary-input-warning";
import { annualPayoutMonths, salaryAnnualFamily } from "@/domain/salary-annual-schedule";
import type { AnnualSalaryIssue } from "@/features/salary/annual-salary-issue";
import { SpecialDutyReviewRow } from "@/features/salary/special-duty-review-row";
import { View } from "react-native";
import { Text } from "@/ui/text";
import { usePalette } from "@/theme/palette";
import { TYPOGRAPHY } from "@/theme/typography";
import { SPACING } from "@/theme/tokens";
import { substitutionBonusCents } from "@/engine/substitution-bonus";

export function MonthOverview({
  month,
  data,
  profile,
  compliance,
  checkError,
  showPlanning,
  annualPayments,
  annualIssue,
  salaryLoading = false,
  salaryError,
  netPay,
  netPayModel,
  projection,
  projectionPending = false,
  additionalRecurringGrossCents = 0,
}: {
  readonly month: string;
  readonly data: MonthlyAnalysisCalculation;
  readonly profile: UserProfile;
  readonly compliance: MonthlyComplianceResult | null;
  readonly checkError: string | null;
  readonly showPlanning: boolean;
  readonly annualPayments?: readonly AnnualSalaryPayment[];
  readonly annualIssue?: AnnualSalaryIssue | null;
  readonly salaryLoading?: boolean;
  readonly salaryError?: string | null;
  readonly netPay?: ReactNode;
  readonly netPayModel?: AnalysisNetPayModel;
  readonly projection?: SalaryPaymentProjection;
  readonly projectionPending?: boolean;
  readonly additionalRecurringGrossCents?: number;
}) {
  const palette = usePalette();
  const { summary, pay, shiftTypeAnalysis } = data;
  const visible = useMemo(
    () => (compliance ? selectVisibleCompliance(compliance, showPlanning) : null),
    [compliance, showPlanning],
  );
  const emptyMonth = data.monthShifts.length === 0;
  const emptyHorizon = data.complianceShifts.ok && data.complianceShifts.value.length === 0;
  const noFindings =
    visible !== null && visible.issues.length === 0 && (visible.prerequisiteCount ?? 0) === 0;
  const status =
    !data.complianceShifts.ok || checkError
      ? "Nicht verfügbar"
      : emptyMonth && (noFindings || (emptyHorizon && !visible))
        ? "Keine Dienste eingetragen"
        : !visible
          ? "Wird geprüft …"
          : undefined;
  const customSalary = (pay.ok && !!pay.value.ownSalary) || !!projection?.pay.ownSalary;
  const manualSalary =
    !customSalary &&
    profile.tariff === null &&
    profile.nursingTrainingTariff == null &&
    profile.vkaETariff == null &&
    profile.tvlKrTariff == null &&
    profile.tvUkNursingTariff == null &&
    profile.tvhKrTariff == null &&
    profile.tvalPflegeTariff == null &&
    profile.manualMonthlyGrossCents != null;
  const salaryReady =
    customSalary ||
    profile.tariff !== null ||
    profile.nursingTrainingTariff != null ||
    profile.vkaETariff != null ||
    profile.tvlKrTariff != null ||
    profile.tvUkNursingTariff != null ||
    profile.tvhKrTariff != null ||
    profile.tvalPflegeTariff != null ||
    profile.manualMonthlyGrossCents != null;
  const estimate = projectionPending
    ? null
    : projection
      ? projection.pay.available || projection.pay.knownGrossAmount !== undefined
        ? projection.pay
        : null
      : pay.ok && (pay.value.available || pay.value.knownGrossAmount !== undefined)
        ? pay.value
        : null;
  const tariffCaption = projectionPending
    ? undefined
    : salaryTariffCaption(projection?.pay ?? (pay.ok ? pay.value : undefined));
  const paymentHint = projection ? salaryPaymentHint(projection) : null;
  const paymentNotice =
    projection && !projectionPending && !salaryError
      ? allowanceInputNotice(projection, projection.issues[0])
      : undefined;
  const netResult = netPayModel?.forecast?.result;
  const netNotice =
    projection &&
    !projectionPending &&
    !netPayModel?.blocked &&
    !netPayModel?.pending &&
    netPayModel?.status === "ready" &&
    netResult?.status === "unavailable"
      ? allowanceInputNotice(
          projection,
          projection.issues.find((issue) => issue.message === netResult.reason),
        )
      : undefined;
  const monthlyGross = estimate?.estimatedGrossAmount ?? estimate?.knownGrossAmount ?? null;
  const annualGross = annualSalaryGrossCents(month, annualPayments) / 100;
  const earned = pay.ok ? pay.value : null;
  const earnedDuties = earned ? incompleteSpecialDuties(earned) : [];
  const projectedDuties = projection ? incompleteSpecialDuties(projection.pay) : earnedDuties;
  const absencePending =
    !!earned &&
    !earned.available &&
    earned.knownGrossAmount != null &&
    !!earned.absencePayNotes?.length;
  const earnedKnown =
    earned?.available ||
    absencePending ||
    (earned?.knownGrossAmount != null && (earned.ownSalary || earnedDuties.length > 0));
  const hasAccount = summary.ok && summary.value.timeAccountMinutes !== undefined;
  const timeDuties = summary.ok
    ? pendingTimeAccountDuties(summary.value).map((line) => ({
        shiftId: line.shiftId,
        date: line.date,
        title: line.title,
        message: line.notes[0] ?? "Zeitgutschrift für diesen Dienst prüfen.",
      }))
    : [];
  return (
    <AnalysisDashboard
      cards={{
        WORK: (
          <WorkListCard
            onPress={() => {
              const route = worktimeDetailsRoute(month);
              router.push({ ...route, params: { ...route.params, section: "MONTH_WORK" } });
            }}
            actualLabel={hasAccount ? "Zeitkonto" : undefined}
            actual={
              summary.ok
                ? timeAccountActual(summary.value) +
                  (summary.value.timeAccountMinutes === null ? "" : " h")
                : formatMinutes(shiftTypeAnalysis.totalMinutes) + " h"
            }
            target={
              summary.ok ? formatMinutes(summary.value.targetMinutes) + " h" : "Nicht verfügbar"
            }
            balance={
              summary.ok
                ? summary.value.specialDutyNotes?.length
                  ? "Noch offen"
                  : timeAccountBalance(summary.value) + " h"
                : "Nicht verfügbar"
            }
            footer={
              timeDuties.length > 0 ? (
                <SpecialDutyReviewRow duties={timeDuties} footer />
              ) : hasAccount && summary.ok ? (
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    gap: SPACING.sm,
                  }}
                >
                  <Text style={{ ...TYPOGRAPHY.footnote, color: palette.textMuted }}>
                    Erfasste Zeit
                  </Text>
                  <Text
                    style={{
                      ...TYPOGRAPHY.footnote,
                      fontVariant: ["tabular-nums"],
                      color: palette.text,
                    }}
                  >
                    {formatPreciseMinutes(summary.value.actualMinutes)} h
                  </Text>
                </View>
              ) : null
            }
          >
            {summary.ok &&
            summary.value.timeAccountMinutes !== null &&
            !summary.value.specialDutyNotes?.length &&
            summary.value.targetMinutes > 0 ? (
              <MonthMeter
                target
                ratio={
                  (summary.value.timeAccountMinutes ?? summary.value.actualMinutes) /
                  summary.value.targetMinutes
                }
              />
            ) : null}
          </WorkListCard>
        ),
        CHECK: (
          <WorkplaceCheckSummary
            period={month}
            restKeys={compliance ? restFindingKeys(compliance.issues) : undefined}
          >
            {(workplaceCount) => (
              <MonthlyCheckCard
                workplaceCount={workplaceCount}
                compliance={visible}
                status={status}
                onOpen={(area) => router.push(complianceDetailsRoute(month, area))}
                caption={
                  !data.complianceShifts.ok
                    ? "Für die Prüfung fehlen Berechnungsdaten."
                    : (checkError ??
                      (emptyMonth
                        ? emptyHorizon
                          ? "Bei neuen Einträgen wird die Prüfung automatisch aktualisiert."
                          : "Die Prüfung berücksichtigt auch Einflüsse anderer Monate."
                        : undefined))
                }
              />
            )}
          </WorkplaceCheckSummary>
        ),
        PREMIUM: (
          <EarnedPremiumsCard
            projection={projectionPending || salaryError ? undefined : projection}
            month={month}
            amount={earned && earnedKnown ? earned.timePremiumAmount : null}
            absenceAmount={
              pay.ok && pay.value.absencePayDays?.length ? pay.value.absencePayAmount : undefined
            }
            absencePending={absencePending}
            specialDutyAmount={earned?.specialDutyAmount}
            substitutionAmount={earned ? substitutionBonusCents(earned) / 100 : undefined}
            duties={earnedDuties}
            status={
              !salaryReady ? "Tarif hinterlegen" : !earnedKnown ? "Nicht verfügbar" : undefined
            }
          />
        ),
        PAY: (
          <PayListCard
            monthly
            reserveLoadingSpace
            onPress={() => router.push(salaryRoute(month))}
            status={
              !salaryReady
                ? "Gehalt einrichten"
                : projectionPending
                  ? "Wird berechnet …"
                  : salaryError || !estimate
                    ? "Nicht verfügbar"
                    : undefined
            }
            loading={salaryLoading && estimate !== null && !salaryError}
            base={
              estimate?.personalBaseAmount == null
                ? estimate?.personalBaseAmount
                : estimate.personalBaseAmount +
                  (manualSalary ? additionalRecurringGrossCents / 100 : 0)
            }
            premiums={estimate?.timePremiumAmount}
            overtime={estimate?.overtimeAmount}
            substitutionAmount={estimate ? substitutionBonusCents(estimate) / 100 : undefined}
            allowances={
              estimate
                ? estimate.allowanceAmount +
                  estimate.tvoedAllowanceAmount +
                  estimate.careAllowanceAmount +
                  (estimate.specialDutyAmount ?? 0) +
                  (manualSalary ? 0 : additionalRecurringGrossCents / 100)
                : undefined
            }
            partial={estimate?.knownGrossAmount !== undefined}
            provisional={!!estimate?.provisionalTariffMonths?.length}
            duties={projectedDuties}
            inputWarning={paymentNotice ? <SalaryInputWarning notice={paymentNotice} /> : undefined}
            gross={
              monthlyGross === null
                ? null
                : Math.round(
                    monthlyGross * 100 + annualGross * 100 + additionalRecurringGrossCents,
                  ) / 100
            }
            annualPayments={annualGross}
            annualIssue={annualIssue}
            annualPaymentPresent={annualPayments?.some((payment) => payment.payoutMonth === month)}
            annualPaymentExpected={annualPayoutMonths(
              salaryAnnualFamily(profile),
              Number(month.slice(0, 4)),
            ).includes(month)}
            manual={manualSalary}
            caption={
              salaryError
                ? salaryError
                : tariffCaption
                  ? tariffCaption
                  : !salaryReady
                    ? "Tarif oder Monatsbrutto hinterlegen"
                    : paymentHint
                      ? projection?.contributions.some(
                          (part) =>
                            part.group === "PREMIUMS" &&
                            part.amountCents > 0 &&
                            part.claimMonth !== month,
                        ) &&
                        !projection.contributions.some(
                          (part) =>
                            part.amountCents > 0 &&
                            part.claimMonth !== month &&
                            part.group !== "PREMIUMS",
                        )
                        ? paymentHint.replace(/^Zulagen aus /u, "Zeitzuschläge aus ")
                        : paymentHint
                      : manualSalary
                        ? "Manuell hinterlegtes Monatsbrutto"
                        : "Unverbindliche Schätzung"
            }
          />
        ),
        NET: netPay ? (
          <NetListCard
            onPress={() => router.push(netPayForecastRoute(month))}
            netPay={netPay}
            inputWarning={netNotice ? <SalaryInputWarning notice={netNotice} /> : undefined}
            caption={tariffCaption}
          />
        ) : (
          <AnalysisNetPayRow
            month={month}
            duties={netPayModel ? projectedDuties : earnedDuties}
            model={netPayModel}
            card={{
              onPress: () => router.push(netPayForecastRoute(month)),
              caption: tariffCaption,
              inputWarning: netNotice ? <SalaryInputWarning notice={netNotice} /> : undefined,
            }}
          />
        ),
        SHIFTS: (
          <ShiftAnalysisCard
            analysis={shiftTypeAnalysis}
            creditsAvailable={summary.ok}
            timeCredits={summary.ok ? summary.value.specialDutyTimeCredits : undefined}
            caption={summary.ok ? undefined : "Stunden ohne Abwesenheitsgutschriften."}
          />
        ),
      }}
    />
  );
}
