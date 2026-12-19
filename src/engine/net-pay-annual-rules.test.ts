import { describe, expect, it } from "vitest";
import data from "../../modules/luna-engine/rust/src/net/annual_rules.json";
import { findNetPayRules, netPayRuleCatalog } from "./net-pay-annual-rules";
import { calculateNetPayPension } from "./net-pay-pension";
import {
  NET_PAY_PENSION_RULES_2026,
  NET_PAY_PENSION_RULES_2027,
} from "./net-pay-pension-rules-2026";
import { NET_PAY_RULES_2026, socialInsuranceRules } from "./net-pay-social-insurance";

describe("annual net payroll catalog shared with Rust", () => {
  it("preserves the historical exports, independent and immutable for each year", () => {
    expect(socialInsuranceRules(2026)).toBe(NET_PAY_RULES_2026);
    expect(findNetPayRules(2026)?.pensions).toBe(NET_PAY_PENSION_RULES_2026);
    expect(findNetPayRules(2027)?.pensions).toBe(NET_PAY_PENSION_RULES_2027);
    for (const year of data) {
      const current = findNetPayRules(year.basis.payrollYear)!;
      expect(current).toEqual(year);
      expect(Object.isFrozen(current.basis)).toBe(true);
      expect(Object.isFrozen(current.socialInsurance)).toBe(true);
      expect(Object.isFrozen(current.pensions)).toBe(true);
      expect(Object.values(current.pensions).every(Object.isFrozen)).toBe(true);
    }
    expect(NET_PAY_PENSION_RULES_2026.VBL_WEST).not.toBe(NET_PAY_PENSION_RULES_2027.VBL_WEST);
  });

  it("rejects duplicate years, an unsupported PAP and a verified forecast", () => {
    const [verified, forecast] = data;
    expect(netPayRuleCatalog.safeParse([verified, verified]).success).toBe(false);
    for (const override of [{ rulesYear: 2027 }, { status: "VERIFIED" }, { payrollYear: 2028 }]) {
      const basis = { ...forecast.basis, ...override };
      expect(netPayRuleCatalog.safeParse([verified, { ...forecast, basis }]).success).toBe(false);
    }
  });

  it("rejects incomplete or invalid contribution tables", () => {
    const [year] = data;
    const invalid = [
      { socialInsurance: { ...year.socialInsurance, healthRateBps: -1 } },
      { socialInsurance: { ...year.socialInsurance, pensionMonthlyLimitCents: 845001 } },
      { pensions: { ...year.pensions, VBL_WEST: undefined } },
      { pensions: { ...year.pensions, KZVK: { ...year.pensions.KZVK, employeeBps: 0 } } },
      {
        pensions: {
          ...year.pensions,
          EZVK_KARLSRUHE: { ...year.pensions.EZVK_KARLSRUHE, sharedCapitalBps: 10 },
        },
      },
    ];
    for (const patch of invalid) {
      expect(netPayRuleCatalog.safeParse([{ ...year, ...patch }]).success).toBe(false);
    }
  });

  it.each([2025, 2028])("does not default pension rules for %i", (year) => {
    expect(findNetPayRules(year)).toBeUndefined();
    expect(() => calculateNetPayPension(year, "KZVK", 500_000)).toThrow(RangeError);
    expect(() => calculateNetPayPension(year, "NONE", 500_000)).toThrow(RangeError);
  });
});
