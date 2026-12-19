import { useEffect, useMemo, useState } from "react";
import { useSQLiteContext } from "expo-sqlite";
import type { CalendarEntry, UserProfile } from "@/domain/types";
import { storedGenerationOf } from "@/application/rule-catalog-runtime";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import { embeddedReviewedRuleResolver } from "@/rules/embedded-reviewed-rules";
import { createStoredMonthlyRustInputReader } from "./monthly-rust-source";
import { createMonthlyRustFinanceBridge } from "./monthly-rust-finance";
import { getMonthlyRustTransport } from "./monthly-rust-transport";

interface Request {
  readonly kind: "METRICS" | "ABSENCE" | "SALARY";
  readonly date: string;
  readonly draft?: unknown;
}
interface Result {
  readonly value: unknown;
  readonly pending: boolean;
  readonly failed: boolean;
}
type Preview = (
  request: Request,
  entries: readonly CalendarEntry[],
  profile: UserProfile | null,
  enabled: boolean,
) => Result | undefined;
const pending: Result = { value: null, pending: true, failed: false };
const failed: Result = { value: null, pending: false, failed: true };
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export const useNativeDayPreview: Preview = (request, entries, profile, enabled) => {
  const db = useSQLiteContext();
  const { resolver, diagnosis } = useRuleCatalogRuntime();
  const transport = useMemo(() => getMonthlyRustTransport(), []);
  const active =
    enabled &&
    !!profile &&
    transport?.dayPreviewVersion === 1 &&
    transport.payrollContinuationVersion === 1;
  const compatible =
    active &&
    (diagnosis.source === "STORED"
      ? transport.externalPayrollVersion === 1 &&
        diagnosis.selectedGeneration != null &&
        storedGenerationOf(resolver) === diagnosis.selectedGeneration
      : diagnosis.source === "APP_EMBEDDED"
        ? resolver === embeddedReviewedRuleResolver
        : diagnosis.source === "LEGACY_EMBEDDED" && resolver === bundledRuleResolver);
  // A draft is constructed during render. A change to the wire data immediately
  // hides the previous result, including while a prior worker is still running.
  const draft = compatible ? JSON.stringify(request) : "";
  const operation = useMemo(() => {
    if (!compatible || !profile || !transport) return null;
    return async (current: () => boolean) => {
      const preview: Request = JSON.parse(draft);
      const captured = await createStoredMonthlyRustInputReader(
        db,
        diagnosis,
        "DAY",
      )({ entries, profile });
      const work = captured.sources.WORK_PROFILE;
      const row = record(work) && work.profileRow;
      if (
        !current() ||
        !record(row) ||
        row.updated_at !== profile.updatedAt ||
        row.time_zone !== profile.timeZone ||
        row.weekly_minutes !== profile.weeklyMinutes
      )
        return failed;
      const report = await createMonthlyRustFinanceBridge(transport)(
        {
          month: preview.date.slice(0, 7),
          perspective: "EARNED",
          sections: { gross: true, time: false, net: false, checks: false },
          dayPreview: { ...preview, entries: entries.filter((e) => e.deletedAt === null) },
        },
        captured,
      );
      const section = report.sections.gross;
      if (!record(section) || section.state !== "READY" || !record(section.value)) return failed;
      return { value: section.value, pending: false, failed: false };
    };
  }, [compatible, db, diagnosis, draft, entries, profile, transport]);
  const [last, setLast] = useState<{ operation: typeof operation; result: Result }>();
  useEffect(() => {
    if (!operation) return;
    let current = true;
    const timer = setTimeout(() => {
      void operation(() => current)
        .catch(() => failed)
        .then((result) => {
          if (current) setLast({ operation, result });
        });
    }, 60);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [operation]);
  if (!active) return undefined;
  if (!operation) return failed;
  return last?.operation === operation ? last.result : pending;
};
export const useDayPreview: Preview =
  process.env.EXPO_PUBLIC_RUST_MONTH_TRIAL === "1" ? useNativeDayPreview : () => undefined;
