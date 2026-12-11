import { describe, expect, it } from "vitest";
import {
  captureEmploymentProfile,
  decodeEmploymentPayload,
  encodeEmploymentPayload,
  employmentProfileAt,
} from "@/domain/employment-history";
import type { OwnRemunerationConfiguration } from "@/domain/own-remuneration";
import {
  remunerationDataFromLegacy,
  type DatedRemunerationProfile,
} from "@/domain/remuneration-profile";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { automatedSettings } from "@/domain/net-pay-automation-test-fixtures";
import { projectSalaryPayment } from "./salary-payment";
import { DEFAULT_SALARY_PAYMENT_PREFERENCES } from "@/domain/salary-payment";
import { bundledRuleResolver as resolver } from "@/rules/rule-resolver";
import { prepareAutomaticNetPay } from "@/features/salary/automatic-net-pay-preparation";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS } from "./simple-pay";
import { manualSalaryGross, ownSalaryMonthPay } from "./manual-salary-gross";

const stamp = "2026-01-01T00:00:00.000Z";
const baseline: UserProfile = {
  federalState: "NW",
  holidayRegion: "NONE",
  weeklyMinutes: 2_310,
  timeZone: "Europe/Berlin",
  tariff: null,
  manualMonthlyGrossCents: 345_000,
  regularRotatingNightWork: null,
  sundayHolidayWorkEligible: null,
  allEmploymentWorkRecorded: null,
  createdAt: stamp,
  updatedAt: stamp,
};
const configuration: OwnRemunerationConfiguration = {
  base: { kind: "monthly", personalCents: 345_000, partialMonth: "unconfirmed" },
  percentageBasisHourlyCents: 2_200,
  timePremiums: {
    combination: "add",
    rules: [
      {
        id: "saturday",
        type: "saturday",
        window: { startMinute: 780, endMinute: 0 },
        rate: { kind: "hourly", centsPerHour: 200 },
      },
      { id: "sunday", type: "sunday", window: null, rate: { kind: "percent", basisPoints: 4_000 } },
      {
        id: "holiday",
        type: "holiday",
        window: null,
        rate: { kind: "percent", basisPoints: 6_000 },
      },
      {
        id: "night",
        type: "night",
        window: { startMinute: 1_320, endMinute: 360 },
        rate: { kind: "percent", basisPoints: 2_000 },
      },
    ],
  },
  overtime: null,
  fixedAllowances: [
    {
      id: "role",
      title: "Funktionszulage",
      monthlyCents: 7_500,
      validFrom: "1900-01-01",
      validTo: null,
      partialMonth: "unconfirmed",
    },
  ],
  specialPayments: [],
};
function historyEntry(profile: UserProfile, from: string | null): DatedRemunerationProfile {
  return {
    data: remunerationDataFromLegacy(profile),
    employment: captureEmploymentProfile(profile),
    effectiveFrom: from,
    revision: 1,
    createdAt: stamp,
    updatedAt: stamp,
  };
}
function profile(config = configuration): UserProfile {
  return {
    ...baseline,
    ownRemuneration: config,
    employmentTimeline: [
      historyEntry(baseline, null),
      historyEntry({ ...baseline, ownRemuneration: config }, "2026-12-01"),
    ],
  };
}
function shift(id: string, date: string, startTime: string, endTime: string): ShiftEntry {
  return {
    id,
    kind: "SHIFT",
    date,
    startTime,
    endTime,
    breakMinutes: 0,
    title: "Arbeitsdienst",
    type: "NIGHT",
    templateId: null,
    color: "#123456",
    symbol: "N",
    note: null,
    overtimeMinutes: 0,
    tariffOvertimeConfirmed: false,
    holidayPremiumMode: "WITH_TIME_OFF",
    revision: 1,
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
  };
}

describe("Manuelle Gehaltszuschläge", () => {
  it("adds shift premiums and fixed allowances to gross with independent month boundaries", () => {
    const december = manualSalaryGross(
      "2026-12",
      [
        shift("sat", "2026-12-12", "12:00", "15:00"),
        shift("sun", "2026-12-13", "10:00", "14:00"),
        shift("night", "2026-12-31", "22:00", "06:00"),
      ],
      profile(),
    );
    expect(december).toMatchObject({
      complete: true,
      premiumCents: 4_800,
      allowanceCents: 7_500,
      knownGrossCents: 357_300,
    });
    const january = manualSalaryGross(
      "2027-01",
      [shift("night", "2026-12-31", "22:00", "06:00")],
      profile(),
    );
    // New Year's Day receives both the night and the holiday premium under “Zusammenrechnen”.
    expect(january).toMatchObject({
      premiumCents: 10_560,
      allowanceCents: 7_500,
    });
    expect(manualSalaryGross("2026-11", [], profile())).toBeNull();
  });

  it("applies the highest matching premium and pays a fixed allowance without shifts", () => {
    const highest = profile({
      ...configuration,
      timePremiums: { ...configuration.timePremiums!, combination: "highest" },
    });
    expect(
      manualSalaryGross("2027-01", [shift("night", "2026-12-31", "22:00", "06:00")], highest),
    ).toMatchObject({ premiumCents: 7_920 });
    expect(manualSalaryGross("2027-01", [], highest)).toMatchObject({
      knownGrossCents: 352_500,
      premiumCents: 0,
    });
  });

  it("uses the established backup payload and resolves rules from the selected historic period", () => {
    const original = profile().employmentTimeline![1];
    const raw = JSON.parse(encodeEmploymentPayload(original.data, original.employment));
    expect(raw.employment).not.toHaveProperty("ownRemuneration");
    const restored = { ...original, ...decodeEmploymentPayload(raw) };
    const loaded = { ...profile(), employmentTimeline: [historyEntry(baseline, null), restored] };
    expect(employmentProfileAt(loaded, "2026-11-30").ownRemuneration).toBeNull();
    expect(employmentProfileAt(loaded, "2026-12-01").ownRemuneration).toEqual(configuration);
  });
});

describe("Eigenes Gehalt im gemeinsamen Prognosepfad", () => {
  it("uses fixed allowances in the gross and classifies only eligible hours in the net forecast", () => {
    const month = "2026-12";
    const entries = [
      shift("sat", "2026-12-12", "12:00", "15:00"),
      shift("sun", "2026-12-13", "10:00", "14:00"),
      shift("holiday", "2026-12-25", "10:00", "14:00"),
      shift("night", "2026-12-31", "22:00", "06:00"),
    ];
    const forecast = prepareAutomaticNetPay(
      month,
      automatedSettings(month),
      profile(),
      {
        entries,
        resolver,
        tariffDecisions: [],
        workPatternSettings: DEFAULT_TVOED_WORK_PATTERN_SETTINGS,
      },
      {
        preferences: DEFAULT_SALARY_PAYMENT_PREFERENCES,
        perspective: "PAYOUT",
        sourceSettings: [],
      },
    );
    expect(forecast.result).toMatchObject({
      status: "available",
      classification: {
        amounts: { grossCents: 362_580, regularMonthlySocialInsuranceGrossCents: 352_500 },
        shifts: expect.arrayContaining([
          expect.objectContaining({ shiftId: "sat", paidPremiumCents: 400, taxFreeCents: 0 }),
          expect.objectContaining({ shiftId: "sun", paidPremiumCents: 3520, taxFreeCents: 3520 }),
          expect.objectContaining({
            shiftId: "holiday",
            paidPremiumCents: 5280,
            taxFreeCents: 5280,
          }),
          expect.objectContaining({ shiftId: "night", paidPremiumCents: 880, taxFreeCents: 880 }),
        ]),
      },
    });
  });
  it("stores hourly pay and calculates only paid minutes of the selected month", () => {
    const hourly = {
      ...configuration,
      percentageBasisHourlyCents: null,
      base: { kind: "hourly" as const, centsPerHour: 2200 },
    };
    const hourlyProfile: UserProfile = {
      ...profile(),
      manualMonthlyGrossCents: null,
      ownRemuneration: hourly,
      employmentTimeline: [
        historyEntry(
          { ...baseline, manualMonthlyGrossCents: null, ownRemuneration: hourly },
          "2026-11-01",
        ),
      ],
    };
    const row = hourlyProfile.employmentTimeline![0];
    const restored = decodeEmploymentPayload(
      JSON.parse(encodeEmploymentPayload(row.data, row.employment)),
    );
    expect(restored.employment?.ownRemuneration?.base).toEqual(hourly.base);
    expect(
      ownSalaryMonthPay(
        "2026-12",
        [
          { ...shift("long", "2026-12-19", "12:00", "16:00"), breakMinutes: 30 },
          shift("carry", "2026-11-30", "22:00", "02:00"),
        ],
        hourlyProfile,
        resolver,
      ),
    ).toMatchObject({
      available: true,
      personalBaseAmount: 121,
      allowanceAmount: 75,
      ownSalary: { basis: "hourly" },
      shiftBreakdowns: expect.arrayContaining([
        expect.objectContaining({ shiftId: "carry", netMinutes: 120 }),
      ]),
    });
  });
});

it("uses the last monthly base and allowance as full amounts and keeps payout dates separate", () => {
  const changed: OwnRemunerationConfiguration = {
    ...configuration,
    base: { kind: "monthly", personalCents: 350_000, partialMonth: "unconfirmed" },
    fixedAllowances: configuration.fixedAllowances.map((item) => ({
      ...item,
      monthlyCents: 10_000,
    })),
  };
  const employee: UserProfile = {
    ...baseline,
    manualMonthlyGrossCents: 350_000,
    ownRemuneration: changed,
    employmentTimeline: [
      historyEntry({ ...baseline, ownRemuneration: configuration }, "2026-09-01"),
      historyEntry(
        { ...baseline, manualMonthlyGrossCents: 350_000, ownRemuneration: changed },
        "2026-10-15",
      ),
    ],
  };
  const entries = [
    { ...shift("september", "2026-09-13", "10:00", "15:00"), breakMinutes: 60 },
    shift("october", "2026-10-18", "10:00", "12:00"),
  ];
  const preferences = {
    ...DEFAULT_SALARY_PAYMENT_PREFERENCES,
    periods: [
      {
        effectiveMonth: "2026-09",
        delays: {
          PREMIUMS: 1,
          MONTHLY_ALLOWANCE: 1,
          HOURLY_ALLOWANCE: 0,
          OVERTIME: 0,
          SPECIAL_DUTY: 0,
        } as const,
      },
    ],
  };
  const payout = (month: string) =>
    projectSalaryPayment({
      month,
      preferences,
      perspective: "PAYOUT",
      source: (claimMonth) => ({
        month: claimMonth,
        shifts: entries.filter((entry) => entry.date.startsWith(claimMonth)),
        profile: employee,
        pay: ownSalaryMonthPay(claimMonth, entries, employee, resolver)!,
      }),
    });
  expect(payout("2026-10")).toMatchObject({
    pay: { available: true, personalBaseAmount: 3500, estimatedGrossAmount: 3610.2 },
    issues: [],
  });
  expect(payout("2026-11")).toMatchObject({
    pay: {
      available: true,
      personalBaseAmount: 3500,
      timePremiumAmount: 17.6,
      allowanceAmount: 100,
      estimatedGrossAmount: 3617.6,
    },
    issues: [],
  });
  const result = prepareAutomaticNetPay("2026-10", automatedSettings("2026-10"), employee, {
    entries,
    resolver,
    tariffDecisions: [],
    workPatternSettings: DEFAULT_TVOED_WORK_PATTERN_SETTINGS,
  });
  expect(result.result).toMatchObject({
    status: "available",
    classification: { amounts: { grossCents: 361760 } },
  });
});

it.each([false, true])(
  "uses a full monthly base after changes to own premiums and a later allowance deletion (%s)",
  (includeAllowance) => {
    const initial = {
      ...configuration,
      timePremiums: null,
      fixedAllowances: includeAllowance ? configuration.fixedAllowances : [],
    };
    const changed = { ...configuration, fixedAllowances: initial.fixedAllowances };
    const current = { ...changed, fixedAllowances: [] };
    const employee: UserProfile = {
      ...baseline,
      ownRemuneration: current,
      employmentTimeline: [
        historyEntry(
          { ...baseline, ownRemuneration: includeAllowance ? initial : null },
          "2026-09-01",
        ),
        historyEntry({ ...baseline, ownRemuneration: changed }, "2026-10-15"),
        historyEntry({ ...baseline, ownRemuneration: current }, "2026-12-15"),
      ],
    };
    const entries = [
      shift("early", "2026-10-11", "10:00", "12:00"),
      shift("late", "2026-10-18", "10:00", "12:00"),
      shift("november", "2026-11-08", "10:00", "12:00"),
    ];
    const allowance = includeAllowance ? 75 : 0;
    expect(ownSalaryMonthPay("2026-10", entries, employee, resolver)).toMatchObject({
      available: true,
      personalBaseAmount: 3450,
      timePremiumAmount: 17.6,
      allowanceAmount: allowance,
    });
    const preferences = {
      ...DEFAULT_SALARY_PAYMENT_PREFERENCES,
      periods: [
        {
          effectiveMonth: "2026-09",
          delays: {
            PREMIUMS: 1,
            MONTHLY_ALLOWANCE: 1,
            HOURLY_ALLOWANCE: 1,
            OVERTIME: 1,
            SPECIAL_DUTY: 1,
          } as const,
        },
      ],
    };
    const september = automatedSettings("2026-09");
    for (const month of ["2026-10", "2026-11"]) {
      const forecast = prepareAutomaticNetPay(
        month,
        automatedSettings(month),
        employee,
        {
          entries,
          resolver,
          tariffDecisions: [],
          workPatternSettings: DEFAULT_TVOED_WORK_PATTERN_SETTINGS,
        },
        {
          preferences,
          perspective: "PAYOUT",
          sourceSettings: [
            { settings: september, revision: 1, createdAt: stamp, updatedAt: stamp },
          ],
        },
      );
      expect(forecast.result, month).toMatchObject({ status: "available" });
    }
    expect(ownSalaryMonthPay("2026-12", entries, employee, resolver)?.allowanceAmount).toBe(0);
  },
);

it("uses the closing full amount for a changed monthly salary without any extras", () => {
  const opening = { ...baseline, ownRemuneration: null };
  const employee: UserProfile = {
    ...opening,
    manualMonthlyGrossCents: 350_000,
    employmentTimeline: [
      historyEntry(opening, "2026-09-01"),
      historyEntry({ ...opening, manualMonthlyGrossCents: 350_000 }, "2026-10-15"),
    ],
  };
  expect(ownSalaryMonthPay("2026-10", [], employee, resolver)).toMatchObject({
    available: true,
    personalBaseAmount: 3500,
    estimatedGrossAmount: 3500,
  });
});
