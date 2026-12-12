import type { ComponentProps } from "react";
import { View } from "react-native";

import type { Palette } from "@/theme/palette-values";
import { usePalette } from "@/theme/palette";
import { RADII } from "@/theme/tokens";
import Ionicons from "@/ui/icon";
import { WARNING_ICON, WarningSymbol } from "@/ui/warning-symbol";

export type AnalysisSeverity = "critical" | "warning" | "info" | "success" | "neutral";

export function checkAlertSeverity(counts: {
  readonly criticalCount: number;
  readonly warningCount: number;
}): "warning" | "critical" | null {
  if (counts.criticalCount > 0) return "critical";
  if (counts.warningCount > 0) return "warning";
  return null;
}

type AnalysisSeverityVisual = {
  readonly color: string;
  readonly iconColor: string;
  readonly iconBackgroundColor: string;
  readonly badgeTextColor: string;
  readonly badgeBackgroundColor: string;
  readonly badgeBorderColor: string;
  readonly badgeBorderWidth: number;
};

export function analysisSeverityIconName(
  severity: AnalysisSeverity,
): ComponentProps<typeof Ionicons>["name"] {
  switch (severity) {
    case "critical":
    case "warning":
      return WARNING_ICON;
    case "success":
      return "shield-checkmark-outline";
    case "info":
      return "information-circle-outline";
    default:
      return "ellipse-outline";
  }
}

export function analysisSeverityLabel(severity: AnalysisSeverity): string | null {
  switch (severity) {
    case "critical":
      return "Kritische Meldung enthalten";
    case "warning":
      return "Warnung enthalten";
    case "info":
      return "Hinweis enthalten";
    case "success":
      return "Keine Auffälligkeiten";
    default:
      return null;
  }
}

export function analysisSeverityVisual(
  severity: AnalysisSeverity,
  accent: string | undefined,
  palette: Palette,
): AnalysisSeverityVisual {
  const alert = severity === "critical" || severity === "warning";
  const color =
    severity === "critical"
      ? palette.dangerAction
      : severity === "warning"
        ? palette.warning
        : severity === "success"
          ? palette.success
          : severity === "info"
            ? palette.info
            : (accent ?? palette.textMuted);

  return {
    color,
    iconColor: alert ? palette.onDanger : color,
    iconBackgroundColor: alert ? color : `${color}1F`,
    badgeTextColor: alert ? palette.onDanger : color,
    badgeBackgroundColor: alert ? color : `${color}1F`,
    badgeBorderColor: alert ? color : `${color}52`,
    badgeBorderWidth: severity === "critical" ? 2 : 1,
  };
}

export function AnalysisSeveritySymbol({
  accent,
  containerSize = 28,
  iconSize = 15,
  name,
  severity,
  testID,
}: {
  readonly accent?: string;
  readonly containerSize?: number;
  readonly iconSize?: number;
  readonly name: ComponentProps<typeof Ionicons>["name"];
  readonly severity: AnalysisSeverity;
  readonly testID?: string;
}) {
  const palette = usePalette();
  if (severity === "critical" || severity === "warning") {
    return <WarningSymbol size={containerSize} testID={testID} />;
  }
  const visual = analysisSeverityVisual(severity, accent, palette);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      testID={testID}
      style={{
        width: containerSize,
        height: containerSize,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: RADII.control,
        backgroundColor: visual.iconBackgroundColor,
      }}
    >
      <Ionicons color={visual.iconColor} name={name} size={iconSize} />
    </View>
  );
}
