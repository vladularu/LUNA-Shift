import { memo, useContext } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { formatMonthTitle } from "@/engine/calendar";
import { CONTROL_HEIGHT, SCREEN_LAYOUT } from "@/theme/tokens";
import { nativeScrollEdge } from "@/ui/native-scroll-edge";
import { TabScreenHeader } from "@/ui/screen-layout";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";

/** A real part of each native page: title and dates have exactly one scroll position. */
export const CalendarMonthTitle = memo(function CalendarMonthTitle({
  month,
  referenceMonth,
  accessible,
  plannerActive = false,
}: {
  readonly month: string;
  readonly referenceMonth: string;
  readonly accessible: boolean;
  readonly plannerActive?: boolean;
}) {
  const safeTop = useContext(SafeAreaInsetsContext)?.top ?? 0;
  const { fontScale } = useLunaWindowDimensions();
  const omitPlannerToolbar =
    Platform.OS !== "ios" &&
    plannerActive &&
    fontScale >= SCREEN_LAYOUT.headerAccessoryStackFontScale;
  const title =
    month.slice(0, 4) === referenceMonth.slice(0, 4)
      ? formatMonthTitle(month).replace(/\s+\d{4}$/, "")
      : formatMonthTitle(month);
  return (
    <View
      pointerEvents="none"
      testID={`calendar-month-title-${month}`}
      accessibilityElementsHidden={!accessible}
      importantForAccessibility={accessible ? "auto" : "no-hide-descendants"}
    >
      <TabScreenHeader
        testID={`calendar-month-header-${month}`}
        title={title}
        stableTitle
        minimumTitleScale={0.75}
        titleHeightMode="content"
        transparent
        compactTitleArea
        safeTopOverride={nativeScrollEdge ? safeTop : 0}
        accessory={
          omitPlannerToolbar ? undefined : (
            <View
              testID={`calendar-month-header-accessory-${month}`}
              style={{
                width: CONTROL_HEIGHT.compact * 3 + StyleSheet.hairlineWidth * 2 + 2,
                height: CONTROL_HEIGHT.compact,
              }}
            />
          )
        }
      />
    </View>
  );
});
