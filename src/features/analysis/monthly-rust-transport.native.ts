import { requireOptionalNativeModule } from "expo";
import type { MonthlyRustTransport } from "./monthly-rust-bridge";
import { MONTHLY_RUST_IOS_ENGINE_VERSION } from "./monthly-rust-engine-version";

interface NativeMonthEngine {
  readonly transportAbiVersion: number;
  readonly annualGrossSummaryEngineVersion?: string;
  readonly timeChecksVersion?: number;
  readonly dayEditorPreviewVersion?: number;
  readonly dayEditorTemplateVersion?: number;
  readonly dayPreviewVersion?: number;
  readonly absencePayrollVersion?: number;
  invokeFormResource?(header: string, body: string): Promise<unknown>;
  readonly payrollContinuationVersion?: number;
  readonly externalPayrollVersion?: number;
  readonly monthlyNetVersion?: number;
  readonly annualPayoutVersion?: number;
  readonly reportExportVersion?: number;
  invokeCalendarSource?(header: string, source: string): Promise<string>;
  invoke(operation: string, json: string, lane: "finance" | "checks" | null): Promise<string>;
  invokeSource(header: string, body: string): Promise<string>;
  invokeCalendarRanks(header: string, body: string): Promise<string>;
  invokeCatalogFinalize(header: string, body: string): Promise<string>;
}

let singleton: MonthlyRustTransport | undefined;
export function getMonthlyRustTransport(): MonthlyRustTransport | null {
  if (singleton) return singleton;
  const native = requireOptionalNativeModule<NativeMonthEngine>("LunaEngine");
  if (
    !native ||
    native.transportAbiVersion !== 1 ||
    typeof native.invoke !== "function" ||
    typeof native.invokeSource !== "function" ||
    typeof native.invokeCalendarRanks !== "function" ||
    typeof native.invokeCatalogFinalize !== "function"
  )
    return null;
  const summaryVersion = native.annualGrossSummaryEngineVersion;
  // A present but invalid version signals a broken module, not an older build.
  if (summaryVersion !== undefined && !/^luna-engine-v1:[a-f0-9]{64}$/.test(summaryVersion))
    return null;
  singleton = {
    expectedEngineVersion: summaryVersion ?? MONTHLY_RUST_IOS_ENGINE_VERSION,
    supportsAnnualGrossSummary: summaryVersion !== undefined,
    ...(native.timeChecksVersion === 1 && summaryVersion ? { timeChecksVersion: 1 } : {}),
    ...(native.dayEditorPreviewVersion === 1 ? { dayEditorPreviewVersion: 1 } : {}),
    ...(native.absencePayrollVersion === 1 &&
    native.payrollContinuationVersion === 1 &&
    native.monthlyNetVersion === 1 &&
    native.annualPayoutVersion === 1 &&
    native.timeChecksVersion === 1 &&
    summaryVersion
      ? { absencePayrollVersion: 1 }
      : {}),
    ...(native.dayPreviewVersion === 1 && native.payrollContinuationVersion === 1 && summaryVersion
      ? { dayPreviewVersion: 1 }
      : {}),
    ...(native.dayEditorTemplateVersion === 1 &&
    native.dayEditorPreviewVersion === 1 &&
    summaryVersion
      ? { dayEditorTemplateVersion: 1 }
      : {}),
    ...(native.dayEditorPreviewVersion === 1 &&
    summaryVersion &&
    typeof native.invokeFormResource === "function"
      ? {
          invokeFormResource: (header: string, body: string) =>
            native.invokeFormResource!(header, body),
        }
      : {}),
    ...(native.payrollContinuationVersion === 1 && summaryVersion
      ? { payrollContinuationVersion: 1 }
      : {}),
    ...(native.externalPayrollVersion === 1 &&
    native.payrollContinuationVersion === 1 &&
    summaryVersion
      ? { externalPayrollVersion: 1 }
      : {}),
    ...(native.monthlyNetVersion === 1 && native.payrollContinuationVersion === 1 && summaryVersion
      ? { monthlyNetVersion: 1 }
      : {}),
    ...(native.annualPayoutVersion === 1 &&
    native.timeChecksVersion === 1 &&
    native.payrollContinuationVersion === 1 &&
    summaryVersion
      ? { annualPayoutVersion: 1 }
      : {}),
    ...(native.reportExportVersion === 1 &&
    typeof native.invokeCalendarSource === "function" &&
    native.monthlyNetVersion === 1 &&
    native.annualPayoutVersion === 1 &&
    native.timeChecksVersion === 1 &&
    native.payrollContinuationVersion === 1 &&
    summaryVersion
      ? {
          reportExportVersion: 1,
          exportCandidates: (header: string, records: string) =>
            native.invokeCalendarSource!(header, records),
        }
      : {}),
    invoke: (operation, json) =>
      native.invoke(
        operation,
        json,
        operation === "admitFinance" || operation === "runFinance"
          ? "finance"
          : operation === "runChecks"
            ? "checks"
            : null,
      ),
    source: (header, body) => native.invokeSource(header, body),
    calendarRanks: (header, body) => native.invokeCalendarRanks(header, body),
    catalogFinalize: (header, body) => native.invokeCatalogFinalize(header, body),
  };
  return singleton;
}
