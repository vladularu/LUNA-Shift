import { describe, expect, it } from "vitest";
import calendar from "../../modules/luna-engine/rust/tests/support/holidays-2027.json";
import { FEDERAL_STATES, type FederalState, type HolidayRegion } from "@/domain/types";
import type { TargetProfilePeriod, WorkingTimeTargetContext } from "@/domain/working-time-target";
import { embeddedReviewedRuleResolver } from "@/rules/embedded-reviewed-rules";
import { bundledRuleResolver, createRuleResolver } from "@/rules/rule-resolver";
import { getPublicHolidays } from "./holidays";
import { calculateMonthlyWorkingTimeTarget as calculate } from "./working-time-target";
import { createWorkingTimeCalculationProfile as project } from "./working-time-calculation-profile";
import { work } from "./remuneration-test-fixtures";
import { tvlProfile } from "./tvl-shift-work-test-fixtures";
import { getTvlKrUniversityFullTimeMinutes } from "./simple-tvl-kr-pay";

const period: TargetProfilePeriod = {
  validFrom: "2026-01-01",
  validTo: null,
  weeklyMinutes: 2310,
  federalState: "SN",
  holidayRegion: "NONE",
  model: {
    kind: "ROTATING_FIVE_IN_SEVEN",
    monthlyReference: "WEEKDAYS_ONE_FIFTH",
    sevenDayShiftPlanConfirmed: true,
  },
  tariff: { kind: "TVOED_K", version: "2026-01-01", scopeConfirmed: true },
};
function planned(periods: TargetProfilePeriod[], days: WorkingTimeTargetContext["days"] = []) {
  return {
    ...work,
    workingTimeTarget: {
      status: "ready" as const,
      mode: "FORECAST" as const,
      notices: [],
      context: { periods, days },
    },
  };
}
describe.each([
  ["reviewed", embeddedReviewedRuleResolver],
  ["fallback", bundledRuleResolver],
] as const)("%s calendar in 2027", (_, resolver) => {
  it.each(FEDERAL_STATES)("matches the complete independent calendar in %s", (state) => {
    const dates = (region: HolidayRegion) =>
      getPublicHolidays(2027, state, resolver, region).map((h) => h.date.slice(5));
    const base = [...calendar.nationwide, ...calendar.states[state]].sort();
    // Gregorian controls independent of the app calendar and its holiday rules.
    const weekdays = [21, 20, 23, 22, 21, 22, 22, 22, 22, 21, 22, 23];
    for (const [index, count] of weekdays.entries()) {
      const month = String(index + 1).padStart(2, "0");
      const holidays = base
        .filter((d) => d.startsWith(month + "-"))
        .map((d) => new Date("2027-" + d + "T12:00Z").getUTCDay());
      const special = month === "12" ? 2 : 0;
      const rotating = planned([{ ...period, federalState: state }]);
      const fixed = planned([
        {
          ...period,
          federalState: state,
          weeklyMinutes: 1500,
          tariff: { kind: "TVOED_B", version: "2026-01-01", scopeConfirmed: true },
          model: { kind: "FIXED_WEEK", weekdayMinutes: [300, 300, 300, 300, 300, 0, 0] },
        },
      ]);
      expect(calculate("2027-" + month, rotating, resolver).targetMinutes).toBe(
        (count - special - holidays.filter((d) => d !== 0).length) * 462,
      );
      expect(calculate("2027-" + month, fixed, resolver).targetMinutes).toBe(
        (count - special - holidays.filter((d) => d !== 0 && d !== 6).length) * 300,
      );
    }
    expect(dates("NONE")).toEqual(base);
    expect(dates("UNKNOWN")).toEqual(base);
    for (const [region, extra] of Object.entries(calendar.regions)) {
      expect(dates(region as HolidayRegion)).toEqual(
        region.startsWith(state + "_") ? [...base, ...extra].sort() : base,
      );
    }
  });
  it("uses the workplace applicable on Corpus Christi and requires explicit regional evidence", () => {
    const regional = { ...period, holidayRegion: "SN_FRONLEICHNAM" as const };
    const may = (p: TargetProfilePeriod[]) => calculate("2027-05", planned(p), resolver);
    expect(
      may([
        { ...period, validTo: "2027-05-26" },
        { ...regional, validFrom: "2027-05-27" },
      ]).targetMinutes,
    ).toBe(17 * 462);
    expect(
      may([
        { ...regional, validTo: "2027-05-26" },
        { ...period, validFrom: "2027-05-27" },
      ]).targetMinutes,
    ).toBe(18 * 462);
    expect(may([{ ...period, holidayRegion: "UNKNOWN" }]).targetMinutes).toBeNull();
    expect(
      calculate(
        "2027-08",
        planned([{ ...period, federalState: "BY", holidayRegion: "BY_AUGSBURG" }]),
        resolver,
      ).targetMinutes,
    ).toBe(22 * 462);
  });
});
it.each([false, true])(
  "respects the training youth guard (%s) before the university reference",
  (youth) => {
    const training = {
      ...east,
      tvlKrTariff: null,
      tvalPflegeTariff: {
        trainingYear: 2 as const,
        universityRegion: "EAST" as const,
        employerScope: "SECTION_43" as const,
      },
    };
    const result = calculate("2027-01", project(training, null, [], "ready", [], youth));
    expect(result.targetMinutes).toBeNull();
    expect(result.notices.some((n) => n.code === "TVL_EAST_UNIVERSITY_WEEK_EXCEEDED")).toBe(!youth);
    expect(result.notices.some((n) => n.code === "TRAINING_YOUTH_TARGET_UNSUPPORTED")).toBe(youth);
  },
);
it("preserves explicit catalogs and historical exceptions", () => {
  expect(
    createRuleResolver({ tariff: [], legal: [], holiday: [] }).resolveHoliday("2027-05-27").ok,
  ).toBe(false);
  expect(getPublicHolidays(2028, "BE").some((h) => h.date === "2028-06-17")).toBe(true);
  expect(calculate("2026-05", planned([period])).targetMinutes).toBeNull();
});
it.each(["TVOED_K", "TVOED_B", "TVL_KR"] as const)(
  "distinguishes Saturday work, roster-free and Sunday for %s",
  (kind) => {
    const p = {
      ...period,
      tariff: {
        kind,
        version: kind === "TVL_KR" ? "2026-02-14" : "2026-01-01",
        scopeConfirmed: true,
      },
    };
    const roster = (date: string, free: boolean, elsewhere: boolean) =>
      calculate(date.slice(0, 7), work, bundledRuleResolver, {
        periods: [p],
        days: [
          {
            date,
            rosterStatus: "FINAL",
            disposition: free ? "ROSTER_FREE" : "WORK_REQUIRED",
            mustWorkElsewhere: elsewhere,
            lostMinutes: null,
          },
        ],
      }).statutoryReductionMinutes;
    expect(roster("2027-05-01", false, false)).toBe(kind === "TVL_KR" ? 0 : 462);
    expect(roster("2027-12-25", true, true)).toBe(462);
    expect(roster("2027-12-25", true, false)).toBe(0);
    expect(roster("2027-12-26", true, true)).toBe(0);
    expect(roster("2027-10-03", false, false)).toBe(0);
  },
);
it("changes hours and model without retroactively changing the earlier period", () => {
  const p = planned([
    { ...period, validTo: "2027-07-15" },
    {
      ...period,
      validFrom: "2027-07-16",
      weeklyMinutes: 1500,
      model: { kind: "FIXED_WEEK", weekdayMinutes: [300, 300, 300, 300, 300, 0, 0] },
    },
  ]);
  expect(calculate("2027-07", p).targetMinutes).toBe(11 * 462 + 11 * 300);
});
const east = {
  ...work,
  federalState: "BB" as FederalState,
  tariff: null,
  weeklyMinutes: 2400,
  tvlKrTariff: {
    payGroup: "KR8" as const,
    payLevel: 4 as const,
    universityRegion: "EAST" as const,
  },
};
it("flags a stale university week only from January without writing back or scaling part-time", () => {
  const before = JSON.stringify(east);
  const profile = project(east, null, []);
  expect(calculate("2026-12", profile).targetMinutes).toBe(19 * 480);
  const stale = calculate("2027-01", profile);
  expect(stale.targetMinutes).toBeNull();
  expect(
    stale.notices.filter((n) => n.code === "TVL_EAST_UNIVERSITY_WEEK_EXCEEDED").map((n) => n.date),
  ).toEqual(["2027-01-01"]);
  expect(getTvlKrUniversityFullTimeMinutes("2027-01-01", "EAST")).toBe(2370);
  for (const weeklyMinutes of [2370, 1800, 1200]) {
    expect(calculate("2027-01", project({ ...east, weeklyMinutes }, null, [])).targetMinutes).toBe(
      (20 * weeklyMinutes) / 5,
    );
  }
  expect(JSON.stringify(east)).toBe(before);
});
it("uses the dated university selection, never an eastern state or generic EAST alone", () => {
  const old = tvlProfile();
  const s = old.data.selection;
  if (s.kind !== "tariff") throw new Error("Missing test selection");
  const entry = (effectiveFrom: string, region: string, weeklyMinutes: number) => ({
    ...old,
    effectiveFrom,
    data: { ...old.data, weeklyMinutes, selection: { ...s, region } },
  });
  const prior = entry("2026-04-01", "EAST_UNIVERSITY_HOSPITAL", 2400);
  const current = {
    ...east,
    tvlKrTariff: { ...east.tvlKrTariff, universityRegion: "WEST" as const },
  };
  const p = project(current, null, [prior, entry("2027-02-01", "WEST_38_5", 2310)]);
  expect(calculate("2027-01", p).targetMinutes).toBeNull();
  expect(calculate("2027-02", p).targetMinutes).toBe(20 * 462);
  expect(
    calculate("2027-01", project(east, null, [entry("2026-04-01", "EAST", 2400)])).targetMinutes,
  ).toBe(20 * 480);
  expect(
    calculate(
      "2027-01",
      project(east, null, [prior, entry("2027-01-01", "EAST_UNIVERSITY_HOSPITAL", 2370)]),
    ).targetMinutes,
  ).toBe(20 * 474);
});
