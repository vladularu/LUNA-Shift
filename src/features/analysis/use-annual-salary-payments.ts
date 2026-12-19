import { usesAnnualPayouts } from "@/domain/annual-payment-period";
import { withAnnualPayouts } from "./annual-payout";
import type { AnnualReport } from "./annual-report";
import { withAnnualSalaryPayments } from "./annual-salary-payments";
import { useNetPayProfile } from "@/features/salary/use-net-pay-profile";
import { useAnnualSalaryForecast } from "@/features/salary/use-annual-salary-forecast";
import { useAnnualNetPay, type AnnualNetPayState } from "./use-annual-net-pay";

function payoutState(
  report: AnnualReport,
  prepared: AnnualNetPayState,
  data: ReturnType<typeof useNetPayProfile>,
  includeNet: boolean,
) {
  const loading = data.status === "loading" || prepared.loading;
  const result = prepared.report;
  const ready = result?.year === report.year && result.salaryForecast;
  return {
    net: includeNet ? prepared : { report: null, loading: false, error: null },
    report: ready ? withAnnualPayouts(report, result) : report,
    loading,
    error:
      data.error ??
      prepared.error ??
      (!loading && !ready ? "Auszahlungen noch nicht verfügbar." : null),
  };
}

function useOriginalAnnualSalaryPayments(
  report: AnnualReport,
  pending: boolean,
  testMonths: readonly string[],
  {
    salary: includeSalary = true,
    net: includeNet = true,
  }: {
    readonly salary?: boolean;
    readonly net?: boolean;
  } = {},
) {
  const enabled =
    includeSalary && !pending && !testMonths.some((month) => month.startsWith(`${report.year}-`));
  const data = useNetPayProfile(`${report.year}-12`, enabled || (!pending && includeNet));
  const payout = enabled && usesAnnualPayouts(report.year);
  const net = useAnnualNetPay(report.year, data, (!pending && includeNet) || payout, testMonths);
  const annual = useAnnualSalaryForecast(
    report.year,
    data.annualPayments,
    enabled && !payout && data.status === "ready",
    testMonths,
  );
  if (payout) return payoutState(report, net, data, includeNet);
  return {
    net,
    report:
      enabled && data.status === "ready"
        ? withAnnualSalaryPayments(report, data.timeline, annual.payments)
        : report,
    loading: enabled && data.status === "loading",
    error: enabled ? data.error : null,
  };
}

/** Same report and controls; the expensive annual forecast comes from Rust. */
export function useRustAnnualSalaryPayments(
  report: AnnualReport,
  pending: boolean,
  testMonths: readonly string[],
  {
    salary: includeSalary = true,
    net: includeNet = true,
  }: { readonly salary?: boolean; readonly net?: boolean } = {},
) {
  const enabled =
    includeSalary && !pending && !testMonths.some((month) => month.startsWith(`${report.year}-`));
  const data = useNetPayProfile(`${report.year}-12`, enabled || (!pending && includeNet));
  const prepared = useAnnualNetPay(
    report.year,
    data,
    !pending && (includeNet || enabled),
    testMonths,
  );
  if (enabled && usesAnnualPayouts(report.year))
    return payoutState(report, prepared, data, includeNet);
  const forecast = prepared.report?.salaryForecast;
  return {
    net: includeNet ? prepared : { report: null, loading: false, error: null },
    report:
      enabled && data.status === "ready" && forecast
        ? withAnnualSalaryPayments(report, data.timeline, forecast.payments)
        : report,
    loading: enabled && (data.status === "loading" || prepared.loading),
    error: enabled ? (data.error ?? prepared.error) : null,
  };
}
export const useAnnualSalaryPayments =
  process.env.EXPO_PUBLIC_RUST_ANNUAL_BRIDGE === "1"
    ? useRustAnnualSalaryPayments
    : useOriginalAnnualSalaryPayments;
