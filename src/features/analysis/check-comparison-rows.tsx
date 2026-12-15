import { View, StyleSheet } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { usePalette } from "@/theme/palette";
import { CHECK_REFERENCE_TYPOGRAPHY } from "@/theme/typography";
import { Text } from "@/ui/text";
import { SPACING } from "@/theme/tokens";

type Row = readonly [string, string];
export type ComparisonRows = readonly [Row, Row, Row];

export function CheckComparisonRows({ rows, accent }: { rows: ComparisonRows; accent: string }) {
  const p = usePalette();
  const { width, fontScale } = useLunaWindowDimensions();
  const stack = width / fontScale < 320;
  return (
    <>
      {rows.map(([label, value], index) => {
        const difference = index === 2;
        return (
          <View
            key={label}
            accessible
            accessibilityLabel={label + ", " + value}
            style={{
              flexDirection: stack ? "column" : "row",
              gap: stack ? SPACING.xs : SPACING.sm,
              justifyContent: "space-between",
              ...(difference
                ? {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderColor: p.separator,
                    paddingTop: SPACING.sm,
                  }
                : {}),
            }}
          >
            <Text style={{ ...CHECK_REFERENCE_TYPOGRAPHY.body, color: p.textMuted, flexShrink: 1 }}>
              {label}
            </Text>
            <Text
              style={{
                ...CHECK_REFERENCE_TYPOGRAPHY.body,
                fontWeight: "700",
                flexShrink: 1,
                textAlign: stack ? "left" : "right",
                color: difference ? accent : p.text,
              }}
            >
              {value}
            </Text>
          </View>
        );
      })}
    </>
  );
}
