import { Text } from "@/ui/text";
import { usePalette } from "@/theme/palette";
import { View } from "react-native";
import { RADII, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import {
  analysisSeverityVisual,
  type AnalysisSeverity,
} from "@/features/analysis/analysis-severity";

export function AnalysisCountBadge({
  count,
  accent,
  severity = "neutral",
}: {
  readonly count: number;
  readonly accent: string;
  readonly severity?: AnalysisSeverity;
}) {
  const palette = usePalette();
  const visual = analysisSeverityVisual(severity, accent, palette);
  return (
    <View
      accessibilityElementsHidden
      style={{
        minWidth: 44,
        minHeight: 44,
        paddingHorizontal: SPACING.xs,
        paddingVertical: SPACING.xxs,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: visual.badgeBorderWidth,
        borderColor: visual.badgeBorderColor,
        borderRadius: RADII.pill,
        backgroundColor: visual.badgeBackgroundColor,
      }}
    >
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={{
          color: visual.badgeTextColor,
          ...TYPOGRAPHY.highlightCount,
          fontVariant: ["tabular-nums"],
        }}
      >
        {count}
      </Text>
    </View>
  );
}
