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
  shared,
  testID,
}: {
  readonly symbol: string;
  readonly color: string;
  readonly pastelColors?: boolean;
  readonly size?: number;
  readonly shared?: { readonly ring: string; readonly fill: string; readonly ink: string };
  readonly testID?: string;
}) {
  const backgroundColor = shared?.fill ?? calendarSymbolColor(color, pastelColors);
  const Symbol = shared ? SharedShiftSymbol : ShiftSymbol;
  const ringWidth = shared ? Math.min(2, size / 12) : 0;
  return (
    <View
      testID={testID ?? "calendar-symbol-badge"}
      style={[
        styles.badge,
        { width: size, height: size, backgroundColor },
        shared && { borderColor: shared.ring, borderWidth: ringWidth },
      ]}
    >
      <Symbol
        value={symbol}
        color={shared?.ink ?? CALENDAR_METRICS.chipTextColor}
        size={Math.min(21, shared ? (size * 2) / 3 : size - 4)}
      />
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
