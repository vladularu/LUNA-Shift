import { storedGenerationOf } from "@/application/rule-catalog-runtime";
import { Temporal } from "@js-temporal/polyfill";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import { embeddedReviewedRuleResolver } from "@/rules/embedded-reviewed-rules";
import type { CalendarEntry, UserProfile } from "@/domain/types";
import { usesAnnualPayouts } from "@/domain/annual-payment-period";
import { hasProvisionalPayrollTariff } from "@/engine/simple-pay";
import { tariffContextAt } from "@/engine/tariff-compliance-context";
import type { RuleResolver } from "@/rules/rule-resolver";
import type { MonthlyRustCalculator } from "./monthly-rust-bridge";
import type { MonthlyRustChecksCalculator } from "./monthly-rust-checks";
import {
  needsCalendarSalaryInMonth,
  needsCalendarSalaryInYear,
} from "./calendar-salary-projection";

// The legacy ABI predates the dated payroll and time-policy contracts.
// Eligibility must be decided before building the cache key, including during warmup.
const LEGACY_LAST_MONTH = "2026-12";

function coveredMonth(month: string, resolver: RuleResolver, checks: boolean) {
  const first = Temporal.PlainDate.from(month + "-01");
  const last = first.with({ day: first.daysInMonth }).toString();
  const covers = (value: { validTo: string | null }) => !value.validTo || value.validTo >= last;
  const holiday = resolver.resolveHoliday(first.toString());
  if (!holiday.ok || !covers(holiday.value) || !resolver.resolveHoliday(last).ok) return false;
  if (!checks) return true;
  const legal = resolver.resolveLegal(first.toString());
  return legal.ok && covers(legal.value) && resolver.resolveLegal(last).ok;
}

export function selectChecksCalculator(
  native: MonthlyRustChecksCalculator | null | undefined,
  month: string,
  profile: UserProfile | null,
  resolver: RuleResolver,
) {
  if (!native || !profile || resolver.payrollPolicy || profile.workplaceHistory?.length)
    return null;
  if (month <= LEGACY_LAST_MONTH) return native;
  if (native.timeChecksVersion !== 1 || profile.employmentTimeline?.length) return null;
  try {
    const policy = tariffContextAt(profile, month + "-01");
    return !policy?.unavailable && coveredMonth(month, resolver, true) ? native : null;
  } catch {
    return null;
  }
}

export function selectMonthCalculator(
  native: MonthlyRustCalculator | null | undefined,
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  resolver: RuleResolver,
) {
  if (!native || needsCalendarSalaryInMonth(month, entries, profile)) return null;
  try {
    if (
      resolver.payrollPolicy &&
      (native.externalPayrollGeneration === undefined ||
        native.externalPayrollGeneration !== storedGenerationOf(resolver) ||
        native.payrollContinuationVersion !== 1)
    )
      return null;
    if (month <= LEGACY_LAST_MONTH && !hasProvisionalPayrollTariff(month, profile, resolver))
      return native;
    if (
      native.payrollContinuationVersion !== 1 ||
      !profile.tariff ||
      (resolver !== bundledRuleResolver &&
        resolver !== embeddedReviewedRuleResolver &&
        (native.externalPayrollGeneration === undefined ||
          native.externalPayrollGeneration !== storedGenerationOf(resolver))) ||
      profile.vkaETariff ||
      profile.tvhKrTariff ||
      profile.tvlKrTariff ||
      profile.tvUkNursingTariff ||
      profile.tvalPflegeTariff ||
      profile.nursingTrainingTariff ||
      profile.employmentTimeline?.length ||
      profile.workplaceHistory?.length ||
      !coveredMonth(month, resolver, false)
    )
      return null;
    const context = tariffContextAt(profile, month + "-01", resolver.payrollPolicy?.review);
    if (
      context?.unavailable ||
      !context?.policy ||
      !["TVOED_K", "TVOED_B"].includes(context.policy.family)
    )
      return null;
    return native;
  } catch {
    return null;
  }
}

// Annual and net ABI v1 cannot report monthly payouts with their provisional basis.
export function supportsNativeYear(
  year: number,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  resolver: RuleResolver,
) {
  if (
    resolver.payrollPolicy ||
    usesAnnualPayouts(year) ||
    needsCalendarSalaryInYear(year, entries, profile)
  )
    return false;
  try {
    for (let i = 1; i <= 12; i++) {
      const month = String(year) + "-" + String(i).padStart(2, "0");
      if (hasProvisionalPayrollTariff(month, profile, resolver)) return false;
    }
    return true;
  } catch {
    return false;
  }
}
