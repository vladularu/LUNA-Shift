import type { SalaryPaymentPreferences, SalaryPaymentProjection } from "@/domain/salary-payment";
import type { UserProfile } from "@/domain/types";
import {
  ANALYSIS_WARMUP_PRIORITY,
  scheduleAnalysisWork,
} from "@/features/analysis/analysis-work-queue";
import type { SalaryMonthContext } from "./salary-month-input";
import { salaryPaymentInput, salaryPaymentInputSteps } from "./salary-payment-input";

interface ReportInput {
  readonly month: string;
  readonly profile: UserProfile;
  readonly context: SalaryMonthContext;
  readonly preferences: SalaryPaymentPreferences;
}

// One visible payout per immutable provider snapshot. A new entry list releases the old slot.
const ready = new WeakMap<
  SalaryMonthContext["entries"],
  ReportInput & {
    projection: SalaryPaymentProjection;
  }
>();

function match({ month, profile, context, preferences }: ReportInput) {
  const previous = ready.get(context.entries);
  return previous &&
    previous.month === month &&
    previous.profile === profile &&
    previous.preferences === preferences &&
    previous.context.resolver === context.resolver &&
    previous.context.tariffDecisions === context.tariffDecisions &&
    previous.context.workPatternSettings === context.workPatternSettings &&
    previous.context.testMonths === context.testMonths
    ? previous.projection
    : undefined;
}

export function prepareSalaryReport(input: ReportInput) {
  if (match(input)) return;
  const { month, profile, context, preferences } = input;
  const task = scheduleAnalysisWork(
    salaryPaymentInputSteps(month, profile, context, preferences, "PAYOUT"),
    (projection) => {
      if (projection.available) ready.set(context.entries, { ...input, projection });
    },
    // The normal foreground path owns errors and retries.
    () => undefined,
    ANALYSIS_WARMUP_PRIORITY,
  );
  return () => task.cancel();
}

export function salaryReportProjection(input: ReportInput) {
  return (
    match(input) ??
    salaryPaymentInput(input.month, input.profile, input.context, input.preferences, "PAYOUT")
  );
}
