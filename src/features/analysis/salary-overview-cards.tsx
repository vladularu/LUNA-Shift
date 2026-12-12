import { router } from "expo-router";
import { premiumDetailsRoute } from "@/navigation/routes";
import { AnalysisListCard, AnalysisValueRow } from "./analysis-list-card";
import { formatEuro } from "./salary-summary-card";
import type { SpecialDutyReview } from "@/domain/special-duty-review";
import { SpecialDutyReviewRow } from "@/features/salary/special-duty-review-row";

export function EarnedPremiumsCard({
  month,
  amount,
  specialDutyAmount = 0,
  substitutionAmount = 0,
  absenceAmount,
  absencePending = false,
  status,
  duties = [],
}: {
  readonly month: string;
  readonly amount: number | null;
  readonly specialDutyAmount?: number;
  readonly substitutionAmount?: number;
  readonly absenceAmount?: number;
  readonly absencePending?: boolean;
  readonly status?: string;
  readonly duties?: readonly SpecialDutyReview[];
}) {
  const absenceValue = absencePending
    ? absenceAmount
      ? formatEuro(absenceAmount) + " · teilweise offen"
      : "Noch offen"
    : formatEuro(absenceAmount ?? 0);
  return (
    <AnalysisListCard
      title="Zuschläge erarbeitet"
      compactAtLargeText
      label={`Zuschläge erarbeitet, ${status ?? formatEuro(amount === null ? null : amount + specialDutyAmount + substitutionAmount + (absenceAmount ?? 0))}${status && substitutionAmount > 0 ? `, Einspringzulage ${formatEuro(substitutionAmount)}` : ""}${absencePending ? ", U/K-Aufschlag noch offen" : ""}${duties.length ? ", Bereitschaft teilweise offen" : ""}`}
      onPress={() => router.push(premiumDetailsRoute(month))}
      footer={duties.length ? <SpecialDutyReviewRow duties={duties} footer /> : undefined}
    >
      <AnalysisValueRow
        first
        label={status ? "Status" : "Zeitzuschläge · brutto"}
        value={status ?? formatEuro(amount)}
      />
      {(absenceAmount !== undefined || absencePending) && (
        <AnalysisValueRow label="U/K-Aufschlag · brutto" value={absenceValue} />
      )}
      {substitutionAmount > 0 && (
        <AnalysisValueRow label="Einspringzulage · brutto" value={formatEuro(substitutionAmount)} />
      )}
      {specialDutyAmount > 0 ? (
        <AnalysisValueRow
          label={
            duties.length
              ? "Bekannte Bereitschaftsvergütung · brutto"
              : "Bereitschaftsvergütung · brutto"
          }
          value={formatEuro(specialDutyAmount)}
        />
      ) : null}
    </AnalysisListCard>
  );
}
