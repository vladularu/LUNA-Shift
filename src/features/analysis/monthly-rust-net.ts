import { supportsNativePayrollMonth } from "./analysis-calculator";
import { prepareAutomaticNetPaySteps } from "@/features/salary/automatic-net-pay-preparation";
import type { SQLiteDatabase } from "expo-sqlite";
import type { RuleCatalogRuntimeDiagnosis } from "@/application/rule-catalog-runtime";
import type { AutomaticNetPayForecast } from "@/engine/net-pay-automatic-forecast";
import {
  analysisSalaryKey,
  type AnalysisSalaryRequest,
  type PreparedAnalysisSalary,
} from "./analysis-salary";
import {
  createStoredMonthlyRustSalaryPreparation,
  monthlySalarySources,
} from "./monthly-rust-salary-preparation";
import { createAnalysisResultCache, isCurrentAnalysisMonth } from "./analysis-result-cache";
import type { AnalysisWorkYield } from "./analysis-work-queue";
import {
  createMonthlyRustFinanceBridge,
  type MonthlyRustDomainReport,
  type MonthlyRustTransport,
} from "./monthly-rust-finance";
import { createStoredMonthlyRustInputReader } from "./monthly-rust-source";
import { isMonthlyNetForecast } from "./persistent-salary-value";

export type MonthlyRustNetCalculator = ((
  request: AnalysisSalaryRequest,
) => Promise<AutomaticNetPayForecast>) & {
  readonly cacheIdentity: string;
  readonly monthlyNetVersion?: number;
  readonly absencePayrollVersion?: number;
  readonly externalPayrollGeneration?: number;
  readonly prepare?: (request: AnalysisSalaryRequest) => Promise<PreparedAnalysisSalary>;
};
const completed = createAnalysisResultCache<AutomaticNetPayForecast>();

export function selectMonthlyNetCalculator(
  request: AnalysisSalaryRequest,
  calculator: MonthlyRustNetCalculator | null | undefined,
) {
  return calculator &&
    supportsNativePayrollMonth(
      request.month,
      request.context.entries,
      request.profile,
      request.context.resolver,
      calculator,
    )
    ? calculator
    : null;
}

export function monthlyRustNetRequest(
  request: AnalysisSalaryRequest,
  calculator: MonthlyRustNetCalculator | null | undefined,
): AnalysisSalaryRequest {
  const selected = selectMonthlyNetCalculator(request, calculator);
  if (selected) return { ...request, netCalculationIdentity: selected.cacheIdentity };
  if (!request.netCalculationIdentity) return request;
  const clean = { ...request };
  delete clean.netCalculationIdentity;
  return clean;
}

export function readMonthlyRustNetForecast(
  request: AnalysisSalaryRequest,
  calculator: MonthlyRustNetCalculator,
) {
  const input = monthlyRustNetRequest(request, calculator);
  return completed.read(
    input.context.resolver,
    analysisSalaryKey(input),
    isCurrentAnalysisMonth(input.month, input.profile.timeZone),
  );
}

/** Raw financial data only. No native views or formatted display values. */
export function monthlyRustNetResult(
  request: AnalysisSalaryRequest,
  report: MonthlyRustDomainReport,
): AutomaticNetPayForecast {
  if (report.period.kind !== "MONTH" || report.period.month !== request.month)
    throw new Error("RUST_NET_PERIOD_MISMATCH");
  const section = report.sections.net;
  if (
    !section ||
    typeof section !== "object" ||
    !("state" in section) ||
    section.state !== "READY" ||
    !("value" in section) ||
    !isMonthlyNetForecast(section.value, request)
  )
    throw new Error("RUST_NET_OUTPUT_INVALID");
  if (section.value.sourceMonth !== request.settings?.month)
    throw new Error("RUST_NET_SETTINGS_MISMATCH");
  return section.value;
}

export function createStoredMonthlyRustNetCalculator(
  db: SQLiteDatabase,
  transport: MonthlyRustTransport,
  diagnosis: RuleCatalogRuntimeDiagnosis,
): MonthlyRustNetCalculator {
  const read = createStoredMonthlyRustInputReader(
    db,
    diagnosis,
    transport.absencePayrollVersion === 1 ? "ABSENCE_PAYROLL" : "FULL",
  );
  const finance = createMonthlyRustFinanceBridge(transport);
  const prepare =
    process.env.EXPO_PUBLIC_RUST_SALARY_PREPARATION === "1"
      ? createStoredMonthlyRustSalaryPreparation(db, transport, diagnosis)
      : undefined;
  const calculator: MonthlyRustNetCalculator = Object.assign(
    async (request: AnalysisSalaryRequest) => {
      const input = monthlyRustNetRequest(request, calculator);
      if (!input.netCalculationIdentity) throw new Error("RUST_NET_MONTH_UNSUPPORTED");
      if (!input.settings) throw new Error("RUST_NET_SETTINGS_MISSING");
      const key = analysisSalaryKey(input);
      const cached = completed.read(
        input.context.resolver,
        key,
        isCurrentAnalysisMonth(input.month, input.profile.timeZone),
      );
      if (cached) return cached;
      const captured = await read({ entries: input.context.entries, profile: input.profile });
      const sources = monthlySalarySources(input, captured.sources);
      const result = monthlyRustNetResult(
        input,
        await finance(
          {
            month: input.month,
            perspective: input.payment?.perspective ?? "EARNED",
            sections: { time: false, gross: false, net: true, checks: false },
          },
          { ...captured, sources },
        ),
      );
      if (result.result.status === "available")
        completed.write(
          input.context.resolver,
          key,
          result,
          isCurrentAnalysisMonth(input.month, input.profile.timeZone),
        );
      return result;
    },
    {
      cacheIdentity:
        transport.expectedEngineVersion +
        (prepare ? ":salary-preparation-v1" : ":monthly-net-v1") +
        (transport.monthlyNetVersion === 1 ? ":dated-payroll-v1" : ""),
      absencePayrollVersion: transport.absencePayrollVersion,
      monthlyNetVersion: transport.monthlyNetVersion,
      ...(transport.externalPayrollVersion === 1 &&
      diagnosis.source === "STORED" &&
      diagnosis.selectedGeneration != null
        ? { externalPayrollGeneration: diagnosis.selectedGeneration }
        : {}),
      ...(prepare
        ? {
            prepare: async (request: AnalysisSalaryRequest) => {
              if (!selectMonthlyNetCalculator(request, calculator))
                throw new Error("RUST_NET_MONTH_UNSUPPORTED");
              return prepare(request);
            },
          }
        : {}),
    },
  );
  return calculator;
}

export function* monthlyRustNetSteps(
  request: AnalysisSalaryRequest,
  calculator: MonthlyRustNetCalculator,
): Generator<AnalysisWorkYield, AutomaticNetPayForecast, void> {
  if (!request.settings) throw new Error("RUST_NET_SETTINGS_MISSING");
  const selected = selectMonthlyNetCalculator(request, calculator);
  if (!selected)
    return yield* prepareAutomaticNetPaySteps(
      request.month,
      request.settings,
      request.profile,
      request.context,
      request.payment,
    );
  let result: AutomaticNetPayForecast | undefined;
  yield selected(request).then((value) => {
    result = value;
  });
  if (!result) throw new Error("RUST_NET_OUTPUT_INVALID");
  return result;
}
