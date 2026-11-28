import type { TrainingComplianceResult } from "@/features/analysis/training-compliance";
import type { AnnualMonthReport } from "@/features/analysis/annual-report";
import type { ShiftEntry } from "@/domain/types";
import type { WorkplaceData } from "@/domain/workplace-rules";
import { workplaceFindings } from "@/engine/workplace-check";
import { groupWorkplaceFindings } from "@/features/workplace/finding-groups";
import { restFindingKeys } from "@/engine/workplace-resolution";
import { checkDisplayProjection } from "@/features/analysis/check-display-groups";
import {
  checkSections,
  weekendAssessmentOpen,
} from "@/features/dienstplan-check/check-occurrences";
import { checkCategoryLabel } from "@/features/analysis/check-presentation";
import { complianceIssueSummary } from "@/features/analysis/compliance-issue-summary";

export interface ReportFinding {
  area: "legal" | "planning" | "workplace";
  category: string;
  from: string;
  until: string;
  title: string;
  description: string;
}
export interface ReportCheckMonth {
  month: string;
  status: string;
  findings: ReportFinding[];
  counts: { legal: number; planning: number; workplace: number };
}

export function reportCheckMonth(
  month: string,
  visible: TrainingComplianceResult | null,
  shifts: readonly ShiftEntry[],
  zone: string,
  workplace?: WorkplaceData,
  annual?: AnnualMonthReport,
  showPlanning = true,
): ReportCheckMonth {
  const findings: ReportFinding[] = [];
  let status = "Prüfung eingeschränkt. Berechnungsdaten fehlen.";
  if (visible) {
    const display = checkDisplayProjection(visible);
    status =
      display.prerequisites.length || visible.prerequisiteCount
        ? "Prüfung eingeschränkt. Prüfgrundlagen unvollständig."
        : visible.scopeCount
          ? "Prüfumfang bei Bereitschaften eingeschränkt."
          : weekendAssessmentOpen(visible.weekendAssessment) || visible.trainingComplete === false
            ? "Prüfung eingeschränkt."
            : "";
    for (const section of checkSections(display.issues, shifts, zone)) {
      for (const { issue, period, weekend, title } of section.rows) {
        findings.push({
          area: section.area,
          category: checkCategoryLabel(issue),
          from: period.from,
          until: period.until,
          title,
          description: weekend
            ? `${weekend.freeCount} von 4 Wochenenden vollständig frei.`
            : complianceIssueSummary(issue),
        });
      }
    }
  }
  if (workplace?.history.length) {
    const groups = groupWorkplaceFindings(
      workplaceFindings(workplace, shifts, month, zone),
      restFindingKeys(visible?.issues ?? []),
    );
    for (const [, group] of groups) {
      const first = group[0];
      findings.push({
        area: "workplace",
        category: "Betriebsregeln",
        from: first.periodStart,
        until: first.date,
        title: first.title,
        description: group
          .map((f) =>
            [f.detail, f.assessment, f.confirmed ? "Ausnahme bestätigt." : ""]
              .filter(Boolean)
              .join(" "),
          )
          .join(" · "),
      });
    }
  }
  const counts = { legal: 0, planning: 0, workplace: 0 };
  for (const item of findings) counts[item.area]++;
  if (annual?.checkCounts) {
    const { legal, planning } = annual.checkCounts;
    counts.legal = legal.criticalCount + legal.warningCount + legal.infoCount;
    counts.planning = showPlanning
      ? planning.criticalCount + planning.warningCount + planning.infoCount
      : 0;
    status =
      annual.complianceComplete === false
        ? "Prüfung eingeschränkt. Berechnungsdaten fehlen."
        : annual.prerequisiteCount
          ? "Prüfung eingeschränkt. Prüfgrundlagen unvollständig."
          : annual.scopeCount
            ? "Prüfumfang bei Bereitschaften eingeschränkt."
            : "";
  }
  return { month, status, findings, counts };
}
