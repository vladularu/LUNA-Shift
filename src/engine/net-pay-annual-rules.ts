import type { RuleResolver } from "@/rules/rule-resolver";
import { z } from "zod";
import {
  NET_PAY_PENSION_OPTIONS,
  netPayPensionMaxOwnRate,
} from "../domain/net-pay-pension-schemes";
import data from "../../modules/luna-engine/rust/src/net/annual_rules.json";

// Complete snapshots, never inherit changes from another payroll year.
// Sources: docs/netto-jahreswechsel-2027.md (PNOG forecast only),
// docs/brutto-netto-zusatzversorgung-erweiterung.md and docs/brutto-netto-zvk-darmstadt.md.
// Ordinary contributions only, excluding employer restructuring payments.
const bps = z.number().int().min(0).max(10_000);
const cents = z.number().int().positive().max(10_000_000);
const socialInsurance = z
  .object({
    healthMonthlyLimitCents: cents,
    pensionMonthlyLimitCents: cents.multipleOf(25),
    transitionZoneUpperCents: cents,
    healthRateBps: bps.positive(),
    pensionRateBps: bps.positive(),
    unemploymentRateBps: bps.positive(),
    careEmployeeRateBps: bps.positive(),
    saxonyCareEmployeeRateBps: bps.positive(),
    careChildlessSurchargeBps: bps,
    careChildDiscountBps: bps,
    apprenticeUpperCents: cents,
  })
  .strict()
  .refine(
    (sv) =>
      sv.apprenticeUpperCents < sv.transitionZoneUpperCents &&
      sv.transitionZoneUpperCents < sv.healthMonthlyLimitCents &&
      sv.healthMonthlyLimitCents <= sv.pensionMonthlyLimitCents &&
      4 * sv.careChildDiscountBps <= Math.min(sv.careEmployeeRateBps, sv.saxonyCareEmployeeRateBps),
  )
  .readonly();

const schemes = NET_PAY_PENSION_OPTIONS.filter(
  ({ value }) => value !== "UNKNOWN" && value !== "NONE" && value !== "OTHER",
);
const pension = z
  .object({
    employeeBps: bps,
    employeeCapitalBps: bps,
    employerCapitalBps: bps,
    employerUmlageBps: bps,
    flatTaxAllowanceCents: z.number().int().min(0).max(10_000_000),
    sharedCapitalBps: bps.optional(),
  })
  .strict()
  .readonly();

const annualRules = z
  .object({
    basis: z
      .object({
        payrollYear: z.number().int(),
        // Only the 2026 PAP/SFN implementation is available.
        rulesYear: z.literal(2026),
        status: z.enum(["VERIFIED", "PREVIOUS_YEAR_ESTIMATE"]),
        revision: z.string().trim().min(1),
      })
      .strict()
      .readonly(),
    ruleVersion: z.enum(["DE-2026-PAP1-SV2026-PROTOTYPE", "DE-NET-2027-PAP2026-SV2027-v2"]),
    socialInsurance,
    pensionBasisUpperCents: cents,
    pensions: z
      .record(pension)
      .refine(
        (rows) =>
          Object.keys(rows).length === schemes.length &&
          schemes.every(({ value }) => {
            const row = rows[value];
            const max = netPayPensionMaxOwnRate(value);
            return (
              row &&
              row.employeeCapitalBps <= row.employeeBps &&
              row.sharedCapitalBps === (max === null ? undefined : max * 2)
            );
          }),
      )
      .readonly(),
  })
  .strict()
  .refine(({ basis, ruleVersion }) =>
    basis.status === "VERIFIED"
      ? basis.payrollYear === basis.rulesYear && ruleVersion !== basis.revision
      : basis.payrollYear === basis.rulesYear + 1 && ruleVersion === basis.revision,
  )
  .readonly();

export const netPayRuleCatalog = z
  .array(annualRules)
  .nonempty()
  .refine(
    (years) =>
      new Set(years.map(({ basis }) => basis.payrollYear)).size === years.length &&
      new Set(years.map(({ basis }) => basis.revision)).size === years.length &&
      new Set(years.map(({ ruleVersion }) => ruleVersion)).size === years.length,
  )
  .readonly();

const catalog = netPayRuleCatalog.safeParse(data);
const snapshots = new WeakMap<
  NonNullable<RuleResolver["payrollPolicy"]>,
  z.infer<typeof netPayRuleCatalog>
>();
export function findNetPayRules(year: number, resolver?: RuleResolver) {
  const policy = resolver?.payrollPolicy;
  let years = catalog.data;
  if (policy) {
    years = snapshots.get(policy);
    if (!years) {
      years = netPayRuleCatalog.parse(policy.annualNet);
      if (Object.isFrozen(policy)) snapshots.set(policy, years);
    }
  }
  return years?.find(({ basis }) => basis.payrollYear === year);
}

export function requireNetPayRules(year: number, resolver?: RuleResolver) {
  const rules = findNetPayRules(year, resolver);
  if (!rules) throw new RangeError("Unbekanntes Beitragsjahr");
  return rules;
}
