import { useLayoutEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
/** Keep the complete previous page while the requested month's data is prepared. */
export function AnalysisMonthTransition({
  month,
  ready,
  available,
  partial = false,
  header,
  onVisibleMonthChange,
  children,
}: {
  readonly month: string;
  readonly ready: boolean;
  readonly available: boolean;
  readonly partial?: boolean;
  readonly header?: (visibleMonth: string) => ReactNode;
  readonly onVisibleMonthChange?: (visibleMonth: string) => void;
  readonly children: ReactNode;
}) {
  const complete = ready || available;
  const [page, setPage] = useState({ month, children, complete });
  // Only the first opening may fill in work hours before the payout is ready.
  // A refresh or a month change must never displace a complete page with partial data.
  const showCurrent = page.month === month && (available || (partial && !page.complete));
  // Update this boundary before rendering descendants, keeping pending pages intact.
  if (
    (ready || showCurrent) &&
    (page.month !== month || page.children !== children || page.complete !== complete)
  ) {
    setPage({ month, children, complete });
  }
  useLayoutEffect(() => {
    onVisibleMonthChange?.(page.month);
  }, [onVisibleMonthChange, page.month]);

  return (
    <View
      style={{ flex: 1, overflow: "hidden" }}
      accessibilityState={{ busy: page.month !== month }}
    >
      <View key={page.month} style={{ flex: 1 }} testID={`analysis-month-page-${page.month}`}>
        {header?.(page.month)}
        {page.children}
      </View>
    </View>
  );
}
