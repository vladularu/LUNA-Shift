import type {
  RulePayrollAnnualSalary,
  RulePayrollDutyPeriod,
  RulePayrollPolicy,
} from "./contracts.generated";
import { netPayRuleCatalog } from "../engine/net-pay-annual-rules";
import historicalDuty from "../../modules/luna-engine/rust/src/pay/duty_policy.json";
import historicalReview from "../../modules/luna-engine/rust/src/compliance/tariff/review.json";
import historicalSalary from "../../modules/luna-engine/rust/src/report/financial/annual_salary_rules.json";

function salaryIsConsistent(rows: RulePayrollAnnualSalary[]) {
  // A replacement may split a historical interval into independently reviewed years.
  for (const { field, firstYear, lastYear, bands } of historicalSalary) {
    for (let year = firstYear; year <= lastYear; year++) {
      if (
        !rows.some(
          (row) =>
            row.field === field &&
            row.firstYear <= year &&
            year <= row.lastYear &&
            (row.bands[row.bands.length - 1].through ?? Infinity) >=
              (bands[bands.length - 1].through ?? Infinity),
        )
      ) {
        return false;
      }
    }
  }
  return rows.every((row, index) => {
    const overlaps = rows
      .slice(0, index)
      .some(
        (other) =>
          other.field === row.field &&
          other.firstYear <= row.lastYear &&
          row.firstYear <= other.lastYear,
      );
    const orderedMonths = row.months.every((month, i) => i === 0 || row.months[i - 1] < month);
    const orderedBands = row.bands.every(({ through }, i) => {
      if (through === null) return i === row.bands.length - 1;
      const previous = i === 0 ? 0 : row.bands[i - 1].through;
      return previous !== null && previous < through;
    });
    return row.firstYear <= row.lastYear && !overlaps && orderedMonths && orderedBands;
  });
}

function dutyRatesMatch(
  periods: (RulePayrollDutyPeriod & { eastColumn?: number })[],
  tables: Record<string, number[]>[],
  until: string,
  isDate: (value: string) => boolean,
) {
  const columns = periods.flatMap(({ column, eastColumn }) =>
    eastColumn === undefined ? [column] : [column, eastColumn],
  );
  const width = columns.length;
  return (
    new Set(columns).size === width &&
    columns.every((column) => column < width) &&
    periods.every(
      ({ from }, i) => isDate(from) && from <= until && (i === 0 || periods[i - 1].from < from),
    ) &&
    tables.every((table) => Object.values(table).every((rates) => rates.length === width))
  );
}

// Structural bounds, allowed field names and complete tables have passed the package schema.
export function isConsistentPayrollPolicy(
  policy: RulePayrollPolicy,
  isDate: (value: string) => boolean,
) {
  const { annualNet, duty, review, standby } = policy;
  if (
    !netPayRuleCatalog.safeParse(annualNet).success ||
    !annualNet.every(
      ({ basis, ruleVersion }) =>
        (basis.status === "VERIFIED") === (ruleVersion === "DE-2026-PAP1-SV2026-PROTOTYPE"),
    )
  )
    return false;
  return (
    salaryIsConsistent(policy.annualSalary) &&
    isDate(review.from) &&
    review.from <= historicalReview.from &&
    Object.entries(historicalReview.until).every(
      ([field, until]) => review.until[field as keyof typeof review.until] >= until,
    ) &&
    duty.hourlyFrom <= historicalDuty.hourlyFrom &&
    duty.tvoedTableEnd >= historicalDuty.tvoedTableEnd &&
    duty.reviewedUntil >= historicalDuty.reviewedUntil &&
    (["vka", "tvl", "tvh"] as const).every((group) =>
      historicalDuty[group].every(({ from }) => duty[group].some((row) => row.from === from)),
    ) &&
    Object.values(review.until).every((until) => isDate(until) && review.from <= until) &&
    isDate(duty.reviewedUntil) &&
    isDate(duty.hourlyFrom) &&
    isDate(duty.tvoedTableEnd) &&
    duty.hourlyFrom <= duty.tvoedTableEnd &&
    duty.tvoedTableEnd <= duty.reviewedUntil &&
    Object.entries(duty.sources).every(
      ([family, { version }]) =>
        isDate(version) &&
        version <= duty.reviewedUntil &&
        version <= historicalDuty.sources[family as keyof typeof historicalDuty.sources].version,
    ) &&
    dutyRatesMatch(duty.vka, Object.values(standby.vka), duty.tvoedTableEnd, isDate) &&
    dutyRatesMatch(duty.tvl, [standby.tvl], duty.reviewedUntil, isDate) &&
    dutyRatesMatch(duty.tvh, [standby.tvh], duty.reviewedUntil, isDate) &&
    standby._sources.every(({ retrievedOn }) => isDate(retrievedOn)) &&
    new Set(standby._sources.map(({ url }) => url)).size === standby._sources.length
  );
}
