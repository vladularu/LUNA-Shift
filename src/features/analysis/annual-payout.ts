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

/** Project only the salary panel. The separate earned-premiums panel keeps its service dates. */
export function withAnnualPayouts(report: AnnualReport, prepared: AnnualNetPay): AnnualReport {
  if (!usesAnnualPayouts(report.year) || prepared.year !== report.year || !prepared.salaryForecast)
    return report;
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
