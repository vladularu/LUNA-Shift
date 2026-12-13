import { overtimeReferenceFacts } from "@/domain/absence-pay";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { addSalaryPaymentMonths } from "@/domain/salary-payment";
import { formatMonthTitle } from "@/engine/calendar";
import { captureRuleComputation } from "@/features/analysis/rule-computation";
import { salaryMonthInput, type SalaryMonthContext } from "@/features/salary/salary-month-input";
import { netPayEuro } from "@/features/salary/net-pay-format";

/** Only for the expanded explanation. Never feed this scenario into a saved entry or payroll. */
export function absenceOvertimeComparison(
  date: string,
  reference: string,
  reason: string,
  profile: UserProfile,
  context: SalaryMonthContext,
) {
  const months = [-3, -2, -1].map((delta) => addSalaryPaymentMonths(reference, delta));
  if (!months.some((month) => reason.includes(formatMonthTitle(month)))) return;
  const affected: ShiftEntry[] = [];
  const entries = context.entries.map((entry) => {
    if (
      entry.kind !== "SHIFT" ||
      entry.deletedAt ||
      !months.includes(entry.date.slice(0, 7)) ||
      !entry.overtimeMinutes ||
      !entry.tariffOvertimeConfirmed ||
      entry.absencePay?.rosteredOvertime !== undefined ||
      entry.allDay ||
      (entry.specialDuty && entry.specialDuty.kind !== "SPLIT")
    )
      return entry;
    affected.push(entry);
    return { ...entry, absencePay: overtimeReferenceFacts(false) };
  });
  if (!affected.length) return;
  const scenario = captureRuleComputation(() =>
    salaryMonthInput(date.slice(0, 7), profile, { ...context, entries }).pay.absencePayDays?.find(
      (row) => row.date === date,
    ),
  );
  const rate = scenario.ok ? scenario.value : undefined;
  const services = affected
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(
      (entry) =>
        entry.date.slice(8) +
        "." +
        entry.date.slice(5, 7) +
        "." +
        entry.date.slice(0, 4) +
        " · " +
        entry.title +
        " · " +
        entry.overtimeMinutes +
        " Min.",
    );
  return {
    services,
    amount:
      rate && !rate.manual && rate.eventStart.slice(0, 7) === reference
        ? netPayEuro(rate.dailyRateCents)
        : undefined,
  };
}
