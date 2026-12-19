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
  if (
    !native ||
    needsCalendarSalaryInMonth(
      month,
      entries,
      profile,
      native.absencePayrollVersion === 1 &&
        native.payrollContinuationVersion === 1 &&
        matchesPayrollSnapshot(native, resolver),
    )
  )
    return null;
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

interface PayrollReader {
  readonly absencePayrollVersion?: number;
  readonly externalPayrollGeneration?: number;
  readonly annualPayoutVersion?: number;
  readonly monthlyNetVersion?: number;
}

function matchesPayrollSnapshot(reader: PayrollReader, resolver: RuleResolver) {
  if (resolver === bundledRuleResolver || resolver === embeddedReviewedRuleResolver)
    return reader.externalPayrollGeneration === undefined;
  return (
    reader.externalPayrollGeneration !== undefined &&
    reader.externalPayrollGeneration === storedGenerationOf(resolver)
  );
}

// A payout may depend on previous months, including the preceding December.
// Check the entire payroll window before cache selection or native preparation.
function supportsPayrollWindow(
  year: number,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  resolver: RuleResolver,
  reader: PayrollReader | null | undefined,
  current: boolean,
  checks: boolean,
) {
  if (
    needsCalendarSalaryInYear(
      year,
      entries,
      profile,
      current && reader?.absencePayrollVersion === 1,
    )
  )
    return false;
  const dated = usesAnnualPayouts(year) || !!resolver.payrollPolicy;
  if (dated && !current) return false;
  if (
    current &&
    (!reader ||
      !matchesPayrollSnapshot(reader, resolver) ||
      profile.workplaceHistory?.length ||
      profile.employmentTimeline?.length)
  )
    return false;
  try {
    for (let i = 1; i <= 12; i++) {
      const month = String(year) + "-" + String(i).padStart(2, "0");
      if (!current) {
        if (hasProvisionalPayrollTariff(month, profile, resolver)) return false;
        continue;
      }
      if (!coveredMonth(month, resolver, checks)) return false;
      const context = tariffContextAt(profile, month + "-01", resolver.payrollPolicy?.review);
      if (context?.unavailable) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function supportsNativeYear(
  year: number,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  resolver: RuleResolver,
  reader?: PayrollReader | null,
) {
  return supportsPayrollWindow(
    year,
    entries,
    profile,
    resolver,
    reader,
    reader?.annualPayoutVersion === 1,
    true,
  );
}

export function supportsNativePayrollMonth(
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  resolver: RuleResolver,
  reader?: PayrollReader | null,
) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return false;
  return supportsPayrollWindow(
    Number(month.slice(0, 4)),
    entries,
    profile,
    resolver,
    reader,
    reader?.monthlyNetVersion === 1,
    false,
  );
}
