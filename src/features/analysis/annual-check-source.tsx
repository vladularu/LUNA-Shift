import { useMemo, useEffect, useCallback, useState, type ReactNode } from "react";
import type { CalendarEntry, UserProfile, ShiftEntry } from "@/domain/types";
import type { RuleResolver } from "@/rules/rule-resolver";
import { requireResolvedPackage } from "@/rules/rule-resolver";
import { captureRuleComputation } from "./rule-computation";
import { selectComplianceShifts } from "./analysis-data";
import { useDeferredMonthlyCompliance } from "./use-monthly-compliance";
import { splitFindings, type YearSplit, type YearSplits } from "./annual-check-split";
import type { AnnualReport } from "./annual-report";
const empty: readonly ShiftEntry[] = [];
interface Source {
  readonly entries: readonly CalendarEntry[];
  readonly profile: UserProfile;
  readonly resolver: RuleResolver;
}
function MonthSplit({
  source,
  month,
  publish,
}: {
  readonly source: Source;
  readonly month: string;
  readonly publish: (month: string, result: YearSplit | null) => void;
}) {
  const { entries, profile, resolver } = source;
  const input = useMemo(
    () =>
      captureRuleComputation(() => {
        requireResolvedPackage(resolver.resolveHoliday(month + "-01"));
        return selectComplianceShifts(entries, month, resolver);
      }),
    [entries, month, resolver],
  );
  const { result, error } = useDeferredMonthlyCompliance({
    month,
    profile,
    ruleResolver: resolver,
    enabled: input.ok,
    shifts: input.ok ? input.value : empty,
  });
  useEffect(() => {
    if (result) publish(month, splitFindings(result));
    else if (error || !input.ok) publish(month, null);
  }, [month, input, error, result, publish]);
  return null;
}
// Native annual summaries only expose combined totals. Use the same deferred month
// results as the drill-down, just for months with findings on the open check page.
export function AnnualCheckSource({
  entries,
  profile,
  resolver,
  report,
  children,
}: {
  readonly entries: readonly CalendarEntry[];
  readonly profile: UserProfile | null;
  readonly resolver: RuleResolver;
  readonly report: AnnualReport | null;
  readonly children: (parts: YearSplits) => ReactNode;
}) {
  const source = useMemo(
    () =>
      profile && report?.complianceCoverageComplete ? { entries, profile, resolver, report } : null,
    [entries, profile, resolver, report],
  );
  const [state, setState] = useState<{ source: typeof source; parts: YearSplits }>({
    source: null,
    parts: {},
  });
  const publish = useCallback(
    (month: string, value: YearSplit | null) =>
      setState((last) => {
        const previous = last.source === source ? last.parts : {};
        if (
          previous[month] !== undefined &&
          JSON.stringify(previous[month]) === JSON.stringify(value)
        )
          return last;
        return { source, parts: { ...previous, [month]: value } };
      }),
    [source],
  );
  return (
    <>
      {source?.report.months
        .filter((m) => m.criticalCount + m.warningCount + (m.infoCount ?? 0) > 0)
        .map((m) => (
          <MonthSplit key={m.month} month={m.month} source={source} publish={publish} />
        ))}
      {children(state.source === source ? state.parts : {})}
    </>
  );
}
