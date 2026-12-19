import { AnnualChart, AnnualHeading, annualMonthName } from "./annual-chart";
import { useState } from "react";
import { AnnualCheckFilter } from "./annual-check-filter";
import type { YearFilter, YearArea, YearSplits } from "./annual-check-split";
import { WorkplaceCheckSummary, type useWorkplaceGroups } from "@/features/workplace/check-summary";
import { Text } from "@/ui/text";
import { INTER_FONTS } from "@/theme/shadcn";
import type { ReactNode } from "react";
import { router } from "expo-router";
import { annualDetailsRoute } from "@/navigation/routes";
import Ionicons from "@/ui/icon";
import { Pressable, View } from "react-native";
import Animated, { FadeInUp } from "react-native-reanimated";

import { SHIFT_TYPE_LABELS, type ShiftType } from "@/domain/types";
import { formatMonthTitle } from "@/engine/calendar";
import { provisionalTariffCaption } from "@/features/salary/provisional-tariff-caption";
import { formatMinutes } from "@/engine/working-time";
import { buildAnnualDistributionSections } from "@/features/analysis/annual-distribution";
import { AnalysisCoverageNote } from "@/features/analysis/analysis-coverage-note";
import type { AnnualReport } from "@/features/analysis/annual-report";
import { useCheckPreferences } from "@/features/settings/check-preferences";
import { isCheckLimited, selectAnnualCheckDisplay } from "./check-visibility";
import { CHECK_NOT_ASSESSABLE, SUPPORTED_CHECKS_EMPTY } from "./check-copy";
import {
  AnalysisYearHeader,
  formatEuro,
  ReportCardTitle,
  WorktimeCard,
} from "@/features/analysis/analysis-overview-cards";
import { AnalysisViewControls } from "./analysis-view-controls";
import { ShiftAnalysisDetails } from "./shift-analysis-details";
import { AnalysisListCard, AnalysisValueRow } from "./analysis-list-card";
import { AnnualPremiumReport } from "./annual-premium-report";
import { AnnualOverview } from "./annual-overview";
import { AnnualNetPayDetails } from "./annual-net-pay-view";
import { useAnnualSalaryPayments } from "./use-annual-salary-payments";
import {
  timeAccountActual,
  timeAccountBalance,
  timeAccountCaption,
} from "./special-duty-time-presentation";
import { AnalysisDetailSummaryCard } from "./analysis-detail-layout";
import { CheckPeriod } from "./check-summary-card";
import { CheckPrerequisitesCard } from "./check-prerequisites-card";
import {
  analysisSeverityIconName,
  analysisSeverityLabel,
  AnalysisSeveritySymbol,
  type AnalysisSeverity,
} from "./analysis-severity";
import type { AnnualDetailSection } from "@/navigation/routes";
import { SHIFT_TYPE_COLORS, usePalette } from "@/theme/palette";
import { MOTION } from "@/theme/motion";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { CORNER_CURVE, RADII, SPACING } from "@/theme/tokens";
import { CardFooterLine, CardSeparator, SurfaceCard } from "@/ui/design-system";
import { CARD_METRICS } from "@/theme/card-layout";
import { ReportPeriodContent, ReportScrollView } from "@/ui/report-layout";

export type AnalysisPeriod = "MONTH" | "YEAR";

export function AnnualReportScreen({
  exportControl,
  report: sourceReport,
  pending = false,
  testMonths,
  onBackToMonth,
  onMoveYear,
  resumeKey,
  showHeader = true,
}: {
  readonly exportControl?: ReactNode;
  readonly report: AnnualReport;
  readonly pending?: boolean;
  readonly testMonths: readonly string[];
  readonly onBackToMonth: () => void;
  readonly onMoveYear: (delta: number) => void;
  readonly resumeKey?: string | null;
  readonly showHeader?: boolean;
}) {
  const palette = usePalette();
  const preferences = useCheckPreferences();
  const salaryData = useAnnualSalaryPayments(sourceReport, pending, testMonths);
  const report = selectAnnualCheckDisplay(salaryData.report, false);
  const testMonthCount = report.months.filter((item) => testMonths.includes(item.month)).length;

  return (
    <View style={{ flex: 1, backgroundColor: palette.groupedBackground }}>
      {showHeader ? (
        <AnalysisYearHeader
          activeMonthCount={report.activeMonthCount}
          onNext={() => onMoveYear(1)}
          onOpenMonth={onBackToMonth}
          onPrevious={() => onMoveYear(-1)}
          year={report.year}
        />
      ) : null}
      <ReportScrollView resumeKey={resumeKey}>
        <ReportPeriodContent>
          {testMonthCount > 0 ? <AnnualTestBadge count={testMonthCount} /> : null}
          {preferences.error ? <AnalysisCoverageNote message={preferences.error} /> : null}
          {preferences.youthEnabled === null && !preferences.error ? (
            <AnalysisCoverageNote message="Prüfung wird geladen …" />
          ) : null}

          <AnnualOverview
            report={report}
            earnedReport={sourceReport}
            pending={pending}
            salaryPending={salaryData.loading}
            salaryError={salaryData.error}
            net={salaryData.net}
          />
          <AnalysisViewControls />
          {exportControl}
        </ReportPeriodContent>
      </ReportScrollView>
    </View>
  );
}

export function AnnualReportDetails({
  initialArea,
  splits = {},
  bottomPadding,
  report: sourceReport,
  pending = false,
  section,
  testMonths,
  onSelectMonth,
}: {
  readonly splits?: YearSplits;
  readonly initialArea?: "legal" | "workplace";
  readonly bottomPadding?: number;
  readonly report: AnnualReport;
  readonly pending?: boolean;
  readonly section: AnnualDetailSection;
  readonly testMonths: readonly string[];
  readonly onSelectMonth: (month: string, area?: YearArea | "legal") => void;
}) {
  const palette = usePalette();
  const preferences = useCheckPreferences();
  const salaryData = useAnnualSalaryPayments(sourceReport, pending, testMonths, {
    salary: section === "PAY",
    net: section === "NET",
  });
  const report = selectAnnualCheckDisplay(salaryData.report, false);
  const testMonthCount = report.months.filter((item) => testMonths.includes(item.month)).length;
  if (section === "NET")
    return (
      <AnnualNetPayDetails
        bottomPadding={bottomPadding}
        year={report.year}
        data={salaryData.net}
        onSelectMonth={onSelectMonth}
        tariffCaption={provisionalTariffCaption(
          report.months.flatMap((month) => month.provisionalTariffMonths ?? []),
        )}
      />
    );
  if (section === "PAY" && (salaryData.loading || salaryData.error))
    return (
      <AnalysisCoverageNote
        message={salaryData.error ?? "Jahressonderzahlungen werden geladen …"}
      />
    );
  if (section === "PREMIUM")
    return (
      <AnnualPremiumReport
        bottomPadding={bottomPadding}
        report={report}
        pending={pending}
        onSelectMonth={onSelectMonth}
      />
    );
  if (section === "SHIFTS")
    return (
      <ReportScrollView bottomPadding={bottomPadding}>
        <AnalysisDetailSummaryCard
          title="Deine Schichten"
          period={String(report.year)}
          caption="Anzahl und Stunden pro Schichtart."
        />
        {report.shiftTypeAnalysis ? (
          <ShiftAnalysisDetails
            detail
            analysis={report.shiftTypeAnalysis}
            creditsAvailable={!pending && report.worktimeCoverageComplete}
          />
        ) : (
          <AnalysisCoverageNote message="Schichtstunden sind noch nicht verfügbar." />
        )}
        <AnalysisListCard
          title="Monate"
          caption={
            pending || !report.worktimeCoverageComplete
              ? "Erfasste Stunden ohne Abwesenheitsgutschriften."
              : undefined
          }
        >
          {report.months.map((month, index) => (
            <AnalysisValueRow
              key={month.month}
              first={index === 0}
              label={formatMonthTitle(month.month)}
              value={timeAccountActual(month) + (month.timeAccountMinutes === null ? "" : " h")}
              onPress={() => onSelectMonth(month.month)}
            />
          ))}
        </AnalysisListCard>
      </ReportScrollView>
    );

  return (
    <ReportScrollView bottomPadding={bottomPadding}>
      <ReportPeriodContent>
        {section === "CHECK" ? (
          <>
            <CheckPeriod period={String(report.year)} />
            {pending || !report.complianceCoverageComplete ? (
              <AnalysisCoverageNote
                message={
                  pending
                    ? "Die Jahresprüfung wird berechnet …"
                    : "Für die vollständige Jahresprüfung fehlen Berechnungsdaten."
                }
              />
            ) : null}
          </>
        ) : null}
        {testMonthCount > 0 ? <AnnualTestBadge count={testMonthCount} /> : null}
        {section === "CHECK" ? (
          <>
            {preferences.error ? <AnalysisCoverageNote message={preferences.error} /> : null}
            {preferences.youthEnabled === null && !preferences.error ? (
              <AnalysisCoverageNote message="Prüfung wird geladen …" />
            ) : null}
            {!pending && report.complianceCoverageComplete ? (
              <WorkplaceCheckSummary
                period={String(report.year)}
                restKeys={report.months.flatMap((month) => month.legalRestKeys ?? [])}
              >
                {(_, groups) => (
                  <AnnualCheckDetails
                    key={report.year + ":" + (initialArea ?? "all")}
                    initialArea={initialArea}
                    splits={splits}
                    report={report}
                    workplaceGroups={groups}
                    onSelectMonth={onSelectMonth}
                  />
                )}
              </WorkplaceCheckSummary>
            ) : null}
          </>
        ) : section === "PAY" ? (
          pending ? (
            <AnalysisCoverageNote message="Das Jahresgehalt wird berechnet …" />
          ) : (
            <AnnualSalaryDetails report={report} onSelectMonth={onSelectMonth} />
          )
        ) : (
          <>
            <CheckPeriod period={String(report.year)} />
            <WorktimeCard
              detail
              actualLabel={report.timeAccountMinutes !== undefined ? "Zeitkonto" : undefined}
              actual={timeAccountActual(report)}
              caption={timeAccountCaption(report)}
              balance={
                pending
                  ? "Wird berechnet"
                  : report.balanceMinutes === null
                    ? "Nicht verfügbar"
                    : timeAccountBalance({ ...report, balanceMinutes: report.balanceMinutes })
              }
              balanceAccent={
                report.balanceMinutes === null
                  ? palette.textMuted
                  : report.balanceMinutes < 0
                    ? palette.danger
                    : palette.success
              }
              target={
                pending
                  ? "Wird berechnet"
                  : report.targetMinutes === null
                    ? "Nicht verfügbar"
                    : formatMinutes(report.targetMinutes)
              }
            >
              {!pending ? (
                <AnnualChart
                  hoursLabel={report.timeAccountMinutes !== undefined ? "Zeitkonto" : "Ist"}
                  months={report.months.map((m) => ({
                    target: m.targetMinutes,
                    balance: m.balanceMinutes,
                    month: m.month,
                    value:
                      m.timeAccountMinutes === null
                        ? null
                        : (m.timeAccountMinutes ?? m.actualMinutes),
                    display: timeAccountActual(m) + (m.timeAccountMinutes === null ? "" : " h"),
                  }))}
                  onSelectMonth={onSelectMonth}
                />
              ) : null}
            </WorktimeCard>
            {!pending && !report.worktimeCoverageComplete ? (
              <AnalysisCoverageNote message="Feiertagsdaten fehlen: Soll, Saldo und Zeitgutschriften sind nicht berechenbar." />
            ) : null}

            <MonthlyBars
              report={report}
              pending={pending}
              testMonths={testMonths}
              onSelectMonth={onSelectMonth}
            />

            {report.shiftTypeAnalysis ? (
              <ShiftAnalysisDetails
                detail
                analysis={report.shiftTypeAnalysis}
                creditsAvailable={!pending && report.worktimeCoverageComplete}
              />
            ) : (
              <DistributionList distribution={report.distribution} />
            )}
          </>
        )}
      </ReportPeriodContent>
    </ReportScrollView>
  );
}

function AnnualTestBadge({ count }: { readonly count: number }) {
  const palette = usePalette();
  return (
    <View
      accessibilityLabel={`${count} Testmonate enthalten`}
      style={{
        alignSelf: "center",
        borderRadius: RADII.pill,
        backgroundColor: palette.primarySoft,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.xs,
      }}
    >
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        selectable
        style={{ color: palette.primary, ...TYPOGRAPHY.overline }}
      >
        {count} TESTMONATE ENTHALTEN
      </Text>
    </View>
  );
}

function AnnualCheckDetails({
  initialArea,
  splits = {},
  report,
  workplaceGroups,
  onSelectMonth,
}: {
  readonly report: AnnualReport;
  readonly splits?: YearSplits;
  readonly initialArea?: "legal" | "workplace";
  readonly workplaceGroups?: ReturnType<typeof useWorkplaceGroups>;
  readonly onSelectMonth: (month: string, area?: YearArea | "legal") => void;
}) {
  const palette = usePalette();
  const [area, setArea] = useState<YearFilter>(initialArea === "workplace" ? "workplace" : "all");
  const workplaceByMonth = new Map<string, number>();
  for (const [, group] of workplaceGroups ?? []) {
    const month = group[0].date.slice(0, 7);
    workplaceByMonth.set(month, (workplaceByMonth.get(month) ?? 0) + 1);
  }
  const issueMonths = report.months.filter(
    (item) =>
      item.criticalCount +
        item.warningCount +
        (item.infoCount ?? 0) +
        (item.prerequisiteCount ?? 0) +
        (item.scopeCount ?? 0) >
        0 || workplaceByMonth.has(item.month),
  );
  const total = issueMonths.reduce(
    (n, m) => n + m.criticalCount + m.warningCount + (m.infoCount ?? 0),
    0,
  );
  const workplaceTotal = Array.from(workplaceByMonth.values()).reduce((a, b) => a + b, 0);
  const splitFor = (m: AnnualReport["months"][number]) => {
    const s = splits[m.month];
    return s && s.statutory + s.tariff === m.criticalCount + m.warningCount + (m.infoCount ?? 0)
      ? s
      : null;
  };
  const classified = issueMonths.every(
    (m) => !(m.criticalCount + m.warningCount + (m.infoCount ?? 0)) || splitFor(m),
  );
  const tariffTotal = issueMonths.reduce((n, m) => n + (splitFor(m)?.tariff ?? 0), 0);
  const visible = issueMonths
    .filter((m) => {
      if (area === "all") return true;
      if (area === "workplace") return workplaceByMonth.has(m.month);
      const split = splitFor(m);
      return split ? split[area] > 0 : m.criticalCount + m.warningCount + (m.infoCount ?? 0) > 0;
    })
    .reverse();
  if (issueMonths.length === 0)
    return (
      <View style={{ gap: SPACING.md }}>
        {isCheckLimited(report) ? (
          <CheckPrerequisitesCard
            aggregateTariffCount={report.tariffPrerequisiteCount}
            aggregatePrerequisiteCount={report.prerequisiteCount}
            aggregateScopeCount={report.scopeCount}
          />
        ) : null}
        <AnalysisCoverageNote
          message={isCheckLimited(report) ? CHECK_NOT_ASSESSABLE : SUPPORTED_CHECKS_EMPTY}
        />
      </View>
    );
  return (
    <View style={{ gap: SPACING.md }}>
      {isCheckLimited(report) ? (
        <CheckPrerequisitesCard
          aggregateTariffCount={report.tariffPrerequisiteCount}
          aggregatePrerequisiteCount={report.prerequisiteCount}
          aggregateScopeCount={report.scopeCount}
        />
      ) : null}
      <SurfaceCard style={{ padding: SPACING.lg, gap: SPACING.lg }}>
        <AnnualHeading
          icon="shield-checkmark-outline"
          title={
            issueMonths.length + (issueMonths.length === 1 ? " Monatsprüfung" : " Monatsprüfungen")
          }
        />
        <View style={{ flexDirection: "row", gap: SPACING.md }}>
          {[
            ...(classified
              ? [
                  [total - tariffTotal, "Gesetz"],
                  [tariffTotal, "Tarif"],
                ]
              : [[total, "Gesetz & Tarif"]]),
            [workplaceTotal, "Betrieb"],
          ].map(([value, label]) => (
            <View
              key={label}
              style={{
                flex: 1,
                gap: SPACING.xs,
                borderLeftWidth: label === "Betrieb" || label === "Tarif" ? 1 : 0,
                borderLeftColor: palette.cardSeparator,
                paddingLeft: label === "Betrieb" || label === "Tarif" ? SPACING.md : 0,
              }}
            >
              <Text style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}>{label}</Text>
              <Text style={{ color: palette.text, ...TYPOGRAPHY.screenTitle }}>{value}</Text>
            </View>
          ))}
        </View>
      </SurfaceCard>
      <AnnualCheckFilter area={area} onChange={setArea} />
      {visible.length === 0 ? (
        <AnalysisCoverageNote message="Keine Einträge für diese Auswahl." />
      ) : null}
      {visible.length > 0 ? (
        <>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{ color: palette.text, ...TYPOGRAPHY.sectionTitle }}
          >
            Monatsprüfungen
          </Text>
          <SurfaceCard style={{ paddingHorizontal: SPACING.lg }}>
            {visible.map((item, index) => {
              const count = item.criticalCount + item.warningCount + (item.infoCount ?? 0);
              const workplaceCount = workplaceByMonth.get(item.month) ?? 0;
              const split = splitFor(item);
              const filtered =
                area === "statutory"
                  ? split?.statutorySeverity
                  : area === "tariff"
                    ? split?.tariffSeverity
                    : null;
              const severityCounts =
                area === "workplace" ? { criticalCount: 0, warningCount: 0 } : (filtered ?? item);
              const countLabel =
                [
                  area !== "workplace" && count && !split
                    ? count + (count === 1 ? " Meldung" : " Meldungen")
                    : null,
                  (area === "all" || area === "statutory") && split?.statutory
                    ? split.statutory + " Gesetz"
                    : null,
                  (area === "all" || area === "tariff") && split?.tariff
                    ? split.tariff + " Tarif"
                    : null,
                  (area === "all" || area === "workplace") && workplaceCount
                    ? workplaceCount +
                      (workplaceCount === 1 ? " Betriebshinweis" : " Betriebshinweise")
                    : null,
                  area === "statutory" && split?.youth
                    ? "davon " + split.youth + " zur Jugendprüfung"
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Prüfung eingeschränkt";
              const monthLabel = formatMonthTitle(item.month);
              const severityKind: AnalysisSeverity =
                severityCounts.criticalCount > 0
                  ? "critical"
                  : severityCounts.warningCount > 0
                    ? "warning"
                    : count > 0 || workplaceCount > 0
                      ? "info"
                      : "neutral";
              const symbolSeverity: AnalysisSeverity =
                severityKind === "neutral" ? "info" : severityKind;
              const severity =
                analysisSeverityLabel(severityKind) ??
                (isCheckLimited(item) ? "Prüfgrundlage unvollständig" : "Hinweis enthalten");
              return (
                <View key={item.month}>
                  {index > 0 ? <CardSeparator inset={0} /> : null}
                  <Pressable
                    accessibilityLabel={`${monthLabel}, ${countLabel}, ${severity}`}
                    accessibilityHint="Öffnet die Prüfung für diesen Monat"
                    accessibilityRole="button"
                    onPress={() =>
                      area === "all"
                        ? onSelectMonth(item.month)
                        : onSelectMonth(item.month, !split && area !== "workplace" ? "legal" : area)
                    }
                    style={({ pressed }) => ({
                      minHeight: 64,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACING.md,
                      opacity: pressed ? 0.72 : 1,
                      paddingVertical: SPACING.md,
                    })}
                  >
                    <AnalysisSeveritySymbol
                      name={analysisSeverityIconName(symbolSeverity)}
                      severity={symbolSeverity}
                      containerSize={24}
                      iconSize={15}
                      testID={`analysis-month-severity-${item.month}`}
                    />
                    <View style={{ minWidth: 0, flex: 1, gap: SPACING.xxs }}>
                      <Text
                        maxFontSizeMultiplier={TEXT_MAX_SCALE}
                        style={{ color: palette.text, ...TYPOGRAPHY.bodyStrong }}
                      >
                        {monthLabel.replace(` ${report.year}`, "")}
                      </Text>
                      <Text
                        maxFontSizeMultiplier={TEXT_MAX_SCALE}
                        style={{ flexShrink: 1, color: palette.textMuted, ...TYPOGRAPHY.caption }}
                      >
                        {countLabel.replace(/Betriebshinweise?/u, "Betrieb")}
                      </Text>
                    </View>
                    <Ionicons
                      color={palette.textMuted}
                      name="chevron-forward"
                      size={18}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    />
                  </Pressable>
                </View>
              );
            })}
          </SurfaceCard>
        </>
      ) : null}
    </View>
  );
}

function AnnualSalaryDetails({
  report,
  onSelectMonth,
}: {
  readonly report: AnnualReport;
  readonly onSelectMonth: (month: string) => void;
}) {
  const palette = usePalette();
  const available = report.availablePayMonthCount > 0;
  const provisional = provisionalTariffCaption(
    report.months.flatMap((month) => month.provisionalTariffMonths ?? []),
  );
  const rows = [
    {
      label: report.paymentBasis === "PAYOUT" ? "Zeitzuschläge ausgezahlt" : "Zeitzuschläge",
      value: formatEuro(report.premiumAmount),
    },
    ...(report.specialDutyAmount
      ? [{ label: "Bereitschaftsvergütung", value: formatEuro(report.specialDutyAmount) }]
      : []),
    { label: "Überstunden", value: formatEuro(report.overtimeAmount) },
    { label: "Zulagen", value: formatEuro(report.allowanceAmount) },
  ];
  return (
    <>
      <SurfaceCard>
        <View style={{ paddingHorizontal: SPACING.lg, paddingTop: SPACING.lg }}>
          <AnnualHeading
            icon="wallet-outline"
            title={
              report.paymentBasis === "PAYOUT"
                ? `Brutto nach Auszahlungsmonat ${report.year}`
                : `Gehaltsprognose ${report.year}`
            }
          />
        </View>
        <View style={{ padding: SPACING.lg, gap: SPACING.sm }}>
          <Text
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{
              color: palette.text,
              ...TYPOGRAPHY.screenTitle,
              fontVariant: ["tabular-nums"],
            }}
          >
            {available ? formatEuro(report.estimatedGrossAmount) : "Nicht verfügbar"}
          </Text>
          <Text
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}
          >
            {available
              ? `${report.availablePayMonthCount < 12 ? "Brutto-Teilsumme" : "Brutto-Schätzung"} · ${report.availablePayMonthCount} von 12 Monaten`
              : "Keine unterstützte Monatsschätzung verfügbar"}
          </Text>
        </View>
        <View style={{ paddingHorizontal: SPACING.lg }}>
          {available ? (
            <AnnualChart
              onSelectMonth={onSelectMonth}
              months={report.months.map((m) => ({
                month: m.month,
                value: m.estimatedGrossAmount,
                display:
                  m.estimatedGrossAmount === null
                    ? "Nicht verfügbar"
                    : formatEuro(m.estimatedGrossAmount),
              }))}
            />
          ) : null}
        </View>
        <CardFooterLine
          caption={
            available
              ? (provisional ??
                (report.availablePayMonthCount < 12
                  ? "Nur verfügbare Monate enthalten · keine Hochrechnung."
                  : "Unverbindliche Brutto-Schätzung."))
              : "Ohne eingerichtete Gehaltsgrundlage werden keine Beträge ausgewiesen."
          }
        />
      </SurfaceCard>
      {available && (report.salarySource !== "MANUAL" || report.ownSalaryIncluded) ? (
        <AnalysisListCard
          title="Weitere Gehaltsbestandteile"
          caption="Im Brutto enthalten. Die vollständige Zusammensetzung findest du im jeweiligen Monat."
        >
          {rows.map((row, index) => (
            <AnalysisValueRow
              key={row.label}
              first={index === 0}
              label={row.label}
              value={row.value}
              reserveDisclosure
              onPress={
                index === 0 && report.paymentBasis !== "PAYOUT"
                  ? () => router.push(annualDetailsRoute(report.year, "PREMIUM"))
                  : undefined
              }
            />
          ))}
        </AnalysisListCard>
      ) : null}
      <AnalysisListCard
        title={report.paymentBasis === "PAYOUT" ? "Nach Auszahlungsmonat" : "Nach Monaten"}
        caption="Öffne einen Monat für seine Gehaltszusammensetzung."
      >
        {report.months
          .slice()
          .reverse()
          .map((item, index) => (
            <View key={item.month}>
              {index > 0 ? <CardSeparator inset={0} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${formatMonthTitle(item.month)}, ${item.estimatedGrossAmount === null ? "Nicht verfügbar" : formatEuro(item.estimatedGrossAmount)}`}
                accessibilityHint="Öffnet Gehalt und Zeitzuschläge für diesen Monat"
                onPress={() => onSelectMonth(item.month)}
                style={({ pressed }) => ({
                  minHeight: CARD_METRICS.rowMinHeight,
                  paddingVertical: CARD_METRICS.rowPaddingVertical,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACING.md,
                  opacity: pressed ? 0.72 : 1,
                })}
              >
                <View style={{ flex: 1, minWidth: 0, gap: SPACING.xxs }}>
                  <Text style={{ color: palette.text, ...TYPOGRAPHY.bodyStrong }}>
                    {annualMonthName(item.month)}
                  </Text>
                  {item.estimatedGrossAmount !== null &&
                  provisionalTariffCaption(item.provisionalTariffMonths) ? (
                    <Text style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}>
                      {provisionalTariffCaption(item.provisionalTariffMonths)}
                    </Text>
                  ) : null}
                </View>
                <Text
                  style={{
                    flexShrink: 1,
                    textAlign: "right",
                    fontVariant: ["tabular-nums"],
                    color: item.estimatedGrossAmount === null ? palette.textMuted : palette.text,
                    ...TYPOGRAPHY.body,
                  }}
                >
                  {item.estimatedGrossAmount === null
                    ? "Nicht verfügbar"
                    : formatEuro(item.estimatedGrossAmount)}
                </Text>
                <Ionicons name="chevron-forward" color={palette.textMuted} size={20} />
              </Pressable>
            </View>
          ))}
      </AnalysisListCard>
    </>
  );
}

// Reserve room beyond the shared 100% mark for overtime, up to 125%.
const MONTHLY_TARGET_WIDTH = 80;

function MonthlyBars({
  report,
  pending,
  testMonths,
  onSelectMonth,
}: {
  readonly report: AnnualReport;
  readonly pending: boolean;
  readonly testMonths: readonly string[];
  readonly onSelectMonth: (month: string) => void;
}) {
  const palette = usePalette();
  return (
    <View style={{ gap: SPACING.sm }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: SPACING.xs,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{ ...TYPOGRAPHY.sectionTitle, color: palette.text }}
        >
          Jahresverlauf
        </Text>
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{
            color: palette.textMuted,
            ...TYPOGRAPHY.caption,
          }}
        >
          100 % Soll
        </Text>
      </View>
      <SurfaceCard style={{ paddingHorizontal: SPACING.lg }}>
        {report.months
          .slice()
          .reverse()
          .map((item, index) => {
            const month = formatMonthTitle(item.month);
            const isTestMonth = testMonths.includes(item.month);
            const target = pending
              ? "Wird berechnet"
              : item.targetMinutes === null
                ? "Nicht verfügbar"
                : `${formatMinutes(item.targetMinutes)} h`;
            const actual = pending
              ? `${formatMinutes(item.actualMinutes)} h erfasst`
              : item.timeAccountMinutes === null
                ? timeAccountActual(item)
                : `${timeAccountActual(item)} h`;
            const balance = pending
              ? "Wird berechnet"
              : item.timeAccountMinutes === null
                ? "Noch offen"
                : item.balanceMinutes === null
                  ? "Nicht verfügbar"
                  : `${timeAccountBalance({ ...item, balanceMinutes: item.balanceMinutes })} h`;
            const progress =
              !pending &&
              item.targetMinutes !== null &&
              item.targetMinutes > 0 &&
              item.timeAccountMinutes !== null
                ? (item.timeAccountMinutes ?? item.actualMinutes) / item.targetMinutes
                : null;
            const values = `Soll ${target} · Ist ${actual} · Saldo ${balance}`;

            return (
              <View key={item.month}>
                {index > 0 ? <CardSeparator inset={0} /> : null}
                <Pressable
                  accessibilityLabel={`${month}, ${values}${isTestMonth ? ", Testdaten" : ""}`}
                  accessibilityRole="button"
                  onPress={() => onSelectMonth(item.month)}
                  style={({ pressed }) => ({
                    minHeight: CARD_METRICS.rowMinHeight,
                    gap: SPACING.sm,
                    paddingVertical: CARD_METRICS.rowPaddingVertical,
                    opacity: pressed ? 0.72 : 1,
                  })}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.md }}>
                    <View style={{ flex: 1, minWidth: 0, gap: SPACING.xs }}>
                      <Text
                        maxFontSizeMultiplier={TEXT_MAX_SCALE}
                        style={{ color: palette.text, ...TYPOGRAPHY.bodyStrong }}
                      >
                        {annualMonthName(item.month)}
                      </Text>
                      <Text
                        maxFontSizeMultiplier={TEXT_MAX_SCALE}
                        style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}
                      >
                        {`Soll ${target} · Ist ${actual}`}
                      </Text>
                      {isTestMonth ? (
                        <Text
                          maxFontSizeMultiplier={TEXT_MAX_SCALE}
                          style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}
                        >
                          Testdaten
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      style={{
                        ...TYPOGRAPHY.bodyStrong,
                        fontVariant: ["tabular-nums"],
                        flexShrink: 1,
                        textAlign: "right",
                        color:
                          pending ||
                          item.balanceMinutes === null ||
                          item.timeAccountMinutes === null
                            ? palette.textMuted
                            : item.balanceMinutes < 0
                              ? palette.danger
                              : item.balanceMinutes > 0
                                ? palette.positiveBalance
                                : palette.text,
                      }}
                    >
                      {balance}
                    </Text>
                    <Ionicons color={palette.textMuted} name="chevron-forward" size={20} />
                  </View>
                  {progress !== null ? <MonthlyHoursBar progress={progress} /> : null}
                </Pressable>
              </View>
            );
          })}
      </SurfaceCard>
    </View>
  );
}

function MonthlyHoursBar({ progress }: { readonly progress: number }) {
  const palette = usePalette();
  const actualWidth = Math.max(0, Math.min(progress * MONTHLY_TARGET_WIDTH, MONTHLY_TARGET_WIDTH));
  const overtimeWidth = Math.min(
    progress * MONTHLY_TARGET_WIDTH - MONTHLY_TARGET_WIDTH,
    100 - MONTHLY_TARGET_WIDTH,
  );
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: 10, justifyContent: "center" }}
    >
      <View
        style={{
          height: 6,
          flexDirection: "row",
          backgroundColor: palette.surfaceMuted,
          borderRadius: RADII.pill,
          overflow: "hidden",
        }}
      >
        <View
          testID="monthly-hours-fill"
          style={{
            width: `${actualWidth}%`,
            backgroundColor: progress < 1 ? palette.danger : palette.primary,
          }}
        />
        {overtimeWidth > 0 ? (
          <View
            testID="monthly-hours-overtime"
            style={{
              width: `${overtimeWidth}%`,
              minWidth: 2,
              backgroundColor: palette.positiveBalance,
            }}
          />
        ) : null}
      </View>
      <View
        testID="monthly-hours-target"
        style={{
          position: "absolute",
          left: `${MONTHLY_TARGET_WIDTH}%`,
          top: 0,
          bottom: 0,
          width: 1,
          backgroundColor: palette.textMuted,
        }}
      />
    </View>
  );
}

function DistributionList({
  distribution,
}: {
  readonly distribution: ReadonlyMap<ShiftType, number>;
}) {
  const palette = usePalette();
  const sections = buildAnnualDistributionSections(distribution);
  const hasEntries = sections.services.length > 0 || sections.absences.length > 0;
  return (
    <SurfaceCard>
      <ReportCardTitle title="Dienstverteilung" />
      <View style={{ gap: 14, padding: SPACING.lg }}>
        {!hasEntries ? (
          <Text
            selectable
            style={{
              color: palette.textMuted,
              fontFamily: INTER_FONTS.regular,
              fontSize: TYPOGRAPHY.label.fontSize,
            }}
          >
            Keine Einträge in diesem Jahr.
          </Text>
        ) : null}

        {sections.services.length > 0 ? (
          <View style={{ gap: 10 }}>
            <Text
              maxFontSizeMultiplier={TEXT_MAX_SCALE}
              selectable
              style={{ color: palette.textMuted, ...TYPOGRAPHY.overline }}
            >
              DIENSTE & FORTBILDUNG
            </Text>
            {sections.services.map(({ type, count, percentage }, index) => (
              <Animated.View
                key={type}
                entering={FadeInUp.delay(index * 28)
                  .duration(MOTION.duration.normal)
                  .reduceMotion(MOTION.reduceMotion)}
                style={{ minHeight: 24, flexDirection: "row", alignItems: "center", gap: 9 }}
              >
                <View
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: RADII.pill,
                    backgroundColor: SHIFT_TYPE_COLORS[type],
                  }}
                />
                <Text
                  selectable
                  style={{
                    flex: 1,
                    color: palette.textSecondary,
                    fontFamily: INTER_FONTS.regular,
                    fontSize: TYPOGRAPHY.label.fontSize,
                  }}
                >
                  {SHIFT_TYPE_LABELS[type]}
                </Text>
                <Text
                  maxFontSizeMultiplier={TEXT_MAX_SCALE}
                  selectable
                  style={{
                    color: palette.text,
                    ...TYPOGRAPHY.label,
                    fontWeight: "700",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {count}
                </Text>
                <Text
                  selectable
                  style={{
                    width: 38,
                    color: palette.textMuted,
                    fontFamily: INTER_FONTS.regular,
                    fontSize: TYPOGRAPHY.caption.fontSize,
                    textAlign: "right",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {percentage}%
                </Text>
              </Animated.View>
            ))}
          </View>
        ) : null}

        {sections.services.length > 0 && sections.absences.length > 0 ? (
          <View style={{ height: 1, backgroundColor: palette.border }} />
        ) : null}

        {sections.absences.length > 0 ? (
          <View style={{ gap: 10 }}>
            <Text
              maxFontSizeMultiplier={TEXT_MAX_SCALE}
              selectable
              style={{ color: palette.textMuted, ...TYPOGRAPHY.overline }}
            >
              ABWESENHEITEN
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {sections.absences.map(({ type, count }) => (
                <View
                  key={type}
                  style={{
                    minWidth: 104,
                    minHeight: 52,
                    flexGrow: 1,
                    flexBasis: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    borderRadius: RADII.control,
                    borderCurve: CORNER_CURVE,
                    backgroundColor: palette.surfaceRaised,
                    paddingHorizontal: SPACING.md,
                    paddingVertical: 10,
                  }}
                >
                  <View
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: RADII.pill,
                      backgroundColor: SHIFT_TYPE_COLORS[type],
                    }}
                  />
                  <View style={{ minWidth: 0, flex: 1, gap: 1 }}>
                    <Text
                      maxFontSizeMultiplier={TEXT_MAX_SCALE}
                      selectable
                      style={{
                        color: palette.textSecondary,
                        fontFamily: INTER_FONTS.regular,
                        fontSize: TYPOGRAPHY.caption.fontSize,
                      }}
                    >
                      {SHIFT_TYPE_LABELS[type]}
                    </Text>
                    <Text
                      maxFontSizeMultiplier={TEXT_MAX_SCALE}
                      selectable
                      style={{
                        color: palette.text,
                        ...TYPOGRAPHY.label,
                        fontWeight: "700",
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {count} {count === 1 ? "Tag" : "Tage"}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>
      <CardFooterLine />
    </SurfaceCard>
  );
}
