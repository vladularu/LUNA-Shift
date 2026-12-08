import type { CalendarEntry, ShiftEntry, UserProfile } from "@/domain/types";
import { calculateSpecialDutyPay } from "@/engine/special-duty-pay";
import type { RuleResolver } from "@/rules/rule-resolver";

export function openSpecialDutyDates(
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  resolver: RuleResolver,
): ReadonlySet<string> {
  const duties = entries.filter(
    (entry): entry is ShiftEntry =>
      entry.kind === "SHIFT" &&
      (entry.specialDuty?.kind === "STANDBY" || entry.specialDuty?.kind === "ON_CALL"),
  );
  return new Set(
    calculateSpecialDutyPay(month, duties, profile, resolver)
      .filter((line) => !line.complete)
      .map((line) => line.date),
  );
}
