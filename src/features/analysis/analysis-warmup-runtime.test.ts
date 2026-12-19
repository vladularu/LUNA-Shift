import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forecastProfile } from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS } from "@/engine/simple-pay";
import { createRuleResolver } from "@/rules/rule-resolver";
import { embeddedReviewedRuleResolver } from "@/rules/embedded-reviewed-rules";
import { createAnalysisWarmupRuntime, type AnalysisWarmupInput } from "./analysis-warmup-runtime";
import type { MonthlyRustNetCalculator } from "./monthly-rust-net";
import type { MonthlyRustCalculator } from "./monthly-rust-bridge";
import type { MonthlyAnalysisCalculation } from "./monthly-analysis";
import fixture from "./monthly-rust-native.fixture.json";
import checksFixture from "./monthly-rust-checks.fixture.json";
import type { MonthlyRustChecksCalculator } from "./monthly-rust-checks";
import type { MonthlyComplianceResult } from "@/domain/types";

const mock = vi.hoisted(() => ({
  month: 0,
  salary: 0,
  salaryIdentities: [] as (string | undefined)[],
  checks: 0,
  blockMonth: true,
  blockSalary: true,
}));
vi.mock("./monthly-analysis", () => ({
  inspectMonthlyAnalysis: (input: AnalysisWarmupInput & { month: string }) => ({
    key: JSON.stringify([input.month, input.profile, input.entries]),
    cached: null,
  }),
  retainPreparedMonthlyAnalysis: (_request: unknown, _key: string, result: unknown) => result,
  calculateMonthlyAnalysisSteps: function* () {
    mock.month++;
    while (mock.blockMonth) yield 0;
    return { complianceShifts: { ok: true, value: [] } };
  },
}));
vi.mock("./analysis-salary", () => ({
  analysisSalaryKey: (input: unknown) => JSON.stringify(input),
  readAnalysisSalary: () => null,
  retainPreparedAnalysisSalary: (_request: unknown, _key: string, result: unknown) => result,
  prepareAnalysisSalarySteps: function* (input: { readonly netCalculationIdentity?: string }) {
    mock.salary++;
    mock.salaryIdentities.push(input.netCalculationIdentity);
    while (mock.blockSalary) yield 0;
    return { annual: { proposal: null, payments: [], automatic: false }, forecast: null };
  },
}));
vi.mock("@/engine/compliance", () => ({
  calculateMonthlyComplianceSteps: function* () {
    mock.checks++;
    yield 0;
    return {
      month: "2026-10",
      issues: [],
      affectedDates: [],
      criticalCount: 0,
      warningCount: 0,
      infoCount: 0,
    };
  },
}));
const runtimes: ReturnType<typeof createAnalysisWarmupRuntime>[] = [];
const fresh = (): AnalysisWarmupInput => ({
  months: ["2026-10"],
  profile: forecastProfile,
  savedProfile: forecastProfile,
  entries: [],
  tariffDecisions: [],
  workPatternSettings: DEFAULT_TVOED_WORK_PATTERN_SETTINGS,
  testMonths: [],
  resolver: createRuleResolver(),
  timeline: [],
  annualPayments: [],
  payment: {
    preferences: { version: 1, periods: [], reviewedEmptyMonths: [] },
    perspective: "PAYOUT",
  },
  referenceDate: "2026-10-28",
  youthProtection: false,
});
const runtime = () => {
  const value = createAnalysisWarmupRuntime(null);
  runtimes.push(value);
  return value;
};
beforeEach(() => {
  mock.salaryIdentities.length = 0;
  Object.assign(mock, { month: 0, salary: 0, checks: 0, blockMonth: true, blockSalary: true });
  vi.useFakeTimers();
  vi.stubGlobal(
    "requestIdleCallback",
    (work: (budget: { didTimeout: boolean; timeRemaining(): number }) => void) =>
      setTimeout(() => work({ didTimeout: false, timeRemaining: () => 10 }), 16),
  );
  vi.stubGlobal("cancelIdleCallback", clearTimeout);
});
afterEach(() => {
  runtimes.splice(0).forEach((value) => value.stop());
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe("reconciled background stages", () => {
  it.each([
    [undefined, undefined, [undefined]],
    [1, undefined, ["monthly", "monthly"]],
    [1, 9, [undefined]],
  ] as const)(
    "warms distinct 2027 salary details only with the matching reader (%s, %s)",
    (monthlyNetVersion, externalPayrollGeneration, expected) => {
      mock.blockMonth = mock.blockSalary = false;
      const input = fresh();
      runtime().prepare({
        ...input,
        months: ["2027-01"],
        resolver: embeddedReviewedRuleResolver,
        profile: { ...input.profile, weeklyMinutes: 1800 },
        netCalculator: Object.assign(vi.fn<MonthlyRustNetCalculator>(), {
          cacheIdentity: "monthly",
          monthlyNetVersion,
          externalPayrollGeneration,
          prepare: vi.fn<NonNullable<MonthlyRustNetCalculator["prepare"]>>(),
        }),
      });
      vi.advanceTimersByTime(500);
      expect(mock.salaryIdentities).toEqual(expected);
    },
  );
  it("starts the first salary task without an edit debounce after the startup read", () => {
    mock.blockMonth = false;
    mock.blockSalary = false;
    const input = fresh(),
      background = runtime();
    background.prepare({ ...input, timeline: null, annualPayments: null });
    vi.advanceTimersByTime(60);
    expect(mock.salary).toBe(0);
    background.prepare(input);
    vi.advanceTimersByTime(60);
    expect(mock.salary).toBe(1);
  });

  it("warms a distinct Rust detail profile only for the initial month and joins equal requests", () => {
    mock.blockMonth = false;
    mock.blockSalary = false;
    const input = fresh(),
      background = runtime();
    const netCalculator = Object.assign(vi.fn<MonthlyRustNetCalculator>(), {
      cacheIdentity: "native-preview",
      prepare: vi.fn<NonNullable<MonthlyRustNetCalculator["prepare"]>>(),
    });
    const data = {
      ...input,
      months: ["2026-10", "2026-11"],
      netCalculator,
      profile: { ...input.profile },
    };
    background.prepare(data);
    vi.advanceTimersByTime(500);
    expect(mock.salary).toBe(2);
    const changed = { ...data, profile: { ...input.profile, weeklyMinutes: 1800 } };
    background.prepare(changed);
    vi.advanceTimersByTime(500);
    expect(mock.salary).toBe(3);
    background.prepare({ ...changed, profile: { ...changed.profile } });
    vi.advanceTimersByTime(500);
    expect(mock.salary).toBe(3);
    background.stop();
  });

  it.each(["2027-01", "2028-04"])(
    "keeps background month and checks off the legacy engine in %s",
    async (month) => {
      mock.blockMonth = false;
      const checksCalculator = Object.assign(vi.fn<MonthlyRustChecksCalculator>(), {
        cacheIdentity: "old",
      });
      const monthlyCalculator = vi.fn<MonthlyRustCalculator>();
      runtime().prepare({
        ...fresh(),
        months: [month],
        checksCalculator,
        monthlyCalculator,
        timeline: null,
        annualPayments: null,
      });
      await vi.advanceTimersByTimeAsync(1000);
      expect(monthlyCalculator).not.toHaveBeenCalled();
      expect(checksCalculator).not.toHaveBeenCalled();
      expect(mock.month).toBe(1);
      expect(mock.checks).toBe(1);
    },
  );

  it("prepares native checks once and isolates a changed engine without TS checks", async () => {
    mock.blockMonth = false;
    const calculate = Object.assign(
      vi
        .fn<MonthlyRustChecksCalculator>()
        .mockResolvedValue(checksFixture.value as unknown as MonthlyComplianceResult),
      { cacheIdentity: "checks-a" },
    );
    const input: AnalysisWarmupInput = {
      ...fresh(),
      months: [checksFixture.request.month],
      checksCalculator: calculate,
      timeline: null,
      annualPayments: null,
    };
    const background = runtime();
    background.prepare(input);
    await vi.advanceTimersByTimeAsync(1000);
    expect(calculate).toHaveBeenCalledTimes(1);
    expect(mock.checks).toBe(0);
    background.prepare({ ...input });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calculate).toHaveBeenCalledTimes(1);
    const next = Object.assign(
      vi
        .fn<MonthlyRustChecksCalculator>()
        .mockResolvedValue(checksFixture.value as unknown as MonthlyComplianceResult),
      { cacheIdentity: "checks-b" },
    );
    background.prepare({ ...input, checksCalculator: next });
    await vi.advanceTimersByTimeAsync(1000);
    expect(next).toHaveBeenCalledTimes(1);
    expect(mock.checks).toBe(0);
  });
  it("prepares a Rust month in the existing background queue without TS month math", async () => {
    const rust = Object.assign(
      vi
        .fn<MonthlyRustCalculator>()
        .mockResolvedValue(fixture.value as unknown as MonthlyAnalysisCalculation),
      { cacheIdentity: fixture.engineVersion },
    );
    const input: AnalysisWarmupInput = {
      ...fresh(),
      months: [fixture.request.month],
      profile: fixture.request.profile as unknown as AnalysisWarmupInput["profile"],
      savedProfile: fixture.request.profile as unknown as AnalysisWarmupInput["savedProfile"],
      entries: fixture.request.entries as unknown as AnalysisWarmupInput["entries"],
      monthlyCalculator: rust,
      timeline: null,
      annualPayments: null,
      payment: null,
      youthProtection: null,
    };
    const background = runtime();
    background.prepare(input);
    await vi.advanceTimersByTimeAsync(1000);
    expect(rust).toHaveBeenCalledTimes(1);
    expect(mock.month).toBe(0);
    background.prepare({ ...input });
    await vi.advanceTimersByTimeAsync(1000);
    expect(rust).toHaveBeenCalledTimes(1);
    expect(mock.month).toBe(0);
  });
  it("retains in-flight generators and their progress for equivalent new input objects", () => {
    const input = fresh(),
      value = runtime();
    value.prepare(input);
    vi.advanceTimersByTime(50);
    expect([mock.month, mock.salary]).toEqual([1, 1]);
    value.prepare({ ...input, profile: { ...input.profile }, entries: [...input.entries] });
    vi.advanceTimersByTime(200);
    expect([mock.month, mock.salary]).toEqual([1, 1]);
  });
  it("replaces genuinely changed requests", () => {
    const input = fresh(),
      value = runtime();
    value.prepare(input);
    vi.advanceTimersByTime(50);
    const profile = { ...input.profile, weeklyMinutes: 1800 };
    value.prepare({ ...input, profile, savedProfile: profile });
    vi.advanceTimersByTime(200);
    expect([mock.month, mock.salary]).toEqual([2, 2]);
  });
  it("prepares month and checks before net inputs, then attaches only the missing salary stage", () => {
    mock.blockMonth = false;
    const input = fresh(),
      value = runtime();
    value.prepare({ ...input, timeline: null, annualPayments: null });
    vi.advanceTimersByTime(100);
    expect([mock.month, mock.checks, mock.salary]).toEqual([1, 1, 0]);
    value.prepare(input);
    vi.advanceTimersByTime(200);
    expect([mock.month, mock.checks, mock.salary]).toEqual([1, 1, 1]);
  });
  it("does not hold month preparation behind unloaded check preferences", () => {
    mock.blockMonth = false;
    const input = fresh(),
      value = runtime();
    value.prepare({ ...input, youthProtection: null });
    vi.advanceTimersByTime(100);
    expect([mock.month, mock.checks]).toEqual([1, 0]);
    value.prepare(input);
    vi.advanceTimersByTime(200);
    expect([mock.month, mock.checks]).toEqual([1, 1]);
  });
  it("stops all speculative work when inactive and limits preparation to three unique months", () => {
    mock.blockMonth = false;
    mock.blockSalary = false;
    const input = fresh(),
      value = runtime();
    value.prepare({ ...input, months: ["2026-10", "2026-10", "2026-11", "2026-12", "2027-01"] });
    vi.advanceTimersByTime(1000);
    expect(mock.month).toBe(3);
    value.stop();
    const before = [mock.month, mock.salary, mock.checks];
    vi.advanceTimersByTime(1000);
    expect([mock.month, mock.salary, mock.checks]).toEqual(before);
    expect(vi.getTimerCount()).toBe(0);
  });
});
