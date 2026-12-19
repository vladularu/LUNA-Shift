import { describe, it, expect } from "vitest";
import { createMonthlyRustFinanceBridge, type MonthlyRustTransport } from "./monthly-rust-finance";

function harness(capabilities: Partial<MonthlyRustTransport>) {
  const modes: string[] = [];
  const requests: Record<string, unknown>[] = [];
  const ok = async (body: object = {}) => JSON.stringify({ ok: true, ...body });
  const calc = createMonthlyRustFinanceBridge({
    expectedEngineVersion: "test",
    payrollContinuationVersion: 1,
    externalPayrollVersion: 1,
    ...capabilities,
    source: async (_header, body) => {
      modes.push(JSON.parse(body).mode);
      return ok();
    },
    calendarRanks: () => ok(),
    catalogFinalize: () => ok(),
    invoke: async (op, json) => {
      switch (op) {
        case "info":
          return ok({ engineVersion: "test", sourceKinds: [] });
        case "snapshotBegin":
          return ok({ builderId: 1 });
        case "snapshotCalendarCandidates":
        case "snapshotCatalogCandidates":
          return ok({ page: { candidates: [], nextAfter: null } });
        case "snapshotSeal":
          return ok({ identity: {} });
        case "admitFinance": {
          requests.push(JSON.parse(json).command.request);
          return ok({ state: "QUEUED" });
        }
        case "runFinance": {
          const current = requests.at(-1)!;
          const period = (current.periods as object[])[0];
          return ok({
            state: "COMPLETED",
            result: {
              reports: [
                { period, sections: { net: { state: "READY", value: { salaryForecast: {} } } } },
              ],
            },
          });
        }
        default:
          return ok();
      }
    },
  });
  const part = { state: "READY", payload: { data: { value: { mode: "EXTERNAL" } } } };
  const input = {
    referenceDate: "2027-03-01",
    sources: {},
    catalogs: { current: { tariff: part, holiday: part, legal: part } },
  };
  return { calc, input, modes, requests };
}
const sections = { time: false, gross: false, checks: false, net: true };
describe("native financial requests", () => {
  it("isolates day drafts from monthly and export work and requires a compatible reader", async () => {
    const dayPreview = { kind: "METRICS", date: "2027-03-07", entries: [] };
    const request = {
      month: "2027-03",
      perspective: "EARNED",
      dayPreview,
      sections: { ...sections, net: false, gross: true },
    } as const;
    const { calc, input, requests, modes } = harness({ dayPreviewVersion: 1 });
    await expect(harness({}).calc(request, input)).rejects.toThrow("RUST_DAY_PREVIEW_UNAVAILABLE");
    await expect(calc({ ...request, sections }, input)).rejects.toThrow(
      "RUST_DAY_PREVIEW_UNAVAILABLE",
    );
    await expect(calc({ ...request, exportReport: {} }, input)).rejects.toThrow(
      "RUST_DAY_PREVIEW_UNAVAILABLE",
    );
    await calc(request, input);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      dayPreview,
      sections: request.sections,
      perspective: "EARNED",
    });
    expect(modes).toEqual(Array(3).fill("EXTERNAL_PAYROLL_V1"));
  });
  it("requests a bounded payout year with one forecast and no December editor", async () => {
    const { calc, input, modes, requests } = harness({ annualPayoutVersion: 1 });
    const report = await calc({ year: 2027, sections, perspective: "PAYOUT" }, input);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      annualNetSummary: true,
      perspective: "PAYOUT",
      periods: [{ kind: "YEAR", year: 2027 }],
      sections,
    });
    expect(report.sections.net).toMatchObject({ value: { salaryForecast: {} } });
    expect(modes).toEqual(Array(3).fill("EXTERNAL_PAYROLL_V1"));
  });
  it.each([undefined, 1, 2])(
    "preserves the historical yearly response for reader %s",
    async (annualPayoutVersion) => {
      const { calc, input, requests } = harness({ annualPayoutVersion });
      await calc({ year: 2026, sections, perspective: "PAYOUT" }, input);
      expect(requests).toHaveLength(2);
      expect(requests[0]).not.toHaveProperty("annualNetSummary");
      expect(requests[1]).toMatchObject({
        payrollPage: true,
        periods: [{ kind: "MONTH", month: "2026-12" }],
      });
    },
  );
  it.each([undefined, 1, 2])(
    "requires a compatible monthly reader %s before opting into forecasts",
    async (monthlyNetVersion) => {
      const { calc, input, modes } = harness({ monthlyNetVersion });
      await calc({ month: "2027-03", sections, perspective: "PAYOUT" }, input);
      expect(modes).toEqual(
        Array(3).fill(monthlyNetVersion === 1 ? "EXTERNAL_PAYROLL_V1" : "EXTERNAL"),
      );
    },
  );
});

describe("export report admission", () => {
  const empty = { ...sections, net: false };
  const exportReport = {
    format: "PDF",
    exportVersion: 1,
    records: { kind: "RECORDED_ENTRIES", entries: [] },
  };
  it("requests one direct report instead of financial view sections", async () => {
    const { calc, requests, input, modes } = harness({
      reportExportVersion: 1,
      exportCandidates: async (header, raw) => {
        expect(JSON.parse(header)).toMatchObject({ command: { kind: "EXPORT_CANDIDATES" } });
        expect(JSON.parse(raw)).toEqual(exportReport.records);
        return JSON.stringify({
          ok: true,
          state: "CALENDAR_PRESENTED",
          value: { schemaVersion: 1, candidates: ["b", "a"] },
        });
      },
      annualPayoutVersion: 1,
    });
    await calc({ year: 2027, sections: empty, perspective: "PAYOUT", exportReport }, input);
    await calc({ month: "2027-03", sections: empty, perspective: "PAYOUT", exportReport }, input);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({
      exportReport: { ...exportReport, ranks: { a: 0, b: 1 } },
      perspective: "PAYOUT",
      sections: empty,
      periods: [{ kind: "YEAR", year: 2027 }],
    });
    expect(requests[1]).toMatchObject({
      exportReport,
      perspective: "PAYOUT",
      sections: empty,
      periods: [{ kind: "MONTH", month: "2027-03" }],
    });
    expect(modes).toEqual(Array(6).fill("EXTERNAL_PAYROLL_V1"));
  });
  it.each([undefined, 2])("rejects a mismatched report version %s", async (reportExportVersion) => {
    const { calc, requests, input, modes } = harness({ reportExportVersion });
    await expect(
      calc({ year: 2027, sections: empty, perspective: "PAYOUT", exportReport }, input),
    ).rejects.toThrow("RUST_EXPORT_CONTRACT_UNAVAILABLE");
    expect(requests).toEqual([]);
    expect(modes).toEqual([]);
  });
});
