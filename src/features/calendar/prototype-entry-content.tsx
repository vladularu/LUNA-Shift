import { Text } from "@/ui/text";
import { INTER_FONTS } from "@/theme/shadcn";
import { memo, use } from "react";
import { StyleSheet, View } from "react-native";
import type { CalendarEntry, CalendarPreferencesData } from "@/domain/types";
import { calendarChipPalette } from "@/theme/color-contrast";
import { usePalette } from "@/theme/palette";
import { CORNER_CURVE, CALENDAR_METRICS } from "@/theme/tokens";
import { isSickOutage } from "@/domain/sick-outage";
import { SickOutageTemplate } from "./sick-outage-badge";
import { calendarShiftDetail } from "./calendar-display";
import { CalendarAppointmentLabel } from "./calendar-appointment-label";
import { CalendarSymbolBadge } from "./calendar-symbol-badge";

export type PrototypeDisplay = Pick<
  CalendarPreferencesData,
  "labelMode" | "showShiftTimes" | "showShiftDuration"
> &
  Partial<Pick<CalendarPreferencesData, "holidayColor" | "pastelColors">>;

export const PrototypeEntryContent = memo(function PrototypeEntryContent({
  entry,
  display,
  timeZone,
  lineHeight = CALENDAR_METRICS.entryRowHeight,
  symbolSize,
}: {
  entry: CalendarEntry;
  display: PrototypeDisplay;
  timeZone: string;
  lineHeight?: number;
  symbolSize?: number;
}) {
  const palette = usePalette();
  const rowStyle = { height: lineHeight, lineHeight, fontSize: Math.min(12, lineHeight - 1) };
  if (entry.kind === "APPOINTMENT")
    return <CalendarAppointmentLabel title={entry.title} lineHeight={lineHeight} />;
  const outage = isSickOutage(entry);
  const header = outage ? use(SickOutageTemplate) : entry;
  const testID = outage ? "calendar-sick-outage-badge" : undefined;
  if (display.labelMode === "SYMBOL")
    return (
      <CalendarSymbolBadge
        testID={testID}
        symbol={header.symbol}
        color={header.color}
        pastelColors={display.pastelColors}
        size={symbolSize}
      />
    );
  const colors = calendarChipPalette(header.color, palette.dark, display.pastelColors);
  const planned = outage
    ? calendarChipPalette(entry.color, palette.dark, display.pastelColors)
    : colors;
  const titleColor = display.pastelColors ? colors.onMain : CALENDAR_METRICS.chipTextColor;
  const detail = calendarShiftDetail(entry, { ...display, timeZone });
  return (
    <View style={styles.chip} testID={testID}>
      <View style={[styles.main, { height: lineHeight, backgroundColor: colors.main }]}>
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={[styles.row, rowStyle, styles.center, { color: titleColor }]}
        >
          {display.labelMode === "SHORT" ? header.title.slice(0, 1) : header.title}
        </Text>
      </View>
      {detail ? (
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={[
            styles.row,
            rowStyle,
            styles.center,
            { backgroundColor: planned.detail, color: planned.onDetail },
          ]}
        >
          {detail}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  chip: {
    borderRadius: CALENDAR_METRICS.chipRadius,
    borderCurve: CORNER_CURVE,
    overflow: "hidden",
  },
  main: { height: CALENDAR_METRICS.entryRowHeight, justifyContent: "center", alignItems: "center" },
  row: {
    height: CALENDAR_METRICS.entryRowHeight,
    lineHeight: CALENDAR_METRICS.entryRowHeight,
    fontFamily: INTER_FONTS.medium,
    fontSize: CALENDAR_METRICS.entryFontSize,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  center: { textAlign: "center", width: "100%" },
});
