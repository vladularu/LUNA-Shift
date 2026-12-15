import { youthComparison } from "@/features/analysis/youth-check-presentation";
import { validComplianceIssueFacts } from "@/domain/compliance-issue-facts";
import type { ComplianceIssue, ShiftEntry } from "@/domain/types";
import {
  PLANNING_WEEKEND_POLICY,
  type PlanningWeekendAssessment,
  type PlanningWeekendWindow,
} from "@/domain/planning-weekend-policy";
import type { CheckIssueInput } from "@/navigation/check-issue-session";
import { LEGAL_TARIFF_TITLE } from "@/features/analysis/check-copy";
import { PLANNING_TITLE } from "@/features/analysis/check-presentation";
import { planningHintPresentation } from "@/features/analysis/planning-hint-presentation";
import { tariffCheckPresentation } from "@/features/analysis/tariff-check-presentation";
import { complianceTimeline } from "@/features/analysis/compliance-timeline";
import {
  groupCheckDisplayIssues,
  type CheckDisplayGroup,
} from "@/features/analysis/check-display-groups";

export function weekendAssessmentOpen(assessment?: PlanningWeekendAssessment): boolean {
  if (!assessment) return false;
  const covered = assessment.windows.some((window) => window.workplaceRuleApplies);
  if (!covered && assessment.unknownCount > 0) return true;
  return assessment.windows.some(
    (window) =>
      !window.workplaceRuleApplies && (!window.assessmentComplete || window.unknownCount > 0),
  );
}

export function affectedWeekendWindows(assessment?: PlanningWeekendAssessment) {
  return (assessment?.windows ?? []).filter(
    (window) =>
      !window.workplaceRuleApplies &&
      window.assessmentComplete &&
      window.unknownCount === 0 &&
      window.freeCount < PLANNING_WEEKEND_POLICY.minimumFreeWeekends,
  );
}

export function planningWeekendWindowsForIssue(issue: ComplianceIssue) {
  if (issue.kind !== "PLANNING" || issue.rule !== "PLANNING_WEEKEND_RECOVERY") return [];
  const facts = validComplianceIssueFacts(issue.facts, issue.rule);
  return facts?.rule === "PLANNING_WEEKEND_RECOVERY"
    ? affectedWeekendWindows(facts.assessment)
    : [];
}

export const weekendHintTitle = (freeCount: number) =>
  freeCount === 1 ? "1 freies Wochenende in 4 Wochen" : "Kein freies Wochenende in 4 Wochen";

const nightRule = (issue: ComplianceIssue) =>
  issue.rule === "PLANNING_NIGHT_SERIES" || issue.rule === "PLANNING_NIGHT_RECOVERY";
const priority = (issue: ComplianceIssue) =>
  issue.rule === "PLANNING_7_DAYS" ? 0 : nightRule(issue) ? 1 : 2;

/** Work is always a distinct point; only validated observations of one night phase may share a row. */
export function planningHintGroups(
  issues: readonly ComplianceIssue[],
  shifts: readonly ShiftEntry[],
): readonly CheckDisplayGroup[] {
  const planning = issues.filter((issue) => issue.kind === "PLANNING");
  return [
    ...planning
      .filter((issue) => !nightRule(issue))
      .map((primary) => ({ id: primary.id, date: primary.date, primary, relatedIssues: [] })),
    ...groupCheckDisplayIssues(planning.filter(nightRule), shifts),
  ].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      priority(a.primary) - priority(b.primary) ||
      a.id.localeCompare(b.id),
  );
}

export interface CheckIssueOccurrence {
  readonly key: string;
  readonly title: string;
  readonly issue: ComplianceIssue;
  readonly period: { readonly from: string; readonly until: string };
  readonly weekend?: PlanningWeekendWindow;
}

export function checkIssueOccurrences(input: CheckIssueInput): CheckIssueOccurrence[] {
  const members = new Map<string, ComplianceIssue>();
  for (const member of [input.issue, ...(input.relatedIssues ?? [])]) {
    if (!members.has(member.id)) members.set(member.id, member);
  }
  return [...members.values()].flatMap<CheckIssueOccurrence>((issue) => {
    const weekends = planningWeekendWindowsForIssue(issue);
    if (weekends.length)
      return weekends.map((weekend) => ({
        key: `${issue.id}/${weekend.until}`,
        issue,
        title: weekendHintTitle(weekend.freeCount),
        period: weekend,
        weekend,
      }));
    const { rest, series, title } = complianceTimeline(issue, input.shifts, input.timeZone);
    const hint = issue.kind === "PLANNING" ? planningHintPresentation(issue, title) : null;
    const tariff = issue.tariff
      ? tariffCheckPresentation(issue.tariff, issue.title, issue.description)
      : null;
    const youth =
      issue.rule === "JARBSCHG_15_FIVE_DAYS" ||
      issue.rule === "JARBSCHG_8_WEEK" ||
      issue.rule === "JARBSCHG_17_FREE_SUNDAYS"
        ? youthComparison(issue, input.shifts, input.timeZone)
        : undefined;
    const period =
      youth?.period ??
      issue.tariff?.period ??
      (rest
        ? { from: rest.endDate, until: rest.startDate }
        : series?.from && series.until
          ? { from: series.from, until: series.until }
          : { from: issue.date, until: issue.date });
    return [
      {
        key: issue.id,
        title:
          rest && (issue.rule === "ARBZG_5_REST_10H" || issue.rule === "JARBSCHG_13_REST")
            ? "Kurze Ruhezeit"
            : (youth?.title ?? hint?.compactTitle ?? hint?.title ?? tariff?.title ?? title),
        issue,
        period,
      },
    ];
  });
}

const severityOrder = { critical: 0, warning: 1, info: 2 };
export function checkSections(
  issues: readonly ComplianceIssue[],
  shifts: readonly ShiftEntry[],
  timeZone: string,
) {
  const rowsFor = (groups: readonly CheckDisplayGroup[]) =>
    groups
      .flatMap(({ primary, relatedIssues }) =>
        checkIssueOccurrences({ issue: primary, relatedIssues, shifts, timeZone }),
      )
      .sort(
        (a, b) =>
          a.period.from.localeCompare(b.period.from) ||
          a.period.until.localeCompare(b.period.until) ||
          severityOrder[a.issue.severity] - severityOrder[b.issue.severity] ||
          a.key.localeCompare(b.key),
      );
  return (
    [
      {
        title: LEGAL_TARIFF_TITLE,
        id: "check-inbox-legal",
        area: "legal",
        rows: rowsFor(
          groupCheckDisplayIssues(
            issues.filter((issue) => issue.kind !== "PLANNING"),
            shifts,
            timeZone,
          ),
        ),
      },
      {
        title: PLANNING_TITLE,
        id: "check-inbox-planning",
        area: "planning",
        rows: rowsFor(planningHintGroups(issues, shifts)),
      },
    ] as const
  ).filter(({ rows }) => rows.length > 0);
}
