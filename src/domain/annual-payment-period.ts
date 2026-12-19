/** Preserve completed earned-year statements. Later annual salary panels follow the payout date. */
export function usesAnnualPayouts(year: number): boolean {
  return Number.isInteger(year) && year >= 2027;
}
