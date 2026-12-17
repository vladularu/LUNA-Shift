import { MonthMeter } from "./month-meter";
import { View } from "react-native";
import { usePflegeShiftTestData } from "@/application/pflegeshift-provider";
import { useNetPayProfile } from "@/features/salary/use-net-pay-profile";
import { useAutomaticNetPay } from "@/features/salary/use-automatic-net-pay";
import { netPayForecastEuro, netPayForecastLabel } from "@/features/salary/net-pay-format";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { Text } from "@/ui/text";
import type { ReactNode } from "react";
import type { AutomaticNetPayForecast } from "@/engine/net-pay-automatic-forecast";
import { AnalysisListCard, AnalysisValueRow } from "./analysis-list-card";
import type { SpecialDutyReview } from "@/domain/special-duty-review";
import { SpecialDutyReviewRow } from "@/features/salary/special-duty-review-row";

export interface AnalysisNetPayModel {
  readonly blocked: boolean;
  readonly status: "loading" | "ready" | "error";
  readonly error: string | null;
  readonly forecast: AutomaticNetPayForecast | null;
  readonly pending?: boolean;
  readonly dutyPaymentIssue?: string;
}

type NetCardOptions = {
  readonly onPress: () => void;
  readonly caption?: string;
  readonly inputWarning?: ReactNode;
};

export function AnalysisNetPayRow({
  month,
  model,
  duties = [],
  card,
}: {
  readonly month: string;
  readonly model?: AnalysisNetPayModel;
  readonly duties?: readonly SpecialDutyReview[];
  readonly card?: NetCardOptions;
}) {
  return model ? (
    <NetPayContent model={model} duties={duties} card={card} />
  ) : (
    <StandaloneNetPayRow month={month} duties={duties} card={card} />
  );
}

function StandaloneNetPayRow({
  month,
  duties,
  card,
}: {
  readonly month: string;
  readonly duties: readonly SpecialDutyReview[];
  readonly card?: NetCardOptions;
}) {
  const { testMonths } = usePflegeShiftTestData();
  const blocked = testMonths.includes(month);
  const data = useNetPayProfile(month, !blocked);
  const settings = data.saved?.settings ?? null;
  const forecast = useAutomaticNetPay(
    month,
    settings,
    !blocked && data.status === "ready" && settings?.version === 2,
    testMonths,
    data.timeline,
  );
  return (
    <NetPayContent
      model={{ blocked, status: data.status, error: data.error, forecast }}
      duties={duties}
      card={card}
    />
  );
}

function NetPayContent({
  model,
  duties,
  card,
}: {
  readonly model: AnalysisNetPayModel;
  readonly duties: readonly SpecialDutyReview[];
  readonly card?: NetCardOptions;
}) {
  const palette = usePalette();
  const { blocked, forecast } = model;
  const available = forecast?.result.status === "available" ? forecast.result : null;
  const incompleteDutyGross =
    !blocked &&
    !model.pending &&
    model.status === "ready" &&
    duties.length > 0 &&
    forecast?.result.status === "unavailable" &&
    (forecast.result.reason === "Die vollständige Brutto-Gehaltsprognose fehlt." ||
      forecast.result.reason === model.dutyPaymentIssue);
  const share =
    card &&
    !blocked &&
    !model.pending &&
    model.status === "ready" &&
    available &&
    !netPayForecastLabel(available.pay) &&
    available.pay.amounts?.grossCents > 0 &&
    available.pay.netCents >= 0 &&
    available.pay.netCents <= available.pay.amounts.grossCents
      ? available.pay.netCents / available.pay.amounts.grossCents
      : null;
  const label =
    forecast?.annualPayment && !forecast.annualPayment.netIncluded
      ? "Netto ohne Sonderzahlung"
      : forecast?.annualPayment?.pensionOmitted
        ? "Netto vor Zusatzversorgung"
        : available && forecast?.pensionOmitted
          ? "Netto vor Zusatzversorgung"
          : share !== null
            ? "Netto geschätzt"
            : "Voraussichtliches Netto";
  const value = blocked
    ? "Im Testmonat gesperrt"
    : available
      ? netPayForecastEuro(available.pay)
      : model.status === "loading" || model.pending
        ? "—"
        : incompleteDutyGross
          ? "Noch offen"
          : model.status === "error" || forecast?.result.status === "unavailable"
            ? "Nicht verfügbar"
            : "Noch nicht eingerichtet";
  const notice = incompleteDutyGross
    ? "Das Brutto ist wegen offener Bereitschaftsabrechnung unvollständig."
    : blocked
      ? null
      : available
        ? netPayForecastLabel(available.pay)
        : model.status === "error"
          ? model.error
          : forecast?.result.status === "unavailable"
            ? forecast.result.reason
            : null;
  const content = (
    <View testID="analysis-net-pay-row">
      <AnalysisValueRow first label={label} value={value} total reserveDisclosure={!card} />
      {share !== null ? <MonthMeter ratio={share} /> : null}
      {notice && !card ? (
        <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted, paddingBottom: SPACING.md }}>
          {notice}
        </Text>
      ) : null}
      {incompleteDutyGross && !card ? <SpecialDutyReviewRow duties={duties} inline /> : null}
      {forecast?.annualPayment ? (
        <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted, paddingBottom: SPACING.md }}>
          {forecast.annualPayment.netIncluded
            ? "Jahressonderzahlung enthalten"
            : "Sonderzahlung nur im Brutto"}
        </Text>
      ) : null}
    </View>
  );
  return card ? (
    <AnalysisListCard
      title="Netto"
      monthly
      label="Netto"
      onPress={card.onPress}
      caption={
        incompleteDutyGross || card.inputWarning
          ? undefined
          : (notice ??
            card.caption ??
            (share === null
              ? "Unverbindliche Netto-Schätzung"
              : `${(share * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} % vom Brutto`))
      }
      footer={
        card.inputWarning ??
        (incompleteDutyGross ? <SpecialDutyReviewRow duties={duties} footer /> : undefined)
      }
    >
      {content}
    </AnalysisListCard>
  ) : (
    content
  );
}
