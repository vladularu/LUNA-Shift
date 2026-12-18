import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SALARY_PAYMENT_PREFERENCES } from "@/domain/salary-payment";
import { forecastProfile, forecastShift } from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS } from "@/engine/simple-pay";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import { prepareSalaryReport, salaryReportProjection } from "./prepared-salary-report";
import { salaryPaymentInput } from "./salary-payment-input";

const idle = vi.hoisted(() => ({ run: () => {} }));
vi.mock("@/features/analysis/analysis-work-queue", () => ({
  ANALYSIS_WARMUP_PRIORITY: 10,
  scheduleAnalysisWork: (
    steps: Generator<number, unknown>,
    complete: (result: unknown) => void,
  ) => {
    let cancelled = false;
    idle.run = () => {
      if (cancelled) return;
      let step = steps.next();
      while (!step.done) step = steps.next();
      complete(step.value);
    };
    return {
      cancel: () => {
        cancelled = true;
      },
    };
  },
}));

function request() {
  return {
    month: "2026-11",
    profile: forecastProfile,
    preferences: DEFAULT_SALARY_PAYMENT_PREFERENCES,
    context: {
      entries: [forecastShift({ id: "early", date: "2026-11-05" })],
      testMonths: [] as string[],
      tariffDecisions: [],
      workPatternSettings: DEFAULT_TVOED_WORK_PATTERN_SETTINGS,
      resolver: bundledRuleResolver,
    },
  };
}

describe("opening salary from the active month", () => {
  it("uses the exact finished payout without repeating foreground work", () => {
    const input = request();
    const expected = salaryPaymentInput(
      input.month,
      input.profile,
      input.context,
      input.preferences,
      "PAYOUT",
    );
    prepareSalaryReport(input);
    const early = salaryReportProjection(input);
    expect(early).toEqual(expected);
    idle.run();
    const prepared = salaryReportProjection(input);
    expect(prepared).toEqual(expected);
    expect(prepared).not.toBe(early);
    expect(salaryReportProjection({ ...input, context: { ...input.context } })).toBe(prepared);
    expect(prepareSalaryReport(input)).toBeUndefined();
  });

  it("rejects changes to any provider input, including a shift edit and a new rule set", () => {
    const input = request();
    prepareSalaryReport(input);
    idle.run();
    const result = salaryReportProjection(input);
    const { context } = input;
    for (const change of [
      { entries: [{ ...context.entries[0], endTime: "19:00" }] },
      { testMonths: ["2026-11"] },
      { tariffDecisions: [] },
      { resolver: { ...context.resolver } },
      { workPatternSettings: { ...context.workPatternSettings } },
    ]) {
      const updated = { ...context, ...change };
      const next = salaryReportProjection({ ...input, context: updated });
      expect(next).not.toBe(result);
      expect(next).toEqual(
        salaryPaymentInput(input.month, input.profile, updated, input.preferences, "PAYOUT"),
      );
    }
    expect(salaryReportProjection({ ...input, month: "2026-12" })).not.toBe(result);
    expect(salaryReportProjection({ ...input, profile: { ...input.profile } })).not.toBe(result);
    expect(salaryReportProjection({ ...input, preferences: { ...input.preferences } })).not.toBe(
      result,
    );
  });

  it("does not keep a cancelled or unavailable calculation", () => {
    const input = request();
    prepareSalaryReport(input)?.();
    idle.run();
    expect(salaryReportProjection(input)).not.toBe(salaryReportProjection(input));
    const blocked = { ...input, context: { ...input.context, testMonths: [input.month] } };
    prepareSalaryReport(blocked);
    idle.run();
    expect(salaryReportProjection(blocked).available).toBe(false);
    expect(salaryReportProjection(blocked)).not.toBe(salaryReportProjection(blocked));
  });
});
