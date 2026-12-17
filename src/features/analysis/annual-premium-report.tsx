import { AnnualChart, AnnualHeading } from "./annual-chart";
import { SurfaceCard } from "@/ui/design-system";
import { SPACING } from "@/theme/tokens";
import { usePalette } from "@/theme/palette";
import { TYPOGRAPHY } from "@/theme/typography";
import { Text } from "@/ui/text";
import { formatMonthTitle } from "@/engine/calendar";
import { provisionalTariffCaption } from "@/features/salary/provisional-tariff-caption";
import type { AnnualReport } from "./annual-report";
import { AnalysisListCard, AnalysisValueRow } from "./analysis-list-card";
import { formatEuro } from "./salary-summary-card";
import { ReportPeriodContent, ReportScrollView } from "@/ui/report-layout";

export function AnnualPremiumReport({
  bottomPadding,
  report,
  pending,
  onSelectMonth,
}: {
  readonly bottomPadding?: number;
  readonly report: AnnualReport;
  readonly pending: boolean;
  readonly onSelectMonth: (month: string) => void;
}) {
  const p = usePalette();
  const available =
    !pending &&
    (report.salarySource === "TARIFF" || report.ownSalaryIncluded) &&
    report.availablePayMonthCount > 0;
  const months = report.months.filter((month) => month.timePremiumAmount != null);
  const provisional = provisionalTariffCaption(
    months.flatMap((month) => month.provisionalTariffMonths ?? []),
  );
  return (
    <ReportScrollView bottomPadding={bottomPadding}>
      <ReportPeriodContent>
        {available && months.length > 0 ? (
          <SurfaceCard style={{ padding: SPACING.lg, gap: SPACING.sm }}>
            <AnnualHeading icon="moon-outline" title={"Zeitzuschläge " + report.year} />
            <Text
              accessibilityLabel={"Gesamt: " + formatEuro(report.premiumAmount)}
              style={{ color: p.text, ...TYPOGRAPHY.screenTitle }}
            >
              {formatEuro(report.premiumAmount)}
            </Text>
            <Text style={{ color: p.textMuted, ...TYPOGRAPHY.caption }}>
              {months.length + " von 12 Monaten · " + (provisional ?? "Brutto-Schätzung")}
            </Text>
            <AnnualChart
              onSelectMonth={onSelectMonth}
              months={report.months.map((m) => ({
                month: m.month,
                value: m.timePremiumAmount ?? null,
                display:
                  m.timePremiumAmount == null ? "Nicht verfügbar" : formatEuro(m.timePremiumAmount),
                disabled: m.timePremiumAmount == null,
              }))}
            />
          </SurfaceCard>
        ) : (
          <AnalysisListCard
            title={"Zeitzuschläge " + report.year}
            caption={
              available
                ? months.length + " von 12 Monaten · " + (provisional ?? "Brutto-Schätzung")
                : undefined
            }
          >
            <AnalysisValueRow
              first
              total
              label={available ? "Gesamt" : "Status"}
              value={
                pending
                  ? "Wird berechnet …"
                  : available
                    ? formatEuro(report.premiumAmount)
                    : report.salarySource === "MANUAL" || report.salarySource === "UNSET"
                      ? "Keine tarifliche Berechnung"
                      : "Nicht verfügbar"
              }
            />
          </AnalysisListCard>
        )}
        {available ? (
          <AnalysisListCard
            title="Nach Monaten"
            caption={
              report.premiumAmount === 0
                ? "Für die berechneten Monate fallen keine Zeitzuschläge an."
                : undefined
            }
          >
            {report.months
              .slice()
              .reverse()
              .map((month, index) => (
                <AnalysisValueRow
                  key={month.month}
                  first={index === 0}
                  label={formatMonthTitle(month.month)}
                  value={
                    month.timePremiumAmount == null
                      ? "Nicht verfügbar"
                      : formatEuro(month.timePremiumAmount)
                  }
                  onPress={
                    month.timePremiumAmount == null ? undefined : () => onSelectMonth(month.month)
                  }
                />
              ))}
          </AnalysisListCard>
        ) : null}
      </ReportPeriodContent>
    </ReportScrollView>
  );
}
