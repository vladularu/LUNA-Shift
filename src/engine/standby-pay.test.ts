import { describe, expect, it } from "vitest";
import { newSpecialDuty } from "@/domain/special-duty";
import { newStandbyAgreement, type StandbyAgreement } from "@/domain/standby-agreement";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { forecastProfile, forecastShift } from "./net-pay-tvoed-forecast-test-fixtures";
import { automatedSettings } from "@/domain/net-pay-automation-test-fixtures";
import { payrollLegalCarrier } from "@/rules/payroll-catalog-test-fixtures";
import {
  EMBEDDED_REVIEWED_PACKAGE_IDS,
  EMBEDDED_REVIEWED_RULE_CATALOG,
} from "@/rules/embedded-reviewed-rules";
import { TVOED_STANDBY_PERIOD_MISSING } from "@/domain/special-duty-review";
import { bundledRuleResolver as resolver, createRuleResolver } from "@/rules/rule-resolver";
import { specialDutyTimeAccount } from "./special-duty-time-account";
import { calculateSpecialDutyPay } from "./special-duty-pay";
import { calculateStandbyPay } from "./standby-pay";
import { calculateMonthlyPayEstimate } from "./simple-pay";
import { calculateAutomaticNetPayForecast } from "./net-pay-automatic-forecast";
import { standbyHourlyRate } from "./standby-hourly-rate";

const base: UserProfile = { ...forecastProfile, tariff: null };
const profiles = {
  p: forecastProfile,
  e: {
    ...base,
    vkaETariff: { payGroup: "E9b", payLevel: 4, sector: "BT_K", tariffRegion: "OTHER" },
  },
  l: { ...base, tvlKrTariff: { payGroup: "KR8", payLevel: 4, universityRegion: "WEST" } },
  h: {
    ...base,
    federalState: "HE",
    tvhKrTariff: { payGroup: "KR8", payLevel: 4, fullTimeWeeklyMinutes: 2310 },
  },
  uk: { ...base, federalState: "BW", tvUkNursingTariff: { payGroup: "PUK8", payLevel: 4 } },
  training: {
    ...base,
    nursingTrainingTariff: { trainingYear: 1, sector: "BT_K", tariffRegion: "OTHER" },
  },
  tval: {
    ...base,
    tvalPflegeTariff: { trainingYear: 1, universityRegion: "WEST", employerScope: "SECTION_43" },
  },
} satisfies Record<string, UserProfile>;
function shift(
  family: StandbyAgreement["tariff"] = "TVOED_K",
  agreement: Partial<StandbyAgreement> = {},
  overrides: Partial<ShiftEntry> = {},
): ShiftEntry {
  return forecastShift({
    date: "2026-07-07",
    type: "CUSTOM",
    startTime: "06:00",
    endTime: "14:00",
    breakMinutes: 0,
    specialDuty: {
      ...newSpecialDuty("STANDBY", "06:00", "14:00", "Europe/Berlin"),
      version: 2,
      standbyLevel: family === "TVUK" ? "I" : family === "TVOED_K" ? "II" : "B",
      settlement: "PAY",
      standbyAgreement: {
        ...newStandbyAgreement(family),
        rule: "STANDARD",
        sequence: 1,
        payGroup: "KR_VI",
        ...agreement,
        ...(agreement.hourlyCents !== undefined ? { rateMode: "AGREED" as const } : {}),
      },
    },
    ...overrides,
  });
}

describe("dated standby remuneration", () => {
  it.each([
    ["TVöD-P", profiles.p, "TVOED_K", {}, 13101],
    ["TVöD-E", profiles.e, "TVOED_K", {}, 13916],
    ["TV-L", profiles.l, "TVL_43", {}, 10523],
    ["TV-H", profiles.h, "TVH_43", {}, 10733],
    ["TV-UK", profiles.uk, "TVUK", { hourlyCents: 2000 }, 13125],
    ["TVAöD", profiles.training, "TVOED_K", { hourlyCents: 1200 }, 6750],
    ["TVA-L", profiles.tval, "TVL_43", { hourlyCents: 1250 }, 4688],
  ] as const)(
    "deducts a thirty-minute duty-free break before valuation, gross and net for %s",
    (_name, profile, family, agreement, expected) => {
      const entry = shift(family, agreement, { breakMinutes: 30 });
      const before = JSON.stringify(entry);
      const line = calculateSpecialDutyPay("2026-07", [entry], profile, resolver)[0];
      expect(line.complete).toBe(true);
      expect(line.baseAmountCents).toBe(expected);
      expect(line.standbyPay?.actualMinutes).toBe(450);
      const pay = calculateMonthlyPayEstimate("2026-07", [entry], profile, null);
      const without = calculateMonthlyPayEstimate("2026-07", [], profile, null);
      expect(pay.available).toBe(true);
      expect(Math.round((pay.estimatedGrossAmount! - without.estimatedGrossAmount!) * 100)).toBe(
        expected,
      );
      const net = calculateAutomaticNetPayForecast(
        { month: "2026-07", profile, settings: automatedSettings(), shifts: [entry], pay },
        resolver,
      );
      expect(net.result.status).toBe("available");
      expect(JSON.stringify(entry)).toBe(before);
    },
  );

  it("calculates the December screenshot using net duty time before level II valuation", () => {
    expect(
      calculateStandbyPay(
        shift(
          "TVOED_K",
          {},
          {
            date: "2026-12-09",
            startTime: "08:00",
            endTime: "16:00",
            breakMinutes: 30,
          },
        ),
        profiles.p,
        resolver,
      ),
    ).toMatchObject({
      actualMinutes: 450,
      weightedMinutes: 337.5,
      cashAmountCents: 13101,
      notes: [],
    });
  });

  it("deducts a break from a wholly nocturnal period without inventing its position", () => {
    const entry = shift("TVOED_K", {}, { startTime: "22:00", endTime: "06:00", breakMinutes: 30 });
    expect(
      calculateStandbyPay(
        { ...entry, specialDuty: { ...entry.specialDuty!, endDay: 1 } },
        profiles.p,
        resolver,
      ),
    ).toMatchObject({
      actualMinutes: 450,
      weightedMinutes: 337.5,
      baseAmountCents: 13101,
      nightPremiumCents: 2620,
    });
  });

  it.each([
    ["2026-03-28", 390, 292.5, 11047, 2209],
    ["2026-10-24", 510, 382.5, 14847, 2969],
  ] as const)(
    "uses elapsed minutes and deducts the break once through clock change %s",
    (date, actualMinutes, weightedMinutes, baseAmountCents, nightPremiumCents) => {
      const entry = shift(
        "TVOED_K",
        {},
        { date, startTime: "22:00", endTime: "06:00", breakMinutes: 30 },
      );
      expect(
        calculateStandbyPay(
          { ...entry, specialDuty: { ...entry.specialDuty!, endDay: 1 } },
          profiles.p,
          resolver,
        ),
      ).toMatchObject({
        actualMinutes,
        weightedMinutes,
        baseAmountCents,
        nightPremiumCents,
      });
    },
  );

  it("reduces TV-UK deep-night pay and mandatory health leave by the same duty-free break", () => {
    const entry = shift(
      "TVUK",
      { hourlyCents: 2000 },
      { startTime: "02:00", endTime: "04:00", breakMinutes: 30 },
    );
    const pay = calculateStandbyPay(entry, profiles.uk, resolver);
    expect(pay).toMatchObject({
      actualMinutes: 90,
      baseAmountCents: 2100,
      overtimePremiumCents: 525,
      nightPremiumCents: 735,
      cashAmountCents: 3360,
    });
    expect(pay.weightedMinutes).toBeCloseTo(63, 8);
    expect(pay.mandatoryRestMinutes).toBeCloseTo(3.15);
    const off = calculateStandbyPay(
      {
        ...entry,
        specialDuty: {
          ...entry.specialDuty!,
          settlement: "TIME_OFF",
          standbyAgreement: { ...entry.specialDuty!.standbyAgreement!, timeOffMode: "WEIGHTED" },
        },
      },
      profiles.uk,
      resolver,
    );
    expect(off.cashAmountCents).toBe(315);
    expect(off.timeCreditMinutes).toBeCloseTo(94.5, 8);
    expect(off.mandatoryRestMinutes).toBeCloseTo(3.15);
  });

  it("deducts a break from Sunday time in TV-UK without subtracting it twice from leave", () => {
    const entry = shift(
      "TVUK",
      { hourlyCents: 2000, timeOffMode: "WEIGHTED" },
      { date: "2026-07-12", breakMinutes: 30 },
    );
    expect(calculateStandbyPay(entry, profiles.uk, resolver)).toMatchObject({
      weightedMinutes: 315,
      sundayPremiumCents: 4200,
      cashAmountCents: 17325,
    });
    expect(
      calculateStandbyPay(
        { ...entry, specialDuty: { ...entry.specialDuty!, settlement: "TIME_OFF" } },
        profiles.uk,
        resolver,
      ),
    ).toMatchObject({ cashAmountCents: 0, timeCreditMinutes: 519.75, notes: [] });
  });

  it.each([-30, 0.5, 480])(
    "does not calculate pay for invalid break duration %s",
    (breakMinutes) => {
      expect(
        calculateStandbyPay(shift("TVOED_K", {}, { breakMinutes }), profiles.p, resolver)
          .cashAmountCents,
      ).toBeNull();
    },
  );

  it("deducts breaks from holiday remuneration and factorized leave, without posting a balance", () => {
    const entry = shift(
      "TVOED_K",
      { timeOffMode: "FACTORIZED" },
      { date: "2026-12-25", breakMinutes: 30 },
    );
    expect(calculateStandbyPay(entry, profiles.p, resolver)).toMatchObject({
      actualMinutes: 450,
      weightedMinutes: 337.5,
      baseAmountCents: 13101,
      holidayPremiumCents: 3275,
      cashAmountCents: 16376,
    });
    expect(
      calculateStandbyPay(
        { ...entry, specialDuty: { ...entry.specialDuty!, settlement: "TIME_OFF" } },
        profiles.p,
        resolver,
      ),
    ).toMatchObject({
      timeCreditMinutes: 457.5,
      cashAmountCents: 0,
      notes: [],
    });
  });

  it("keeps an unspecified break open when relevant premium periods differ", () => {
    for (const entry of [
      shift("TVOED_K", {}, { startTime: "20:00", endTime: "22:00", breakMinutes: 30 }),
      {
        ...shift(
          "TVUK",
          { hourlyCents: 2000 },
          { startTime: "02:00", endTime: "05:00", breakMinutes: 30 },
        ),
      },
    ]) {
      const result = calculateStandbyPay(
        entry,
        entry.specialDuty!.standbyAgreement!.tariff === "TVUK" ? profiles.uk : profiles.p,
        resolver,
      );
      expect(result.cashAmountCents).toBeNull();
      expect(result.notes.join(" ")).toMatch(/Lage der Pause/);
    }
    const holiday = shift(
      "TVL_43",
      {},
      { date: "2026-04-30", startTime: "22:00", endTime: "06:00", breakMinutes: 30 },
    );
    expect(
      calculateStandbyPay(
        { ...holiday, specialDuty: { ...holiday.specialDuty!, endDay: 1 } },
        profiles.l,
        resolver,
      ).cashAmountCents,
    ).toBeNull();
  });

  it("ignores midnight and night boundaries that do not change a tariff's remuneration", () => {
    const entry = shift("TVL_43", {}, { startTime: "22:00", endTime: "06:00", breakMinutes: 30 });
    expect(
      calculateStandbyPay(
        { ...entry, specialDuty: { ...entry.specialDuty!, endDay: 1 } },
        profiles.l,
        resolver,
      ),
    ).toMatchObject({
      actualMinutes: 450,
      weightedMinutes: 225,
      cashAmountCents: 10523,
      notes: [],
    });
    const b = { ...profiles.p, tariff: { ...profiles.p.tariff!, sector: "BT_B" as const } };
    expect(
      calculateStandbyPay(shift("TVOED_B", {}, { breakMinutes: 30 }), b, resolver),
    ).toMatchObject({
      actualMinutes: 450,
      weightedMinutes: 225,
      cashAmountCents: 10058,
      notes: [],
    });
  });

  it("keeps an elapsed twenty-five-hour service unsupported even when a break brings net time below a day", () => {
    const entry = shift(
      "TVOED_K",
      {},
      { date: "2026-10-25", startTime: "00:00", endTime: "00:00", breakMinutes: 90 },
    );
    const result = calculateStandbyPay(
      { ...entry, specialDuty: { ...entry.specialDuty!, endDay: 1 } },
      profiles.p,
      resolver,
    );
    expect(result.actualMinutes).toBe(1410);
    expect(result.cashAmountCents).toBeNull();
    expect(result.notes.join(" ")).toMatch(/24 Stunden/);
  });
  it.each([
    ["TVöD-P", profiles.p, "TVOED_K", {}, 13974],
    ["TVöD-E", profiles.e, "TVOED_K", {}, 14844],
    ["TV-L", profiles.l, "TVL_43", {}, 11224],
    ["TV-H", profiles.h, "TVH_43", {}, 11448],
    ["TV-UK", profiles.uk, "TVUK", { hourlyCents: 2000 }, 14000],
    ["TVAöD", profiles.training, "TVOED_K", { hourlyCents: 1200 }, 7200],
    ["TVA-L", profiles.tval, "TVL_43", { hourlyCents: 1250 }, 5000],
  ] as const)(
    "integrates an agreed ordinary day into taxable gross and net for %s",
    (_name, profile, family, agreement, expected) => {
      const entry = shift(family, agreement);
      const line = calculateSpecialDutyPay("2026-07", [entry], profile, resolver)[0];
      expect(line.complete).toBe(true);
      expect(line.baseAmountCents).toBe(expected);
      expect(line.standbyPay?.actualMinutes).toBe(480);
      const pay = calculateMonthlyPayEstimate("2026-07", [entry], profile, null);
      const without = calculateMonthlyPayEstimate("2026-07", [], profile, null);
      expect(pay.available).toBe(true);
      expect(Math.round((pay.estimatedGrossAmount! - without.estimatedGrossAmount!) * 100)).toBe(
        expected,
      );
      const net = calculateAutomaticNetPayForecast(
        { month: "2026-07", profile, settings: automatedSettings(), shifts: [entry], pay },
        resolver,
      );
      expect(net.result.status).toBe("available");
      if (net.result.status !== "available") throw Error(net.result.reason);
      expect(net.result.classification.amounts.taxableGrossCents).toBe(
        Math.round(pay.estimatedGrossAmount! * 100),
      );
      expect(net.result.classification.shifts).toEqual([]);
    },
  );

  it("uses independent BT-K/BT-B tables and dated April, May and July transitions", () => {
    const rate = (
      date: string,
      profile: UserProfile,
      tariff: StandbyAgreement["tariff"],
      extra: Partial<StandbyAgreement> = {},
    ) =>
      standbyHourlyRate(
        date,
        profile,
        { ...newStandbyAgreement(tariff), rule: "STANDARD", payGroup: "KR_VI", ...extra },
        resolver,
      )?.cents;
    expect(rate("2026-04-30", profiles.p, "TVOED_K")).toBe(2266);
    expect(rate("2026-05-01", profiles.p, "TVOED_K")).toBe(2329);
    const b = { ...profiles.p, tariff: { ...profiles.p.tariff!, sector: "BT_B" as const } };
    expect(rate("2026-04-30", b, "TVOED_B")).toBe(2609);
    expect(rate("2026-05-01", b, "TVOED_B")).toBe(2682);
    expect(rate("2026-03-31", profiles.l, "TVL_43")).toBe(2729);
    expect(rate("2026-04-01", profiles.l, "TVL_43")).toBe(2806);
    const east = {
      ...profiles.l,
      tvlKrTariff: { ...profiles.l.tvlKrTariff!, universityRegion: "EAST" as const },
    };
    expect(rate("2026-04-01", east, "TVL_43")).toBe(2702);
    expect(rate("2026-06-30", profiles.h, "TVH_43")).toBe(2778);
    expect(rate("2026-07-01", profiles.h, "TVH_43")).toBe(2862);
    expect(rate("2026-07-01", { ...profiles.p, weeklyMinutes: 1200 }, "TVOED_K")).toBe(2329);
  });

  it("requires a deliberate BT-B employee/worker table assignment", () => {
    const e = {
      ...profiles.e,
      vkaETariff: { ...profiles.e.vkaETariff!, payGroup: "E8" as const, sector: "BT_B" as const },
    };
    const rate = (payGroup: string | null) =>
      standbyHourlyRate(
        "2026-07-07",
        e,
        { ...newStandbyAgreement("TVOED_B"), rule: "STANDARD", payGroup },
        resolver,
      )?.cents;
    expect(rate(null)).toBeUndefined();
    expect(rate("E8")).toBe(2576);
    expect(rate("WORKER_E8")).toBe(2666);
    expect(rate("E15")).toBeUndefined();
  });

  it.each([
    [1, 5000],
    [8, 5000],
    [9, 6000],
    [12, 6000],
    [13, 7000],
  ])("keeps ordinal %s explicit and applies its monthly band", (sequence, bps) => {
    const result = calculateStandbyPay(shift("TVL_43", { sequence }), profiles.l, resolver);
    expect(result.factorBasisPoints).toBe(bps);
    expect(
      calculateStandbyPay(shift("TVL_43", { sequence: null }), profiles.l, resolver)
        .cashAmountCents,
    ).toBeNull();
  });

  it("distinguishes the special care factors from ordinary level I/A", () => {
    const k = shift("TVOED_K", { rule: "CARE" });
    const entry = { ...k, specialDuty: { ...k.specialDuty!, standbyLevel: "I" as const } };
    const result = calculateStandbyPay(entry, profiles.p, resolver);
    expect(result.weightedMinutes).toBeCloseTo(136.8);
    expect(result.baseAmountCents).toBe(5310);
    const b = { ...profiles.p, tariff: { ...profiles.p.tariff!, sector: "BT_B" as const } };
    const bs = shift("TVOED_B", { rule: "CARE", sequence: 9 });
    expect(calculateStandbyPay(bs, b, resolver).factorBasisPoints).toBe(4000);
  });

  it("separates weighted and factorized leave without paying both", () => {
    const entry = shift("TVOED_K", { timeOffMode: "WEIGHTED" });
    const weighted = {
      ...entry,
      specialDuty: {
        ...entry.specialDuty!,
        standbyLevel: "I" as const,
        settlement: "TIME_OFF" as const,
      },
    };
    const before = JSON.stringify(weighted);
    expect(calculateStandbyPay(weighted, profiles.p, resolver)).toMatchObject({
      actualMinutes: 480,
      weightedMinutes: 288,
      timeCreditMinutes: 288,
      cashAmountCents: 0,
      notes: [],
    });
    const factored = {
      ...weighted,
      specialDuty: {
        ...weighted.specialDuty!,
        standbyAgreement: {
          ...weighted.specialDuty!.standbyAgreement!,
          timeOffMode: "FACTORIZED" as const,
        },
      },
    };
    expect(calculateStandbyPay(factored, profiles.p, resolver).timeCreditMinutes).toBe(296);
    expect(JSON.stringify(weighted)).toBe(before);
  });

  it("adds TV-L holiday percentage points while BT-B has no holiday premium", () => {
    const l = calculateStandbyPay(
      shift("TVL_43", {}, { date: "2026-05-01" }),
      profiles.l,
      resolver,
    );
    expect(l).toMatchObject({
      weightedMinutes: 360,
      cashAmountCents: 16836,
      holidayPremiumCents: 0,
    });
    expect(l.notes).toEqual([]);
    expect(l.payrollTrace).toBeUndefined();
    const b = { ...profiles.p, tariff: { ...profiles.p.tariff!, sector: "BT_B" as const } };
    expect(
      calculateStandbyPay(shift("TVOED_B", {}, { date: "2026-05-01" }), b, resolver),
    ).toMatchObject({
      weightedMinutes: 240,
      cashAmountCents: 10728,
      holidayPremiumCents: 0,
      notes: [],
    });
  });

  it("keeps TV-UK health leave and the mandatory additional night cash distinct", () => {
    const entry = shift("TVUK", { hourlyCents: 2000 }, { startTime: "22:00", endTime: "06:00" });
    const overnight = { ...entry, specialDuty: { ...entry.specialDuty!, endDay: 1 } };
    expect(calculateStandbyPay(overnight, profiles.uk, resolver)).toMatchObject({
      cashAmountCents: 17080,
      mandatoryRestMinutes: 16.8,
      timeCreditMinutes: 16.8,
    });
    const off = {
      ...overnight,
      specialDuty: {
        ...overnight.specialDuty!,
        settlement: "TIME_OFF" as const,
        standbyAgreement: {
          ...overnight.specialDuty!.standbyAgreement!,
          timeOffMode: "WEIGHTED" as const,
        },
      },
    };
    expect(calculateStandbyPay(off, profiles.uk, resolver)).toMatchObject({
      cashAmountCents: 840,
      timeCreditMinutes: 504,
      mandatoryRestMinutes: 16.8,
    });
  });

  it("uses elapsed night minutes through the autumn clock change", () => {
    const entry = shift(
      "TVOED_K",
      {},
      { date: "2026-10-24", startTime: "20:00", endTime: "08:00" },
    );
    const result = calculateStandbyPay(
      { ...entry, specialDuty: { ...entry.specialDuty!, endDay: 1 } },
      profiles.p,
      resolver,
    );
    expect(result).toMatchObject({
      actualMinutes: 780,
      weightedMinutes: 585,
      nightPremiumCents: 3494,
    });
  });

  it("uses the reviewed TVöD standby rate in January and March but leaves April open", () => {
    for (const date of ["2027-01-05", "2027-03-02"]) {
      const entry = shift("TVOED_K", {}, { date, breakMinutes: 30 });
      expect(calculateStandbyPay(entry, profiles.p, resolver)).toMatchObject({
        cashAmountCents: 13101,
        weightedMinutes: 337.5,
        notes: [],
      });
    }
  });

  it("keeps unconfirmed facts, conflicts and unsupported intervals open", () => {
    for (const entry of [
      shift("TVOED_K", { rule: "UNKNOWN" }),
      shift("TVOED_K", {}, { date: "2027-04-05" }),
    ])
      expect(calculateStandbyPay(entry, profiles.p, resolver).cashAmountCents).toBeNull();
    expect(
      calculateStandbyPay(shift(), { ...profiles.p, vkaETariff: profiles.e.vkaETariff }, resolver)
        .cashAmountCents,
    ).toBeNull();
    expect(calculateStandbyPay(shift("TVL_43"), profiles.p, resolver).cashAmountCents).toBeNull();
    expect(
      calculateStandbyPay(shift("TVOED_K"), profiles.training, resolver).cashAmountCents,
    ).toBeNull();
  });
});

describe("TVöD-Bereitschaftstabelle ab April 2027", () => {
  const bP: UserProfile = { ...profiles.p, tariff: { ...profiles.p.tariff!, sector: "BT_B" } };
  const bE: UserProfile = {
    ...profiles.e,
    vkaETariff: { ...profiles.e.vkaETariff, sector: "BT_B" },
  };
  const generic = "Die Bereitschaftsgruppe oder das vereinbarte Stundenentgelt fehlt.";
  it("uses the active snapshot for dated columns, sources and the last payable day", () => {
    const carrier = payrollLegalCarrier();
    const make = () =>
      createRuleResolver(
        { ...EMBEDDED_REVIEWED_RULE_CATALOG, legal: [carrier] },
        EMBEDDED_REVIEWED_PACKAGE_IDS,
      );
    const before = make();
    const policy = carrier.rules.payrollPolicy;
    policy.duty.vka[1].source = "Testanlage {part} / {part}";
    policy.duty.vka.push({ from: "2027-04-01", column: 2, source: "Testanlage {part}" });
    policy.duty.tvoedTableEnd = "2027-04-15";
    policy.duty.sources.TVOED_K.standby = "Testanlage G";
    for (const table of Object.values(policy.standby.vka)) {
      for (const row of Object.values(table)) row.push(row[1] + 100);
    }
    const after = make();
    expect(
      standbyHourlyRate(
        "2026-07-15",
        profiles.p,
        { ...newStandbyAgreement("TVOED_K"), rule: "STANDARD", payGroup: "KR_VI" },
        after,
      )?.source,
    ).toBe("Testanlage BT-K / BT-K");
    const monthly = (date: string, rules: typeof before) =>
      calculateMonthlyPayEstimate(
        date.slice(0, 7),
        [shift("TVOED_K", {}, { date })],
        profiles.p,
        null,
        undefined,
        undefined,
        rules,
      );
    const missing = { available: false, specialDutyNotes: [TVOED_STANDBY_PERIOD_MISSING] };
    expect(monthly("2027-04-15", before)).toMatchObject(missing);
    expect(monthly("2027-04-15", after)).toMatchObject({
      available: true,
      specialDutyBreakdowns: [
        { complete: true, source: "Testanlage G", hourlyCents: 2429, baseAmountCents: 14574 },
      ],
    });
    expect(monthly("2027-04-16", after)).toMatchObject(missing);
    expect(monthly("2027-03-31", after).specialDutyBreakdowns?.[0].hourlyCents).toBe(2329);
    expect(monthly("2027-04-15", before)).toMatchObject(missing);
  });

  it.each([
    [profiles.p, "TVOED_K"],
    [profiles.e, "TVOED_K"],
    [bP, "TVOED_B"],
    [bE, "TVOED_B"],
  ] as const)(
    "distinguishes the missing table from an incomplete agreement for %o",
    (profile, family) => {
      const duty = shift(family, { payGroup: "E9b" });
      expect(
        calculateStandbyPay({ ...duty, date: "2027-03-31" }, profile, resolver).cashAmountCents,
      ).toBeGreaterThan(0);
      for (const date of ["2027-04-01", "2027-12-31"]) {
        const [line] = calculateSpecialDutyPay(
          date.slice(0, 7),
          [{ ...duty, date }],
          profile,
          resolver,
        );
        expect(line).toMatchObject({
          complete: false,
          baseAmountCents: null,
          notes: [
            "Für Bereitschaftsdienste ab April 2027 liegt LUNA noch keine TVöD-Tabelle vor. Die Vergütung bleibt offen.",
          ],
        });
      }
    },
  );

  it.each([null, "E8"])(
    "keeps the input hint for a missing or mismatched BT-B group %s",
    (payGroup) => {
      const duty = shift("TVOED_B", { payGroup }, { date: "2027-04-01" });
      expect(calculateStandbyPay(duty, bE, resolver).notes).toEqual([generic]);
    },
  );

  it("distinguishes a missing agreed rate, an existing rate and training", () => {
    const missing = shift("TVOED_K", { rateMode: "AGREED" }, { date: "2027-04-01" });
    const agreed = shift("TVOED_K", { hourlyCents: 2500 }, { date: "2027-04-01" });
    expect(calculateStandbyPay(missing, profiles.p, resolver).notes).toEqual([generic]);
    expect(calculateStandbyPay(agreed, profiles.p, resolver)).toMatchObject({
      cashAmountCents: null,
      notes: [
        "Dein Stundensatz ist hinterlegt. Für die Berechnung fehlt LUNA noch die TVöD-Tarifgrundlage für diesen Zeitraum.",
      ],
    });
    expect(calculateStandbyPay(missing, profiles.training, resolver).notes[0]).toContain(
      "Für deine Ausbildung",
    );
  });
});

describe("Sonderdienste zum Jahreswechsel 2026/27", () => {
  function standby() {
    const entry = shift("TVOED_K", { timeOffMode: "WEIGHTED" });
    return {
      ...entry,
      date: "2026-12-31",
      startTime: "21:00",
      endTime: "07:00",
      specialDuty: { ...entry.specialDuty!, endDay: 1 },
    };
  }

  it.each([
    ["2026-12", 180, 1048, 0, 6288],
    ["2027-01", 420, 2096, 3057, 17380],
  ] as const)(
    "rechnet nur die Stunden und Zuschläge aus %s ab",
    (month, minutes, night, holiday, cash) => {
      const entry = standby();
      const [line] = calculateSpecialDutyPay(month, [entry, entry], profiles.p, resolver);
      expect(line).toMatchObject({
        complete: true,
        durationMinutes: minutes,
        baseAmountCents: cash,
        standbyPay: {
          actualMinutes: minutes,
          weightedMinutes: minutes * 0.75,
          nightPremiumCents: night,
          holidayPremiumCents: holiday,
        },
      });
      const pay = calculateMonthlyPayEstimate(month, [entry], profiles.p, null);
      expect(pay.specialDutyAmount).toBe(cash / 100);
      const net = calculateAutomaticNetPayForecast(
        { month, profile: profiles.p, settings: automatedSettings(), shifts: [entry], pay },
        resolver,
      ).result;
      if (net.status !== "available") throw Error(net.reason);
      const amounts = net.classification.amounts;
      expect(amounts.grossCents - amounts.taxableGrossCents).toBe(night + holiday);
      expect(entry.date).toBe("2026-12-31");
      expect(entry.specialDuty.endDay).toBe(1);
    },
  );

  it("verteilt eine Pause über Mitternacht einmal und lässt eine unbekannte Pausenlage offen", () => {
    const entry = standby();
    for (const [month, minutes, credit] of [
      ["2026-12", 165, 148.5],
      ["2027-01", 405, 431.4375],
    ] as const) {
      expect(
        calculateSpecialDutyPay(month, [{ ...entry, breakMinutes: 30 }], profiles.p, resolver)[0]
          .complete,
      ).toBe(false);
      const paused = {
        ...entry,
        breakMinutes: 30,
        specialDuty: {
          ...entry.specialDuty,
          version: 3 as const,
          breakStart: 1425,
          settlement: "TIME_OFF" as const,
        },
      };
      const time = specialDutyTimeAccount(month, [paused], profiles.p, resolver);
      expect(time.lines[0]).toMatchObject({ recordedMinutes: minutes, creditedMinutes: credit });
    }
  });

  it("endet um Mitternacht ohne Buchung im Januar und sperrt nicht geprüfte Folgejahre", () => {
    const entry = { ...standby(), endTime: "00:00" };
    expect(calculateSpecialDutyPay("2027-01", [entry], profiles.p, resolver)).toHaveLength(0);
    expect(
      calculateSpecialDutyPay("2026-12", [entry], profiles.p, resolver)[0].baseAmountCents,
    ).toBe(6288);
    const next = { ...standby(), date: "2027-12-31" };
    for (const month of ["2027-12", "2028-01"])
      expect(calculateSpecialDutyPay(month, [next], profiles.p, resolver)[0].complete).toBe(false);
  });

  it.each([
    ["TVL_43", profiles.l, "2027-02-28", 2806],
    ["TVL_43", profiles.l, "2027-03-01", 2862],
    [
      "TVL_43",
      { ...profiles.l, tvlKrTariff: { ...profiles.l.tvlKrTariff, universityRegion: "EAST" } },
      "2027-03-01",
      2756,
    ],
    ["TVH_43", profiles.h, "2027-09-30", 2862],
    ["TVH_43", profiles.h, "2027-10-01", 2942],
    ["TVUK", profiles.uk, "2027-11-30", 2600],
    ["TVUK", profiles.uk, "2027-12-01", 2634],
    ["TVL_43", profiles.tval, "2027-12-31", 1250],
    ["TVOED_K", profiles.training, "2027-01-01", 1250],
  ] as const)("verwendet %s im richtigen Tabellenzeitraum", (family, profile, date, expected) => {
    const extra =
      profile === profiles.training || profile === profiles.tval ? { hourlyCents: 1250 } : {};
    const s = shift(family, extra, { date });
    expect(calculateStandbyPay(s, profile, resolver).hourlyCents).toBe(expected);
  });

  it("ordnet die 12-Stunden-Pauschale dem Starttag und den Einsatz dem Neujahr zu", () => {
    const entry = forecastShift({
      date: "2026-12-31",
      type: "CUSTOM",
      startTime: "18:00",
      endTime: "06:00",
      breakMinutes: 0,
      specialDuty: {
        ...newSpecialDuty("ON_CALL", "18:00", "06:00", "Europe/Berlin"),
        endDay: 1,
        settlement: "PAY",
        calloutsComplete: true,
        callouts: [
          {
            kind: "ON_SITE",
            departure: 1500,
            start: 1515,
            end: 1545,
            returned: 1560,
            breakMinutes: 0,
          },
        ],
      },
    });
    const result = (month: string, profile: UserProfile) =>
      calculateSpecialDutyPay(month, [entry], profile, resolver)[0];
    for (const [profile, dec, jan] of [
      [profiles.p, 4806, 0],
      [profiles.l, 4842, 0],
      [profiles.h, 4908, 0],
      [profiles.uk, 2438, 2438],
    ] as const) {
      const first = result("2026-12", profile);
      expect(first).toMatchObject({ complete: true, baseAmountCents: dec });
      expect(first.calloutPay).toBeUndefined();
      expect(result("2027-01", profile)).toMatchObject({
        complete: true,
        baseAmountCents: jan,
        calloutPay: { paidMinutes: profile === profiles.uk ? 180 : 60 },
      });
    }
    const cross = {
      ...entry,
      specialDuty: {
        ...entry.specialDuty!,
        callouts: [
          {
            kind: "ON_SITE" as const,
            departure: 1425,
            start: 1430,
            end: 1450,
            returned: 1460,
            breakMinutes: 0,
          },
        ],
      },
    };
    for (const month of ["2026-12", "2027-01"])
      expect(calculateSpecialDutyPay(month, [cross], profiles.p, resolver)[0].complete).toBe(false);
  });
});
