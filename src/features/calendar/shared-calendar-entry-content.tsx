import { View } from "react-native";
import { Text } from "@/ui/text";
import { usePalette } from "@/theme/palette";
import { CALENDAR_METRICS } from "@/theme/tokens";
import { sharedCalendarChipPalette } from "@/theme/color-contrast";
import type { SharedCalendarDayEntry } from "./shared-calendar-display";
import type { PrototypeDisplay } from "./prototype-entry-content";
import { sharedShiftDetail } from "./shared-shift-detail";
import { CalendarAppointmentLabel } from "./calendar-appointment-label";
import { CalendarSymbolBadge } from "./calendar-symbol-badge";

export function SharedCalendarEntryContent({
  row,
  display,
  lineHeight,
  symbolSize,
}: {
  readonly row: SharedCalendarDayEntry;
  readonly display: PrototypeDisplay;
  readonly lineHeight: number;
  readonly symbolSize?: number;
}) {
  const palette = usePalette();
  const testID = `shared-calendar-entry-${row.calendarId}-${row.entry.id}`;
  const colors = sharedCalendarChipPalette(
    row.entry.color,
    palette.dark,
    row.entry.kind !== "APPOINTMENT" && display.pastelColors,
  );
  if (row.entry.kind !== "APPOINTMENT" && display.labelMode === "SYMBOL")
    return (
      <CalendarSymbolBadge
        testID={testID}
        symbol={row.entry.symbol}
        color={row.entry.color}
        pastelColors={display.pastelColors}
        size={symbolSize}
        shared={{ ring: row.calendarColor, fill: colors.detail, ink: colors.onDetail }}
      />
    );
  const detail = sharedShiftDetail(row.entry, row.when.split("–")[0], display);
  const textStyle = {
    height: lineHeight,
    lineHeight,
    fontSize: Math.min(12, lineHeight - 1),
    textAlign: "center" as const,
    color: colors.onDetail,
  };
  return (
    <View
      testID={testID}
      style={{
        borderRadius: CALENDAR_METRICS.chipRadius,
        overflow: "hidden",
        borderLeftWidth: CALENDAR_METRICS.sharedCalendarStripeWidth,
        borderLeftColor: row.calendarColor,
        backgroundColor: colors.detail,
      }}
    >
      {row.entry.kind === "APPOINTMENT" ? (
        <CalendarAppointmentLabel title={row.entry.title} lineHeight={lineHeight} />
      ) : (
        <Text numberOfLines={1} allowFontScaling={false} style={textStyle}>
          {display.labelMode === "SHORT" ? row.entry.title.slice(0, 1) : row.entry.title}
        </Text>
      )}
      {row.entry.kind !== "APPOINTMENT" && detail !== null ? (
        <Text numberOfLines={1} allowFontScaling={false} style={textStyle}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}
