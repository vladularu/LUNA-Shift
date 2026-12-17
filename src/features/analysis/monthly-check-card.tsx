import { useMemo } from "react";
import { View } from "react-native";
import type { MonthlyComplianceResult } from "@/domain/types";
import type { MonthlyCheckArea } from "@/navigation/routes";
import { usePalette } from "@/theme/palette";
import { RADII, SPACING } from "@/theme/tokens";
import { CardFooterLine, CardSeparator, RowButton, SurfaceCard } from "@/ui/design-system";
import Icon from "@/ui/icon";
import { WarningSymbol } from "@/ui/warning-symbol";
import {
  analysisSeverityIconName,
  AnalysisSeveritySymbol,
  checkAlertSeverity,
} from "./analysis-severity";
import { AnalysisCardHeader, AnalysisValueRow } from "./analysis-list-card";
import { CHECK_NOT_ASSESSABLE, CHECK_TITLE, LEGAL_TARIFF_TITLE } from "./check-copy";
import { checkDisplayProjection } from "./check-display-groups";
import { checkCategory, PLANNING_TITLE } from "./check-presentation";
import { isCheckLimited } from "./check-visibility";
import { checkCountLabel } from "./dashboard-cards";
import {
  planningWeekendWindowsForIssue,
  weekendAssessmentOpen,
} from "./weekend-assessment-summary";

function hintCount(count: number) {
  return `${count} ${count === 1 ? "Hinweis" : "Hinweise"}`;
}

function openChecksLabel(total: number, alert: ReturnType<typeof checkAlertSeverity>) {
  if (total > 1) return alert ? `Alle ${total} Meldungen` : `Alle ${hintCount(total)}`;
  if (alert === "critical") return "1 kritische Meldung ansehen";
  if (alert === "warning") return "1 Warnung ansehen";
  return "1 Hinweis ansehen";
}

export function MonthlyCheckCard({
  compliance,
  workplaceCount = 0,
  status,
  caption,
  onOpen,
}: {
  readonly compliance: MonthlyComplianceResult | null;
  readonly workplaceCount?: number;
  readonly status?: string;
  readonly caption?: string;
  readonly onOpen: (area?: MonthlyCheckArea) => void;
}) {
  const p = usePalette();
  const findings = useMemo(() => {
    if (!compliance) return null;
    const projection = checkDisplayProjection(compliance);
    const legal = projection.issues.filter((issue) => issue.kind !== "PLANNING");
    const planning = projection.issues.filter((issue) => issue.kind === "PLANNING");
    const counts = {
      criticalCount: legal.filter(({ severity }) => severity === "critical").length,
      warningCount: legal.filter(({ severity }) => severity === "warning").length,
      infoCount: legal.filter(({ severity }) => severity === "info").length,
    };
    return {
      legalCount: legal.length,
      legalValue: checkCountLabel(counts),
      legalAlert: checkAlertSeverity(counts),
      legalTypes: new Set(legal.map(checkCategory)),
      planningCount: planning.reduce(
        (count, issue) => count + Math.max(1, planningWeekendWindowsForIssue(issue).length),
        0,
      ),
      limited:
        isCheckLimited(compliance) ||
        projection.unavailable ||
        weekendAssessmentOpen(compliance.weekendAssessment),
    };
  }, [compliance]);
  const loading = status === "Wird geprüft …";
  const rows = [
    {
      area: "legal",
      title: LEGAL_TARIFF_TITLE,
      count: status ? 0 : (findings?.legalCount ?? 0),
      value: findings?.legalValue,
      colors: [
        ...(findings?.legalTypes.has("legal") ? [p.legalCheckBorder] : []),
        ...(findings?.legalTypes.has("tariff") ? [p.tariffCheckBorder] : []),
      ],
    },
    {
      area: "planning",
      title: PLANNING_TITLE,
      count: status ? 0 : (findings?.planningCount ?? 0),
      colors: [p.textMuted],
    },
    {
      area: "workplace",
      title: "Betriebsregeln",
      count: loading ? 0 : workplaceCount,
      colors: [p.textMuted],
    },
  ] satisfies readonly {
    readonly area: MonthlyCheckArea;
    readonly title: string;
    readonly count: number;
    readonly value?: string;
    readonly colors: readonly string[];
  }[];
  const activeRows = rows.filter(({ count }) => count > 0);
  const total = activeRows.reduce((sum, row) => sum + row.count, 0);
  const summary = status ?? (findings?.limited ? CHECK_NOT_ASSESSABLE : undefined);
  const statusLabel = summary ?? "Keine Auffälligkeiten";
  const legalAlert = status ? null : (findings?.legalAlert ?? null);
  const allLabel = openChecksLabel(total, legalAlert);

  const limited = summary === CHECK_NOT_ASSESSABLE;
  const statusRow =
    summary || total === 0 ? (
      <RowButton
        title={statusLabel}
        titleColor={limited ? p.warningText : undefined}
        accessibilityLabel={`${CHECK_TITLE}, ${statusLabel}`}
        accessibilityState={{ busy: loading }}
        leading={
          limited ? (
            <WarningSymbol />
          ) : (
            <Icon
              name={summary ? "information-circle-outline" : "checkmark-circle-outline"}
              size={18}
              color={p.textMuted}
              accessibilityElementsHidden
            />
          )
        }
        onPress={() => onOpen()}
      />
    ) : null;
  return (
    <SurfaceCard>
      <AnalysisCardHeader title={CHECK_TITLE} />
      {limited ? statusRow : null}
      {activeRows.length ? (
        <View style={{ paddingHorizontal: SPACING.lg }}>
          {activeRows.map(({ area, title, count, colors, value }) => (
            <View key={area}>
              <CardSeparator inset={0} visible />
              <AnalysisValueRow
                label={title}
                value={value ?? hintCount(count)}
                onPress={() => onOpen(area)}
                leading={
                  area === "legal" && legalAlert ? (
                    <AnalysisSeveritySymbol
                      severity={legalAlert}
                      name={analysisSeverityIconName(legalAlert)}
                      testID={`monthly-check-${legalAlert}`}
                      containerSize={24}
                    />
                  ) : (
                    <View
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      style={{ flexDirection: "row", gap: SPACING.xxs }}
                    >
                      {colors.map((color) => (
                        <View
                          key={color}
                          style={{
                            width: SPACING.xs,
                            height: SPACING.xs,
                            borderRadius: RADII.pill,
                            backgroundColor: color,
                          }}
                        />
                      ))}
                    </View>
                  )
                }
              />
            </View>
          ))}
        </View>
      ) : null}
      {!limited ? statusRow : null}
      {total > 0 ? (
        <View style={{ paddingHorizontal: SPACING.lg }}>
          <AnalysisValueRow
            total
            emphasis
            label="Gesamt"
            value={legalAlert ? (total === 1 ? allLabel : `${total} Meldungen`) : hintCount(total)}
            accessibleName={`${CHECK_TITLE}, ${allLabel}`}
            onPress={() => onOpen()}
          />
        </View>
      ) : null}
      {caption ? <CardFooterLine caption={caption} /> : null}
    </SurfaceCard>
  );
}
