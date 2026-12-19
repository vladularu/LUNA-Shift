import { beforeEach, expect, it, jest } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";

import { EMPTY_ABSENCE_PAY } from "@/domain/absence-pay";
import { captureEmploymentProfile } from "@/domain/employment-history";
import { ownRemunerationFixture } from "@/domain/own-remuneration-test-fixtures";
import { forecastProfile, forecastShift } from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { useDayPreview } from "@/features/analysis/use-day-preview";
import { netPayEuro } from "@/features/salary/net-pay-format";
import { salaryMonthInput } from "@/features/salary/salary-month-input";
import { absencePreviewResult, supportsAbsencePreview } from "./absence-pay-preview-result";
import { useAbsencePayPreview } from "./use-absence-pay-preview";

const date = "2028-02-29";
const value = { ...EMPTY_ABSENCE_PAY, day: "PAID" as const, dailyRateCents: 1500 };
const original = forecastShift({
  date,
  type: "SICK",
  allDay: true,
  startTime: null,
  endTime: null,
  breakMinutes: 0,
  absencePay: value,
});
const mockEntries = [original];
const input = { date, type: "SICK" as const, original, value, profile: forecastProfile };

jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftEntries: () => ({ entries: mockEntries }),
  usePflegeShiftTariff: () => ({ tariffDecisions: [] }),
  usePflegeShiftTestData: () => ({ testMonths: [] }),
}));
jest.mock("@/application/rule-catalog-runtime-provider", () => ({
  useRuleCatalogRuntime: () => ({}),
}));
jest.mock("@/features/analysis/use-day-preview", () => ({ useDayPreview: jest.fn() }));
jest.mock("@/features/salary/salary-month-input", () => ({ salaryMonthInput: jest.fn() }));

const preview = jest.mocked(useDayPreview);
beforeEach(() => {
  jest.clearAllMocks();
});

it("preserves the saved absence identity and renders the native amount without a second calculation", async () => {
  preview.mockReturnValue({
    pending: false,
    failed: false,
    value: { dailyRateCents: 1500, manual: true, detail: "Tagessatz laut Abrechnung." },
  });
  const hook = await renderHook(() => useAbsencePayPreview(input));
  expect(hook.result.current).toEqual({
    value: netPayEuro(1500),
    detail: "Tagessatz laut Abrechnung.",
  });
  expect(preview).toHaveBeenLastCalledWith(
    {
      kind: "ABSENCE",
      date,
      draft: { type: "SICK", original, value, expanded: false, matchesSaved: true },
    },
    mockEntries,
    forecastProfile,
    true,
  );
  expect(salaryMonthInput).not.toHaveBeenCalled();
});

const comparison = { services: ["11.01.2028 · Nacht · 60 Min."], amountCents: 1234 };
const open = {
  value: "Offen",
  reason: "Mehrarbeit prüfen.",
  detail: "Vergleichszeitraum",
  comparison,
};

it("keeps an expanded comparison separate and recognizes a new draft object", async () => {
  preview.mockReturnValue({ pending: false, failed: false, value: open });
  const hook = await renderHook(() =>
    useAbsencePayPreview({ ...input, value: { ...value }, expanded: true }),
  );
  expect(preview).toHaveBeenLastCalledWith(
    expect.objectContaining({
      draft: expect.objectContaining({ expanded: true, matchesSaved: false }),
    }),
    mockEntries,
    forecastProfile,
    true,
  );
  expect(hook.result.current).toEqual({
    ...open,
    comparison: { services: comparison.services, amount: netPayEuro(1234) },
  });
  expect(salaryMonthInput).not.toHaveBeenCalled();
});

it.each([
  { pending: true, failed: false, value: { manual: true, dailyRateCents: 1500 } },
  { pending: false, failed: true, value: { manual: true, dailyRateCents: 1500 } },
  { pending: false, failed: false, value: { manual: false, dailyRateCents: -1 } },
])("never shows a stale value or recalculates on pending or failure %#", async (state) => {
  preview.mockReturnValue(state);
  const hook = await renderHook(() =>
    useAbsencePayPreview({ ...input, type: "VACATION", original: null, value: null }),
  );
  expect(hook.result.current).toEqual(
    state.pending
      ? { value: "Wird berechnet …" }
      : { value: "Offen", reason: "Die Vorschau konnte nicht berechnet werden." },
  );
  expect(salaryMonthInput).not.toHaveBeenCalled();
});

it("checks response variants, including incomplete overtime comparisons", () => {
  expect(absencePreviewResult({ dailyRateCents: 0, manual: false }, false)?.value).toBe(
    "ca. " + netPayEuro(0),
  );
  expect(
    absencePreviewResult({ label: "Ausbildungsentgelt", value: "Im Monatsgehalt" }, false)?.label,
  ).toBe("Ausbildungsentgelt");
  expect(
    absencePreviewResult({ ...open, comparison: { services: comparison.services } }, true)
      ?.comparison,
  ).toEqual({ services: comparison.services, amount: undefined });
  expect(absencePreviewResult(open, false)).toBeNull();
  for (const raw of [
    null,
    {},
    { value: "Offen" },
    { value: "Im Monatsgehalt" },
    { value: "Kein Aufschlag", label: "Ausbildungsentgelt" },
    { value: "15,00 €" },
    { dailyRateCents: 100 },
    { dailyRateCents: 1.5, manual: true },
    { dailyRateCents: 100, manual: true, value: "Kein Aufschlag" },
    { ...open, comparison: { services: [] } },
    { ...open, comparison: { services: [false] } },
    { ...open, comparison: { ...comparison, amountCents: -1 } },
  ])
    expect(absencePreviewResult(raw, true)).toBeNull();
});

it("leaves TV-UK and custom remuneration in past periods on the supported legacy path", async () => {
  const tvuk = {
    ...forecastProfile,
    tariff: null,
    tvUkNursingTariff: { payGroup: "PUK8" as const, payLevel: 4 as const },
  };
  const own = ownRemunerationFixture();
  const period = {
    effectiveFrom: null,
    revision: 1,
    createdAt: date,
    updatedAt: date,
    data: {
      version: 2 as const,
      weeklyMinutes: 2310,
      selection: { kind: "unconfigured" as const },
    },
  };
  preview.mockReturnValue(undefined);
  const hook = await renderHook(() =>
    useAbsencePayPreview({ ...input, profile: tvuk, value: { ...EMPTY_ABSENCE_PAY, day: "FREE" } }),
  );
  expect(preview).toHaveBeenLastCalledWith(expect.anything(), mockEntries, tvuk, false);
  expect(hook.result.current.value).toBe("Kein Aufschlag");
  expect(supportsAbsencePreview({ ...forecastProfile, ownRemuneration: own })).toBe(false);
  expect(
    supportsAbsencePreview({
      ...forecastProfile,
      employmentTimeline: [{ ...period, employment: captureEmploymentProfile(tvuk) }],
    }),
  ).toBe(false);
  expect(
    supportsAbsencePreview({
      ...forecastProfile,
      employmentTimeline: [
        {
          ...period,
          data: { ...period.data, selection: { kind: "own-configured", configuration: own } },
        },
      ],
    }),
  ).toBe(false);
  expect(
    supportsAbsencePreview({ ...forecastProfile, tariff: null, manualMonthlyGrossCents: 420000 }),
  ).toBe(true);
});
