import { WorkingTimeTargetError } from "@/domain/working-time-target-validation";
import type { RuleComputationResult } from "@/features/analysis/rule-computation";
import type { DailySummary } from "@/features/calendar/calendar-metrics";
import { RuleResolutionError } from "@/rules/rule-resolver";

type DayMetrics = {
  readonly summary: RuleComputationResult<DailySummary>;
  readonly holiday: string | null;
};

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const minutes = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

function validSummary(value: unknown, date: string): value is DailySummary {
  if (!record(value) || value.date !== date) return false;
  const { targetMinutes, actualMinutes, balanceMinutes, targetStatus } = value;
  return (
    minutes(targetMinutes) &&
    minutes(actualMinutes) &&
    typeof balanceMinutes === "number" &&
    Math.abs(actualMinutes - targetMinutes - balanceMinutes) < 1e-7 &&
    (targetStatus === undefined ||
      targetStatus === "FINAL" ||
      targetStatus === "PROVISIONAL" ||
      targetStatus === "UNAVAILABLE")
  );
}

export function readDayMetrics(input: unknown, date: string): DayMetrics | null {
  if (!record(input) || input.date !== date) return null;
  const { summary, holiday } = input;
  if ((holiday !== null && !text(holiday)) || !record(summary)) return null;
  if (summary.ok === true && validSummary(summary.value, date))
    return { holiday, summary: { ok: true, value: summary.value } };
  const { failure, error } = summary;
  if (
    summary.ok !== false ||
    !record(failure) ||
    !record(error) ||
    !text(failure.message) ||
    failure.message !== error.message
  )
    return null;
  const { code, kind, message, packageId, effectiveDate } = failure;
  if (
    error.name === "WorkingTimeTargetError" &&
    code === "WORKING_TIME_TARGET_UNAVAILABLE" &&
    kind === "WORKING_TIME"
  ) {
    return {
      holiday,
      summary: {
        ok: false,
        error: new WorkingTimeTargetError(message),
        failure: { code, kind, message },
      },
    };
  }
  if (
    error.name === "RuleResolutionError" &&
    (code === "INVALID_EFFECTIVE_DATE" ||
      code === "RULE_PACKAGE_NOT_FOUND" ||
      code === "RULE_PACKAGE_AMBIGUOUS") &&
    (kind === "TARIFF" || kind === "LEGAL" || kind === "HOLIDAY") &&
    text(packageId) &&
    text(effectiveDate)
  ) {
    const ruleError = new RuleResolutionError({ code, kind, message, packageId, effectiveDate });
    return { holiday, summary: { ok: false, error: ruleError, failure: ruleError.failure } };
  }
  return null;
}
