import { View } from "react-native";
import { PLANNING_NIGHT_POLICY } from "@/domain/planning-night-policy";
import type { QuestionId } from "@/domain/workplace-rules";
import { SPACING, RADII } from "@/theme/tokens";
import { useRuleColors } from "@/theme/workplace";
import { Text, useTextScale } from "@/ui/text";
import { TYPOGRAPHY } from "@/theme/typography";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { type Draft, topics } from "./questions";
import { Explanation } from "./rule-fields";

type Row = readonly [string, string];
const recommendation = PLANNING_NIGHT_POLICY.firstNightHint - 1;
function nights(n: number) {
  return n === 1 ? "1 Nacht" : n + " Nächte";
}
function backgroundRows(id: QuestionId, draft: Draft): Row[] {
  if (id === "rest")
    return [
      ["Regulär", "mind. 11 Stunden"],
      ["Verkürzt", "mind. 10 Stunden"],
      ["Als Ausgleich", "mind. 12 Stunden"],
      ["Ausgleichsfrist", "1 Kalendermonat oder 4 Wochen"],
    ];
  if (id === "duration")
    return [
      ["Regulär pro Werktag", "max. 8 Stunden"],
      ["Mit Ausgleich", "max. 10 Stunden"],
    ];
  if (id !== "night") return [];
  const rows: Row[] = [["BAuA-Empfehlung", "max. " + nights(recommendation)]];
  const limit = Number(draft.count);
  if (draft.mode !== "limit" || !Number.isInteger(limit) || limit < 1 || limit > 366) return rows;
  const difference = limit - recommendation;
  rows.push(
    ["Deine Einstellung", "max. " + nights(limit)],
    [
      "Vergleich",
      difference === 0
        ? "Entspricht der Empfehlung"
        : nights(Math.abs(difference)) + (difference > 0 ? " darüber" : " darunter"),
    ],
  );
  return rows;
}

export function RuleBackground({
  id,
  draft,
  hasTVoeD,
}: {
  id: QuestionId;
  draft: Draft;
  hasTVoeD: boolean;
}) {
  const c = useRuleColors();
  const { width } = useLunaWindowDimensions();
  const scale = useTextScale();
  const stacked = width < 360 || scale > 1.15;
  const topic = topics[id];
  const rows = backgroundRows(id, draft);
  return (
    <>
      <Explanation text={topic.basis} />
      {rows.length > 0 && (
        <View
          style={{
            backgroundColor: c.panel,
            borderRadius: RADII.card,
            paddingHorizontal: SPACING.lg,
          }}
        >
          {rows.map(([label, value], index) => (
            <View
              key={label}
              accessible
              accessibilityLabel={label + ", " + value}
              style={{
                flexDirection: stacked ? "column" : "row",
                gap: stacked ? SPACING.xxs : SPACING.md,
                paddingVertical: SPACING.md,
                borderTopWidth: index === 0 ? 0 : 0.5,
                borderColor: c.edge,
                alignItems: stacked ? "stretch" : "center",
              }}
            >
              <Text style={[TYPOGRAPHY.compact, { color: c.muted, flex: stacked ? undefined : 1 }]}>
                {label}
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.compact,
                  {
                    color: c.ink,
                    flex: stacked ? undefined : 1.15,
                    fontWeight: "600",
                    textAlign: stacked ? "left" : "right",
                    fontVariant: ["tabular-nums"],
                  },
                ]}
              >
                {value}
              </Text>
            </View>
          ))}
        </View>
      )}
      {hasTVoeD && id === "week" && (
        <Explanation text="§ 6 TVöD-AT regelt die Verteilung der regelmäßigen Arbeitszeit." />
      )}
      {hasTVoeD && id === "weekend" && (
        <Explanation text="Bei regelmäßiger Sonn- und Feiertagsarbeit sehen § 49 Abs. 3 TVöD-BT-K und TVöD-BT-B 2 freie Tage innerhalb von 2 Wochen vor. Davon soll 1 Tag ein Sonntag sein." />
      )}
      <Explanation text={topic.detail} />
    </>
  );
}
