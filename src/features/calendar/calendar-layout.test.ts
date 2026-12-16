import { describe, expect, it } from "vitest";

import {
  calculateCalendarBottomLayout,
  calculateCalendarGridLayout,
  calculateCalendarPopupPlacement,
  calculateQuickPlannerLayout,
  calendarPlannerLift,
  calendarTodayTarget,
} from "@/features/calendar/calendar-layout";

describe("calendar layout", () => {
  it("aligns the last week with the dock, including larger tiles and fractional coordinates", () => {
    expect(calendarPlannerLift(932, 831, 80, 55, 34)).toBe(46);
    expect(calendarPlannerLift(932, 810.5, 100, 55, 34)).toBe(66.5);
    expect(calendarPlannerLift(667, 579, 80, 55, 0)).toBe(33);
    expect(calendarPlannerLift(932, 831, 80, 120, 34)).toBe(0);
    expect(calendarPlannerLift(932, 0, 80, 55, 34)).toBe(46);
  });

  it("fits five complete planner places without a partially visible scroll cue", () => {
    const regularLayout = calculateQuickPlannerLayout(390);
    const compactLayout = calculateQuickPlannerLayout(320);

    expect(regularLayout.visibleTileCapacity).toBe(5);
    expect(regularLayout.tileWidth * 5).toBe(390 - 16);
    expect(compactLayout.visibleTileCapacity).toBe(5);
    expect(compactLayout.tileWidth * 5).toBe(320 - 16);
  });

  it("keeps the day popup horizontally centered below its anchor", () => {
    expect(
      calculateCalendarPopupPlacement({
        anchor: { x: 120, y: 180, width: 48, height: 64 },
        viewportWidth: 390,
        viewportHeight: 844,
        popupWidth: 350,
        popupHeight: 156,
        topInset: 47,
        bottomInset: 96,
      }),
    ).toEqual({
      left: 20,
      top: 252,
      direction: "BELOW",
    });
  });

  it("keeps the popup centered and moves it above a last-row day", () => {
    expect(
      calculateCalendarPopupPlacement({
        anchor: { x: 310, y: 690, width: 48, height: 64 },
        viewportWidth: 390,
        viewportHeight: 844,
        popupWidth: 350,
        popupHeight: 156,
        topInset: 47,
        bottomInset: 96,
      }),
    ).toEqual({
      left: 20,
      top: 526,
      direction: "ABOVE",
    });
  });

  it("keeps every row equal in five- and six-week grids", () => {
    const fiveWeeks = calculateCalendarGridLayout({
      pageHeight: 560,
      weekCount: 5,
      bottomReserve: 8,
    });
    const sixWeeks = calculateCalendarGridLayout({
      pageHeight: 560,
      weekCount: 6,
      bottomReserve: 8,
    });

    expect(fiveWeeks.rowHeight).toBeCloseTo(102.8, 1);
    expect(sixWeeks.rowHeight).toBeCloseTo(85.67, 2);
    expect(fiveWeeks.gridHeight + 16).toBe(560);
    expect(sixWeeks.gridHeight + 16).toBe(560);
  });

  it("keeps six spacious 117-point rows without stretching the final row", () => {
    const layout = calculateCalendarGridLayout({
      pageHeight: 795,
      weekCount: 6,
      bottomReserve: 55,
    });

    expect(layout.headerHeight).toBe(30);
    expect(layout.rowHeight).toBe(117);
    expect(layout.gridHeight).toBe(732);
  });

  it("reserves exactly the native tab inset and keeps the planner action above it", () => {
    expect(calculateCalendarBottomLayout(72)).toEqual({
      floatingActionBottom: 82,
      bottomReserve: 72,
    });
    expect(calculateCalendarBottomLayout(0)).toEqual({
      floatingActionBottom: 18,
      bottomReserve: 0,
    });
    expect(calculateCalendarBottomLayout(Number.NaN)).toEqual({
      floatingActionBottom: 18,
      bottomReserve: 0,
    });
  });

  it("maps a calendar tab reselect to today and month view", () => {
    expect(calendarTodayTarget("2026-07-31")).toEqual({
      selectedDate: "2026-07-31",
      visibleMonth: "2026-07",
      viewMode: "MONTH",
    });
  });
});
