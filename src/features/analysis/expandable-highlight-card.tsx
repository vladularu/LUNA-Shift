import { Text } from "@/ui/text";
import Ionicons from "@/ui/icon";
import type { ComponentProps, ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { AnalysisCardDetails } from "@/features/analysis/analysis-card-details";
import { usePalette } from "@/theme/palette";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { SPACING } from "@/theme/tokens";
import { cardHeaderFrame } from "@/theme/card-layout";
import { cardTextStyle } from "@/theme/card-typography";
import { CardFooterLine, CardSeparator, SurfaceCard } from "@/ui/design-system";
import { AnalysisCountBadge } from "./analysis-count-badge";
import { AnalysisSeveritySymbol, type AnalysisSeverity } from "./analysis-severity";

export function ExpandableHighlightCard({
  title,
  value,
  countBadge,
  summary,
  accessibilitySeverityLabel,
  severity = "neutral",
  icon,
  accent,
  expanded,
  onToggle,
  children,
}: {
  readonly title: string;
  readonly value: string;
  readonly countBadge?: number;
  readonly summary?: string;
  readonly accessibilitySeverityLabel?: string;
  readonly severity?: AnalysisSeverity;
  readonly icon: ComponentProps<typeof Ionicons>["name"];
  readonly accent: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  const palette = usePalette();
  const { fontScale } = useLunaWindowDimensions();
  const largeText = fontScale >= 1.3;
  const accessibleValue = countBadge === undefined ? value : `${countBadge} ${value}`;
  return (
    <View>
      <SurfaceCard>
        <Pressable
          accessibilityHint={expanded ? "Blendet die Details aus" : "Blendet die Details ein"}
          accessibilityLabel={[title, accessibleValue, accessibilitySeverityLabel, summary]
            .filter(Boolean)
            .join(", ")}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={onToggle}
          style={({ pressed }) => ({
            ...cardHeaderFrame(palette.dark, SPACING.lg),
            minHeight: 100,
            gap: SPACING.sm,
            backgroundColor: "transparent",
            opacity: pressed ? 0.78 : 1,
            paddingVertical: SPACING.md,
          })}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm }}>
            <AnalysisSeveritySymbol accent={accent} name={icon} severity={severity} />
            <Text
              maxFontSizeMultiplier={TEXT_MAX_SCALE}
              selectable
              style={{ minWidth: 0, flex: 1, color: palette.text, ...TYPOGRAPHY.highlightTitle }}
            >
              {title}
            </Text>
            <Ionicons
              accessibilityElementsHidden
              color={palette.textMuted}
              name={expanded ? "chevron-up" : "chevron-down"}
              size={19}
            />
          </View>
          <View style={{ gap: SPACING.xxs }}>
            {countBadge === undefined ? (
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                selectable
                style={{
                  color: palette.text,
                  ...TYPOGRAPHY.highlightValue,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {value}
              </Text>
            ) : (
              <View
                style={{
                  flexDirection: largeText ? "column" : "row",
                  alignItems: largeText ? "flex-start" : "center",
                  gap: SPACING.md,
                }}
              >
                <AnalysisCountBadge count={countBadge} accent={accent} severity={severity} />
                <Text
                  maxFontSizeMultiplier={TEXT_MAX_SCALE}
                  selectable
                  style={{
                    minWidth: 0,
                    flex: largeText ? undefined : 1,
                    alignSelf: largeText ? "stretch" : undefined,
                    color: palette.text,
                    ...TYPOGRAPHY.highlightCountLabel,
                  }}
                >
                  {value}
                </Text>
              </View>
            )}
            {summary ? (
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                selectable
                style={{
                  ...TYPOGRAPHY.highlightSummary,
                  ...cardTextStyle(palette, "note"),
                }}
              >
                {summary}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <AnalysisCardDetails expanded={expanded}>
          <CardSeparator inset={0} />
          {children}
          <CardFooterLine />
        </AnalysisCardDetails>
      </SurfaceCard>
    </View>
  );
}
