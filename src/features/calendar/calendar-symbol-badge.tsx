import { StyleSheet, View } from "react-native";
import { calendarSymbolColor } from "./calendar-shift-header";
import { CALENDAR_METRICS, RADII } from "@/theme/tokens";
import { SharedShiftSymbol } from "@/ui/shared-shift-symbol";
import { ShiftSymbol } from "@/ui/shift-symbol";

export function CalendarSymbolBadge({
  symbol,
  color,
  pastelColors,
  size = CALENDAR_METRICS.symbolBadgeSize,
  calendarColor,
  testID,
}: {
  readonly symbol: string;
  readonly color: string;
  readonly pastelColors?: boolean;
  readonly size?: number;
  readonly calendarColor?: string;
  readonly testID?: string;
}) {
  const backgroundColor = calendarSymbolColor(color, pastelColors);
  const Symbol = calendarColor ? SharedShiftSymbol : ShiftSymbol;
  return (
    <View
      testID={testID ?? "calendar-symbol-badge"}
      style={[
        styles.badge,
        { width: size, height: size, backgroundColor },
        calendarColor && { borderColor: calendarColor, borderWidth: StyleSheet.hairlineWidth },
      ]}
    >
      <Symbol value={symbol} color={CALENDAR_METRICS.chipTextColor} size={Math.min(21, size - 4)} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: RADII.pill,
  },
});
