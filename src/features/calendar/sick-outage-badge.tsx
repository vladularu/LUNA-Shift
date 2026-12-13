import { StyleSheet, View } from "react-native";
import { CALENDAR_METRICS, CORNER_CURVE } from "@/theme/tokens";
import { Text } from "@/ui/text";

// The label replaces the planned title, never the weekday or the planned time.
export function SickOutageBadge({
  height,
  detail,
  colors,
}: {
  height: number;
  detail: string | null;
  colors: { detail: string; onDetail: string };
}) {
  const row = {
    height,
    lineHeight: height,
    fontSize: Math.min(CALENDAR_METRICS.entryFontSize, height - 1),
  };
  return (
    <View style={styles.chip} testID="calendar-sick-outage-badge">
      <Text allowFontScaling={false} style={[styles.label, row]}>
        Krank
      </Text>
      {detail && (
        <Text
          allowFontScaling={false}
          style={[styles.detail, row, { color: colors.onDetail, backgroundColor: colors.detail }]}
        >
          {detail}
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  chip: {
    width: "100%",
    overflow: "hidden",
    borderRadius: CALENDAR_METRICS.chipRadius,
    borderCurve: CORNER_CURVE,
  },
  label: {
    textAlign: "center",
    fontWeight: "700",
    color: CALENDAR_METRICS.sickOutageText,
    backgroundColor: CALENDAR_METRICS.sickOutageBackground,
  },
  detail: { textAlign: "center", fontWeight: "500", fontVariant: ["tabular-nums"] },
});
