import type { RuleResolver } from "@/rules/rule-resolver";
import type { NetPayPension } from "@/domain/net-pay";
import type { NetPayPensionScheme } from "@/domain/net-pay-automation";
import { requireNetPayRules } from "./net-pay-annual-rules";

const rate = (cents: number, bps: number) => Math.round((cents * bps) / 10_000);

/** Monthly distribution of allowances, no other tax-exempt pension contributions. */
export function calculateNetPayPension(
  payrollYear: number,
  scheme: NetPayPensionScheme,
  contributionBasisCents: number,
  employeeRateBps?: number,
  resolver?: RuleResolver,
): NetPayPension {
  if (
    !Number.isSafeInteger(contributionBasisCents) ||
    contributionBasisCents < 0 ||
    contributionBasisCents > 10_000_000
  )
    throw new Error("Die Zusatzversorgungsgrundlage ist ungültig.");
  const annual = requireNetPayRules(payrollYear, resolver);
  if (scheme === "OTHER")
    throw new Error("Für diese Zusatzversorgung fehlen die Beitrags- und Steuerregeln.");
  if (scheme === "NONE")
    return {
      scheme,
      contributionBasisCents,
      employeeCents: 0,
      taxableAdjustmentCents: 0,
      socialInsuranceAdjustmentCents: 0,
    };
  if (!Object.hasOwn(annual.pensions, scheme))
    throw new Error("Die Zusatzversorgung ist ungültig.");
  const rules = annual.pensions[scheme];
  const svLimit = (annual.socialInsurance.pensionMonthlyLimitCents * 4) / 100;
  const taxLimit = svLimit * 2;
  if (
    rules.sharedCapitalBps !== undefined
      ? employeeRateBps === undefined ||
        !Number.isSafeInteger(employeeRateBps) ||
        employeeRateBps < 0 ||
        employeeRateBps > rules.sharedCapitalBps / 2
      : employeeRateBps !== undefined
  )
    throw new Error("Der Eigenanteil der Zusatzversorgung fehlt oder ist ungültig.");
  // Higher VBL/KZVK remuneration can trigger extra contributions and special limits.
  if (contributionBasisCents > annual.pensionBasisUpperCents)
    throw new Error("Für dieses Entgelt müssen zusätzliche Versorgungsbeiträge geprüft werden.");
  const ownRate = rules.sharedCapitalBps === undefined ? rules.employeeBps : employeeRateBps!;
  const employeeCents = rate(contributionBasisCents, ownRate);
  const employerCapital = rate(
    contributionBasisCents,
    rules.sharedCapitalBps === undefined
      ? rules.employerCapitalBps
      : rules.sharedCapitalBps - ownRate,
  );
  const employeeCapital = rate(
    contributionBasisCents,
    rules.sharedCapitalBps === undefined ? rules.employeeCapitalBps : ownRate,
  );
  const employeeTaxFree = Math.min(employeeCapital, Math.max(0, taxLimit - employerCapital));
  const employerTaxable = Math.max(0, employerCapital - taxLimit);
  const employeeSvFree = Math.min(employeeCapital, Math.max(0, svLimit - employerCapital));
  const employerSvLiable = Math.max(0, employerCapital - svLimit);
  const umlageBps = rules.employerUmlageBps;
  const umlage = rate(contributionBasisCents, umlageBps);
  // §3 Nr56: §3 Nr63 capital contributions consume the shared allowance first.
  const umlageTaxFree = Math.min(umlage, Math.max(0, svLimit - employerCapital - employeeTaxFree));
  const umlageTaxable = Math.max(0, umlage - umlageTaxFree - rules.flatTaxAllowanceCents);
  const exemptUmlage = umlage - umlageTaxable;
  const cappedUmlage = Math.min(exemptUmlage, 10_000);
  const hinzurechnung =
    umlageBps === 0
      ? 0
      : Math.max(0, Math.round((cappedUmlage * Math.min(250, umlageBps)) / umlageBps) - 1_330);
  const umlageSv = umlageTaxable + Math.max(0, exemptUmlage - 10_000) + hinzurechnung;
  return Object.freeze({
    scheme,
    contributionBasisCents,
    employeeCents,
    taxableAdjustmentCents: employerTaxable - employeeTaxFree + umlageTaxable,
    socialInsuranceAdjustmentCents: employerSvLiable - employeeSvFree + umlageSv,
  });
}

/** Retain the explicit 2026 entry point for historical payroll callers. */
export function calculateNetPayPension2026(
  scheme: NetPayPensionScheme,
  basis: number,
  employeeRateBps?: number,
) {
  return calculateNetPayPension(2026, scheme, basis, employeeRateBps);
}
