import type { SalaryPaymentProjection } from "@/domain/salary-payment";
import { formatMonthTitle } from "@/engine/calendar";
import { router } from "expo-router";
import { premiumDetailsRoute } from "@/navigation/routes";
import { AnalysisListCard, AnalysisValueRow } from "./analysis-list-card";
import { formatEuro } from "./salary-summary-card";
import type { SpecialDutyReview } from "@/domain/special-duty-review";
import { SpecialDutyReviewRow } from "@/features/salary/special-duty-review-row";

export function EarnedPremiumsCard({
  month,
  projection,
  amount,
  specialDutyAmount = 0,
  substitutionAmount = 0,
  absenceAmount,
  absencePending = false,
  status,
  duties = [],
}: {
  readonly month: string;
  readonly projection?: SalaryPaymentProjection;
  readonly amount: number | null;
  readonly specialDutyAmount?: number;
  readonly substitutionAmount?: number;
  readonly absenceAmount?: number;
  readonly absencePending?: boolean;
  readonly status?: string;
  readonly duties?: readonly SpecialDutyReview[];
}) {
  const known = amount !== null && !status && !absencePending && !duties.length;
  const total = known
    ? Math.round((amount + substitutionAmount + specialDutyAmount + (absenceAmount ?? 0)) * 100)
    : null;
  const lines =
    projection?.perspective === "PAYOUT"
      ? [...projection.contributions, ...(projection.outgoingContributions ?? [])].filter(
          (part) =>
            part.claimMonth === month &&
            part.amountCents > 0 &&
            ["PREMIUMS", "SUBSTITUTION_BONUS", "ABSENCE_PAY", "SPECIAL_DUTY"].includes(part.group),
        )
      : [];
  const months = new Set(lines.map((part) => part.paymentMonth));
  const payout =
    months.size === 1 && lines.reduce((sum, line) => sum + line.amountCents, 0) === total
      ? lines[0]?.paymentMonth
      : null;
  const absenceValue = absencePending
    ? absenceAmount
      ? formatEuro(absenceAmount) + " · teilweise offen"
      : "Noch offen"
    : formatEuro(absenceAmount ?? 0);
  return (
    <AnalysisListCard
      title="Zuschläge erarbeitet"
      compactAtLargeText
      monthly
      caption={payout ? "Auszahlung im " + formatMonthTitle(payout) : undefined}
      label={`Zuschläge erarbeitet, ${status ?? formatEuro(amount === null ? null : amount + specialDutyAmount + substitutionAmount + (absenceAmount ?? 0))}${status && substitutionAmount > 0 ? `, Einspringzulage ${formatEuro(substitutionAmount)}` : ""}${absencePending ? ", U/K-Aufschlag noch offen" : ""}${duties.length ? ", Bereitschaft teilweise offen" : ""}`}
      onPress={() => router.push(premiumDetailsRoute(month))}
      footer={duties.length ? <SpecialDutyReviewRow duties={duties} footer /> : undefined}
    >
      <AnalysisValueRow
        first
        label={status ? "Status" : "Zeitzuschläge"}
        value={status ?? formatEuro(amount)}
      />
      {(absenceAmount !== undefined || absencePending) && (
        <AnalysisValueRow label="U/K-Aufschlag · brutto" value={absenceValue} />
      )}
      {substitutionAmount > 0 && (
        <AnalysisValueRow label="Einspringzulagen" value={formatEuro(substitutionAmount)} />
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
      {total !== null ? (
        <AnalysisValueRow total emphasis label="Zuschläge brutto" value={formatEuro(total / 100)} />
      ) : null}
    </AnalysisListCard>
  );
}
