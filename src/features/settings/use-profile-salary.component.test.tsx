import { describe, expect, it } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";

import type { UserProfile } from "@/domain/types";
import { SALARY_BASIS_OPTIONS } from "./salary-basis-options";
import { settingsFormValues, type SalaryMode } from "./settings-form-values";
import { useProfileSalary } from "./use-profile-salary";

const date = "2026-12-01";
const profile: UserProfile = {
  displayName: "Alex",
  employerName: "Klinikum",
  federalState: "NW",
  holidayRegion: "NONE",
  weeklyMinutes: 2310,
  timeZone: "Europe/Berlin",
  industry: "HEALTHCARE",
  tariff: {
    payGroup: "P5",
    payLevel: 1,
    sector: "BT_K",
    tariffRegion: "OTHER",
    fullTimeWeeklyMinutes: 2310,
  },
  regularRotatingNightWork: null,
  sundayHolidayWorkEligible: false,
  allEmploymentWorkRecorded: true,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};
const initial = settingsFormValues(profile, date);
const modes = SALARY_BASIS_OPTIONS.map(({ value }) => value);

describe("salary mode drafts", () => {
  it.each(modes)("preserves the %s draft across every salary mode", async (origin) => {
    const { result } = await renderHook(() => useProfileSalary(profile, initial, date, true));
    const select = async (mode: SalaryMode) => act(() => result.current.changeSalaryMode(mode));
    await select(origin);
    if (origin === "MANUAL") {
      await act(() => result.current.changeManualMonthlyGross("3150,10"));
    } else if (result.current.isTraining) {
      await act(() => result.current.updateTariffDraft({ trainingYear: 2 }));
    } else if (origin !== "UNSET") {
      const group = result.current.groupValues.at(-1)!;
      await act(() => result.current.selectGroup(group));
      const level = result.current.activeLevels.at(-1)!;
      await act(() => result.current.selectLevel(level));
      expect(result.current.activeLevel).toBe(level);
    }
    const original = result.current.tariffDraft;
    const touched = result.current.tariffTouched;
    for (const target of modes) {
      await select(target);
      expect(result.current.salaryMode).toBe(target);
      await select(origin);
      expect(result.current.salaryMode).toBe(origin);
      expect(result.current.tariffDraft).toEqual(original);
      expect(result.current.tariffTouched).toBe(touched);
    }
  });

  it("restores the saved tariff without marking the original values as edited", async () => {
    const { result } = await renderHook(() => useProfileSalary(profile, initial, date, true));
    expect(result.current.tariffTouched).toBe(false);
    await act(() => result.current.changeSalaryMode("MANUAL"));
    await act(() => result.current.changeManualMonthlyGross("4000"));
    expect(result.current.tariffTouched).toBe(true);
    await act(() => result.current.changeSalaryMode("TVOED_P"));
    expect(result.current.activeGroup).toBe("P5");
    expect(result.current.activeLevel).toBe(1);
    expect(result.current.tariffTouched).toBe(false);
  });
});
