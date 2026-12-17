import { useId } from "react";
import { View } from "react-native";
import Svg, { Path, Circle, Rect, ClipPath, Defs, G } from "react-native-svg";
import { usePalette } from "@/theme/palette";
import { RADII, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { Text } from "@/ui/text";

type Point = {
  readonly value: number | null;
  readonly target?: number | null;
  readonly month: string;
};
export function annualPlot(months: readonly Point[]) {
  const max = Math.max(1, ...months.map((m) => Math.max(m.value ?? 0, m.target ?? 0)));
  const y = (minutes: number) => 138 - (124 * Math.max(0, minutes)) / max;
  let line = "",
    clip = "";
  const points = months.map(({ month, value, target }, i) => {
    const x = 14 + 28 * i;
    const limit = target == null ? null : y(target);
    const previous = months[i - 1]?.target;
    if (limit !== null) {
      if (previous == null) {
        line += "M" + x + " " + limit;
        clip += "M" + (x - 14) + " 0 V" + limit + " H" + x;
      } else {
        const segment =
          " C" +
          (x - 18) +
          " " +
          y(previous) +
          " " +
          (x - 10) +
          " " +
          limit +
          " " +
          x +
          " " +
          limit;
        line += segment;
        clip += segment;
      }
      if (months[i + 1]?.target == null) clip += " H" + (x + 14) + " V0 Z ";
    }
    const top = value === null ? null : Math.min(135, y(value));
    return {
      month,
      x,
      limit,
      top,
      excess: value != null && target != null && value > target,
      small: value != null && limit !== null && limit - y(value) < 3,
    };
  });
  return { line, clip, points };
}
export function AnnualHoursPlot({
  months,
  selection,
}: {
  readonly months: readonly Point[];
  readonly selection: string;
}) {
  const p = usePalette();
  const id = "hours" + useId().replace(/[^a-z0-9]/gi, "");
  const { line, clip, points } = annualPlot(months);
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: 0, left: 0, right: 0, height: 144 }}
    >
      <Svg
        width="100%"
        height="144"
        viewBox={"0 0 " + 28 * months.length + " 144"}
        preserveAspectRatio="none"
      >
        {points.map(({ month, x, top }) =>
          top === null ? (
            <Rect
              key={month}
              x={x - 8}
              y={14}
              width={16}
              height={124}
              rx={3}
              stroke={p.textMuted}
              strokeDasharray="3 4"
              fill="none"
            />
          ) : (
            <Rect
              key={month}
              x={x - 8.5}
              y={top}
              width={17}
              height={138 - top}
              rx={3}
              fill={p.text}
              opacity={selection === month ? 1 : 0.46}
            />
          ),
        )}
        {clip ? (
          <>
            <Defs>
              <ClipPath id={id}>
                <Path d={clip} />
              </ClipPath>
            </Defs>
            <G clipPath={"url(#" + id + ")"}>
              {points.map(({ month, x, top, excess }) =>
                excess && top !== null ? (
                  <Rect
                    key={month}
                    x={x - 8.5}
                    y={top}
                    width={17}
                    height={138 - top}
                    rx={3}
                    fill={p.positiveBalance}
                  />
                ) : null,
              )}
            </G>
            <Path d={line} stroke={p.text} fill="none" strokeWidth={1.7} />
            {points.map(({ month, x, limit, excess, small }) =>
              limit === null ? null : (
                <Circle
                  key={month}
                  cx={x}
                  cy={limit}
                  r={selection === month ? 4 : 2.6}
                  strokeWidth={1.6}
                  stroke={
                    small && excess ? p.positiveBalance : selection === month ? p.surface : p.text
                  }
                  fill={
                    small && excess ? p.positiveBalance : selection === month ? p.text : p.surface
                  }
                />
              ),
            )}
          </>
        ) : null}
      </Svg>
    </View>
  );
}
export function HoursLegend({
  label,
  hasTarget,
}: {
  readonly label: string;
  readonly hasTarget: boolean;
}) {
  const p = usePalette();
  const style = { ...TYPOGRAPHY.caption, color: p.textMuted };
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: SPACING.xs,
      }}
    >
      <View
        style={{
          height: 11,
          width: 9,
          borderRadius: RADII.small / 4,
          backgroundColor: p.text,
          opacity: 0.46,
        }}
      />
      <Text style={style}>{label}</Text>
      {hasTarget ? (
        <>
          <View
            style={{
              marginLeft: SPACING.md,
              width: 19,
              height: 2,
              justifyContent: "center",
              alignItems: "center",
              backgroundColor: p.text,
            }}
          >
            <View
              style={{
                width: 7,
                height: 7,
                borderWidth: 1.5,
                borderColor: p.text,
                borderRadius: RADII.pill,
                backgroundColor: p.surface,
              }}
            />
          </View>
          <Text style={style}>Soll</Text>
        </>
      ) : null}
    </View>
  );
}
