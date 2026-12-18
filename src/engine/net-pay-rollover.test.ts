import { describe, expect, it } from "vitest";
import { settings } from "@/domain/net-pay-profile-test-fixtures";
import type { AnnualSalaryPayment } from "@/domain/annual-salary-payment";
import { calculateMonthlyNetPay } from "./net-pay";
import { addAnnualSalaryPayment } from "./net-pay-annual-payment";
import { calculateNetPaySocialInsurance, socialInsuranceRules } from "./net-pay-social-insurance";
import { calculateNetPayPension } from "./net-pay-pension";

const profile = settings().profile;
function pay(month: string, grossCents: number) {
  const result = calculateMonthlyNetPay(
    {
      month,
      profile,
      specialCases: [],
      amounts: {
        grossCents,
        taxableGrossCents: grossCents,
        socialInsuranceGrossCents: grossCents,
        regularMonthlySocialInsuranceGrossCents: grossCents,
      },
    },
    "FORECAST",
  );
  if (result.status !== "available") throw new Error(result.reason);
  return result;
}

describe("2027 payroll with transitional 2026 PAP", () => {
  it.each([
    ["2026-12", 581_250, 845_000, 13_950, 154_379, 510_245],
    ["2027-01", 637_500, 885_000, 17_213, 166_805, 497_819],
  ] as const)("separates all four branches in %s", (month, health, pension, care, total, net) => {
    const result = pay(month, 885_000);
    expect(result.socialInsurance).toMatchObject({
      healthBasisCents: health,
      pensionBasisCents: pension,
      careCents: care,
      totalCents: total,
    });
    expect(result.netCents).toBe(net);
    if (month === "2027-01") expect(result.ruleVersion).toBe(result.calculationBasis?.revision);
    expect(result.tax).toEqual(pay("2026-12", 885_000).tax);
  });

  it.each([581_250, 637_500, 885_000])("rounds on both sides of %i cents", (limit) => {
    for (const gross of [limit - 1, limit, limit + 1]) {
      const sv = pay("2027-01", gross).socialInsurance;
      const kv = Math.min(637_500, gross);
      const rv = Math.min(885_000, gross);
      expect(sv.healthCents).toBe(Math.round((kv * 730) / 10000) + Math.round((kv * 145) / 10000));
      expect(sv.careCents).toBe(Math.round((kv * 270) / 10000));
      expect(sv.pensionCents).toBe(Math.round((rv * 930) / 10000));
      expect(sv.unemploymentCents).toBe(Math.round((rv * 130) / 10000));
    }
  });

  it("uses the individual health rate, Saxony and the child discount cap", () => {
    const sv = calculateNetPaySocialInsurance(
      socialInsuranceRules(2027),
      700_000,
      {
        ...profile,
        isParent: true,
        childrenUnder25: 6,
        worksInSaxony: true,
        healthAdditionalRateBps: 320,
      },
      false,
    );
    expect(sv.healthAdditionalCents).toBe(10_200);
    expect(sv.careCents).toBe(8_288);
    expect(() => socialInsuranceRules(2028)).toThrow();
  });

  it.each([
    ["VBL_EAST", 500_000, 21_250, -21_250, -9977],
    ["KZVK", 500_000, 3750, -3750, -3750],
    ["KVBW_I", 500_000, 750, 0, 13_166],
    ["KVBW_II", 850_000, 3400, -1950, 33_450],
  ] as const)(
    "applies 2027 allowances and ordinary tariff rates for %s",
    (scheme, basis, employee, tax, sv) => {
      expect(calculateNetPayPension(2027, scheme, basis)).toMatchObject({
        employeeCents: employee,
        taxableAdjustmentCents: tax,
        socialInsuranceAdjustmentCents: sv,
      });
    },
  );

  function bonus(payoutMonth: string, grossCents: number): AnnualSalaryPayment {
    return { revision: 1, payoutMonth, grossCents, netBasis: { kind: "CONSTANT_PAY" } };
  }

  it("consumes prior bonuses against the joint KV/PV limit", () => {
    const base = pay("2027-11", 630_000);
    const result = addAnnualSalaryPayment(base, profile, [
      bonus("2027-05", 45_000),
      bonus("2027-11", 100_000),
    ]);
    expect(result.annualPayment?.netIncluded).toBe(true);
    // May uses min(450, 5 × 75) = 375 EUR. November has 11 × 75 − 375 = 450 EUR left.
    expect(result.pay.socialInsurance.careCents - base.socialInsurance.careCents).toBe(1215);
    expect(result.pay.socialInsurance.healthCents - base.socialInsurance.healthCents).toBe(3938);
  });

  it("keeps the first-quarter safeguard for the new joint KV/PV ceiling", () => {
    const base = pay("2027-01", 630_000);
    expect(
      addAnnualSalaryPayment(base, profile, [bonus(base.month, 7500)]).annualPayment?.netIncluded,
    ).toBe(true);
    expect(
      addAnnualSalaryPayment(base, profile, [bonus(base.month, 7501)]).annualPayment?.note,
    ).toContain("Märzklausel");
  });

  it("uses the combined payroll assessment and the new childless surcharge", () => {
    const base = pay("2027-11", 600_000);
    const result = addAnnualSalaryPayment(base, profile, [
      {
        ...bonus(base.month, 100_000),
        netBasis: {
          kind: "PAYROLL",
          socialInsuranceDays: 330,
          annualTaxableGrossCents: 7_200_000,
          healthAssessedCents: 6_600_000,
          pensionAssessedCents: 6_600_000,
        },
      },
    ]);
    expect(result.annualPayment?.netIncluded).toBe(true);
    expect(result.pay.socialInsurance.careCents - base.socialInsurance.careCents).toBe(2700);
  });
});
