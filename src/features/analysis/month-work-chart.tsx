import { memo, useId, useMemo } from "react";
import { View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Svg, { Path, ClipPath, Defs, LinearGradient, Stop } from "react-native-svg";
import { MonthCursor, INSET, SPAN, PLOT_WIDTH, useMonthCursor } from "./month-chart-gesture";
import { Temporal } from "@js-temporal/polyfill";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { employmentProfileAt } from "@/domain/employment-history";
import type { calculateMonthlySummary } from "@/engine/monthly-summary";
import { calculateMonthlyWorkingTimeTarget } from "@/engine/working-time-target";
import { calculateDailyWorkCredit } from "@/engine/daily-summary";
import { projectDutyCalendarDays } from "@/engine/special-duty";
import { formatPreciseMinutes } from "@/engine/working-time";
import { formatMonthTitle } from "@/engine/calendar";
import type { RuleResolver } from "@/rules/rule-resolver";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { SurfaceCard, CardSeparator } from "@/ui/design-system";
import { Text } from "@/ui/text";

import { AnalysisCardHeader } from "./analysis-list-card";
import { captureRuleComputation } from "./rule-computation";

type Inputs = {
  readonly summary: ReturnType<typeof calculateMonthlySummary>;
  readonly entries: readonly ShiftEntry[];
  readonly profile: UserProfile;
  readonly resolver: RuleResolver;
};
type Day = { readonly actual: number; readonly target: number };

// Use the same day ledger and time credits as the monthly account, including holiday reductions.
export function monthWorkDays({ summary, entries, profile, resolver }: Inputs): Day[] {
  if (summary.timeAccountMinutes === null || summary.specialDutyNotes?.length) return [];
  const { month } = summary;
  const effective = employmentProfileAt(profile, month + "-01");
  const ledger =
    summary.targetCalculation ?? calculateMonthlyWorkingTimeTarget(month, effective, resolver);
  const days = Temporal.PlainYearMonth.from(month).daysInMonth;
  if (ledger.days.length !== days) return [];
  const credits = summary.specialDutyTimeCredits ?? [];
  const excluded = new Set(credits.map((c) => c.shiftId));
  const shifts = projectDutyCalendarDays(entries).filter(
    (e) => e.deletedAt === null && !excluded.has(e.id),
  );
  const series: Day[] = [];
  let actual = 0,
    target = 0;
  for (const day of ledger.days) {
    if (day.targetMinutes === null) return [];
    target += day.targetMinutes;
    const daily = shifts.filter((entry) => entry.date === day.date);
    if (daily.length)
      actual += calculateDailyWorkCredit(day.date, daily, effective, resolver).actualMinutes;
    for (const c of credits) {
      if (c.creditedMinutes === null || !c.date.startsWith(month)) return [];
      if (c.date === day.date) actual += c.creditedMinutes;
    }
    series.push({ actual, target });
  }
  // Never present a different closing balance from the existing summary.
  return target === summary.targetMinutes &&
    Math.abs(actual - (summary.timeAccountMinutes ?? summary.actualMinutes)) < 0.0001
    ? series
    : [];
}

function geometry(days: readonly Day[]) {
  const values = days.flatMap((day) => [day.actual, day.target]);
  const min = Math.min(0, ...values),
    max = Math.max(1, ...values);
  const path = (key: keyof Day) =>
    days
      .map(
        (day, i) => (i ? "L" : "M") + (INSET + (SPAN * i) / (days.length - 1)) + " " + y(day[key]),
      )
      .join(" ");
  function y(value: number) {
    return 140 - (130 * (value - min)) / (max - min);
  }
  return {
    actual: path("actual"),
    target: path("target"),
    points: days.map((d) => ({ y: y(d.actual), positive: d.actual > d.target })),
  };
}
const Plot = memo(function Plot({
  actual,
  target,
}: {
  readonly actual: string;
  readonly target: string;
}) {
  const p = usePalette();
  const id = useId().replace(/[^a-zA-Z0-9]/gu, "");
  return (
    <Svg
      width="100%"
      height={148}
      viewBox={"0 0 " + PLOT_WIDTH + " 148"}
      preserveAspectRatio="none"
      pointerEvents="none"
    >
      <Defs>
        <LinearGradient id={"shade" + id} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor={p.text} stopOpacity={0.09} />
          <Stop offset="100%" stopColor={p.text} stopOpacity={0} />
        </LinearGradient>
        <ClipPath id={"plus" + id}>
          <Path d={target + " V0 H6 Z"} transform="translate(0,-1.2)" />
        </ClipPath>
      </Defs>
      {[0, 1, 2].map((n) => (
        <Path key={n} d={"M6 " + (140 - 45 * n) + " H314"} stroke={p.cardSeparator} />
      ))}
      <Path d={actual + " V140 H6 Z"} fill={"url(#shade" + id + ")"} />
      <Path d={target} stroke={p.textMuted} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
      <Path d={actual} stroke={p.text} strokeWidth={2.2} strokeLinejoin="round" fill="none" />
      <Path
        d={actual}
        stroke={p.positiveBalance}
        strokeWidth={2.4}
        strokeLinejoin="round"
        fill="none"
        clipPath={"url(#plus" + id + ")"}
      />
    </Svg>
  );
});
export function MonthWorkChart({ summary, entries, profile, resolver }: Inputs) {
  const result = useMemo(
    () => captureRuleComputation(() => monthWorkDays({ summary, entries, profile, resolver })),
    [summary, entries, profile, resolver],
  );
  const days = result.ok ? result.value : [];
  if (!days.length) return null;
  return <MonthlyCurve days={days} summary={summary} />;
}
function MonthlyCurve({
  days,
  summary,
}: {
  readonly days: readonly Day[];
  readonly summary: Inputs["summary"];
}) {
  const p = usePalette();
  const { gesture, selected: index, width, position, adjust } = useMonthCursor(days.length);
  const { actual, target, points } = useMemo(() => geometry(days), [days]);
  const day = days[index];
  const monthName = useMemo(() => formatMonthTitle(summary.month).split(" ")[0], [summary.month]);
  const actualLabel = summary.timeAccountMinutes === undefined ? "Ist" : "Zeitkonto";
  const delta = day.actual - day.target;
  const balance = (delta > 0 ? "+" : "") + formatPreciseMinutes(delta) + " h";
  const label = "Bis " + (index + 1) + ". " + monthName;
  const detail =
    "Soll " +
    formatPreciseMinutes(day.target) +
    " h · " +
    actualLabel +
    " " +
    formatPreciseMinutes(day.actual) +
    " h";
  const small = { ...TYPOGRAPHY.footnote, color: p.textMuted };
  return (
    <SurfaceCard>
      <AnalysisCardHeader
        title="Monatsverlauf"
        icon="stats-chart-outline"
        accessory={<Text style={small}>Stunden</Text>}
      />
      <View style={{ paddingHorizontal: SPACING.lg, paddingBottom: SPACING.lg, gap: SPACING.sm }}>
        <GestureDetector gesture={gesture}>
          <View
            collapsable={false}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Monatsverlauf"
            accessibilityValue={{
              min: 1,
              max: days.length,
              now: index + 1,
              text: label + ", " + detail + ", Saldo " + balance,
            }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(e) => adjust(e.nativeEvent.actionName === "increment" ? 1 : -1)}
            onLayout={(e) => width.set(e.nativeEvent.layout.width)}
          >
            <View pointerEvents="none">
              <Plot actual={actual} target={target} />
              <MonthCursor points={points} position={position} />
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              {[1, 8, 15, 22, days.length].map((d) => (
                <Text key={d} style={small}>
                  {d}.
                </Text>
              ))}
            </View>
          </View>
        </GestureDetector>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: SPACING.sm,
            paddingVertical: SPACING.xs,
          }}
        >
          <View style={{ backgroundColor: p.text, width: 18, height: 2 }} />
          <Text style={small}>{actualLabel}</Text>
          <View style={{ flexDirection: "row", gap: 3, marginLeft: SPACING.sm }}>
            {[1, 2, 3].map((n) => (
              <View key={n} style={{ backgroundColor: p.textMuted, width: 5, height: 1.5 }} />
            ))}
          </View>
          <Text style={small}>Soll</Text>
        </View>
        <CardSeparator inset={0} visible />
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: SPACING.xs,
            paddingTop: SPACING.xs,
          }}
        >
          <Text style={{ ...TYPOGRAPHY.bodyStrong, color: p.text }}>{label}</Text>
          <Text
            style={{
              ...TYPOGRAPHY.bodyStrong,
              color: delta > 0 ? p.positiveBalance : delta < 0 ? p.danger : p.text,
              fontVariant: ["tabular-nums"],
            }}
          >
            {balance}
          </Text>
        </View>
        <Text style={small}>{detail}</Text>
      </View>
    </SurfaceCard>
  );
}
