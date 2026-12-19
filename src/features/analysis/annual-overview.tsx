import { Text } from "@/ui/text";
import { TYPOGRAPHY } from "@/theme/typography";
import { router } from "expo-router";
import { formatMinutes } from "@/engine/working-time";
import {
  timeAccountActual,
  timeAccountBalance,
  timeAccountCaption,
} from "./special-duty-time-presentation";
import { WorkplaceCheckSummary } from "@/features/workplace/check-summary";
import { annualDetailsRoute } from "@/navigation/routes";
import type { AnnualReport } from "./annual-report";
import { isCheckLimited } from "./check-visibility";

import { SurfaceCard, RowButton, CardSeparator, CardFooterLine } from "@/ui/design-system";
import { View } from "react-native";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";

import { formatEuro } from "./salary-summary-card";
import { CHECK_TITLE, LEGAL_TARIFF_TITLE } from "./check-copy";

import { checkCountLabel, AnalysisDashboard, PayListCard, WorkListCard } from "./dashboard-cards";
import { ShiftAnalysisCard } from "./shift-analysis-card";
import { AnalysisCardHeader, AnalysisListCard, AnalysisValueRow } from "./analysis-list-card";
import { AnnualNetPayCard } from "./annual-net-pay-view";
import type { AnnualNetPayState } from "./use-annual-net-pay";
import { provisionalTariffCaption } from "@/features/salary/provisional-tariff-caption";

export function AnnualOverview({
  report,
  earnedReport = report,
  pending,
  salaryPending = false,
  salaryError,
  net,
}: {
  readonly report: AnnualReport;
  readonly earnedReport?: AnnualReport;
  readonly pending: boolean;
  readonly salaryPending?: boolean;
  readonly salaryError?: string | null;
  readonly net?: AnnualNetPayState;
}) {
  const p = usePalette();
  const legalCount = report.criticalCount + report.warningCount + (report.infoCount ?? 0);
  const active = report.activeMonthCount;
  const activeLabel = active === 1 ? "1 Monat mit Einträgen" : active + " Monate mit Einträgen";
  const withHours = report.months.filter((m) => m.actualMinutes > 0).length;
  const premiumMonths = earnedReport.months.filter((m) => m.timePremiumAmount != null);
  const checkStatus = pending
    ? "Wird geprüft …"
    : !report.complianceCoverageComplete
      ? "Nicht verfügbar"
      : undefined;
  const payReady = !pending && !salaryPending && !salaryError && report.availablePayMonthCount > 0;
  const provisional = provisionalTariffCaption(
    report.months.flatMap((month) => month.provisionalTariffMonths ?? []),
  );
  const detailed = report.salarySource === "TARIFF" || report.ownSalaryIncluded;
  const base = detailed
    ? Math.round(
        (report.estimatedGrossAmount -
          report.premiumAmount -
          report.overtimeAmount -
          (report.specialDutyAmount ?? 0) -
          report.allowanceAmount -
          (report.annualPaymentAmount ?? 0)) *
          100,
      ) / 100
    : undefined;
  return (
    <AnalysisDashboard
      cards={{
        WORK: (
          <WorkListCard
            actualLabel={report.timeAccountMinutes !== undefined ? "Zeitkonto" : undefined}
            onPress={() => router.push(annualDetailsRoute(report.year, "WORK"))}
            actual={timeAccountActual(report) + (report.timeAccountMinutes === null ? "" : " h")}
            target={
              pending
                ? "Wird berechnet"
                : report.targetMinutes === null
                  ? "Nicht verfügbar"
                  : formatMinutes(report.targetMinutes) + " h"
            }
            balance={
              pending
                ? "Wird berechnet"
                : report.balanceMinutes === null
                  ? report.timeAccountMinutes === null
                    ? "Noch offen"
                    : "Nicht verfügbar"
                  : timeAccountBalance({ ...report, balanceMinutes: report.balanceMinutes }) + " h"
            }
            footer={
              pending ? (
                <Text style={{ color: p.textMuted, ...TYPOGRAPHY.caption }}>{activeLabel}</Text>
              ) : undefined
            }
            caption={
              pending
                ? "Erfasste Zeiten · Soll und Saldo werden berechnet."
                : (timeAccountCaption(report) ??
                  (!report.worktimeCoverageComplete
                    ? "Erfasste Zeiten · Soll und Saldo nicht berechenbar"
                    : report.targetStatus === "PROVISIONAL"
                      ? "Aus den Arbeitszeitangaben der Monate berechnet."
                      : withHours + " von 12 Monaten mit Ist-Zeit"))
            }
          />
        ),
        CHECK: (
          <WorkplaceCheckSummary
            period={String(report.year)}
            restKeys={report.months.flatMap((m) => m.legalRestKeys ?? [])}
          >
            {(workplaceCount = 0) => {
              const total = legalCount + workplaceCount;
              const limited = isCheckLimited(report);
              const status = checkStatus ?? (limited ? "Prüfung eingeschränkt" : undefined);
              const label =
                checkStatus ??
                (total
                  ? total + (total === 1 ? " Meldung" : " Meldungen")
                  : (status ?? "Keine sichtbaren Auffälligkeiten"));
              const open = (area?: "legal" | "workplace") =>
                router.push(annualDetailsRoute(report.year, "CHECK", area));
              return (
                <SurfaceCard>
                  <AnalysisCardHeader title={CHECK_TITLE} />
                  {!checkStatus && total > 0 ? (
                    <View style={{ paddingHorizontal: SPACING.lg }}>
                      {legalCount > 0 ? (
                        <>
                          <CardSeparator inset={0} visible />
                          <AnalysisValueRow
                            label={LEGAL_TARIFF_TITLE}
                            dot={p.legalCheckBorder}
                            value={checkCountLabel({
                              criticalCount: report.criticalCount,
                              warningCount: report.warningCount,
                              infoCount: report.infoCount ?? 0,
                            })}
                            onPress={() => open("legal")}
                          />
                        </>
                      ) : null}
                      {workplaceCount > 0 ? (
                        <>
                          <CardSeparator inset={0} visible />
                          <AnalysisValueRow
                            label="Betriebsregeln"
                            dot={p.textMuted}
                            value={
                              workplaceCount + (workplaceCount === 1 ? " Hinweis" : " Hinweise")
                            }
                            onPress={() => open("workplace")}
                          />
                        </>
                      ) : null}
                    </View>
                  ) : null}
                  <RowButton
                    title={
                      checkStatus ??
                      (total > 1
                        ? "Alle " + total + " Hinweise"
                        : total === 1
                          ? "1 Hinweis ansehen"
                          : label)
                    }
                    accessibilityLabel={CHECK_TITLE + ", " + label}
                    onPress={() => open()}
                  />
                  {!pending && !report.complianceCoverageComplete ? (
                    <CardFooterLine caption="Für die vollständige Jahresprüfung fehlen Berechnungsdaten." />
                  ) : limited && total > 0 ? (
                    <CardFooterLine caption="Prüfung eingeschränkt" />
                  ) : null}
                </SurfaceCard>
              );
            }}
          </WorkplaceCheckSummary>
        ),
        PREMIUM: (
          <AnalysisListCard
            title="Zuschläge erarbeitet"
            label="Zuschläge erarbeitet"
            onPress={() => router.push(annualDetailsRoute(report.year, "PREMIUM"))}
            caption={
              !pending && detailed && premiumMonths.length
                ? [
                    premiumMonths.length + " von 12 Monaten berechnet",
                    provisionalTariffCaption(
                      earnedReport.months.flatMap((m) => m.provisionalTariffMonths ?? []),
                    ),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : undefined
            }
          >
            <AnalysisValueRow
              first
              label="Zeitzuschläge · brutto"
              value={
                pending
                  ? "Wird berechnet …"
                  : detailed && premiumMonths.length > 0 && earnedReport.availablePayMonthCount > 0
                    ? formatEuro(earnedReport.premiumAmount)
                    : "Nicht verfügbar"
              }
            />
          </AnalysisListCard>
        ),
        PAY: (
          <PayListCard
            onPress={() => router.push(annualDetailsRoute(report.year, "PAY"))}
            status={
              pending || salaryPending
                ? "Wird berechnet …"
                : !payReady
                  ? "Nicht verfügbar"
                  : undefined
            }
            base={base}
            premiums={detailed ? report.premiumAmount : undefined}
            overtime={detailed ? report.overtimeAmount : undefined}
            allowances={detailed ? report.allowanceAmount : undefined}
            gross={report.estimatedGrossAmount}
            specialDutyAmount={report.specialDutyAmount}
            provisional={provisional !== undefined}
            annualPayments={report.annualPaymentAmount}
            manual={report.salarySource === "MANUAL" && !report.ownSalaryIncluded}
            caption={
              salaryError
                ? salaryError
                : payReady
                  ? (report.paymentBasis === "PAYOUT" ? "Nach Auszahlungsmonat · " : "") +
                    (report.availablePayMonthCount < 12
                      ? "Brutto-Teilsumme · "
                      : "Brutto-Schätzung · ") +
                    report.availablePayMonthCount +
                    " von 12 Monaten" +
                    (provisional ? ` · ${provisional}` : "")
                  : "Keine unterstützte Monatsschätzung verfügbar"
            }
          />
        ),
        NET: <AnnualNetPayCard year={report.year} data={net} tariffCaption={provisional} />,
        SHIFTS: report.shiftTypeAnalysis ? (
          <ShiftAnalysisCard
            analysis={report.shiftTypeAnalysis}
            creditsAvailable={report.worktimeCoverageComplete}
            caption={
              pending || !report.worktimeCoverageComplete
                ? "Stunden ohne Abwesenheitsgutschriften."
                : undefined
            }
          />
        ) : (
          <AnalysisListCard title="Schichten">
            <AnalysisValueRow
              first
              label="Auswertung"
              value={pending ? "Wird berechnet …" : "Nicht verfügbar"}
            />
          </AnalysisListCard>
        ),
      }}
    />
  );
}
