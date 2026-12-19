import { beforeEach, expect, it, jest } from "@jest/globals";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
  forecastProfile as profile,
  forecastShift,
} from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import { useNativeDayPreview } from "./use-day-preview";
import { shiftPayResult } from "../day-editor/use-shift-pay-preview";

const mockTransport = {
  dayPreviewVersion: 1,
  payrollContinuationVersion: 1,
  externalPayrollVersion: 1,
};
const mockDb = {};
const mockDiagnosis = { source: "LEGACY_EMBEDDED" };
const mockRuntime = { diagnosis: mockDiagnosis, resolver: bundledRuleResolver };
const mockRead = jest.fn<() => Promise<unknown>>();
const mockCalculate = jest.fn<() => Promise<unknown>>();
jest.mock("expo-sqlite", () => ({ useSQLiteContext: () => mockDb }));
jest.mock("@/application/rule-catalog-runtime-provider", () => ({
  useRuleCatalogRuntime: () => mockRuntime,
}));
jest.mock("./monthly-rust-transport", () => ({ getMonthlyRustTransport: () => mockTransport }));
jest.mock("./monthly-rust-source", () => ({ createStoredMonthlyRustInputReader: () => mockRead }));
jest.mock("./monthly-rust-finance", () => ({
  createMonthlyRustFinanceBridge: () => mockCalculate,
}));

const date = "2027-01-03";
const shift = forecastShift({ date });
const entries = [shift];
const row = {
  time_zone: profile.timeZone,
  weekly_minutes: profile.weeklyMinutes,
  updated_at: profile.updatedAt,
};
const ready = (total: number) => ({
  sections: { gross: { state: "READY", value: { total, timePremium: total } } },
});
const useExample = (id: string) =>
  useNativeDayPreview({ kind: "SALARY", date, draft: { ...shift, id } }, entries, profile, true);
beforeEach(() => {
  mockTransport.dayPreviewVersion = 1;
  mockDiagnosis.source = "LEGACY_EMBEDDED";
  mockRead.mockReset().mockResolvedValue({ sources: { WORK_PROFILE: { profileRow: row } } });
  mockCalculate.mockReset().mockResolvedValue(ready(24));
});
it("never restores the first draft after a late answer", async () => {
  let finish!: (v: unknown) => void;
  mockCalculate.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const h = await renderHook(useExample, { initialProps: "first" });
  await waitFor(() => expect(mockCalculate).toHaveBeenCalledTimes(1));
  await h.rerender("second");
  expect(h.result.current?.pending).toBe(true);
  await waitFor(() => expect(h.result.current?.value).toMatchObject({ total: 24 }));
  await act(async () => finish(ready(999)));
  expect(h.result.current?.value).toMatchObject({ total: 24 });
  expect(mockCalculate).toHaveBeenCalledTimes(2);
});
it("leaves the old path available only for an incompatible reader", async () => {
  mockTransport.dayPreviewVersion = 2;
  const h = await renderHook(useExample, { initialProps: "old" });
  expect(h.result.current).toBeUndefined();
  expect(mockRead).not.toHaveBeenCalled();
});
it("blocks a mismatching stored generation before reading rows", async () => {
  mockDiagnosis.source = "STORED";
  const h = await renderHook(useExample, { initialProps: "mismatch" });
  expect(h.result.current?.failed).toBe(true);
  expect(mockRead).not.toHaveBeenCalled();
});
it("rejects stale profile rows and malformed sections without starting a second calculation", async () => {
  mockRead.mockResolvedValueOnce({
    sources: { WORK_PROFILE: { profileRow: { ...row, updated_at: "old" } } },
  });
  const h = await renderHook(useExample, { initialProps: "a" });
  await waitFor(() => expect(h.result.current?.failed).toBe(true));
  expect(mockCalculate).not.toHaveBeenCalled();
  mockCalculate.mockResolvedValueOnce({ sections: { gross: { state: "READY", value: null } } });
  await h.rerender("b");
  await waitFor(() => expect(h.result.current?.failed).toBe(true));
  expect(mockCalculate).toHaveBeenCalledTimes(1);
});
it("rejects invalid pay data before formatting it", () => {
  expect(shiftPayResult({ total: 24 }, shift)).toBeNull();
  expect(
    shiftPayResult({ total: 24, timePremium: 0, provisionalTariffMonths: ["2027-13"] }, shift),
  ).toBeNull();
  expect(
    shiftPayResult({ total: 24, timePremium: 0, provisionalTariffMonths: ["2027-03"] }, shift),
  ).toMatchObject({ total: 24, tariffCaption: expect.stringContaining("2027") });
});
