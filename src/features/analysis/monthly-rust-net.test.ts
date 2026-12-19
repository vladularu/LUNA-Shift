import { describe, expect, it, vi } from "vitest";
import type { SQLiteDatabase } from "expo-sqlite";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import { embeddedReviewedRuleResolver } from "@/rules/embedded-reviewed-rules";
import { requireNetPayRules } from "@/engine/net-pay-annual-rules";
import {
  analysisSalaryKey,
  prepareAnalysisSalarySteps,
  type AnalysisSalaryRequest,
} from "./analysis-salary";
import { salaryPersistenceRequest } from "./salary-persistence-test-fixtures";
import {
  createStoredMonthlyRustNetCalculator,
  monthlyRustNetSteps,
  monthlyRustNetRequest,
  monthlyRustNetResult,
} from "./monthly-rust-net";
import type { MonthlyRustNetCalculator } from "./monthly-rust-net";
import type { MonthlyRustDomainReport } from "./monthly-rust-finance";
import fixture from "./monthly-rust-net.fixture.json";

const request = {
  ...fixture.request,
  context: { ...fixture.request.context, resolver: bundledRuleResolver },
} as unknown as AnalysisSalaryRequest;
const report = (value: unknown): MonthlyRustDomainReport => ({
  period: { kind: "MONTH", month: request.month },
  sections: { net: { state: "READY", value } },
});
describe("original net DTO over the existing Rust finance transport", () => {
  it("uses only the selected external generation when the transport reads it", async () => {
    const transport = {
      expectedEngineVersion: "current",
      monthlyNetVersion: 1,
      invoke: vi.fn(),
      source: vi.fn(),
      calendarRanks: vi.fn(),
      catalogFinalize: vi.fn(),
    };
    const diagnosis = {
      source: "STORED" as const,
      activeGeneration: 9,
      selectedGeneration: 8,
      keyId: "test",
      fallbackReason: null,
    };
    const db = {} as SQLiteDatabase;
    const legacy = createStoredMonthlyRustNetCalculator(db, transport, diagnosis);
    const current = createStoredMonthlyRustNetCalculator(
      db,
      { ...transport, externalPayrollVersion: 1 },
      diagnosis,
    );
    expect(legacy.externalPayrollGeneration).toBeUndefined();
    expect(current.monthlyNetVersion).toBe(1);
    expect(current.externalPayrollGeneration).toBe(8);
    await expect(current(request)).rejects.toThrow("RUST_NET_MONTH_UNSUPPORTED");
    expect(transport.invoke).not.toHaveBeenCalled();
  });
  it("accepts the dated payment basis only for the matching payroll month and source adjustment", () => {
    const rules = requireNetPayRules(2027);
    const input = { ...request, month: "2027-01" };
    const pay = {
      ...fixture.value.result.pay,
      month: input.month,
      calculationBasis: rules.basis,
      ruleVersion: rules.ruleVersion,
    };
    const classification = {
      ...fixture.value.result.classification,
      calculationBasis: rules.basis,
    };
    const value = {
      ...fixture.value,
      result: { ...fixture.value.result, pay, classification },
      payrollTimingEstimate: {
        method: "SOURCE_ADJUSTMENT",
        lag: 2,
        sourceMonth: "2026-11",
        crossYearTaxEstimate: {
          assumedPayment: "MONTH_END",
          annualTaxableGrossCents: 5000000,
          annualBasis: "PAYROLL",
        },
      },
    };
    const read = (dto: unknown) =>
      monthlyRustNetResult(input, {
        ...report(dto),
        period: { kind: "MONTH", month: input.month },
      });
    expect(read(value)).toBe(value);
    for (const bad of [
      { ...value, result: { ...value.result, pay: { ...pay, calculationBasis: undefined } } },
      {
        ...value,
        result: { ...value.result, classification: fixture.value.result.classification },
      },
      { ...value, result: { ...value.result, pay: { ...pay, ruleVersion: "stale" } } },
      {
        ...value,
        payrollTimingEstimate: { ...value.payrollTimingEstimate, sourceMonth: "2026-10" },
      },
      {
        ...value,
        payrollTimingEstimate: { ...value.payrollTimingEstimate, crossYearTaxEstimate: {} },
      },
    ])
      expect(() => read(bad)).toThrow("RUST_NET_OUTPUT_INVALID");
  });
  it("selects the same 2027 engine for a complete payout and direct earned-month net", async () => {
    const initial = salaryPersistenceRequest("2027-10");
    const input = {
      ...initial,
      context: { ...initial.context, resolver: embeddedReviewedRuleResolver },
    };
    const reference = prepareAnalysisSalarySteps(input, analysisSalaryKey(input));
    let step = reference.next();
    while (!step.done) step = reference.next();
    const prepared = step.value;
    const native = Object.assign(
      vi.fn<MonthlyRustNetCalculator>().mockResolvedValue(prepared.forecast!),
      {
        cacheIdentity: "dated-net",
        monthlyNetVersion: 1,
        prepare: vi.fn().mockResolvedValue(prepared),
      },
    );
    const selected = monthlyRustNetRequest(input, native);
    expect(selected.netCalculationIdentity).toBe(native.cacheIdentity);
    const payout = prepareAnalysisSalarySteps(
      selected,
      analysisSalaryKey(selected),
      undefined,
      native,
    );
    await payout.next().value;
    expect(payout.next()).toEqual({ done: true, value: prepared });
    expect(native.prepare).toHaveBeenCalledWith(selected);
    expect(native).not.toHaveBeenCalled();
    const earned = { ...selected, payment: undefined };
    const direct = monthlyRustNetSteps(earned, native);
    await direct.next().value;
    expect(direct.next()).toEqual({ done: true, value: prepared.forecast });
    expect(native).toHaveBeenCalledWith(earned);
  });
  it("reads the actual raw net result without native views", () => {
    const input = {
      ...report(fixture.value),
      get views() {
        throw new Error("Native views must not be consumed");
      },
    };
    expect(monthlyRustNetResult(request, input)).toBe(fixture.value);
  });
  it("rejects another month, another settings source and malformed money", () => {
    expect(() =>
      monthlyRustNetResult(request, {
        ...report(fixture.value),
        period: { kind: "MONTH", month: "2025-01" },
      }),
    ).toThrow("RUST_NET_PERIOD_MISMATCH");
    expect(() =>
      monthlyRustNetResult(request, report({ ...fixture.value, sourceMonth: "1900-01" })),
    ).toThrow("RUST_NET_SETTINGS_MISMATCH");
    const bad = structuredClone(fixture.value) as unknown as {
      result: { pay: { netCents: unknown } };
    };
    bad.result.pay.netCents = "not-money";
    expect(() => monthlyRustNetResult(request, report(bad))).toThrow("RUST_NET_OUTPUT_INVALID");
  });
  it("preserves an unavailable result and never invents a zero amount", () => {
    const unavailable = {
      sourceMonth: request.settings!.month,
      result: {
        status: "unavailable",
        stage: "net-pay",
        reason: "Dieser Abrechnungsfall ist noch nicht unterstützt.",
      },
    };
    expect(monthlyRustNetResult(request, report(unavailable))).toBe(unavailable);
    expect(monthlyRustNetResult(request, report(unavailable)).result).not.toHaveProperty("pay");
  });
  it.each(["2027-04", "2028-01"])(
    "keeps per-duty tax detail on the same payroll path for %s",
    (month) => {
      const legacy = Object.assign(
        async () => {
          throw Error("legacy native calculation");
        },
        { cacheIdentity: "old" },
      );
      const input = {
        ...request,
        month,
        payment: request.payment
          ? { ...request.payment, perspective: "EARNED" as const }
          : undefined,
      };
      expect(monthlyRustNetRequest(input, legacy)).toBe(input);
      expect(monthlyRustNetRequest({ ...input, netCalculationIdentity: "stale" }, legacy)).toEqual(
        input,
      );
      const steps = monthlyRustNetSteps(input, legacy);
      let next = steps.next();
      while (!next.done) {
        expect(next.value).not.toBeInstanceOf(Promise);
        next = steps.next();
      }
      expect(next.value.result.status).toBe(month === "2027-04" ? "available" : "unavailable");
    },
  );
  it("keeps original TS keys and separates engine identities", () => {
    const calculator = (identity: string) =>
      Object.assign(async () => fixture.value, {
        cacheIdentity: identity,
      }) as unknown as MonthlyRustNetCalculator;
    expect(monthlyRustNetRequest(request, null)).toBe(request);
    expect(analysisSalaryKey(monthlyRustNetRequest(request, calculator("one")))).not.toBe(
      analysisSalaryKey(request),
    );
    expect(analysisSalaryKey(monthlyRustNetRequest(request, calculator("one")))).not.toBe(
      analysisSalaryKey(monthlyRustNetRequest(request, calculator("two"))),
    );
  });
});
