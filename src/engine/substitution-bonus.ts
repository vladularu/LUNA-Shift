import type { CalendarEntry, MonthlyPayEstimate } from "@/domain/types";

export function substitutionBonusCents(pay: MonthlyPayEstimate): number {
  return pay.substitutionBonuses?.reduce((sum, line) => sum + line.amountCents, 0) ?? 0;
}

export function withSubstitutionBonuses(
  pay: MonthlyPayEstimate,
  entries: readonly CalendarEntry[],
): MonthlyPayEstimate {
  const substitutionBonuses = entries.flatMap((entry) => {
    if (
      entry.kind !== "SHIFT" ||
      entry.deletedAt !== null ||
      !entry.date.startsWith(pay.month + "-") ||
      !entry.substitutionBonusCents
    ) {
      return [];
    }
    return [{ shiftId: entry.id, date: entry.date, amountCents: entry.substitutionBonusCents }];
  });
  if (!substitutionBonuses.length) return pay;
  const cents = substitutionBonuses.reduce((sum, line) => sum + line.amountCents, 0);
  return {
    ...pay,
    substitutionBonuses,
    estimatedGrossAmount:
      pay.estimatedGrossAmount === null
        ? null
        : (Math.round(pay.estimatedGrossAmount * 100) + cents) / 100,
    ...(pay.knownGrossAmount === undefined
      ? {}
      : { knownGrossAmount: (Math.round(pay.knownGrossAmount * 100) + cents) / 100 }),
  };
}
