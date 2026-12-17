import { View } from "react-native";
import { SurfaceCard } from "@/ui/design-system";
import { Text } from "@/ui/text";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import type { ComplianceIssue, MonthlyComplianceResult } from "@/domain/types";
import { checkCategory } from "./check-presentation";
import { selectVisibleCompliance, countChecks } from "./check-visibility";
export type YearArea = "statutory" | "tariff" | "workplace";
export type YearFilter = YearArea | "all";
export type YearSplit = ReturnType<typeof splitFindings>;
export type YearSplits = Readonly<Record<string, YearSplit | null>>;
export const youthIssue = (i: ComplianceIssue) =>
  i.rule.startsWith("JARBSCHG_") || i.id.startsWith("YOUTH:");
export function splitFindings(result: MonthlyComplianceResult) {
  const issues = selectVisibleCompliance(result, false).issues;
  const statutory = issues.filter((i) => checkCategory(i) === "legal");
  const tariff = issues.filter((i) => checkCategory(i) === "tariff");
  return {
    statutory: statutory.length,
    tariff: tariff.length,
    youth: statutory.filter(youthIssue).length,
    statutorySeverity: countChecks(statutory),
    tariffSeverity: countChecks(tariff),
  };
}
export function monthCategory(result: MonthlyComplianceResult, area: string | undefined) {
  if (area !== "tariff" && area !== "statutory") return result;
  const visible = selectVisibleCompliance(result, false);
  const issues = visible.issues.filter(
    (i) => checkCategory(i) === (area === "tariff" ? "tariff" : "legal"),
  );
  // A stale link must never turn missing data into a false all-clear.
  return issues.length ? selectVisibleCompliance({ ...visible, issues }, false) : result;
}

export function MonthCheckSummary({ result }: { readonly result: MonthlyComplianceResult }) {
  const palette = usePalette();
  const split = splitFindings(result);
  if (!split.statutory && !split.tariff) return null;
  return (
    <SurfaceCard style={{ padding: SPACING.lg, gap: SPACING.md }}>
      {(["statutory", "tariff"] as const)
        .filter((k) => split[k] > 0)
        .map((k) => (
          <View key={k} style={{ gap: SPACING.xs }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ color: palette.text, ...TYPOGRAPHY.bodyStrong }}>
                {k === "statutory" ? "Gesetz" : "Tarif"}
              </Text>
              <Text style={{ color: palette.text, ...TYPOGRAPHY.body }}>
                {split[k]} {split[k] === 1 ? "Hinweis" : "Hinweise"}
              </Text>
            </View>
            {k === "statutory" && split.youth > 0 ? (
              <Text style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}>
                Davon {split.youth} zur Jugendprüfung
              </Text>
            ) : null}
          </View>
        ))}
    </SurfaceCard>
  );
}
