import annualRules from "../../../modules/luna-engine/rust/src/report/financial/annual_salary_rules.json";
import { payrollLegalCarrier } from "@/rules/payroll-catalog-test-fixtures";
import { createRuleResolver, bundledRuleResolver } from "@/rules/rule-resolver";
import {
  EMBEDDED_REVIEWED_RULE_CATALOG,
  EMBEDDED_REVIEWED_PACKAGE_IDS,
  embeddedReviewedRuleResolver,
} from "@/rules/embedded-reviewed-rules";
import { describe, expect, it } from "vitest";
import { annualSalaryProposal, annualSalaryProposalResultSteps } from "./annual-salary-proposal";
import { forecastProfile } from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS } from "@/engine/simple-pay";
import type { UserProfile } from "@/domain/types";

const context = {
  entries: [],
  tariffDecisions: [],
  workPatternSettings: DEFAULT_TVOED_WORK_PATTERN_SETTINGS,
  resolver: bundledRuleResolver,
};
const ordinary = { ...forecastProfile, tariff: null };
describe("dated and reviewable tariff amount proposals", () => {
  it.each<readonly [string, UserProfile, number, readonly string[]]>([
    ["TVöD P8", forecastProfile, 9000, ["2026-07", "2026-08", "2026-09"]],
    [
      "TVöD P9",
      { ...forecastProfile, tariff: { ...forecastProfile.tariff!, payGroup: "P9" } },
      8500,
      ["2026-07", "2026-08", "2026-09"],
    ],
    [
      "TVöD E7 Krankenhaus",
      {
        ...ordinary,
        vkaETariff: { payGroup: "E7", payLevel: 4, sector: "BT_K", tariffRegion: "OTHER" },
      },
      9000,
      ["2026-07", "2026-08", "2026-09"],
    ],
    [
      "TV-L KR12",
      { ...ordinary, tvlKrTariff: { payGroup: "KR12", payLevel: 4, universityRegion: "WEST" } },
      7435,
      ["2026-07", "2026-08", "2026-09"],
    ],
    [
      "TV-H KR8",
      { ...ordinary, tvhKrTariff: { payGroup: "KR8", payLevel: 4, fullTimeWeeklyMinutes: 2310 } },
      9000,
      ["2026-07", "2026-08", "2026-09"],
    ],
    [
      "TV-UK",
      { ...ordinary, tvUkNursingTariff: { payGroup: "PUK7", payLevel: 4 } },
      8800,
      ["2026-07", "2026-08", "2026-09"],
    ],
    [
      "TVAöD",
      {
        ...ordinary,
        nursingTrainingTariff: { trainingYear: 2, sector: "BT_K", tariffRegion: "OTHER" },
      },
      9000,
      ["2026-08", "2026-09", "2026-10"],
    ],
    [
      "TVA-L",
      { ...ordinary, tvalPflegeTariff: { trainingYear: 2, universityRegion: "WEST" } },
      9500,
      ["2026-11"],
    ],
  ])("uses the proper rate and reference period for %s", (_, profile, rate, months) => {
    const proposal = annualSalaryProposal(2026, profile, context);
    expect(proposal).not.toBeNull();
    expect(proposal?.rateBasisPoints).toBe(rate);
    expect(proposal?.referenceMonths).toEqual(months);
    expect(proposal!.grossCents).toBeGreaterThan(0);
    expect(proposal?.note).toContain("vollem Jahresanspruch");
  });
  it("rejects a conflicting 2027 profile even if just one tariff has a confirmed rate", () => {
    const profile: UserProfile = {
      ...forecastProfile,
      tvlKrTariff: { payGroup: "KR12", payLevel: 4, universityRegion: "WEST" },
    };
    const steps = annualSalaryProposalResultSteps(2027, profile, {
      ...context,
      resolver: embeddedReviewedRuleResolver,
    });
    expect(steps.next()).toEqual({
      done: true,
      value: { proposal: null, issue: { code: "SALARY_BASIS_CONFLICT" } },
    });
  });
  it("recalculates the same profile when a new catalog changes reference months and rates", () => {
    const profile: UserProfile = {
      ...ordinary,
      tvUkNursingTariff: { payGroup: "PUK7", payLevel: 4 },
    };
    const carrier = payrollLegalCarrier();
    const make = () => ({
      ...context,
      resolver: createRuleResolver(
        { ...EMBEDDED_REVIEWED_RULE_CATALOG, legal: [carrier] },
        EMBEDDED_REVIEWED_PACKAGE_IDS,
      ),
    });
    const first = make();
    const row = carrier.rules.payrollPolicy.annualSalary
      .reverse()
      .find((rule) => rule.field === "tvUkNursingTariff")!;
    row.months = [8, 9];
    row.bands[0].rateBps = 9100;
    const second = make();
    expect(annualSalaryProposal(2027, profile, first)?.grossCents).toBe(389400);
    expect(annualSalaryProposal(2027, profile, second)).toMatchObject({
      grossCents: 402675,
      referenceMonths: ["2027-08", "2027-09"],
    });
    expect(annualSalaryProposal(2027, profile, first)?.grossCents).toBe(389400);
  });
  it("keeps the dated catalog unambiguous and every reference month valid", () => {
    for (const rule of annualRules) {
      expect(rule.firstYear).toBeLessThanOrEqual(rule.lastYear);
      expect(
        annualRules.filter(
          (other) =>
            other.field === rule.field &&
            other.firstYear <= rule.lastYear &&
            other.lastYear >= rule.firstYear,
        ),
      ).toHaveLength(1);
      expect(rule.months.length).toBeGreaterThan(0);
      expect(new Set(rule.months).size).toBe(rule.months.length);
      expect(rule.months.every((m) => Number.isInteger(m) && m >= 1 && m <= 12)).toBe(true);
      expect(rule.bands.length).toBeGreaterThan(0);
      let previous = 0;
      for (const row of rule.bands) {
        expect(row.through ?? Infinity).toBeGreaterThan(previous);
        previous = row.through ?? Infinity;
        expect(Number.isInteger(row.rateBps) && row.rateBps > 0 && row.rateBps <= 10000).toBe(true);
      }
    }
  });
  it.each<readonly [UserProfile, number, number]>([
    [
      { ...ordinary, tvlKrTariff: { payGroup: "KR12", payLevel: 4, universityRegion: "WEST" } },
      541296,
      7435,
    ],
    [
      { ...ordinary, tvalPflegeTariff: { trainingYear: 2, universityRegion: "WEST" } },
      156670,
      9500,
    ],
    [{ ...ordinary, tvUkNursingTariff: { payGroup: "PUK7", payLevel: 4 } }, 442500, 8800],
  ])(
    "prices only confirmed 2027 reference periods for %o",
    (profile, basisCents, rateBasisPoints) => {
      const reviewed = { ...context, resolver: embeddedReviewedRuleResolver };
      expect(annualSalaryProposal(2027, profile, reviewed)).toMatchObject({
        basisCents,
        rateBasisPoints,
        grossCents: Math.round((basisCents * rateBasisPoints) / 10000),
      });
      expect(annualSalaryProposal(2028, profile, reviewed)).toBeNull();
    },
  );
  it("leaves unverified years, uncovered groups and private agreements manual", () => {
    expect(annualSalaryProposal(2027, forecastProfile, context)).toBeNull();
    expect(
      annualSalaryProposal(2026, { ...ordinary, manualMonthlyGrossCents: 400_000 }, context),
    ).toBeNull();
    expect(
      annualSalaryProposal(
        2026,
        {
          ...ordinary,
          tvhKrTariff: { payGroup: "KR13", payLevel: 4, fullTimeWeeklyMinutes: 2310 },
        },
        context,
      ),
    ).toBeNull();
  });
  it("never derives a personal tariff proposal from active test data, including assessment lookback", () => {
    expect(
      annualSalaryProposal(2026, forecastProfile, { ...context, testMonths: ["2026-05"] }),
    ).toBeNull();
  });
});
