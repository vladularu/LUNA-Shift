import { describe, expect, it } from "vitest";
import { asSickOutage } from "@/domain/sick-outage";
import type { ShiftEntry } from "@/domain/types";
import { calculateDailyWorkCredit } from "@/engine/daily-summary";
import { calculateMonthlySummary } from "@/engine/monthly-summary";
import {
  forecastProfile as profile,
  forecastShift,
} from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { reportEntries } from "@/features/report-export/report-entry-data";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import { buildMonthlyShiftTypeAnalysis } from "./analysis-metrics";
import { buildAnnualCoreReport } from "./annual-core-report";
import {
  needsCalendarSalaryInMonth,
  needsCalendarSalaryInYear,
} from "./calendar-salary-projection";

const saturday = "2026-12-12";
const monday = "2026-12-14";
function missed(overrides: Partial<ShiftEntry> = {}): ShiftEntry {
  const planned = forecastShift({ date: saturday, breakMinutes: 30, ...overrides });
  return forecastShift(asSickOutage(planned));
}

describe("Krankheitsausfall", () => {
  it.each([
    ["TRAINING", 450],
    ["VACATION", 462],
    ["FREE", 0],
  ] as const)("credits %s once as sick and never as vacation or training", (type, minutes) => {
    const fullDay = type !== "TRAINING";
    const entry = missed({
      date: monday,
      type,
      allDay: fullDay,
      startTime: fullDay ? null : "08:00",
      endTime: fullDay ? null : "16:00",
      breakMinutes: fullDay ? 0 : 30,
    });
    expect(calculateDailyWorkCredit(monday, [entry], profile)).toMatchObject({
      actualMinutes: minutes,
      sickMinutes: minutes,
      vacationMinutes: 0,
      trainingMinutes: 0,
      workMinutes: 0,
    });
  });
  it.each([saturday, monday, "2026-12-25", "2027-01-01"])(
    "credits the planned net night on %s without worked minutes",
    (date) => {
      const entries = [missed({ date })];
      expect(calculateDailyWorkCredit(date, entries, profile)).toMatchObject({
        actualMinutes: 570,
        sickMinutes: 570,
        workMinutes: 0,
        vacationMinutes: 0,
        minutesByType: { SICK: 570 },
      });
      expect(calculateMonthlySummary(date.slice(0, 7), entries, profile)).toMatchObject({
        actualMinutes: 570,
        sick: { minutes: 570, entryCount: 1 },
        work: { minutes: 0, entryCount: 0 },
      });
    },
  );
  it.each(["SICK", "VACATION"] as const)(
    "leaves standalone %s and earlier type conversions unchanged",
    (type) => {
      const missedShift = missed();
      const plannedShift = missedShift.absencePay!.plannedShift;
      const ordinary = { ...missedShift, type, absencePay: null };
      const converted = {
        ...ordinary,
        absencePay: { ...missedShift.absencePay!, plannedShift, sickRestore: undefined },
      };
      for (const entry of [ordinary, converted]) {
        expect(calculateDailyWorkCredit(saturday, [entry], profile).actualMinutes).toBe(0);
        expect(
          calculateDailyWorkCredit(monday, [{ ...entry, date: monday }], profile).actualMinutes,
        ).toBe(462);
      }
    },
  );
  it("does not top up short shifts or duplicate overlapping credits", () => {
    const first = missed({ date: monday, startTime: "06:00", endTime: "10:00", breakMinutes: 0 });
    const duplicate = { ...first, id: "missed-again" };
    const worked = forecastShift({
      id: "work",
      date: monday,
      startTime: "09:00",
      endTime: "11:00",
      breakMinutes: 0,
    });
    expect(calculateDailyWorkCredit(monday, [first], profile).sickMinutes).toBe(240);
    expect(calculateDailyWorkCredit(monday, [first, duplicate, worked], profile)).toMatchObject({
      actualMinutes: 300,
      workMinutes: 120,
      sickMinutes: 180,
    });
  });
  it("keeps allocations per missed shift separate from worked duties in analysis and exports", () => {
    const entries = [
      missed({ id: "early", startTime: "06:00", endTime: "10:00", breakMinutes: 0 }),
      missed({ id: "late", startTime: "15:00", endTime: "20:00" }),
      forecastShift({ id: "next", date: monday, breakMinutes: 30 }),
    ];
    const analysis = buildMonthlyShiftTypeAnalysis("2026-12", entries, profile);
    expect(buildAnnualCoreReport(2026, entries, profile)).toMatchObject({
      sickDays: 1,
      actualMinutes: 1080,
      workMinutes: 570,
    });
    expect(analysis.groups).toHaveLength(2);
    expect(analysis.groups?.find((g) => g.types.includes("SICK"))).toMatchObject({
      title: "Nachtdienst · Krank",
      count: 2,
      minutes: 510,
      entries: [
        { id: "early", minutes: 240 },
        { id: "late", minutes: 270 },
      ],
    });
    expect(
      reportEntries(entries, profile, bundledRuleResolver).map((row) => row.creditMinutes),
    ).toEqual([240, 270, 0]);
  });
  it("routes an affected month and year through TypeScript even without a tariff", () => {
    const entries = [missed()];
    const noTariff = { ...profile, tariff: null };
    expect(needsCalendarSalaryInMonth("2026-12", entries, noTariff)).toBe(true);
    expect(needsCalendarSalaryInYear(2026, entries, noTariff)).toBe(true);
    expect(needsCalendarSalaryInMonth("2026-11", entries, noTariff)).toBe(false);
    expect(
      needsCalendarSalaryInMonth("2026-12", [{ ...entries[0], deletedAt: "2026-12-11" }], noTariff),
    ).toBe(false);
  });
});
