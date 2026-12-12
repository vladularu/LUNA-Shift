import { Temporal } from "@js-temporal/polyfill";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
type PageRenderer = (month: string, onMove: (delta: number) => void, active: boolean) => ReactNode;
type PagePreparer = (
  month: string,
  active: boolean,
  distance: number,
  content: ReactNode,
  onMove: (delta: number) => void,
) => ReactNode;
const RADIUS = 12;

export function reportPeriodOffset(month: string, delta: number, unit: "MONTH" | "YEAR") {
  return Temporal.PlainYearMonth.from(month)
    .add(unit === "YEAR" ? { years: delta } : { months: delta })
    .toString();
}

/** Native scrolling owns every drag frame. Date changes commit only at a settled page. */
export function ReportPeriodPager({
  value,
  unit = "MONTH",
  enabled = true,
  onChange,
  renderHeader,
  renderPage,
  renderPlaceholder,
  preparePage,
  preparationRadius = 1,
}: {
  readonly value: string;
  readonly unit?: "MONTH" | "YEAR";
  readonly enabled?: boolean;
  readonly onChange: (month: string) => void;
  readonly renderHeader?: (month: string, onMove: (delta: number) => void) => ReactNode;
  readonly renderPage: PageRenderer;
  readonly renderPlaceholder?: (month: string, onMove: (delta: number) => void) => ReactNode;
  readonly preparePage?: PagePreparer;
  readonly preparationRadius?: number;
}) {
  const reduced = useReducedMotion();
  const ref = useRef<ScrollView>(null);
  const [unmeasuredPageKey] = useState(value);
  const [pageWindow, setPageWindow] = useState({ anchor: value, unit });
  // Keep the selected key in the same tree on the first render of a new unit.
  const anchor = pageWindow.unit === unit ? pageWindow.anchor : value;
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const { width, height } = layout;
  const [destination, setDestination] = useState<string | null>(null);
  const [viewport, setViewport] = useState<number | null>(null);
  const pages = useMemo(
    () =>
      Array.from({ length: RADIUS * 2 + 1 }, (_, index) =>
        reportPeriodOffset(anchor, index - RADIUS, unit),
      ),
    [anchor, unit],
  );
  const index = pages.indexOf(value);
  const requested = useRef(value);
  const settled = useRef(value);
  const positionedLayout = useRef({ anchor, unit, width });
  const positioning = useRef<string | null>(null);
  const currentLayout = useRef({ anchor, unit, width, enabled });
  useLayoutEffect(() => {
    currentLayout.current = { anchor, unit, width, enabled };
    setViewport(null);
  }, [anchor, enabled, unit, width]);
  const initialOffset = useMemo(() => ({ x: RADIUS * width, y: 0 }), [width]);
  useLayoutEffect(() => {
    if (pageWindow.unit !== unit) setPageWindow({ anchor: value, unit });
    if (index < 0 || index <= 1 || index >= pages.length - 2) {
      requested.current = value;
      settled.current = value;
      setDestination(null);
      setPageWindow({ anchor: value, unit });
      return;
    }
    const previous = positionedLayout.current;
    const windowChanged = previous.anchor !== anchor || previous.unit !== unit;
    const layoutChanged = windowChanged || previous.width !== width;
    positionedLayout.current = { anchor, unit, width };
    if (settled.current === value && !layoutChanged) return;
    settled.current = value;
    requested.current = value;
    positioning.current = windowChanged || (!layoutChanged && !reduced) ? value : null;
    setDestination(null);
    ref.current?.scrollTo({ x: index * width, animated: !layoutChanged && !reduced });
  }, [anchor, index, pageWindow.unit, pages.length, reduced, unit, value, width]);

  const isCurrentLayout = () =>
    enabled &&
    currentLayout.current.enabled &&
    width > 0 &&
    currentLayout.current.anchor === anchor &&
    currentLayout.current.unit === unit &&
    currentLayout.current.width === width;
  const commit = (event: ScrollEvent) => {
    if (!isCurrentLayout()) return;
    const position = event.nativeEvent.contentOffset.x / width;
    const nextIndex = Math.round(position);
    if (Math.abs(position - nextIndex) > 0.002) return;
    const next = pages[nextIndex];
    if (!next) return;
    if (positioning.current !== null && positioning.current !== next) return;
    positioning.current = null;
    requested.current = next;
    setDestination(null);
    if (settled.current === next) return;
    settled.current = next;
    onChange(next);
  };
  const move = useCallback(
    (delta: number) => {
      if (!enabled) return;
      const next = reportPeriodOffset(requested.current, delta, unit);
      const nextIndex = pages.indexOf(next);
      if (width <= 0 || nextIndex < 0) {
        requested.current = next;
        settled.current = next;
        onChange(next);
        return;
      }
      requested.current = next;
      positioning.current = next;
      // Dispatch the native motion before preparing any more distant target.
      ref.current?.scrollTo({ x: nextIndex * width, animated: !reduced });
      setDestination(next);
      if (reduced) {
        settled.current = next;
        onChange(next);
      }
    },
    [enabled, onChange, pages, reduced, unit, width],
  );
  const destinationIndex = destination ? pages.indexOf(destination) : index;
  const viewportIndex = viewport ?? destinationIndex;
  const radius = preparePage ? Math.max(1, Math.min(3, preparationRadius)) : 1;
  return (
    <View style={{ flex: 1 }}>
      {renderHeader ? (
        <PeriodHeaderContent month={value} onMove={move} renderHeader={renderHeader} />
      ) : null}
      <View
        style={{ flex: 1 }}
        testID="report-period-pager"
        onLayout={(event) => {
          const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
          setLayout((old) =>
            old.width === nextWidth && old.height === nextHeight
              ? old
              : { width: nextWidth, height: nextHeight },
          );
        }}
      >
        <ScrollView
          ref={ref}
          testID="report-period-scroll"
          style={{ flex: 1 }}
          horizontal
          pagingEnabled
          directionalLockEnabled
          disableIntervalMomentum
          scrollEnabled={enabled}
          showsHorizontalScrollIndicator={false}
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          contentOffset={initialOffset}
          onScrollBeginDrag={() => {
            if (!isCurrentLayout()) return;
            positioning.current = null;
            requested.current = settled.current;
            setDestination(null);
          }}
          onMomentumScrollEnd={commit}
          scrollEventThrottle={16}
          onScroll={(event) => {
            if (!isCurrentLayout()) return;
            const next = Math.max(
              0,
              Math.min(pages.length - 1, Math.round(event.nativeEvent.contentOffset.x / width)),
            );
            setViewport((current) => (current === next ? current : next));
          }}
          onScrollEndDrag={(event) => {
            if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.01) commit(event);
          }}
        >
          {(width > 0 ? pages : [value]).map((month, pageIndex) => (
            <View
              // Before measurement, retain the current complete report during a route change.
              key={width > 0 ? month : unmeasuredPageKey}
              style={{ width, height }}
              testID={`report-period-page-${month}`}
              accessibilityElementsHidden={month !== value}
              importantForAccessibility={month === value ? "auto" : "no-hide-descendants"}
              pointerEvents={month === value ? "auto" : "none"}
            >
              {month === value ||
              (width > 0 &&
                (Math.abs(pageIndex - index) <= radius ||
                  Math.abs(pageIndex - destinationIndex) <= radius ||
                  Math.abs(pageIndex - viewportIndex) <= radius)) ? (
                <PeriodPageContent
                  month={month}
                  onMove={move}
                  active={month === value}
                  distance={width > 0 ? pageIndex - index : 0}
                  visible={
                    month === value ||
                    (width > 0 &&
                      (Math.abs(pageIndex - index) <= 1 ||
                        Math.abs(pageIndex - destinationIndex) <= 1 ||
                        Math.abs(pageIndex - viewportIndex) <= 1))
                  }
                  renderPlaceholder={renderPlaceholder}
                  renderPage={renderPage}
                  preparePage={preparePage}
                />
              ) : (
                <PeriodPageContent
                  month={month}
                  onMove={move}
                  active={false}
                  distance={pageIndex - index}
                  visible={false}
                  renderPage={renderPage}
                  renderPlaceholder={width > 0 ? renderPlaceholder : undefined}
                />
              )}
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

function PeriodHeaderContent({
  month,
  onMove,
  renderHeader,
}: {
  readonly month: string;
  readonly onMove: (delta: number) => void;
  readonly renderHeader: (month: string, onMove: (delta: number) => void) => ReactNode;
}) {
  return renderHeader(month, onMove);
}

function PeriodPageContent({
  month,
  onMove,
  active,
  renderPage,
  preparePage,
  distance,
  visible,
  renderPlaceholder,
}: {
  readonly month: string;
  readonly onMove: (delta: number) => void;
  readonly active: boolean;
  readonly renderPage: PageRenderer;
  readonly preparePage?: PagePreparer;
  readonly distance: number;
  readonly visible: boolean;
  readonly renderPlaceholder?: (month: string, onMove: (delta: number) => void) => ReactNode;
}) {
  const content = visible ? renderPage(month, onMove, active) : renderPlaceholder?.(month, onMove);
  return preparePage ? preparePage(month, active, distance, content, onMove) : content;
}
