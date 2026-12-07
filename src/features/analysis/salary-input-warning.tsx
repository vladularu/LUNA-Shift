import { router, type Href } from "expo-router";
import type { SalaryPaymentIssue, SalaryPaymentProjection } from "@/domain/salary-payment";
import {
  employmentModelReviewRoute,
  tariffAssessmentRoute,
  type EmploymentModelReviewField,
} from "@/navigation/routes";
import { formatMonthTitle } from "@/engine/calendar";
import { AnalysisCardWarning } from "./analysis-card-warning";

export interface SalaryInputNotice {
  readonly label: string;
  readonly hint: string;
  readonly route: Href;
}

export function allowanceInputNotice(
  projection: SalaryPaymentProjection,
  issue: SalaryPaymentIssue | undefined,
): SalaryInputNotice | undefined {
  if (
    issue?.kind !== "UNAVAILABLE" ||
    (issue.group !== "MONTHLY_ALLOWANCE" && issue.group !== "HOURLY_ALLOWANCE") ||
    !issue.message.startsWith("Für die Zulage aus ")
  ) {
    return undefined;
  }
  const assessment = projection.sources.find((source) => source.month === issue.month)?.pay
    .assessment;
  const month = formatMonthTitle(issue.month);
  const isOpen = (key: "AROUND_THE_CLOCK" | "ASSIGNMENT") =>
    assessment?.criteria.some((criterion) => criterion.key === key && criterion.state === "OPEN");
  const hasAlternatingPattern =
    assessment?.alternatingShiftWork === "REVIEW" &&
    assessment.criteria.some(({ key, state }) => key === "NIGHT_SHIFTS" && state === "MET") &&
    assessment.criteria.some(({ key, state }) => key === "SHIFT_CHANGES" && state === "MET");
  const needsCoverage =
    isOpen("AROUND_THE_CLOCK") && (!isOpen("ASSIGNMENT") || hasAlternatingPattern);
  const field: EmploymentModelReviewField | undefined = needsCoverage
    ? "COVERAGE"
    : isOpen("ASSIGNMENT")
      ? "ASSIGNMENT"
      : undefined;
  if (field) {
    return {
      label: `${field === "COVERAGE" ? "24/7-Arbeitsbereich offen" : "Schichtzuordnung offen"} · ${month}`,
      hint:
        field === "COVERAGE"
          ? "Öffnet Arbeitsmodell, Arbeitsbereich rund um die Uhr"
          : "Öffnet Arbeitsmodell, Zuordnung zum Schichtmodell",
      route: employmentModelReviewRoute(issue.month, field),
    };
  }
  return {
    label: `Zulagenanspruch offen · ${month}`,
    hint: "Öffnet die Zulagenprüfung für den Anspruchsmonat",
    route: tariffAssessmentRoute(issue.month),
  };
}

export function SalaryInputWarning({ notice }: { readonly notice: SalaryInputNotice }) {
  return (
    <AnalysisCardWarning
      testID="salary-input-warning"
      label={notice.label}
      hint={notice.hint}
      onPress={() => router.push(notice.route)}
    />
  );
}
