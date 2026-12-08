import { useMemo } from "react";
import { usePflegeShiftEntries, usePflegeShiftProfile } from "@/application/pflegeshift-provider";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { openSpecialDutyDates } from "@/application/open-special-duty-dates";
import { useActiveMonth } from "./active-month";

export function useSpecialDutyTabNotice(): boolean {
  const { entries } = usePflegeShiftEntries();
  const { profile, calculationProfile } = usePflegeShiftProfile();
  const { resolver } = useRuleCatalogRuntime();
  const month = useActiveMonth();
  const effectiveProfile = calculationProfile ?? profile;
  return useMemo(() => {
    if (!effectiveProfile) return false;
    return openSpecialDutyDates(month, entries, effectiveProfile, resolver).size > 0;
  }, [effectiveProfile, entries, month, resolver]);
}
