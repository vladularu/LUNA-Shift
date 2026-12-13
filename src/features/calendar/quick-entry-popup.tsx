import { SoftScrollAnchor, SoftScrollScope, SoftScrollView } from "@/ui/soft-scroll-layout";
import type { SharedCalendarDayEntry } from "./shared-calendar-display";
import { Text } from "@/ui/text";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import {
  CORNER_CURVE,
  MINIMUM_TOUCH_TARGET,
  SHADOWS,
  RADII,
  SCREEN_LAYOUT,
  SPACING,
} from "@/theme/tokens";
import { INTER_FONTS } from "@/theme/shadcn";
import Ionicons from "@/ui/icon";
import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import { findNodeHandle, Platform, Pressable, type ScrollView, View } from "react-native";
import Animated, { type SharedValue } from "react-native-reanimated";
import { FullWindowOverlay } from "react-native-screens";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { CalendarEntry } from "@/domain/types";
import { calculateTimedShiftMinutes } from "@/engine/working-time";
import { entryEditDurationLabel } from "@/features/day-editor/entry-edit-overlay-pattern";
import {
  calculateCalendarPopupPlacement,
  type CalendarAnchorRect,
} from "@/features/calendar/calendar-layout";
import type { QuickEntryAction } from "@/features/calendar/quick-entry-actions";
import { accessibleChipBackgroundColor, chipTextColor } from "@/theme/color-contrast";
import { useInversePalette } from "@/theme/palette";
import { quickEntryAnchorMotion } from "./quick-entry-motion";
import { useQuickEntryPopupMotion } from "./use-quick-entry-popup-motion";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { scheduleAccessibilityFocus } from "@/ui/accessibility-focus";
import { ShiftSymbol } from "@/ui/shift-symbol";
import { SharedShiftSymbol } from "@/ui/shared-shift-symbol";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { QuickEntrySwipeRow } from "./quick-entry-swipe-row";
import { usePopupEntryDeletion } from "./use-popup-entry-deletion";
import { isSickOutage, restoreSickOutage } from "@/domain/sick-outage";

const HOLIDAY_HEADER_HEIGHT = 28;
const ENTRY_ROW_HEIGHT = 60;
const ACTION_ROW_HEIGHT = 56;
const ACTION_ICON_SIZE = 21;

function compactDate(date: string): string {
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

function entryTime(entry: CalendarEntry): string {
  return entry.allDay || entry.startTime === null || entry.endTime === null
    ? "Ganztägig"
    : `${entry.startTime}–${entry.endTime}`;
}

function entryDuration(entry: CalendarEntry, timeZone: string): string | null {
  if (entry.allDay || entry.startTime === null || entry.endTime === null) return null;
  if (entry.kind === "SHIFT" && ["VACATION", "SICK", "FREE"].includes(entry.type)) return null;
  return entryEditDurationLabel(
    calculateTimedShiftMinutes(
      {
        ...entry,
        breakMinutes: entry.kind === "SHIFT" ? entry.breakMinutes : 0,
      },
      timeZone,
    ),
  );
}

export const QuickEntryPopup = memo(function QuickEntryPopup({
  actions,
  active = true,
  animateEntry = true,
  windowOverlay = true,
  anchor,
  busy,
  date,
  timeZone = "Europe/Berlin",
  entries,
  sharedEntries = [],
  onOpenSharedEntry,
  holidayName,
  onClose,
  highlightOpacity,
  onOpenEntry,
  onDeleteEntry,
  onOpenShiftPicker,
  onSelectAction,
}: {
  readonly actions: readonly QuickEntryAction[];
  readonly active?: boolean;
  readonly animateEntry?: boolean;
  readonly windowOverlay?: boolean;
  readonly anchor: CalendarAnchorRect;
  readonly busy: boolean;
  readonly date: string;
  readonly timeZone?: string;
  readonly entries: readonly CalendarEntry[];
  readonly sharedEntries?: readonly SharedCalendarDayEntry[];
  readonly onOpenSharedEntry?: (row: SharedCalendarDayEntry, date: string) => void;
  readonly holidayName?: string;
  readonly onClose: () => void;
  readonly highlightOpacity?: SharedValue<number>;
  readonly onOpenEntry: (entry: CalendarEntry) => void;
  readonly onDeleteEntry?: (entry: CalendarEntry) => Promise<void>;
  readonly onOpenShiftPicker: (date: string) => void;
  readonly onSelectAction: (action: QuickEntryAction, date: string) => void;
}) {
  const palette = useInversePalette();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useLunaWindowDimensions();
  const dialogFocusRef = useRef<View>(null);
  const layoutScale = Math.max(1, fontScale);
  const largeText = layoutScale >= SCREEN_LAYOUT.headerAccessoryStackFontScale;
  const entryPadding = largeText ? SPACING.sm : 0;
  const popupWidth = Math.min(420, width - 24);
  const stackedActionIcon =
    largeText && popupWidth / 2 < 56 * layoutScale + ACTION_ICON_SIZE + SPACING.md;
  const editorActions = actions.filter((action) => action.kind !== "TEMPLATE");
  const footerLayoutKey = `${popupWidth}:${layoutScale}:${editorActions.length}`;
  const [footerSize, setFooterSize] = useState<{ key: string; height: number } | null>(null);
  const actionRowEstimate = largeText
    ? Math.max(
        ACTION_ROW_HEIGHT,
        Math.ceil(TYPOGRAPHY.small.lineHeight * layoutScale) +
          2 * SPACING.sm +
          (stackedActionIcon ? ACTION_ICON_SIZE + SPACING.xxs : 0),
      )
    : Math.ceil(ACTION_ROW_HEIGHT * layoutScale);
  const actionRowHeight =
    footerSize?.key === footerLayoutKey ? footerSize.height : actionRowEstimate;
  const [contentSize, setContentSize] = useState<{ key: string; height: number } | null>(null);
  const [swipedEntry, setSwipedEntry] = useState<string | null>(null);
  const deletion = usePopupEntryDeletion({
    entries,
    active,
    date,
    removeEntry: onDeleteEntry,
  });
  const { error: deletionError } = deletion;
  const [noticeLayout, setNoticeLayout] = useState<{
    error: NonNullable<typeof deletionError>;
    y: number;
    height: number;
  } | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const revealedError = useRef<typeof deletionError>(null);
  const interactionBlocked = busy || deletion.busy;
  const dateLabel = compactDate(date);
  useEffect(() => {
    setSwipedEntry(null);
  }, [active, date]);
  const popupRows = [
    ...entries.map((entry) => {
      const outage = isSickOutage(entry);
      const plan = outage && entry.kind === "SHIFT" ? restoreSickOutage(entry) : entry;
      const time = entryTime(plan);
      const location = entry.location?.name;
      return {
        key: entry.kind + ":" + entry.id,
        title: outage ? entry.title + " · Krankheitsausfall" : entry.title,
        color: entry.color,
        symbol: entry.kind === "SHIFT" ? entry.symbol : null,
        time,
        calendarName: "Eigener Kalender",
        subtitle: location ? `${time} · ${location}` : time,
        duration: entryDuration(plan, timeZone),
        readOnly: false,
        localEntry: entry,
        onPress: () => onOpenEntry(entry),
      };
    }),
    ...sharedEntries.map((row) => ({
      key: row.calendarId + ":" + row.entry.id,
      title: row.entry.title,
      color: row.entry.color,
      symbol: row.entry.symbol,
      time: row.when,
      calendarName: row.calendarName,
      subtitle: row.when + " · " + row.calendarName,
      duration: null,
      readOnly: true,
      localEntry: null,
      onPress: () => onOpenSharedEntry?.(row, date),
    })),
  ];
  const maxPopupHeight = Math.max(0, height - insets.top - Math.max(insets.bottom + 68, 82) - 24);
  const footerInList = maxPopupHeight - actionRowHeight - 2 < MINIMUM_TOUCH_TARGET;
  const pinnedFooterHeight = footerInList ? 0 : actionRowHeight;
  const contentLayoutKey = JSON.stringify([
    popupWidth,
    layoutScale,
    footerInList,
    holidayName,
    popupRows.map((row) => [row.key, row.title, row.subtitle, row.duration]),
  ]);
  const measuredNotice = noticeLayout?.error === deletionError ? noticeLayout : null;
  const holidayHeaderHeight = holidayName ? Math.ceil(HOLIDAY_HEADER_HEIGHT * layoutScale) : 0;
  const entryRowHeight = largeText ? ENTRY_ROW_HEIGHT : Math.ceil(ENTRY_ROW_HEIGHT * layoutScale);
  const estimatedListHeight =
    holidayHeaderHeight +
    popupRows.reduce((estimate, row) => {
      if (!largeText) return estimate + entryRowHeight;
      const textLineHeight =
        TYPOGRAPHY.label.lineHeight + TYPOGRAPHY.caption.lineHeight * (row.duration ? 2 : 1);
      return (
        estimate +
        Math.max(entryRowHeight, Math.ceil(textLineHeight * layoutScale) + 2 * entryPadding)
      );
    }, 0);
  const listHeight = Math.max(
    contentSize?.key === contentLayoutKey
      ? contentSize.height
      : estimatedListHeight + (footerInList ? actionRowHeight : 0),
    measuredNotice ? measuredNotice.y + measuredNotice.height : 0,
  );
  const popupHeight = Math.min(listHeight + pinnedFooterHeight + 2, maxPopupHeight);
  const listViewportHeight = Math.max(0, popupHeight - pinnedFooterHeight - 2);
  useEffect(() => {
    if (!measuredNotice || !listViewportHeight || revealedError.current === measuredNotice.error) {
      return;
    }
    revealedError.current = measuredNotice.error;
    // Reveal the beginning of the message while keeping the failed row nearby.
    const previewHeight = Math.min(measuredNotice.height, actionRowHeight, listViewportHeight / 2);
    const y = measuredNotice.y + previewHeight - listViewportHeight;
    if (y > scrollY.current) scrollRef.current?.scrollTo({ y, animated: false });
  }, [actionRowHeight, listViewportHeight, measuredNotice]);
  const placement = useMemo(
    () =>
      calculateCalendarPopupPlacement({
        anchor,
        viewportWidth: width,
        viewportHeight: height,
        popupWidth,
        popupHeight,
        topInset: insets.top,
        bottomInset: Math.max(insets.bottom + 68, 82),
        edgeInset: 12,
      }),
    [anchor, height, insets.bottom, insets.top, popupHeight, popupWidth, width],
  );
  const arrowLeft = Math.max(
    18,
    Math.min(popupWidth - 34, anchor.x + anchor.width / 2 - placement.left - 8),
  );
  const origin = useMemo(
    () => quickEntryAnchorMotion(anchor, placement, popupHeight),
    [anchor, placement, popupHeight],
  );
  const { closing, closePopup, popupMotionStyle } = useQuickEntryPopupMotion({
    animateEntry,
    origin,
    onClose,
    highlightOpacity,
  });

  const requestDeletion = (entry: CalendarEntry) => {
    if (!active || closing || interactionBlocked) return;
    setSwipedEntry(null);
    deletion.request(entry);
  };

  useEffect(() => {
    if (active && !deletion.busy && !deletionError) {
      scheduleAccessibilityFocus(findNodeHandle(dialogFocusRef.current));
    }
  }, [active, date, deletion.busy, deletionError]);

  const dismiss = () => {
    if (deletion.busy) return;
    if (swipedEntry) setSwipedEntry(null);
    else closePopup();
  };
  const footer = (
    <View
      testID="quick-entry-footer"
      onLayout={
        largeText
          ? ({ nativeEvent: { layout } }) => {
              const measuredHeight = Math.ceil(layout.height);
              setFooterSize((previous) =>
                previous?.key === footerLayoutKey && previous.height === measuredHeight
                  ? previous
                  : { key: footerLayoutKey, height: measuredHeight },
              );
            }
          : undefined
      }
      style={{ flexShrink: 0 }}
    >
      <View
        accessibilityRole="toolbar"
        style={{
          minHeight: largeText ? ACTION_ROW_HEIGHT : actionRowHeight,
          flexDirection: "row",
          alignItems: "stretch",
        }}
      >
        {editorActions.map((action, index) => (
          <Pressable
            key={action.key}
            ref={!popupRows.length && index === 0 ? dialogFocusRef : undefined}
            accessibilityLabel={`${action.kind === "APPOINTMENT" ? "Termin" : "Dienst"} hinzufügen`}
            accessibilityHint={dateLabel}
            accessibilityRole="button"
            accessibilityState={{ disabled: interactionBlocked }}
            disabled={interactionBlocked}
            onPress={() => {
              if (action.kind === "CUSTOM_SHIFT") {
                onOpenShiftPicker(date);
                return;
              }
              onSelectAction(action, date);
            }}
            style={({ pressed }) => ({
              minHeight: largeText ? ACTION_ROW_HEIGHT : actionRowHeight,
              flex: 1,
              flexDirection: stackedActionIcon ? "column" : "row",
              alignItems: "center",
              justifyContent: "center",
              paddingVertical: largeText ? SPACING.sm : 0,
              paddingHorizontal: largeText ? SPACING.xs : 0,
              gap: stackedActionIcon ? SPACING.xxs : 8,
              backgroundColor: pressed ? palette.surfaceMuted : "transparent",
              opacity: busy ? 0.38 : 1,
            })}
          >
            {index > 0 ? (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  top: 8,
                  bottom: 8,
                  width: 1,
                  backgroundColor: palette.separator,
                }}
              />
            ) : null}
            <Ionicons
              accessible={false}
              color={palette.textMuted}
              name="add"
              size={ACTION_ICON_SIZE}
            />
            <Text
              maxFontSizeMultiplier={TEXT_MAX_SCALE}
              style={{
                color: palette.textMuted,
                fontFamily: INTER_FONTS.regular,
                fontSize: TYPOGRAPHY.small.fontSize,
                lineHeight: largeText ? TYPOGRAPHY.small.lineHeight : undefined,
                fontWeight: "400",
                flexShrink: 1,
                textAlign: "center",
              }}
            >
              {action.kind === "APPOINTMENT" ? "Termin" : "Dienst"}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const content = (
    <GestureHandlerRootView
      pointerEvents={!active || closing ? "none" : "box-none"}
      accessibilityElementsHidden={!active || closing}
      importantForAccessibility={!active || closing ? "no-hide-descendants" : "auto"}
      testID="quick-entry-overlay"
      style={{
        position: "absolute",
        opacity: active ? 1 : 0,
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 10_000,
        elevation: 24,
      }}
    >
      <Pressable
        testID="quick-entry-backdrop"
        accessible={false}
        accessibilityElementsHidden
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        onPress={dismiss}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: "transparent",
        }}
      />
      <Animated.View
        accessibilityLabel={`Schnellauswahl für ${dateLabel}`}
        accessibilityViewIsModal={windowOverlay}
        onAccessibilityEscape={dismiss}
        accessibilityActions={[{ name: "dismiss", label: "Schnellauswahl schließen" }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "dismiss") dismiss();
        }}
        testID="quick-entry-popup"
        pointerEvents={closing ? "none" : "auto"}
        style={[
          {
            position: "absolute",
            left: placement.left,
            top: placement.top,
            width: popupWidth,
            height: popupHeight,
            borderWidth: 1,
            borderColor: palette.border,
            borderRadius: RADII.card,
            borderCurve: CORNER_CURVE,
            backgroundColor: palette.surfaceRaised,
            overflow: "visible",
            boxShadow: SHADOWS.overlay,
            zIndex: 10_001,
            elevation: 25,
          },
          popupMotionStyle,
        ]}
      >
        <View
          accessible={false}
          pointerEvents="none"
          testID="quick-entry-pointer"
          style={{
            position: "absolute",
            left: arrowLeft,
            top: placement.direction === "BELOW" ? -8 : undefined,
            bottom: placement.direction === "ABOVE" ? -8 : undefined,
            width: 16,
            height: 16,
            borderLeftWidth: 1,
            borderTopWidth: 1,
            borderColor: palette.border,
            backgroundColor: palette.surfaceRaised,
            transform: [{ rotate: placement.direction === "BELOW" ? "45deg" : "225deg" }],
          }}
        />

        <View
          style={{
            flex: 1,
            overflow: "hidden",
            borderRadius: RADII.card - 1,
            borderCurve: CORNER_CURVE,
          }}
          testID="quick-entry-clipped-content"
        >
          <SoftScrollScope edge="bottom">
            <SoftScrollView
              ref={scrollRef}
              testID="quick-entry-scroll"
              nestedScrollEnabled
              showsVerticalScrollIndicator
              scrollEnabled={listHeight > listViewportHeight}
              onScrollBeginDrag={() => setSwipedEntry(null)}
              onScroll={({ nativeEvent }) => {
                scrollY.current = nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              onContentSizeChange={(_width, measuredHeight) => {
                if (!Number.isFinite(measuredHeight) || measuredHeight < 0) return;
                setContentSize((previous) =>
                  previous?.key === contentLayoutKey && previous.height === measuredHeight
                    ? previous
                    : { key: contentLayoutKey, height: measuredHeight },
                );
              }}
              pointerEvents={interactionBlocked ? "none" : "auto"}
              fixedViewportHeight={listViewportHeight}
              style={{ flexShrink: 1, flexGrow: 0 }}
            >
              {holidayName ? (
                <View
                  style={{
                    minHeight: holidayHeaderHeight,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: SPACING.lg,
                    paddingVertical: SPACING.xxs,
                  }}
                >
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: RADII.pill,
                      backgroundColor: palette.warning,
                    }}
                  />
                  <Text
                    maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    style={{
                      flex: 1,
                      color: palette.warningText,
                      fontFamily: INTER_FONTS.semibold,
                      fontSize: TYPOGRAPHY.overline.fontSize,
                    }}
                  >
                    {holidayName}
                  </Text>
                </View>
              ) : null}
              {popupRows.map((entry, index) => {
                const duration = entry.duration;
                const durationText = duration ? (
                  <Text
                    maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    style={{
                      alignSelf: "flex-start",
                      paddingTop: largeText ? 0 : 12,
                      color: palette.textMuted,
                      fontFamily: INTER_FONTS.regular,
                      fontSize: TYPOGRAPHY.caption.fontSize,
                    }}
                  >
                    {duration}
                  </Text>
                ) : null;
                const localEntry = entry.localEntry;
                const canDelete = localEntry !== null && onDeleteEntry !== undefined;
                const hasDeletionError =
                  deletionError &&
                  localEntry?.kind === deletionError.entry.kind &&
                  localEntry.id === deletionError.entry.id;
                const row = (
                  <Pressable
                    key={entry.key}
                    ref={index === 0 ? dialogFocusRef : undefined}
                    accessibilityLabel={[
                      `${entry.title} ${entry.readOnly ? "ansehen" : "bearbeiten"}`,
                      entry.time,
                      entry.calendarName,
                      dateLabel,
                      duration,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                    accessibilityRole="button"
                    disabled={interactionBlocked}
                    accessibilityState={{ disabled: interactionBlocked }}
                    accessibilityActions={
                      canDelete ? [{ name: "delete", label: "Löschen" }] : undefined
                    }
                    onAccessibilityAction={(event) => {
                      if (
                        !interactionBlocked &&
                        localEntry &&
                        event.nativeEvent.actionName === "delete"
                      ) {
                        requestDeletion(localEntry);
                      }
                    }}
                    onPress={() => {
                      if (swipedEntry) setSwipedEntry(null);
                      else entry.onPress();
                    }}
                    style={({ pressed }) => ({
                      minHeight: entryRowHeight,
                      flexDirection: "row",
                      alignItems: largeText ? "flex-start" : "center",
                      paddingVertical: entryPadding,
                      gap: 10,
                      backgroundColor: pressed ? palette.surfaceMuted : palette.surfaceRaised,
                      paddingHorizontal: SPACING.inset,
                    })}
                  >
                    <View
                      style={{
                        width: 30,
                        height: 30,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: RADII.pill,
                        backgroundColor: accessibleChipBackgroundColor(entry.color),
                      }}
                    >
                      {entry.symbol ? (
                        entry.readOnly ? (
                          <SharedShiftSymbol color={chipTextColor} size={15} value={entry.symbol} />
                        ) : (
                          <ShiftSymbol color={chipTextColor} size={15} value={entry.symbol} />
                        )
                      ) : (
                        <Ionicons color={chipTextColor} name="calendar-outline" size={15} />
                      )}
                    </View>
                    <View style={{ minWidth: 0, flex: 1, gap: 1 }}>
                      <Text
                        maxFontSizeMultiplier={TEXT_MAX_SCALE}
                        style={{
                          color: palette.text,
                          fontFamily: INTER_FONTS.semibold,
                          fontSize: TYPOGRAPHY.label.fontSize,
                          fontWeight: "600",
                        }}
                      >
                        {entry.title}
                      </Text>
                      <Text
                        maxFontSizeMultiplier={TEXT_MAX_SCALE}
                        style={{
                          color: palette.textMuted,
                          fontFamily: INTER_FONTS.regular,
                          fontSize: TYPOGRAPHY.caption.fontSize,
                        }}
                      >
                        {entry.subtitle}
                      </Text>
                      {largeText ? durationText : null}
                    </View>
                    {largeText ? null : durationText}
                    <View
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        bottom: 0,
                        left: 54,
                        right: SPACING.inset,
                        height: 1,
                        backgroundColor: palette.separator,
                      }}
                    />
                  </Pressable>
                );
                return canDelete ? (
                  <Fragment key={entry.key}>
                    <QuickEntrySwipeRow
                      entryKey={entry.key}
                      title={entry.title}
                      enabled={active && !closing && !interactionBlocked}
                      open={swipedEntry === entry.key}
                      onOpen={() => setSwipedEntry(entry.key)}
                      onClose={() => setSwipedEntry((key) => (key === entry.key ? null : key))}
                      onRequestDelete={() => requestDeletion(localEntry)}
                    >
                      {row}
                    </QuickEntrySwipeRow>
                    {hasDeletionError ? (
                      <Text
                        accessibilityRole="alert"
                        maxFontSizeMultiplier={TEXT_MAX_SCALE}
                        onLayout={({ nativeEvent: { layout } }) => {
                          setNoticeLayout({
                            error: deletionError,
                            y: layout.y,
                            height: layout.height,
                          });
                        }}
                        style={{
                          ...TYPOGRAPHY.label,
                          color: palette.danger,
                          paddingHorizontal: SPACING.inset,
                          paddingVertical: SPACING.sm,
                        }}
                      >
                        {deletionError.message}
                      </Text>
                    ) : null}
                  </Fragment>
                ) : (
                  row
                );
              })}
              {footerInList ? footer : null}
            </SoftScrollView>
            {!footerInList ? <SoftScrollAnchor>{footer}</SoftScrollAnchor> : null}
          </SoftScrollScope>
        </View>
      </Animated.View>
    </GestureHandlerRootView>
  );

  return windowOverlay && Platform.OS === "ios" ? (
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal={active && !closing}>
      {content}
    </FullWindowOverlay>
  ) : (
    content
  );
});
