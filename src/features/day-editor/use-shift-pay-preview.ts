import type { SpecialDutyPayLine } from "@/domain/special-duty-pay";
import type { SfnPremiumCategory } from "@/domain/net-pay-sfn";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { useDayPreview } from "@/features/analysis/use-day-preview";
import { provisionalTariffCaption } from "@/features/salary/provisional-tariff-caption";

const noEntries: readonly ShiftEntry[] = [];
type DutyPreview = {
  line: SpecialDutyPayLine;
  amountCents: number | null;
  calloutCents: number;
  premiums: readonly (readonly [SfnPremiumCategory, number])[];
};
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function cents(v: unknown) {
  return v === null || Number.isSafeInteger(v);
}
function dutyResult(v: Record<string, unknown>, shift: ShiftEntry): v is DutyPreview {
  const line = v.line;
  return (
    record(line) &&
    line.shiftId === shift.id &&
    line.date === shift.date &&
    typeof line.complete === "boolean" &&
    Array.isArray(line.notes) &&
    line.notes.every((t) => typeof t === "string") &&
    cents(line.baseAmountCents) &&
    cents(v.amountCents) &&
    Number.isSafeInteger(v.calloutCents) &&
    Array.isArray(v.premiums) &&
    v.premiums.every(
      (pair) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        ["NIGHT", "HOLIDAY", "SUNDAY", "SATURDAY", "OTHER"].includes(pair[0]) &&
        Number.isSafeInteger(pair[1]),
    )
  );
}
export function shiftPayResult(v: unknown, shift: ShiftEntry) {
  if (!record(v)) return null;
  const months = v.provisionalTariffMonths;
  if (
    months !== undefined &&
    (!Array.isArray(months) ||
      months.some((m) => typeof m !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)))
  )
    return null;
  const tariffCaption = provisionalTariffCaption(months);
  if (shift.specialDuty && shift.specialDuty.kind !== "SPLIT") {
    if (!dutyResult(v, shift)) return null;
    return { duty: v, tariffCaption };
  }
  if (
    v.timePremium !== null &&
    (typeof v.timePremium !== "number" || !Number.isFinite(v.timePremium))
  )
    return null;
  if (v.total !== null && (typeof v.total !== "number" || !Number.isFinite(v.total))) return null;
  return { total: v.total, tariffCaption: v.timePremium === null ? undefined : tariffCaption };
}

export function useShiftPayPreview(
  shift: ShiftEntry,
  profile: UserProfile | null,
  enabled: boolean,
) {
  const result = useDayPreview(
    { kind: "SALARY", date: shift.date, draft: shift },
    noEntries,
    profile,
    enabled,
  );
  if (!result) return undefined;
  return result.failed || result.pending ? null : shiftPayResult(result.value, shift);
}
