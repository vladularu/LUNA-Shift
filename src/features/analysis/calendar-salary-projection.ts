import { hasTariffAbsenceInMonth, hasTariffAbsenceInPayrollYear } from "@/domain/absence-pay";
import { isSickOutage } from "@/domain/sick-outage";
import { employmentProfileAt } from "@/domain/employment-history";
import type { CalendarEntry, UserProfile } from "@/domain/types";
import { dutyCalendarDates } from "@/engine/special-duty";
import { hasOwnSalaryMonth } from "@/engine/manual-salary-gross";

// Build 57 can read older P catalogs whose fixed allowance is selected by state.
function needsEmployerRegion(profile: UserProfile, from: string, to: string) {
  const dates = [
    from,
    ...(profile.employmentTimeline ?? []).flatMap((row) =>
      row.effectiveFrom && row.effectiveFrom > from && row.effectiveFrom <= to
        ? [row.effectiveFrom]
        : [],
    ),
  ];
  return dates.some((date) => {
    const dated = employmentProfileAt(profile, date);
    return (
      dated.tariff != null &&
      (dated.tariff.tariffRegion === "KAV_BW") !== (dated.federalState === "BW")
    );
  });
}

// The installed engine omits the known flat rate whenever an on-call line is incomplete.
function needsSpecialDutyBilling(entries: readonly CalendarEntry[], from: string, to: string) {
  return entries.some((entry) => {
    if (entry.kind !== "SHIFT" || entry.deletedAt != null || entry.date > to) return false;
    const duty = entry.specialDuty;
    const needsBilling =
      (duty?.kind === "ON_CALL" && (!duty.calloutsComplete || duty.callouts.length > 0)) ||
      (duty?.kind === "STANDBY" &&
        (!duty.standbyAgreement || duty.standbyAgreement.rule === "UNKNOWN"));
    return (
      needsBilling &&
      (entry.date >= from || dutyCalendarDates(entry).some((day) => day >= from && day <= to))
    );
  });
}
// Only open the verified TVoeD P route for simple employment histories.
// A prior reference period can affect a later absence even across a year boundary.
function supportsAbsencePayroll(
  profile: UserProfile,
  entries: readonly CalendarEntry[],
  enabled: boolean,
) {
  return (
    enabled &&
    !!profile.tariff &&
    !profile.ownRemuneration &&
    !profile.salaryBasisConflict &&
    profile.manualMonthlyGrossCents == null &&
    !profile.workplaceHistory?.length &&
    !profile.employmentTimeline?.length &&
    !profile.vkaETariff &&
    !profile.tvhKrTariff &&
    !profile.tvlKrTariff &&
    !profile.tvUkNursingTariff &&
    !profile.nursingTrainingTariff &&
    !profile.tvalPflegeTariff &&
    !entries.some(
      (e) =>
        e.kind === "SHIFT" &&
        e.deletedAt === null &&
        ((e.substitutionBonusCents ?? 0) > 0 ||
          !!e.specialDuty ||
          isSickOutage(e) ||
          (e.type === "SICK" && e.absencePay != null && e.absencePay.day !== "AUTO")),
    )
  );
}

export function needsCalendarSalaryInMonth(
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  nativeAbsences = false,
) {
  return (
    hasOwnSalaryMonth(profile, month) ||
    needsCalendarShiftCredit(entries, month + "-01", month + "-31") ||
    (hasTariffAbsenceInMonth(month, entries, profile) &&
      !supportsAbsencePayroll(profile, entries, nativeAbsences)) ||
    needsEmployerRegion(profile, month + "-01", month + "-31") ||
    needsSpecialDutyBilling(entries, month + "-01", month + "-31")
  );
}
export function needsCalendarSalaryInYear(
  year: number,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  nativeAbsences = false,
) {
  return (
    [
      `${year - 1}-11`,
      `${year - 1}-12`,
      ...Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`),
    ].some((month) => hasOwnSalaryMonth(profile, month)) ||
    needsCalendarShiftCredit(entries, year - 1 + "-11-01", year + "-12-31") ||
    (hasTariffAbsenceInPayrollYear(year, entries, profile) &&
      !supportsAbsencePayroll(profile, entries, nativeAbsences)) ||
    needsEmployerRegion(profile, year - 1 + "-11-01", year + "-12-31") ||
    needsSpecialDutyBilling(entries, year - 1 + "-11-01", year + "-12-31")
  );
}

// The installed engine uses weekday averages for sick leave and lacks per-shift bonuses.
function needsCalendarShiftCredit(entries: readonly CalendarEntry[], from: string, to: string) {
  return entries.some(
    (entry) =>
      entry.kind === "SHIFT" &&
      entry.deletedAt === null &&
      entry.date >= from &&
      entry.date <= to &&
      ((entry.substitutionBonusCents ?? 0) > 0 ||
        isSickOutage(entry) ||
        (entry.type === "SICK" && entry.absencePay != null && entry.absencePay.day !== "AUTO")),
  );
}
