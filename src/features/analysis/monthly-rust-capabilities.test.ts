import { beforeEach, describe, expect, it, vi } from "vitest";

const engine = vi.hoisted(() => vi.fn());
vi.mock("expo", () => ({ requireOptionalNativeModule: engine }));
const bridge = {
  transportAbiVersion: 1,
  invoke: vi.fn(),
  invokeSource: vi.fn(),
  invokeCalendarRanks: vi.fn(),
  invokeCatalogFinalize: vi.fn(),
};
const version = "luna-engine-v1:" + "e".repeat(64);

describe("iOS capability handoff", () => {
  beforeEach(() => {
    vi.resetModules();
  });
  it.each([
    {
      summary: undefined,
      payroll: undefined,
      checks: undefined,
      activePayroll: false,
      activeChecks: false,
    },
    { summary: undefined, payroll: 1, checks: 1, activePayroll: false, activeChecks: false },
    {
      summary: version,
      payroll: undefined,
      checks: undefined,
      activePayroll: false,
      activeChecks: false,
    },
    { summary: version, payroll: 1, checks: 2, activePayroll: true, activeChecks: false },
    { summary: version, payroll: "1", checks: 1, activePayroll: false, activeChecks: true },
    { summary: version, payroll: 1, checks: 1, activePayroll: true, activeChecks: true },
  ])(
    "recognizes independently versioned capabilities in $summary / $payroll / $checks",
    async (row) => {
      engine.mockReturnValue({
        ...bridge,
        annualGrossSummaryEngineVersion: row.summary,
        payrollContinuationVersion: row.payroll,
        timeChecksVersion: row.checks,
      });
      const { getMonthlyRustTransport } = await import("./monthly-rust-transport.native");
      const transport = getMonthlyRustTransport();
      expect(transport).not.toBeNull();
      expect(transport?.payrollContinuationVersion).toBe(row.activePayroll ? 1 : undefined);
      expect(transport?.timeChecksVersion).toBe(row.activeChecks ? 1 : undefined);
      expect(transport?.supportsAnnualGrossSummary).toBe(row.summary !== undefined);
    },
  );
  it.each([undefined, 1, 2])(
    "requires a complete payroll reader before advertising absence payouts %s",
    async (versionNumber) => {
      engine.mockReturnValue({
        ...bridge,
        annualGrossSummaryEngineVersion: version,
        payrollContinuationVersion: 1,
        timeChecksVersion: 1,
        monthlyNetVersion: 1,
        annualPayoutVersion: 1,
        absencePayrollVersion: versionNumber,
      });
      const { getMonthlyRustTransport } = await import("./monthly-rust-transport.native");
      expect(getMonthlyRustTransport()?.absencePayrollVersion).toBe(
        versionNumber === 1 ? 1 : undefined,
      );
    },
  );
  it("rejects a malformed native identity even when both features are advertised", async () => {
    engine.mockReturnValue({
      ...bridge,
      annualGrossSummaryEngineVersion: "broken",
      payrollContinuationVersion: 1,
      timeChecksVersion: 1,
    });
    const { getMonthlyRustTransport } = await import("./monthly-rust-transport.native");
    expect(getMonthlyRustTransport()).toBeNull();
  });
});
