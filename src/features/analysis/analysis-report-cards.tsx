import { Text } from "@/ui/text";
import { View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";

import { SHIFT_TYPE_LABELS } from "@/domain/types";
import { formatMinutes } from "@/engine/working-time";
import type { MonthlyShiftTypeAnalysis } from "@/features/analysis/analysis-metrics";
import { SHIFT_TYPE_COLORS, usePalette } from "@/theme/palette";
import { cardTextStyle } from "@/theme/card-typography";
import { DEFAULT_SHIFT_SYMBOLS } from "@/theme/shift-symbols";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { SPACING } from "@/theme/tokens";
import { CARD_METRICS } from "@/theme/card-layout";
import { CardFooterLine, CardSeparator, ColorBadge, SurfaceCard } from "@/ui/design-system";
import { ReportCardTitle } from "./report-card-title";

export { ReportCardTitle } from "./report-card-title";

export function ShiftTypeCountCard({ analysis }: { readonly analysis: MonthlyShiftTypeAnalysis }) {
  return <ShiftTypeReportCard analysis={analysis} mode="COUNT" title="Schichten zählen" />;
}

export function ShiftTypeHoursCard({ analysis }: { readonly analysis: MonthlyShiftTypeAnalysis }) {
  return <ShiftTypeReportCard analysis={analysis} mode="HOURS" title="Stunden pro Schicht" />;
}

function ShiftTypeReportCard({
  analysis,
  mode,
  title,
}: {
  readonly analysis: MonthlyShiftTypeAnalysis;
  readonly mode: "COUNT" | "HOURS";
  readonly title: string;
}) {
  const palette = usePalette();
  const secondaryText = palette.textMuted;
  const items = analysis.items.filter((item) => mode === "COUNT" || item.minutes > 0);
  const { fontScale } = useLunaWindowDimensions();
  const stacked = fontScale >= 1.3;
  const totalValue =
    mode === "COUNT" ? String(analysis.totalCount) : `${formatMinutes(analysis.totalMinutes)} h`;
  return (
    <SurfaceCard accessibilityLabel={`${title}, Gesamt ${totalValue}`}>
      <ReportCardTitle title={title} />
      <View
        style={{
          paddingHorizontal: CARD_METRICS.contentInset,
          paddingTop: CARD_METRICS.contentTopPadding,
        }}
      >
        {items.map((item, index) => (
          <View key={item.type}>
            {index > 0 ? <CardSeparator inset={0} /> : null}
            <View
              accessibilityLabel={`${SHIFT_TYPE_LABELS[item.type]}: ${
                mode === "COUNT" ? item.count : `${formatMinutes(item.minutes)} Stunden`
              }`}
              accessible
              style={{
                minHeight: CARD_METRICS.rowMinHeight,
                flexDirection: "row",
                flexWrap: stacked ? "wrap" : "nowrap",
                alignItems: "center",
                gap: SPACING.md,
                rowGap: SPACING.xs,
                paddingVertical: SPACING.sm,
              }}
            >
              <ColorBadge
                color={SHIFT_TYPE_COLORS[item.type]}
                label={DEFAULT_SHIFT_SYMBOLS[item.type]}
                size={CARD_METRICS.iconSize}
              />
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                selectable
                style={{
                  minWidth: 0,
                  flex: 1,
                  color: secondaryText,
                  ...TYPOGRAPHY.body,
                }}
              >
                {SHIFT_TYPE_LABELS[item.type]}
              </Text>
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                selectable
                style={{
                  width: stacked ? "100%" : undefined,
                  color: palette.text,
                  ...TYPOGRAPHY.body,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {mode === "COUNT" ? item.count : `${formatMinutes(item.minutes)} h`}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <View style={{ marginHorizontal: CARD_METRICS.contentInset }}>
        <CardSeparator inset={0} />
      </View>
      <View
        accessibilityLabel={`Gesamt: ${totalValue}`}
        accessible
        style={{
          minHeight: CARD_METRICS.rowMinHeight,
          flexDirection: stacked ? "column" : "row",
          alignItems: stacked ? "stretch" : "center",
          justifyContent: "space-between",
          gap: SPACING.md,
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.sm,
        }}
      >
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          selectable
          style={{ color: secondaryText, ...TYPOGRAPHY.body }}
        >
          Gesamt
        </Text>
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          selectable
          style={{
            ...TYPOGRAPHY.body,
            ...cardTextStyle(palette, "total"),
            fontVariant: ["tabular-nums"],
          }}
        >
          {totalValue}
        </Text>
      </View>
      <CardFooterLine />
    </SurfaceCard>
  );
}

export { WorktimeCard } from "./worktime-card";
