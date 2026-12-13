import { describe, expect, it } from "vitest";

import { EMPTY_ABSENCE_PAY, type AbsencePayFacts } from "@/domain/absence-pay";
import type { WorkingTimeTargetContext } from "@/domain/working-time-target";
import { calculateDailyWorkCredit, standaloneSickMinutes } from "@/engine/daily-summary";
import { calculateMonthlySummary } from "@/engine/monthly-summary";
import {
  forecastProfile as profile,
  forecastShift,
} from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS as workPatternSettings } from "@/engine/simple-pay";
import { reportEntries } from "@/features/report-export/report-entry-data";
import { salaryMonthInput } from "@/features/salary/salary-month-input";
import { bundledRuleResolver as resolver } from "@/rules/rule-resolver";
import { buildMonthlyShiftTypeAnalysis } from "./analysis-metrics";
import {
  needsCalendarSalaryInMonth,
  needsCalendarSalaryInYear,
} from "./calendar-salary-projection";

const sunday = "2026-12-13";
function sick(date: string, day: AbsencePayFacts["day"]) {
  return forecastShift({
    id: date,
    date,
    type: "SICK",
    title: "Krank",
    allDay: true,
    startTime: null,
    endTime: null,
    breakMinutes: 0,
    absencePay: { ...EMPTY_ABSENCE_PAY, day },
  });
}

function payFor(day: ReturnType<typeof sick>) {
  const history = ["2026-09-06", "2026-10-04", "2026-11-08"].map((date) =>
    forecastShift({ date, id: date, allDay: false }),
  );
  return salaryMonthInput("2026-12", profile, {
    entries: [...history, day],
    tariffDecisions: [],
    workPatternSettings,
    resolver,
  }).pay;
}

describe("Eigenständiger Krank-Eintrag", () => {
  it.each(["2026-12-12", sunday, "2026-12-14", "2026-12-25"])(
    "übernimmt den geplanten Tag für Zeit und U/K am %s",
    (date) => {
      const paid = sick(date, "PAID");
      expect(calculateDailyWorkCredit(date, [paid], profile)).toMatchObject({
        actualMinutes: 462,
        workMinutes: 0,
        sickMinutes: 462,
      });
      expect(payFor(paid).absencePayAmount).toBeGreaterThan(0);
      const free = sick(date, "FREE");
      expect(calculateDailyWorkCredit(date, [free], profile).actualMinutes).toBe(0);
      expect(payFor(free).absencePayDays ?? []).toHaveLength(0);
    },
  );
  it("verwendet den Durchschnitt der gültigen Viertagewoche auch im Bericht", () => {
    const context: WorkingTimeTargetContext = {
      days: [],
      periods: [
        {
          validFrom: "2026-12-01",
          validTo: null,
          weeklyMinutes: 1800,
          federalState: "NW",
          holidayRegion: "NONE",
          tariff: { kind: "CUSTOM" },
          model: { kind: "FIXED_WEEK", weekdayMinutes: [480, 480, 420, 420, 0, 0, 0] },
        },
      ],
    };
    const dated = {
      ...profile,
      weeklyMinutes: 1800,
      workingTimeTarget: { status: "ready" as const, notices: [], context },
    };
    const entries = [sick(sunday, "PAID")];
    expect(standaloneSickMinutes(sunday, dated)).toBe(450);
    expect(standaloneSickMinutes("2026-11-29", dated)).toBe(360);
    expect(calculateMonthlySummary("2026-12", entries, dated).actualMinutes).toBe(450);
    expect(
      calculateMonthlySummary("2026-12", entries, profile, resolver, context).actualMinutes,
    ).toBe(450);
    expect(reportEntries(entries, dated, resolver)[0].creditMinutes).toBe(450);
    expect(buildMonthlyShiftTypeAnalysis("2026-12", entries, dated).groups?.[0].minutes).toBe(450);
  });
  it("erhält Altbestände und Urlaub an einem Sonntag", () => {
    const historical = sick(sunday, "AUTO");
    const vacation = { ...sick(sunday, "PAID"), type: "VACATION" as const };
    for (const entry of [historical, vacation]) {
      expect(calculateDailyWorkCredit(sunday, [entry], profile).actualMinutes).toBe(0);
    }
  });
  it("schützt geleistete Arbeit und ordnet die restliche Zeit nur einmal zu", () => {
    const work = forecastShift({
      date: sunday,
      type: "EARLY",
      startTime: "06:00",
      endTime: "10:00",
      breakMinutes: 0,
    });
    const paid = sick(sunday, "PAID");
    const entries = [work, { ...paid, id: "duplicate" }, paid];
    expect(calculateDailyWorkCredit(sunday, entries, profile)).toMatchObject({
      workMinutes: 240,
      actualMinutes: 462,
      sickMinutes: 222,
    });
    expect(reportEntries(entries, profile, resolver).map((entry) => entry.creditMinutes)).toEqual([
      0, 0, 222,
    ]);
  });
  it.each(["PAID", "FREE"] as const)("nutzt die Kalenderrechnung ohne Tarif für %s", (status) => {
    const entries = [sick(sunday, status)];
    const noTariff = { ...profile, tariff: null };
    expect(needsCalendarSalaryInMonth("2026-12", entries, noTariff)).toBe(true);
    expect(needsCalendarSalaryInYear(2026, entries, noTariff)).toBe(true);
    expect(needsCalendarSalaryInMonth("2026-11", entries, noTariff)).toBe(false);
  });
  it("bestätigt mit dem geplanten Arbeitstag keine Fortzahlung nach sechs Wochen", () => {
    const paid = sick(sunday, "PAID");
    const pay = payFor({
      ...paid,
      absencePay: { ...paid.absencePay!, eventStart: "2026-11-01" },
    });
    expect(pay.absencePayNotes?.[0]).toContain("sechs Wochen");
    expect(pay.absencePayDays ?? []).toHaveLength(0);
  });
});
