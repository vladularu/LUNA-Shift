import { describe, expect, it } from "vitest";
import annualNet from "../../modules/luna-engine/rust/src/net/annual_rules.json";
import annualSalary from "../../modules/luna-engine/rust/src/report/financial/annual_salary_rules.json";
import duty from "../../modules/luna-engine/rust/src/pay/duty_policy.json";
import review from "../../modules/luna-engine/rust/src/compliance/tariff/review.json";
import standby from "../engine/standby-tables.json";
import legal from "../../rules/packages/reviewed/de-arbzg-care/2026-01-youth-r2.json";
import manifest from "../../rules/examples/manifest.valid.json";
import tariff from "../../rules/examples/tariff-package.valid.json";
import { validateManifest, validateRuleCatalog, validateRulePackage } from "./validation";

const policy = {
  version: 1,
  revision: "synthetic-v1",
  annualNet,
  annualSalary,
  duty,
  review,
  standby,
};

function carrier(snapshot: unknown) {
  return {
    ...legal,
    engineContractVersion: 20,
    rules: { ...legal.rules, payrollPolicy: snapshot },
  };
}

describe("payroll policy engine contract 20", () => {
  it("accepts a complete snapshot, preserving legacy packages", () => {
    expect(validateRulePackage(legal).ok).toBe(true);
    expect(validateRulePackage(carrier(policy)).ok).toBe(true);
    expect(validateRulePackage({ ...carrier(policy), engineContractVersion: 10 }).ok).toBe(false);
    expect(validateRulePackage({ ...legal, engineContractVersion: 20 }).ok).toBe(false);
    expect(validateRulePackage({ ...tariff, engineContractVersion: 20 }).ok).toBe(false);
    const descriptors = manifest.packages.map((pkg) =>
      pkg.kind === "TARIFF" ? { ...pkg, engineContractVersion: 20 } : pkg,
    );
    expect(validateManifest({ ...manifest, packages: descriptors }).ok).toBe(false);
  });

  it("accepts synthetic future salary, duty, standby and review periods using existing formulas", () => {
    const next = structuredClone(policy);
    next.annualSalary.push({ ...next.annualSalary[0], firstYear: 2028, lastYear: 2029 });
    next.duty.reviewedUntil = "2028-12-31";
    next.duty.tvh.push({ ...next.duty.tvh[2], from: "2028-01-01", column: 3 });
    for (const rates of Object.values(next.standby.tvh)) rates.push(5000);
    next.review.until.TVH_KR = "2028-12-31";
    next.annualNet[0].socialInsurance.healthMonthlyLimitCents += 1000;
    expect(validateRulePackage(carrier(next)).ok).toBe(true);
  });

  it.each<[string, (p: typeof policy) => void]>([
    [
      "lost historical group",
      (p) => {
        p.annualSalary[2].bands = [{ through: 1, rateBps: 9000 }];
      },
    ],
    [
      "lost TV-H group",
      (p) => {
        p.annualSalary[5].bands[1].through = 11;
      },
    ],
    [
      "lost historical rate",
      (p) => {
        p.duty.tvh[0].from = "2026-06-01";
      },
    ],
    [
      "shorter review",
      (p) => {
        p.review.until.TVUK = "2027-01-01";
      },
    ],
    [
      "shorter duty coverage",
      (p) => {
        p.duty.tvoedTableEnd = "2026-12-31";
      },
    ],
    [
      "duty history cutoff",
      (p) => {
        p.duty.sources.TVOED_K.version = "2026-02-01";
      },
    ],
    ["unknown parameter", (p) => Object.assign(p.duty, { formula: "custom" })],
    ["incomplete snapshot", (p) => Reflect.deleteProperty(p, "standby")],
    [
      "unknown schema version",
      (p) => {
        p.version = 2;
      },
    ],
    [
      "unsupported PAP",
      (p) => {
        p.annualNet[1].basis.rulesYear = 2027;
      },
    ],
    [
      "wrong status",
      (p) => {
        p.annualNet[1].basis.status = "VERIFIED";
      },
    ],
    [
      "unknown rule version",
      (p) => {
        p.annualNet[0].ruleVersion = "another-pap";
      },
    ],
    [
      "missing payroll year",
      (p) => {
        p.annualNet.pop();
      },
    ],
    [
      "invalid insurer rates",
      (p) => {
        p.annualNet[1].socialInsurance.careChildDiscountBps = 9000;
      },
    ],
    [
      "missing pension",
      (p) => {
        Reflect.deleteProperty(p.annualNet[0].pensions, "KZVK");
      },
    ],
    [
      "overlapping annual salary intervals",
      (p) => {
        p.annualSalary.push(p.annualSalary[0]);
      },
    ],
    [
      "missing historical salary interval",
      (p) => {
        p.annualSalary[1].lastYear = 2026;
      },
    ],
    [
      "disordered reference months",
      (p) => {
        p.annualSalary[0].months.reverse();
      },
    ],
    [
      "unbounded first band",
      (p) => {
        p.annualSalary[2].bands.reverse();
      },
    ],
    [
      "invalid calendar date",
      (p) => {
        p.review.from = "2026-02-31";
      },
    ],
    [
      "invalid review interval",
      (p) => {
        p.review.until.TVUK = "2025-12-31";
      },
    ],
    [
      "missing rate column",
      (p) => {
        p.standby.tvh.KR_III.pop();
      },
    ],
    [
      "unknown pay group",
      (p) => {
        Object.assign(p.standby.tvh, { KR_NEW: [1, 2, 3] });
      },
    ],
    [
      "duplicate eastern column",
      (p) => {
        p.duty.tvl[0].eastColumn = 0;
      },
    ],
    [
      "ambiguous duty periods",
      (p) => {
        p.duty.tvh[0].from = p.duty.tvh[1].from;
      },
    ],
    [
      "duplicate source",
      (p) => {
        p.standby._sources.push(p.standby._sources[0]);
      },
    ],
    [
      "missing duty family",
      (p) => {
        Reflect.deleteProperty(p.duty.sources, "TVUK");
      },
    ],
  ])("rejects %s", (_, mutate) => {
    const copy = structuredClone(policy);
    mutate(copy);
    expect(validateRulePackage(carrier(copy)).ok).toBe(false);
  });

  it("rejects two policy carriers even with different package identities", () => {
    const first = carrier(policy);
    const result = validateRuleCatalog(manifest, [first, { ...first, versionId: "test-next" }]);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.issues).toContainEqual(
        expect.objectContaining({ code: "AMBIGUOUS_PAYROLL_POLICY" }),
      );
  });
});
