import { usesAnnualPayouts } from "@/domain/annual-payment-period";
import type { SalaryPaymentProjection } from "@/domain/salary-payment";
import type { AnnualNetPay } from "./annual-net-pay";
import type { AnnualReport } from "./annual-report";
import { withAnnualSalaryPayments } from "./annual-salary-payments";

/** Cash before annual payments. Keep the cached year small and free of shift evidence. */
export interface AnnualPayout {
  readonly grossCents: number;
  readonly baseCents: number;
  readonly premiumCents: number;
  readonly overtimeCents: number;
  readonly allowanceCents: number;
  readonly specialDutyCents: number;
  readonly tariffMonths: readonly string[];
}

export function annualPayout(projection: SalaryPaymentProjection): AnnualPayout | null {
  const { pay, contributions } = projection;
  if (!pay.available || pay.estimatedGrossAmount === null) return null;
  let baseCents = 0,
    premiumCents = 0,
    overtimeCents = 0,
    allowanceCents = 0,
    specialDutyCents = 0;
  for (const { group, amountCents } of contributions) {
    switch (group) {
      case "BASE":
        baseCents += amountCents;
        break;
      case "PREMIUMS":
        premiumCents += amountCents;
        break;
      case "OVERTIME":
        overtimeCents += amountCents;
        break;
      case "SPECIAL_DUTY":
        specialDutyCents += amountCents;
        break;
      default:
        allowanceCents += amountCents;
    }
  }
  return {
    grossCents: Math.round(pay.estimatedGrossAmount * 100),
    baseCents,
    premiumCents,
    overtimeCents,
    allowanceCents,
    specialDutyCents,
    tariffMonths: pay.provisionalTariffMonths ?? [],
  };
}

export function validAnnualPayout(value: unknown): boolean {
  if (value === null) return true;
  if (!value || typeof value !== "object") return false;
  const row = value as AnnualPayout;
  const parts = [
    row.baseCents,
    row.premiumCents,
    row.overtimeCents,
    row.allowanceCents,
    row.specialDutyCents,
  ];
  return (
    [...parts, row.grossCents].every((c) => Number.isSafeInteger(c) && c >= 0) &&
    parts.reduce((total, c) => total + c, 0) === row.grossCents &&
    Array.isArray(row.tariffMonths) &&
    row.tariffMonths.every((m) => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m))
  );
}

export interface NativePayoutTotals {
  readonly paymentBasis: "PAYOUT";
  readonly availablePayMonthCount: number;
  readonly estimatedGrossAmount: number;
  readonly premiumAmount: number;
  readonly overtimeAmount: number;
  readonly allowanceAmount: number;
  readonly specialDutyAmount: number;
  readonly annualPaymentAmount: number;
  readonly months: readonly {
    readonly month: string;
    readonly estimatedGrossAmount: number | null;
    readonly timePremiumAmount: number | null;
    readonly premiumAmount: number;
    readonly annualPaymentAmount: number;
    readonly provisionalTariffMonths?: readonly string[];
  }[];
}

function money(amount: unknown): amount is number {
  return (
    typeof amount === "number" &&
    amount >= 0 &&
    Number.isSafeInteger(Math.round(amount * 100)) &&
    Math.round(amount * 100) / 100 === amount
  );
}

/** Validate the native wire/cache shape before it can replace salary fields. */
export function validNativePayoutTotals(value: unknown, year: number): value is NativePayoutTotals {
  if (!value || typeof value !== "object") return false;
  const totals = value as NativePayoutTotals;
  if (
    totals.paymentBasis !== "PAYOUT" ||
    !Array.isArray(totals.months) ||
    totals.months.length !== 12 ||
    ![
      totals.estimatedGrossAmount,
      totals.premiumAmount,
      totals.overtimeAmount,
      totals.allowanceAmount,
      totals.specialDutyAmount,
      totals.annualPaymentAmount,
    ].every(money)
  )
    return false;
  // Cross-check cached totals in cents. None of these checks supplies a displayed value.
  const cents = (amount: number) => Math.round(amount * 100);
  let available = 0,
    gross = 0,
    annual = 0,
    premiums = 0,
    variable = 0;
  for (let i = 0; i < 12; i++) {
    const row = totals.months[i] as NativePayoutTotals["months"][number];
    if (
      !row ||
      row.month !== String(year) + "-" + String(i + 1).padStart(2, "0") ||
      !money(row.premiumAmount) ||
      !money(row.annualPaymentAmount)
    )
      return false;
    const months = row.provisionalTariffMonths;
    if (
      months !== undefined &&
      (!Array.isArray(months) ||
        months.some((m) => typeof m !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)))
    )
      return false;
    if (row.estimatedGrossAmount === null) {
      if (
        row.timePremiumAmount !== null ||
        row.premiumAmount !== 0 ||
        row.annualPaymentAmount !== 0
      )
        return false;
    } else {
      if (!money(row.estimatedGrossAmount) || !money(row.timePremiumAmount)) return false;
      if (
        row.annualPaymentAmount > row.estimatedGrossAmount ||
        row.timePremiumAmount > row.premiumAmount
      )
        return false;
      available++;
      gross += cents(row.estimatedGrossAmount);
      annual += cents(row.annualPaymentAmount);
      premiums += cents(row.timePremiumAmount);
      variable += cents(row.premiumAmount);
    }
  }
  return (
    totals.availablePayMonthCount === available &&
    gross === cents(totals.estimatedGrossAmount) &&
    annual === cents(totals.annualPaymentAmount) &&
    premiums === cents(totals.premiumAmount) &&
    variable ===
      premiums +
        cents(totals.allowanceAmount) +
        cents(totals.overtimeAmount) +
        cents(totals.specialDutyAmount)
  );
}

function applyNativeTotals(report: AnnualReport, totals: NativePayoutTotals): AnnualReport {
  const {
    paymentBasis,
    availablePayMonthCount,
    estimatedGrossAmount,
    premiumAmount,
    overtimeAmount,
    allowanceAmount,
    specialDutyAmount,
    annualPaymentAmount,
  } = totals;
  return {
    ...report,
    paymentBasis,
    availablePayMonthCount,
    estimatedGrossAmount,
    premiumAmount,
    overtimeAmount,
    allowanceAmount,
    specialDutyAmount,
    annualPaymentAmount,
    months: report.months.map((item) => {
      const row = totals.months.find((m) => m.month === item.month);
      if (!row) throw new Error("RUST_ANNUAL_PERIOD_MISMATCH");
      return {
        ...item,
        estimatedGrossAmount: row.estimatedGrossAmount,
        timePremiumAmount: row.timePremiumAmount,
        premiumAmount: row.premiumAmount,
        annualPaymentAmount: row.annualPaymentAmount,
        provisionalTariffMonths: row.provisionalTariffMonths,
      };
    }),
  };
}

/** Project only the salary panel. The separate earned-premiums panel keeps its service dates. */
export function withAnnualPayouts(report: AnnualReport, prepared: AnnualNetPay): AnnualReport {
  if (!usesAnnualPayouts(report.year) || prepared.year !== report.year || !prepared.salaryForecast)
    return report;
  if (prepared.payoutTotals) return applyNativeTotals(report, prepared.payoutTotals);
  let gross = 0,
    premiums = 0,
    overtime = 0,
    allowances = 0,
    duties = 0,
    count = 0;
  const byMonth = new Map(prepared.months.map((m) => [m.month, m.payout]));
  const months = report.months.map((item) => {
    const row = byMonth.get(item.month);
    if (row) {
      count++;
      gross += row.grossCents;
      premiums += row.premiumCents;
      overtime += row.overtimeCents;
      allowances += row.allowanceCents;
      duties += row.specialDutyCents;
    }
    return {
      ...item,
      estimatedGrossAmount: row ? row.grossCents / 100 : null,
      timePremiumAmount: row ? row.premiumCents / 100 : null,
      premiumAmount: row
        ? (row.premiumCents + row.overtimeCents + row.allowanceCents + row.specialDutyCents) / 100
        : 0,
      annualPaymentAmount: 0,
      provisionalTariffMonths: row?.tariffMonths,
    };
  });
  return withAnnualSalaryPayments(
    {
      ...report,
      months,
      paymentBasis: "PAYOUT",
      availablePayMonthCount: count,
      estimatedGrossAmount: gross / 100,
      premiumAmount: premiums / 100,
      overtimeAmount: overtime / 100,
      allowanceAmount: allowances / 100,
      specialDutyAmount: duties / 100,
      annualPaymentAmount: 0,
    },
    [],
    prepared.salaryForecast.payments,
  );
}
