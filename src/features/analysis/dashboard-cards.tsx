import type { SpecialDutyReview } from "@/domain/special-duty-review";
import { SpecialDutyReviewRow } from "@/features/salary/special-duty-review-row";
import { Text } from "@/ui/text";
import { WorktimeCard } from "./analysis-report-cards";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import type { AnalysisCardId } from "@/domain/analysis-view";
import { usePalette } from "@/theme/palette";
import { TYPOGRAPHY } from "@/theme/typography";
import { REPORT_CARD_GAP, SPACING } from "@/theme/tokens";
import { AnalysisListCard, AnalysisValueRow } from "./analysis-list-card";
import {
  analysisSeverityIconName,
  AnalysisSeveritySymbol,
  checkAlertSeverity,
} from "./analysis-severity";
import { useAnalysisView } from "./analysis-view-preferences";
import { isCheckLimited, type CheckCounts, type ClassifiedCheckCounts } from "./check-visibility";
import { CARD_METRICS } from "@/theme/card-layout";
import { formatEuro } from "./salary-summary-card";
import { PLANNING_TITLE } from "./check-presentation";
import { CHECK_TITLE, LEGAL_TARIFF_TITLE } from "./check-copy";
import type { PlanningWeekendAssessment } from "@/domain/planning-weekend-policy";
import { weekendAssessmentOpen } from "./weekend-assessment-summary";
import {
  annualSalaryIssueLabel,
  type AnnualSalaryIssue,
} from "@/features/salary/annual-salary-issue";

export function AnalysisDashboard({
  cards,
}: {
  readonly cards: Partial<Record<AnalysisCardId, ReactNode>>;
}) {
  const { preferences } = useAnalysisView();
  const p = usePalette();
  const shown = preferences.order.filter(
    (id) => !preferences.hidden.includes(id) && cards[id] != null,
  );
  return shown.length ? (
    <View style={{ gap: REPORT_CARD_GAP }}>
      {shown.map((id) => (
        <View key={id}>{cards[id]}</View>
      ))}
    </View>
  ) : (
    <Text style={{ color: p.textMuted, ...TYPOGRAPHY.body }}>
      Deine Karten sind ausgeblendet. Über „Ansicht anpassen“ kannst du sie wieder anzeigen.
    </Text>
  );
}
export function WorkListCard({
  actual,
  target,
  balance,
  onPress,
  caption,
  actualLabel,
  action,
  children,
  footer,
}: {
  readonly actual: string;
  readonly target: string;
  readonly balance: string;
  readonly onPress?: () => void;
  readonly caption?: string;
  readonly actualLabel?: string;
  readonly action?: { readonly label: string; readonly onPress: () => void };
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
}) {
  const p = usePalette();
  const withoutUnit = (value: string) => value.replace(/ h$/u, "");
  return (
    <WorktimeCard
      actual={withoutUnit(actual)}
      target={withoutUnit(target)}
      balance={withoutUnit(balance)}
      balanceAccent={
        /[0-9]/u.test(balance)
          ? /^[−-]/u.test(balance)
            ? p.danger
            : /^\+/u.test(balance)
              ? p.positiveBalance
              : p.success
          : p.textMuted
      }
      onPress={onPress}
      caption={caption}
      actualLabel={actualLabel}
      action={action}
      footer={footer}
    >
      {children}
    </WorktimeCard>
  );
}

export function checkCountLabel(counts: CheckCounts) {
  return (
    [
      counts.criticalCount ? counts.criticalCount + " kritisch" : "",
      counts.warningCount
        ? counts.warningCount + (counts.warningCount === 1 ? " Warnung" : " Warnungen")
        : "",
      counts.infoCount
        ? counts.infoCount + (counts.infoCount === 1 ? " Hinweis" : " Hinweise")
        : "",
    ]
      .filter(Boolean)
      .join(" · ") || (isCheckLimited(counts) ? "Prüfung eingeschränkt" : "Keine Auffälligkeiten")
  );
}
function CheckRow({
  label,
  counts,
  first,
  minimumHeight,
  planning = false,
}: {
  readonly label: string;
  readonly counts: CheckCounts;
  readonly first?: boolean;
  readonly minimumHeight?: number;
  readonly planning?: boolean;
}) {
  const p = usePalette();
  const total = counts.criticalCount + counts.warningCount + counts.infoCount;
  const severity = planning ? null : checkAlertSeverity(counts);
  const hasInfo = total > 0 || isCheckLimited(counts);
  return (
    <AnalysisValueRow
      minimumHeight={minimumHeight}
      label={label}
      first={first}
      value={
        planning && total
          ? `${total} ${total === 1 ? "Hinweis" : "Hinweise"}`
          : checkCountLabel(counts)
      }
      leading={
        severity ? (
          <AnalysisSeveritySymbol
            name={analysisSeverityIconName(severity)}
            severity={severity}
            containerSize={24}
          />
        ) : undefined
      }
      icon={
        severity ? undefined : hasInfo ? "information-circle-outline" : "checkmark-circle-outline"
      }
      iconColor={planning ? p.textMuted : hasInfo ? p.info : p.success}
    />
  );
}
export function CheckListCard({
  counts,
  categories,
  showPlanning,
  onPress,
  status,
  caption,
  loading = false,
  reserveLoadingSpace = false,
  weekendAssessment,
  workplaceCount,
}: {
  readonly workplaceCount?: number;
  readonly counts: CheckCounts;
  readonly categories?: ClassifiedCheckCounts;
  readonly showPlanning: boolean;
  readonly onPress: () => void;
  readonly status?: string;
  readonly caption?: string;
  readonly loading?: boolean;
  readonly reserveLoadingSpace?: boolean;
  readonly weekendAssessment?: PlanningWeekendAssessment;
}) {
  const { fontScale } = useLunaWindowDimensions();
  const rowHeight = reserveLoadingSpace
    ? (fontScale >= 1.3 ? 4 : 2) * (TYPOGRAPHY.body.lineHeight ?? 22) * fontScale +
      2 * (SPACING.sm + SPACING.xxs) +
      1 +
      (fontScale >= 1.3 ? SPACING.sm : 0)
    : undefined;
  const total = counts.criticalCount + counts.warningCount + counts.infoCount;
  const combinedTotal = total + (workplaceCount ?? 0);
  const label =
    (status && workplaceCount
      ? `${status}, Betriebsregeln: ${workplaceCount} ${workplaceCount === 1 ? "Hinweis" : "Hinweise"}`
      : status) ??
    (combinedTotal
      ? combinedTotal + (combinedTotal === 1 ? " Meldung" : " Meldungen")
      : isCheckLimited(counts) || weekendAssessmentOpen(weekendAssessment)
        ? "Prüfung eingeschränkt"
        : "Keine sichtbaren Auffälligkeiten");
  return (
    <AnalysisListCard
      title={CHECK_TITLE}
      label={CHECK_TITLE + ", " + label}
      onPress={onPress}
      caption={caption}
      busy={loading}
    >
      {loading ? (
        <>
          <AnalysisValueRow
            minimumHeight={rowHeight}
            first
            label={LEGAL_TARIFF_TITLE}
            value="Wird geprüft …"
          />
          {showPlanning ? (
            <AnalysisValueRow
              minimumHeight={rowHeight}
              label={PLANNING_TITLE}
              value="Wird geprüft …"
            />
          ) : null}
        </>
      ) : status ? (
        <AnalysisValueRow first label="Status" value={status} />
      ) : categories ? (
        <>
          <CheckRow
            minimumHeight={rowHeight}
            first
            label={LEGAL_TARIFF_TITLE}
            counts={categories.legal}
          />
          {categories.legal.prerequisiteCount ? (
            <AnalysisValueRow
              label="Prüfgrundlage"
              value="Angaben ergänzen"
              icon="information-circle-outline"
            />
          ) : null}
          {showPlanning ? (
            <CheckRow
              minimumHeight={rowHeight}
              label={PLANNING_TITLE}
              counts={categories.planning}
              planning
            />
          ) : null}
        </>
      ) : (
        <CheckRow first label="Meldungen" counts={counts} />
      )}
      {workplaceCount !== undefined &&
        (loading ? (
          <AnalysisValueRow
            minimumHeight={rowHeight}
            label="Betriebsregeln"
            value="Wird geprüft …"
          />
        ) : (
          <CheckRow
            minimumHeight={rowHeight}
            label="Betriebsregeln"
            counts={{ criticalCount: 0, warningCount: 0, infoCount: workplaceCount }}
            planning
          />
        ))}
    </AnalysisListCard>
  );
}
export function NetListCard({
  onPress,
  netPay,
  caption = "Unverbindliche Netto-Schätzung",
  inputWarning,
}: {
  readonly onPress: () => void;
  readonly netPay: ReactNode;
  readonly caption?: string;
  readonly inputWarning?: ReactNode;
}) {
  return (
    <AnalysisListCard
      title="Netto"
      label="Netto"
      onPress={onPress}
      caption={inputWarning ? undefined : caption}
      footer={inputWarning}
    >
      {netPay}
    </AnalysisListCard>
  );
}

export function PayListCard({
  monthly = false,
  specialDutyAmount,
  partial = false,
  provisional = false,
  duties = [],
  inputWarning,
  onPress,
  base,
  premiums,
  overtime,
  allowances,
  substitutionAmount = 0,
  gross,
  manual = false,
  status,
  caption,
  annualPayments,
  annualPaymentPresent = false,
  annualPaymentExpected = false,
  annualIssue,
  loading = false,
  reserveLoadingSpace = false,
}: {
  readonly onPress: () => void;
  readonly monthly?: boolean;
  readonly specialDutyAmount?: number;
  readonly base?: number | null;
  readonly partial?: boolean;
  readonly provisional?: boolean;
  readonly duties?: readonly SpecialDutyReview[];
  readonly inputWarning?: ReactNode;
  readonly premiums?: number;
  readonly overtime?: number;
  readonly allowances?: number;
  readonly substitutionAmount?: number;
  readonly gross?: number | null;
  readonly manual?: boolean;
  readonly status?: string;
  readonly caption: string;
  readonly annualPayments?: number;
  readonly annualPaymentPresent?: boolean;
  readonly annualPaymentExpected?: boolean;
  readonly annualIssue?: AnnualSalaryIssue | null;
  readonly loading?: boolean;
  readonly reserveLoadingSpace?: boolean;
}) {
  const { fontScale } = useLunaWindowDimensions();
  const hasAnnualRow = !!annualPayments || annualPaymentPresent || annualPaymentExpected;
  const annualRow = hasAnnualRow ? (
    <AnalysisValueRow
      reserveDisclosure={!monthly}
      label="Jahressonderzahlung"
      value={
        annualPaymentPresent || !!annualPayments
          ? formatEuro(annualPayments ?? 0)
          : loading
            ? "—"
            : annualSalaryIssueLabel(annualIssue)
      }
    />
  ) : null;
  const rows =
    1 +
    (hasAnnualRow ? 1 : 0) +
    (substitutionAmount > 0 ? 1 : 0) +
    (manual
      ? (hasAnnualRow || substitutionAmount > 0) && base != null
        ? 1
        : 0
      : (base != null ? 1 : 0) +
        (premiums != null ? 1 : 0) +
        (overtime ? 1 : 0) +
        (allowances ? 1 : 0));
  return (
    <AnalysisListCard
      title="Gehalt"
      monthly={monthly}
      label={"Gehalt, " + (status ?? (loading ? "Wird berechnet …" : formatEuro(gross ?? null)))}
      onPress={onPress}
      caption={inputWarning || duties.length ? undefined : caption}
      footer={
        inputWarning ??
        (duties.length ? <SpecialDutyReviewRow duties={duties} footer /> : undefined)
      }
      busy={loading}
      bodyMinHeight={
        !reserveLoadingSpace || status || fontScale > 1.2
          ? undefined
          : rows * CARD_METRICS.rowMinHeight
      }
    >
      {status ? (
        <AnalysisValueRow reserveDisclosure={!monthly} first label="Status" value={status} />
      ) : manual ? (
        <>
          {(hasAnnualRow || substitutionAmount > 0) && base != null ? (
            <AnalysisValueRow
              reserveDisclosure={!monthly}
              first
              label="Monatsbrutto"
              value={formatEuro(base)}
            />
          ) : null}
          {substitutionAmount > 0 && (
            <AnalysisValueRow
              reserveDisclosure={!monthly}
              label="Einspringzulage"
              value={formatEuro(substitutionAmount)}
            />
          )}
          {annualRow}
          <AnalysisValueRow
            reserveDisclosure={!monthly}
            first
            total
            emphasis={monthly}
            label={
              partial ? "Bekanntes Brutto" : provisional ? "Brutto vorläufig" : "Brutto geschätzt"
            }
            value={loading ? "Wird berechnet …" : formatEuro(gross ?? null)}
          />
        </>
      ) : (
        <>
          {base != null ? (
            <AnalysisValueRow
              reserveDisclosure={!monthly}
              first
              label={manual ? "Monatsbrutto" : "Grundgehalt"}
              value={formatEuro(base)}
            />
          ) : null}
          {!manual && premiums != null ? (
            <AnalysisValueRow
              reserveDisclosure={!monthly}
              first={base == null}
              label="Zeitzuschläge"
              value={formatEuro(premiums)}
            />
          ) : null}
          {!manual && !!overtime ? (
            <AnalysisValueRow
              reserveDisclosure={!monthly}
              label="Überstundenvergütung"
              value={formatEuro(overtime)}
            />
          ) : null}
          {!!specialDutyAmount && (
            <AnalysisValueRow
              reserveDisclosure={!monthly}
              label="Bereitschaftsvergütung"
              value={formatEuro(specialDutyAmount)}
            />
          )}
          {!manual && !!allowances ? (
            <AnalysisValueRow
              reserveDisclosure={!monthly}
              label="Weitere Zulagen"
              value={formatEuro(allowances)}
            />
          ) : null}
          {substitutionAmount > 0 && (
            <AnalysisValueRow
              reserveDisclosure={!monthly}
              label="Einspringzulage"
              value={formatEuro(substitutionAmount)}
            />
          )}
          {annualRow}
          <AnalysisValueRow
            reserveDisclosure={!monthly}
            first={base == null && premiums == null}
            total
            emphasis={monthly}
            label={
              partial ? "Bekanntes Brutto" : provisional ? "Brutto vorläufig" : "Brutto geschätzt"
            }
            value={loading ? "Wird berechnet …" : formatEuro(gross ?? null)}
          />
        </>
      )}
    </AnalysisListCard>
  );
}
