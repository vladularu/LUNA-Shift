import { View } from "react-native";
import { usePalette } from "@/theme/palette";
import { RADII, SPACING } from "@/theme/tokens";

export function MonthMeter({
  ratio,
  target = false,
}: {
  readonly ratio: number;
  readonly target?: boolean;
}) {
  const p = usePalette();
  const fill = Math.min(1, Math.max(0, ratio) * (target ? 0.8 : 1));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ marginVertical: SPACING.sm, marginBottom: target ? SPACING.lg : SPACING.md }}
    >
      <View
        style={{
          height: 5,
          borderRadius: RADII.pill,
          backgroundColor: p.cardSeparator,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: `${fill * 100}%`,
            height: "100%",
            backgroundColor: p.positiveBalance,
            borderRadius: RADII.pill,
          }}
        />
        {target ? (
          <View
            style={{
              position: "absolute",
              height: "100%",
              width: `${Math.min(fill, 0.8) * 100}%`,
              backgroundColor: p.text,
              borderRadius: fill <= 0.8 ? RADII.pill : 0,
            }}
          />
        ) : null}
      </View>
      {target ? (
        <View
          style={{
            position: "absolute",
            left: "80%",
            top: -2,
            bottom: -2,
            width: 1,
            backgroundColor: p.textMuted,
          }}
        />
      ) : null}
    </View>
  );
}
