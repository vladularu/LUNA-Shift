import { AnnualChart, AnnualHeading } from "./annual-chart";
import { SurfaceCard } from "@/ui/design-system";
import { View } from "react-native";

import { router } from "expo-router";
import { annualDetailsRoute } from "@/navigation/routes";
import { formatMonthTitle } from "@/engine/calendar";
import { netPayEuro } from "@/features/salary/net-pay-format";
import { Text } from "@/ui/text";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { ReportScrollView } from "@/ui/report-layout";
import { AnalysisListCard, AnalysisValueRow } from "./analysis-list-card";
import type { AnnualNetPayState } from "./use-annual-net-pay";

const showInYear = (note: string) =>
  note !== "Zusatzversorgung nicht berücksichtigt" && note !== "Jahressonderzahlung enthalten";
const loading: AnnualNetPayState = { report: null, loading: true, error: null };
function amount(cents: number | null, preliminary: boolean) {
  if (cents === null) return "Nicht verfügbar";
  return netPayEuro(preliminary ? Math.round(cents / 1000) * 1000 : cents);
}
export function AnnualNetPayCard({
  year,
  data = loading,
  detail = false,
  tariffCaption,
}: {
  readonly year: number;
  readonly data?: AnnualNetPayState;
  readonly detail?: boolean;
  readonly tariffCaption?: string;
}) {
  const palette = usePalette();
  const notes = data.report?.notes.filter(showInYear) ?? [];
  const report = data.report;
  const count = report?.availableMonthCount ?? 0;
  return (
    <AnalysisListCard
      title={detail ? `Netto ${year}` : "Netto"}
      label="Netto"
      onPress={detail ? undefined : () => router.push(annualDetailsRoute(year, "NET"))}
      caption={
        data.error ??
        (data.loading
          ? "Netto-Prognosen werden berechnet …"
          : count
            ? [
                `${count < 12 ? "Netto-Teilsumme" : "Netto-Schätzung"} · ${count} von 12 Monaten`,
                tariffCaption,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Keine unterstützte Monatsprognose verfügbar")
      }
      busy={data.loading}
    >
      <AnalysisValueRow
        first
        label="Voraussichtliches Netto"
        value={
          data.loading
            ? "Wird berechnet …"
            : data.error || !report
              ? "Nicht verfügbar"
              : amount(report.netCents, report.preliminary)
        }
        total={count > 0}
      />
      {notes.length ? (
        <View testID="annual-net-notes">
          {notes.map((note) => (
            <Text
              key={note}
              style={{ ...TYPOGRAPHY.small, color: palette.textMuted, paddingBottom: SPACING.sm }}
            >
              {note}
            </Text>
          ))}
        </View>
      ) : null}
    </AnalysisListCard>
  );
}
export function AnnualNetPayDetails({
  bottomPadding,
  year,
  data,
  onSelectMonth,
  tariffCaption,
}: {
  readonly year: number;
  readonly data?: AnnualNetPayState;
  readonly bottomPadding?: number;
  readonly onSelectMonth: (month: string) => void;
  readonly tariffCaption?: string;
}) {
  const palette = usePalette();
  return (
    <ReportScrollView bottomPadding={bottomPadding}>
      {!data?.error &&
      !data?.loading &&
      data?.report &&
      data.report.netCents !== null &&
      data.report.availableMonthCount > 0 ? (
        <SurfaceCard style={{ padding: SPACING.lg, gap: SPACING.sm }}>
          <AnnualHeading
            icon="cash-multiple"
            title={data.report.availableMonthCount < 12 ? "Netto-Teilsumme" : "Netto-Schätzung"}
          />
          <Text style={{ ...TYPOGRAPHY.screenTitle, color: palette.text }}>
            {amount(data.report.netCents, data.report.preliminary)}
          </Text>
          <Text style={{ ...TYPOGRAPHY.caption, color: palette.textMuted }}>
            {[data.report.availableMonthCount + " von 12 Monaten · " + year, tariffCaption]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <AnnualChart
            net
            months={data.report.months.map((m) => ({
              month: m.month,
              value: m.netCents,
              display: amount(m.netCents, m.preliminary),
            }))}
            onSelectMonth={onSelectMonth}
          />
          {data.report.notes.filter(showInYear).map((note) => (
            <Text key={note} style={{ ...TYPOGRAPHY.small, color: palette.textMuted }}>
              {note}
            </Text>
          ))}
        </SurfaceCard>
      ) : (
        <AnnualNetPayCard year={year} data={data} detail tariffCaption={tariffCaption} />
      )}
      {!data?.error && !data?.loading && data?.report ? (
        <AnalysisListCard title="Nach Monaten">
          {data.report.months
            .slice()
            .reverse()
            .map((month, index) => (
              <View key={month.month}>
                <AnalysisValueRow
                  first={index === 0}
                  label={formatMonthTitle(month.month)}
                  value={amount(month.netCents, month.preliminary)}
                  onPress={() => onSelectMonth(month.month)}
                />
                {(month.netCents === null ? [] : month.notes).filter(showInYear).map((note) => (
                  <Text
                    key={note}
                    style={{
                      ...TYPOGRAPHY.small,
                      color: palette.textMuted,
                      paddingBottom: SPACING.sm,
                    }}
                  >
                    {note}
                  </Text>
                ))}
              </View>
            ))}
        </AnalysisListCard>
      ) : null}
    </ReportScrollView>
  );
}
