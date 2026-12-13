import { Text, useCompactTextScale } from "@/ui/text";
import { memo, use, useEffect, useMemo, useRef } from "react";
import {
  findNodeHandle,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type PressableStateCallbackType,
} from "react-native";
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import type {
  CalendarEntry,
  CalendarHolidayColor,
  CalendarLabelMode,
  UserProfile,
} from "@/domain/types";
import { createMonthGrid, formatDateTitle, today } from "@/engine/calendar";
import {
  calendarEntryLabel,
  calendarShiftDetail,
  calendarEntryPreview,
} from "@/features/calendar/calendar-display";
import { isSickOutage } from "@/domain/sick-outage";
import { SickOutageTemplate } from "./sick-outage-badge";
import { calculateCalendarGridLayout, type CalendarAnchorRect } from "./calendar-layout";
import {
  calendarEntryListsEqual,
  calendarMonthEntriesEqual,
  calendarSelectionTouchesMonth,
} from "@/features/calendar/calendar-rendering";
import { useCalendarHolidayResolution } from "@/features/calendar/calendar-holidays";
import { calendarDayTints } from "@/theme/calendar-day-tints";
import { stampDayAccessibilityHint } from "@/features/calendar/stamp-accessibility";
import { bundledRuleResolver, type RuleResolver } from "@/rules/rule-resolver";
import { calendarChipPalette } from "@/theme/color-contrast";
import { MOTION } from "@/theme/motion";
import { usePalette } from "@/theme/palette";
import { COMPACT_TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { CORNER_CURVE, CALENDAR_METRICS, RADII, SPACING } from "@/theme/tokens";
import { usePressMotion } from "@/ui/press-motion";
import { ShiftSymbol } from "@/ui/shift-symbol";
import { CalendarAppointmentDot } from "./calendar-appointment-label";
import { useMorphDayStyle, useCalendarMorphMeasurement } from "./calendar-morph-measurement";
import { CalendarBackground } from "./calendar-background";
const WEEKDAYS = ["M", "D", "M", "D", "F", "S", "S"];
const EMPTY_ENTRIES: readonly CalendarEntry[] = Object.freeze([]);
type CalendarCell = ReturnType<typeof createMonthGrid>[number];
interface DayCellProps {
  readonly morphEnabled: boolean;
  readonly cell: CalendarCell;
  readonly entries: readonly CalendarEntry[];
  readonly holidayName?: string;
  readonly specialDayName?: string;
  readonly holidayColor?: CalendarHolidayColor;
  readonly isSelected: boolean;
  readonly isToday: boolean;
  readonly onSelectDate: MonthCardProps["onSelectDate"];
  readonly stampMode: boolean;
  readonly stampTransitionProgress: SharedValue<number>;
  readonly stampToolLabel: string | null;
  readonly labelMode: CalendarLabelMode;
  readonly showShiftTimes: boolean;
  readonly showShiftDuration: boolean;
  readonly timeZone: string;
  readonly entryRowCapacity: number;
}
const EntryMark = memo(function EntryMark({
  labelMode,
  entry,
  showShiftTimes,
  showShiftDuration,
  timeZone,
}: {
  readonly labelMode: CalendarLabelMode;
  readonly entry: CalendarEntry;
  readonly showShiftTimes: boolean;
  readonly showShiftDuration: boolean;
  readonly timeZone: string;
}) {
  const palette = usePalette();
  if (entry.kind === "APPOINTMENT") {
    return (
      <Animated.View
        entering={FadeIn.duration(MOTION.duration.fast).reduceMotion(MOTION.reduceMotion)}
        exiting={FadeOut.duration(MOTION.duration.instant).reduceMotion(MOTION.reduceMotion)}
        style={{
          height: CALENDAR_METRICS.entryRowHeight,
          flexDirection: "row",
          alignItems: "center",
          gap: 2,
          paddingHorizontal: SPACING.none,
          backgroundColor: "transparent",
        }}
      >
        <CalendarAppointmentDot />
        <Text
          adjustsFontSizeToFit
          maxFontSizeMultiplier={COMPACT_TEXT_MAX_SCALE}
          minimumFontScale={0.88}
          numberOfLines={1}
          style={{
            flex: 1,
            color: palette.text,
            fontSize: CALENDAR_METRICS.entryFontSize,
            lineHeight: CALENDAR_METRICS.entryLineHeight,
            fontWeight: "400",
          }}
        >
          {labelMode === "FULL" ? entry.title : entry.title.slice(0, 1)}
        </Text>
      </Animated.View>
    );
  }

  const detail = calendarShiftDetail(entry, { showShiftTimes, showShiftDuration, timeZone });
  const header = isSickOutage(entry) ? use(SickOutageTemplate) : entry;
  const colors = calendarChipPalette(header.color, palette.dark);
  const planned = header === entry ? colors : calendarChipPalette(entry.color, palette.dark);
  return (
    <Animated.View
      entering={FadeIn.duration(MOTION.duration.fast).reduceMotion(MOTION.reduceMotion)}
      exiting={FadeOut.duration(MOTION.duration.instant).reduceMotion(MOTION.reduceMotion)}
      style={{
        minHeight: detail ? CALENDAR_METRICS.entryRowHeight * 2 : CALENDAR_METRICS.entryRowHeight,
        overflow: "hidden",
        borderRadius: CALENDAR_METRICS.compactEntryRadius,
        borderCurve: CORNER_CURVE,
      }}
    >
      <View
        style={{
          height: CALENDAR_METRICS.entryRowHeight,
          justifyContent: "center",
          backgroundColor: colors.main,
          paddingHorizontal: CALENDAR_METRICS.compactEntryInset,
        }}
      >
        {labelMode === "SYMBOL" ? (
          <ShiftSymbol color={colors.onMain} size={12} value={header.symbol} />
        ) : (
          <Text
            adjustsFontSizeToFit
            maxFontSizeMultiplier={COMPACT_TEXT_MAX_SCALE}
            minimumFontScale={0.72}
            numberOfLines={1}
            style={{
              color: colors.onMain,
              fontSize: CALENDAR_METRICS.entryFontSize,
              lineHeight: CALENDAR_METRICS.entryLineHeight,
              fontWeight: "500",
              textAlign: "center",
            }}
          >
            {labelMode === "SHORT" ? header.title.slice(0, 1) : header.title}
          </Text>
        )}
      </View>
      {detail ? (
        <View
          style={{
            height: CALENDAR_METRICS.entryRowHeight,
            justifyContent: "center",
            backgroundColor: planned.detail,
            paddingHorizontal: CALENDAR_METRICS.compactEntryInset,
          }}
        >
          <Text
            maxFontSizeMultiplier={COMPACT_TEXT_MAX_SCALE}
            numberOfLines={1}
            style={{
              color: planned.onDetail,
              fontSize: CALENDAR_METRICS.entryFontSize,
              lineHeight: CALENDAR_METRICS.entryLineHeight,
              fontWeight: "500",
              textAlign: "center",
              fontVariant: ["tabular-nums"],
            }}
          >
            {detail}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
});
const EmptyStampSlot = memo(function EmptyStampSlot({
  backgroundColor,
  borderColor,
  date,
  minHeight,
  progress,
  targetOpacity,
}: {
  readonly backgroundColor: string;
  readonly borderColor: string;
  readonly date: string;
  readonly minHeight: number;
  readonly progress: SharedValue<number>;
  readonly targetOpacity: number;
}) {
  const fadeStyle = useAnimatedStyle(
    () => ({
      opacity: interpolate(
        progress.value,
        [0, 0.42, 1],
        [0, targetOpacity * 0.58, targetOpacity],
        Extrapolation.CLAMP,
      ),
    }),
    [targetOpacity],
  );

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.emptyStampSlot, { backgroundColor, borderColor, minHeight }, fadeStyle]}
      testID={`quick-stamp-slot-${date}`}
    />
  );
});
const DayCell = memo(
  function DayCell({
    morphEnabled,
    cell,
    entries,
    holidayName,
    specialDayName,
    holidayColor,
    isSelected,
    isToday,
    onSelectDate,
    stampMode,
    stampTransitionProgress,
    stampToolLabel,
    labelMode,
    showShiftTimes,
    showShiftDuration,
    timeZone,
    entryRowCapacity,
  }: DayCellProps) {
    const palette = usePalette();
    const pressMotion = usePressMotion(1, 0.985);
    const cellRef = useRef<View>(null);
    const dayNumberScale = useCompactTextScale();
    const dayNumberRef = useCalendarMorphMeasurement(
      {
        kind: "DAY",
        month: cell.date.slice(0, 7),
        date: cell.date,
        fontSize: CALENDAR_METRICS.dayNumberFontSize * dayNumberScale,
        color: isSelected
          ? palette.onCalendarSelection
          : cell.weekend
            ? palette.textMuted
            : palette.text,
        mutedColor: palette.textMuted,
        today: isToday ? cell.date : "",
        todayColor: palette.onCalendarToday,
        todayBackground: palette.calendarToday,
      },
      morphEnabled,
    );
    const dayNumberStyle = useMorphDayStyle(cell.date, morphEnabled);
    const detailed = showShiftTimes || showShiftDuration;
    const preview = useMemo(
      () =>
        calendarEntryPreview(entries, { detailedShifts: detailed, rowCapacity: entryRowCapacity }),
      [detailed, entries, entryRowCapacity],
    );
    const showEmptyStampSlot =
      stampMode && preview.entries.length === 0 && preview.overflowCount === 0;
    const handlePress = (event: GestureResponderEvent) => {
      const fallbackAnchor = {
        x: event.nativeEvent.pageX - 24,
        y: event.nativeEvent.pageY - 24,
        width: 48,
        height: 48,
      };
      if (cellRef.current === null) {
        onSelectDate(cell.date, fallbackAnchor);
        return;
      }
      cellRef.current.measureInWindow((x, y, width, height) => {
        onSelectDate(cell.date, { x, y, width, height }, findNodeHandle(cellRef.current));
      });
    };

    return (
      <Animated.View style={[{ flex: 1, minWidth: 0 }, pressMotion.animatedStyle]}>
        <Pressable
          ref={cellRef}
          accessibilityLabel={[
            `${formatDateTitle(cell.date)}, ${entries.length} Einträge${holidayName ? `, ${holidayName}` : specialDayName ? `, ${specialDayName}` : ""}${isSelected ? ", ausgewählt" : ""}`,
            ...entries.filter(isSickOutage).map(calendarEntryLabel),
          ].join(", ")}
          accessibilityHint={
            stampMode
              ? stampDayAccessibilityHint(stampToolLabel)
              : "Öffnet die Schnellauswahl für diesen Tag."
          }
          accessibilityRole="button"
          accessibilityState={{ selected: isSelected }}
          onPressIn={pressMotion.onPressIn}
          onPressOut={pressMotion.onPressOut}
          onPress={handlePress}
          testID={`calendar-day-${cell.inMonth ? "current" : "adjacent"}-${cell.date}`}
          style={({ pressed }: PressableStateCallbackType) => ({
            flex: 1,
            minWidth: 0,
            marginHorizontal: 0,
            marginVertical: 0,
            opacity: 1,
            overflow: "hidden",
            borderRadius: RADII.none,
            backgroundColor: pressed
              ? palette.primarySoft
              : holidayName || specialDayName
                ? calendarDayTints(palette, holidayColor).specialDay
                : cell.weekend
                  ? calendarDayTints(palette).weekend
                  : "transparent",
            paddingHorizontal: CALENDAR_METRICS.monthCellInset,
            paddingTop: 8,
          })}
        >
          <View
            style={{
              height: CALENDAR_METRICS.dayNumberHeight,
              alignItems: "flex-start",
              justifyContent: "flex-start",
              pointerEvents: "none",
            }}
          >
            <Animated.View
              ref={dayNumberRef}
              testID={`calendar-day-number-${cell.date}`}
              collapsable={false}
              style={[
                {
                  borderCurve: CORNER_CURVE,
                  minWidth: 30,
                  height: 30,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: isSelected && !isToday ? 1 : 0,
                  borderColor: isSelected && !isToday ? palette.calendarSelection : "transparent",
                  borderRadius: CALENDAR_METRICS.dayNumberRadius,
                  backgroundColor: isToday
                    ? palette.calendarToday
                    : isSelected
                      ? palette.calendarSelection
                      : "transparent",
                  paddingHorizontal: SPACING.xxs,
                },
                dayNumberStyle,
              ]}
            >
              <Text
                maxFontSizeMultiplier={COMPACT_TEXT_MAX_SCALE}
                style={{
                  color: isToday
                    ? palette.onCalendarToday
                    : isSelected
                      ? palette.onCalendarSelection
                      : cell.inMonth
                        ? cell.weekend
                          ? palette.textMuted
                          : palette.text
                        : palette.textMuted,
                  fontSize: CALENDAR_METRICS.dayNumberFontSize,
                  fontWeight: isToday || isSelected ? "700" : "500",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {cell.day}
              </Text>
            </Animated.View>
          </View>
          <View
            testID={`calendar-entry-layer-${cell.date}`}
            style={{
              minHeight: stampMode
                ? CALENDAR_METRICS.entryRowHeight * (detailed ? 2 : 1)
                : undefined,
              opacity: cell.inMonth ? 1 : 0.3,
              gap: 1,
              overflow: "hidden",
              borderRadius: CALENDAR_METRICS.compactEntryRadius,
              borderCurve: CORNER_CURVE,
              pointerEvents: "box-none",
            }}
          >
            {showEmptyStampSlot ? (
              <EmptyStampSlot
                backgroundColor={palette.overlaySubtle}
                borderColor={cell.inMonth ? palette.border : palette.separator}
                date={cell.date}
                minHeight={CALENDAR_METRICS.entryRowHeight * (detailed ? 2 : 1)}
                progress={stampTransitionProgress}
                targetOpacity={cell.inMonth ? 1 : 0.45}
              />
            ) : null}
            {preview.entries.map((entry) => (
              <EntryMark
                key={`${entry.kind}-${entry.id}`}
                labelMode={labelMode}
                entry={entry}
                showShiftDuration={showShiftDuration}
                showShiftTimes={showShiftTimes}
                timeZone={timeZone}
              />
            ))}
            {preview.overflowCount > 0 ? (
              <Text
                maxFontSizeMultiplier={COMPACT_TEXT_MAX_SCALE}
                style={{
                  color: palette.textMuted,
                  fontSize: CALENDAR_METRICS.overflowFontSize,
                  fontWeight: "600",
                  textAlign: "center",
                }}
              >
                +{preview.overflowCount}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    );
  },
  (previous, next) =>
    previous.morphEnabled === next.morphEnabled &&
    previous.cell === next.cell &&
    previous.labelMode === next.labelMode &&
    calendarEntryListsEqual(previous.entries, next.entries) &&
    previous.entryRowCapacity === next.entryRowCapacity &&
    previous.holidayName === next.holidayName &&
    previous.specialDayName === next.specialDayName &&
    previous.holidayColor === next.holidayColor &&
    previous.isSelected === next.isSelected &&
    previous.isToday === next.isToday &&
    previous.onSelectDate === next.onSelectDate &&
    previous.showShiftDuration === next.showShiftDuration &&
    previous.showShiftTimes === next.showShiftTimes &&
    previous.stampMode === next.stampMode &&
    previous.stampTransitionProgress === next.stampTransitionProgress &&
    previous.stampToolLabel === next.stampToolLabel &&
    previous.timeZone === next.timeZone,
);

interface MonthCardProps {
  readonly month: string;
  readonly entriesByDate: ReadonlyMap<string, readonly CalendarEntry[]>;
  readonly profile: UserProfile;
  readonly ruleResolver?: RuleResolver;
  readonly pageHeight: number;
  readonly bottomReserve: number;
  readonly onSelectDate: (
    date: string,
    anchor: CalendarAnchorRect,
    accessibilityTarget?: number | null,
  ) => void;
  readonly selectedDate: string | null;
  readonly stampMode?: boolean;
  readonly stampTransitionProgress?: SharedValue<number>;
  readonly stampToolLabel?: string | null;
  readonly showHolidays?: boolean;
  readonly holidayColor?: CalendarHolidayColor;
  readonly testData?: boolean;
  readonly accessibilityVisible?: boolean;
  readonly labelMode?: CalendarLabelMode;
  readonly showShiftTimes?: boolean;
  readonly showShiftDuration?: boolean;
}

function monthCardPropsEqual(previous: MonthCardProps, next: MonthCardProps): boolean {
  if (
    previous.month !== next.month ||
    previous.profile !== next.profile ||
    previous.ruleResolver !== next.ruleResolver ||
    previous.pageHeight !== next.pageHeight ||
    previous.bottomReserve !== next.bottomReserve ||
    previous.onSelectDate !== next.onSelectDate ||
    previous.stampMode !== next.stampMode ||
    previous.stampTransitionProgress !== next.stampTransitionProgress ||
    previous.stampToolLabel !== next.stampToolLabel ||
    previous.showHolidays !== next.showHolidays ||
    previous.holidayColor !== next.holidayColor ||
    previous.testData !== next.testData ||
    previous.accessibilityVisible !== next.accessibilityVisible ||
    previous.labelMode !== next.labelMode ||
    previous.showShiftDuration !== next.showShiftDuration ||
    previous.showShiftTimes !== next.showShiftTimes
  ) {
    return false;
  }
  if (
    previous.selectedDate !== next.selectedDate &&
    calendarSelectionTouchesMonth(next.month, previous.selectedDate, next.selectedDate)
  ) {
    return false;
  }
  return calendarMonthEntriesEqual(next.month, previous.entriesByDate, next.entriesByDate);
}

export const MonthCard = memo(function MonthCard({
  month,
  entriesByDate,
  profile,
  ruleResolver = bundledRuleResolver,
  pageHeight,
  bottomReserve,
  onSelectDate,
  selectedDate,
  stampMode = false,
  stampTransitionProgress,
  stampToolLabel = null,
  showHolidays = true,
  holidayColor = "ORANGE",
  testData = false,
  accessibilityVisible = true,
  labelMode = "FULL",
  showShiftTimes = false,
  showShiftDuration = false,
}: MonthCardProps) {
  const palette = usePalette();
  const internalStampProgress = useSharedValue(stampMode ? 1 : 0);
  const backgroundColor = palette.calendarBackground;
  const stampProgress = stampTransitionProgress ?? internalStampProgress;
  const { width } = useWindowDimensions();
  useEffect(() => {
    if (stampTransitionProgress !== undefined) return;
    internalStampProgress.value = withTiming(stampMode ? 1 : 0, {
      duration: MOTION.duration.fast,
      easing: MOTION.easing.emphasized,
    });
  }, [internalStampProgress, stampMode, stampTransitionProgress]);
  const grid = useMemo(() => createMonthGrid(month), [month]);
  const { holidays, specialDays } = useCalendarHolidayResolution(
    month,
    profile,
    ruleResolver,
    showHolidays,
  );
  const currentDate = today(profile.timeZone);
  const gridLayout = calculateCalendarGridLayout({
    pageHeight,
    weekCount: grid.length / 7,
    bottomReserve,
    testData,
  });
  const entryRowCapacity = Math.max(
    showShiftTimes || showShiftDuration ? 3 : 2,
    Math.floor(
      (gridLayout.rowHeight - CALENDAR_METRICS.dayNumberHeight) / CALENDAR_METRICS.entryRowHeight,
    ),
  );
  const weeks = Array.from({ length: grid.length / 7 }, (_, index) =>
    grid.slice(index * 7, index * 7 + 7),
  );
  return (
    <View
      accessibilityElementsHidden={!accessibilityVisible}
      aria-hidden={!accessibilityVisible}
      importantForAccessibility={accessibilityVisible ? "auto" : "no-hide-descendants"}
      style={{ height: pageHeight, alignItems: "center", backgroundColor }}
    >
      <CalendarBackground />
      <View
        style={{
          width: Math.min(width, 760),
          overflow: "hidden",
        }}
      >
        {testData ? (
          <Text
            maxFontSizeMultiplier={COMPACT_TEXT_MAX_SCALE}
            style={{
              fontSize: TYPOGRAPHY.overline.fontSize,
              color: palette.primary,
              fontWeight: "700",
              letterSpacing: 0.7,
              paddingHorizontal: SPACING.md,
              paddingTop: SPACING.sm,
            }}
          >
            TESTDATEN
          </Text>
        ) : null}
        <View
          style={{
            height: CALENDAR_METRICS.weekdayHeight,
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          {WEEKDAYS.map((weekday, index) => (
            <View
              key={`${weekday}-${index}`}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                height: "100%",
                backgroundColor: index >= 5 ? calendarDayTints(palette).weekend : "transparent",
              }}
            >
              <Text
                maxFontSizeMultiplier={COMPACT_TEXT_MAX_SCALE}
                style={{
                  color: palette.textSecondary,
                  fontSize: CALENDAR_METRICS.weekdayFontSize,
                  fontWeight: "400",
                }}
              >
                {weekday}
              </Text>
            </View>
          ))}
        </View>
        {weeks.map((week, weekIndex) => (
          <View
            key={week[0].date}
            testID={`calendar-week-${weekIndex + 1}`}
            style={{
              height: gridLayout.rowHeight,
              flexDirection: "row",
              borderTopWidth: weekIndex === 0 ? 0 : 1,
              borderTopColor: palette.separator,
            }}
          >
            {week.map((cell) => (
              <DayCell
                morphEnabled={accessibilityVisible && cell.inMonth}
                key={cell.date}
                cell={cell}
                labelMode={labelMode}
                entries={entriesByDate.get(cell.date) ?? EMPTY_ENTRIES}
                entryRowCapacity={entryRowCapacity}
                holidayName={holidays.get(cell.date)?.name}
                specialDayName={specialDays.get(cell.date)?.label}
                holidayColor={holidayColor}
                isSelected={selectedDate !== null && cell.date === selectedDate}
                isToday={cell.date === currentDate}
                onSelectDate={onSelectDate}
                showShiftDuration={showShiftDuration}
                showShiftTimes={showShiftTimes}
                stampMode={stampMode}
                stampTransitionProgress={stampProgress}
                stampToolLabel={stampToolLabel}
                timeZone={profile.timeZone}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}, monthCardPropsEqual);

const styles = StyleSheet.create({
  emptyStampSlot: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderRadius: CALENDAR_METRICS.compactEntryRadius,
    borderCurve: CORNER_CURVE,
  },
});
