import { fireEvent, render, within } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";

import type { MonthlyPayEstimate } from "@/domain/types";
import { colorContrastRatio } from "@/theme/color-contrast";
import { DARK_PALETTE, LIGHT_PALETTE } from "@/theme/palette";
import {
  analysisSeverityIconName,
  analysisSeverityLabel,
  analysisSeverityVisual,
} from "./analysis-severity";
import {
  AnalysisMonthHeader,
  AnalysisYearHeader,
  ExpandableHighlightCard,
  formatMonthRangeLabel,
  SalarySummaryCard,
  ShiftTypeCountCard,
  ShiftTypeHoursCard,
} from "@/features/analysis/analysis-overview-cards";
import type { MonthlyShiftTypeAnalysis } from "@/features/analysis/analysis-metrics";
import { CheckListCard } from "./dashboard-cards";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
}));

jest.mock("@/ui/shift-symbol", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    ShiftSymbol: ({ value }: { readonly value: string }) => React.createElement(Text, null, value),
  };
});

const analysis: MonthlyShiftTypeAnalysis = {
  items: [
    { type: "EARLY", count: 2, minutes: 930 },
    { type: "FREE", count: 1, minutes: 0 },
  ],
  totalCount: 3,
  totalMinutes: 930,
};

const pay: MonthlyPayEstimate = {
  month: "2026-08",
  tariffLabel: "TVöD-P P9 · Stufe 4",
  available: true,
  fullTimeTableAmount: 4_500,
  personalBaseAmount: 4_000,
  shiftBreakdowns: [],
  timePremiumAmount: 120,
  overtimeAmount: 20,
  allowanceAmount: 100,
  tvoedAllowanceAmount: 25,
  careAllowanceAmount: 141.82,
  estimatedGrossAmount: 4_406.82,
  assessment: {
    shiftWork: "DETECTED",
    alternatingShiftWork: "NOT_DETECTED",
    criteria: [],
    suggestedAllowance: "SHIFT_MONTHLY",
    evidence: [],
    requiresConfirmation: false,
  },
  confirmedAllowance: "SHIFT_MONTHLY",
};

describe("analysis overview cards", () => {
  it.each([
    { mode: "light", palette: LIGHT_PALETTE },
    { mode: "dark", palette: DARK_PALETTE },
  ])(
    "uses explicit critical and warning severity with readable fills in $mode mode",
    ({ palette }) => {
      const warning = analysisSeverityVisual("warning", palette.warning, palette);
      const critical = analysisSeverityVisual("critical", palette.dangerAction, palette);

      expect(palette.warning).toBe("#B91C1C");
      expect(analysisSeverityIconName("critical")).toBe("alert-circle-outline");
      expect(analysisSeverityIconName("warning")).toBe("alert-circle-outline");
      expect(analysisSeverityIconName("info")).toBe("information-circle-outline");
      expect(analysisSeverityLabel("critical")).toBe("Kritische Meldung enthalten");
      expect(analysisSeverityLabel("warning")).toBe("Warnung enthalten");
      expect(warning.badgeBorderWidth).toBe(1);
      expect(critical.badgeBorderWidth).toBe(2);

      for (const visual of [warning, critical]) {
        expect(
          colorContrastRatio(visual.badgeTextColor, visual.badgeBackgroundColor) ?? 0,
        ).toBeGreaterThanOrEqual(3);
        expect(
          colorContrastRatio(visual.iconColor, visual.iconBackgroundColor) ?? 0,
        ).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it.each([true, false])(
    "keeps check counts and navigation without a weekend panel (planning %s)",
    async (showPlanning) => {
      const onOpenCheck = jest.fn();
      const legal = { criticalCount: 0, warningCount: 1, infoCount: 0 };
      const planning = { criticalCount: 0, warningCount: 0, infoCount: 2 };
      const screen = await render(
        <CheckListCard
          counts={{ ...legal, infoCount: showPlanning ? 2 : 0 }}
          categories={{ legal, planning }}
          showPlanning={showPlanning}
          onPress={onOpenCheck}
          weekendAssessment={{
            policyVersion: "2026-11-09-four-weeks",
            month: "2026-08",
            weekends: [],
            windows: [],
            totalCount: 4,
            occupiedCount: 3,
            freeCount: 1,
            unknownCount: 0,
          }}
        />,
      );
      expect(screen.getByLabelText("Gesetz & Tarif: 1 Warnung")).toBeVisible();
      expect(Boolean(screen.queryByLabelText("Hinweise & Empfehlungen: 2 Hinweise"))).toBe(
        showPlanning,
      );
      await fireEvent.press(
        screen.getByRole("button", {
          name: `Dienstplan-Check, ${showPlanning ? 3 : 1} ${showPlanning ? "Meldungen" : "Meldung"}`,
        }),
      );
      expect(onOpenCheck).toHaveBeenCalledTimes(1);
      expect(screen.queryByLabelText(/^Belegte Wochenenden:/)).toBeNull();
      expect(screen.queryByLabelText(/^Vollständig freie Wochenenden:/)).toBeNull();
      expect(screen.queryByLabelText(/^Offene Wochenenden:/)).toBeNull();
      expect(screen.queryByRole("button", { name: /Wochenendübersicht/ })).toBeNull();
    },
  );

  it("formats the selected month as a compact date range", () => {
    expect(formatMonthRangeLabel("2026-08")).toBe("Sa. 1. Aug. - 31. Aug. 2026");
  });

  it("shows count and credited-hour reports without a zero-hour row", async () => {
    const screen = await render(
      <>
        <ShiftTypeCountCard analysis={analysis} />
        <ShiftTypeHoursCard analysis={analysis} />
      </>,
    );

    expect(screen.getByLabelText("Früh: 2")).toBeTruthy();
    expect(screen.getByLabelText("Frei: 1")).toBeTruthy();
    expect(screen.getByLabelText("Früh: 15:30 Stunden")).toBeTruthy();
    expect(screen.queryByLabelText("Frei: 0:00 Stunden")).toBeNull();
    expect(screen.getByLabelText("Stunden pro Schicht, Gesamt 15:30 h")).toBeTruthy();
  });

  it("uses the refined shared typography for Prüfung and Gehalt", async () => {
    const screen = await render(
      <ExpandableHighlightCard
        accent="#B14A4A"
        countBadge={7}
        expanded={false}
        icon="warning-outline"
        onToggle={jest.fn()}
        title="Prüfung"
        value="Meldungen"
      >
        <></>
      </ExpandableHighlightCard>,
    );

    expect(screen.getByText("Prüfung")).toHaveStyle({
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
      letterSpacing: -0.2,
    });
    expect(screen.getByText("7", { includeHiddenElements: true })).toHaveStyle({
      fontSize: 24,
      lineHeight: 29,
      fontWeight: "700",
      letterSpacing: -0.4,
      fontVariant: ["tabular-nums"],
    });
    expect(screen.getByText("Meldungen")).toHaveStyle({
      fontSize: 22,
      lineHeight: 28,
      fontWeight: "600",
      letterSpacing: -0.3,
    });
    expect(screen.getByRole("button", { name: "Prüfung, 7 Meldungen" })).toBeTruthy();
  });

  it("opens annual details and expands salary details in place", async () => {
    const onOpenYear = jest.fn();
    const onOpenAllowance = jest.fn();
    const onToggleSalary = jest.fn();
    const screen = await render(
      <>
        <AnalysisMonthHeader
          label="Sa. 1. Aug. - 31. Aug. 2026"
          onNext={jest.fn()}
          onOpenYear={onOpenYear}
          onPrevious={jest.fn()}
        />
        <SalarySummaryCard
          expanded={false}
          onOpenAllowance={onOpenAllowance}
          onSetup={jest.fn()}
          onToggle={onToggleSalary}
          pay={pay}
          salaryReady
        />
      </>,
    );

    expect(screen.getByRole("header", { name: "Auswertung" })).toHaveStyle({
      fontSize: 34,
      lineHeight: 41,
    });
    expect(screen.getByTestId("analysis-month-toolbar")).toHaveStyle({
      minHeight: 44,
      marginHorizontal: -8,
    });
    expect(screen.getByRole("button", { name: /Vorheriger Monat/ })).toHaveStyle({
      width: 44,
      height: 44,
    });
    const headerActions = screen.getByTestId("analysis-header-actions");
    expect(headerActions).toHaveStyle({ borderRadius: 999, flexDirection: "row" });
    expect(within(headerActions).getByTestId("glass-toolbar-divider")).toHaveStyle({ height: 18 });
    const actions = within(headerActions).getAllByRole("button");
    expect(actions.map((button) => button.props.accessibilityLabel)).toEqual([
      "Jahresauswertung öffnen",
      "Ansicht anpassen",
    ]);
    for (const action of actions) {
      expect(action).toHaveStyle({ width: 48, height: 48 });
    }
    const yearButton = actions[0];
    await fireEvent.press(yearButton);
    expect(screen.queryByText("Grundentgelt")).toBeNull();
    const salaryButton = screen.getByRole("button", { name: /Gehalt/ });
    expect(salaryButton).toHaveStyle({
      minHeight: 100,
      gap: 8,
      paddingHorizontal: 16,
      marginHorizontal: 0,
      paddingVertical: 12,
    });
    expect(screen.getByText("Gehalt")).toHaveStyle({
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
      letterSpacing: -0.2,
    });
    expect(screen.getByText("4.406,82 €")).toHaveStyle({
      fontSize: 32,
      lineHeight: 38,
      fontWeight: "700",
      letterSpacing: -0.6,
    });
    expect(screen.queryByText("Brutto-Schätzung · TVöD-P P9 · Stufe 4")).toBeNull();
    await fireEvent.press(salaryButton);

    expect(onOpenYear).toHaveBeenCalledTimes(1);
    expect(onToggleSalary).toHaveBeenCalledTimes(1);
    expect(screen.getByText("4.406,82 €")).toBeTruthy();

    await screen.rerender(
      <SalarySummaryCard
        expanded
        onOpenAllowance={onOpenAllowance}
        onSetup={jest.fn()}
        onToggle={onToggleSalary}
        pay={pay}
        salaryReady
      />,
    );

    expect(screen.getByText("Grundentgelt")).toBeTruthy();
    expect(screen.getByText("TVöD-P P9 · Stufe 4")).toBeTruthy();
    expect(screen.getByText("Zeitzuschläge")).toBeTruthy();
    expect(screen.getByText("Pflegezulage TVöD-P")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Schichtzulage/ }));
    expect(onOpenAllowance).toHaveBeenCalledTimes(1);
  });

  it("keeps salary setup and missing-rule states actionable", async () => {
    const onSetup = jest.fn();
    const sharedProps = {
      expanded: true,
      onOpenAllowance: jest.fn(),
      onSetup,
      onToggle: jest.fn(),
    } as const;
    const screen = await render(
      <SalarySummaryCard {...sharedProps} pay={null} salaryReady={false} />,
    );

    const setupButton = screen.getByRole("button", { name: "Gehalt einrichten" });
    expect(setupButton).toBeTruthy();
    await fireEvent.press(setupButton);
    expect(onSetup).toHaveBeenCalledTimes(1);

    await screen.rerender(<SalarySummaryCard {...sharedProps} pay={null} salaryReady />);

    expect(screen.getByText(/Für die Gehaltsberechnung fehlen geprüfte Tarifdaten/)).toBeTruthy();
  });

  it("shows a manual monthly gross without TVöD additions", async () => {
    const manualPay: MonthlyPayEstimate = {
      ...pay,
      tariffLabel: "Manuell hinterlegt",
      fullTimeTableAmount: null,
      personalBaseAmount: 3450.5,
      timePremiumAmount: 0,
      overtimeAmount: 0,
      allowanceAmount: 0,
      tvoedAllowanceAmount: 0,
      careAllowanceAmount: 0,
      estimatedGrossAmount: 3450.5,
      assessment: {
        shiftWork: "NOT_DETECTED",
        alternatingShiftWork: "NOT_DETECTED",
        criteria: [],
        suggestedAllowance: "NONE",
        evidence: [],
        requiresConfirmation: false,
      },
      confirmedAllowance: null,
    };
    const screen = await render(
      <SalarySummaryCard
        expanded
        onOpenAllowance={jest.fn()}
        onSetup={jest.fn()}
        onToggle={jest.fn()}
        pay={manualPay}
        salaryReady
      />,
    );

    expect(screen.getAllByText("3.450,50 €")).toHaveLength(2);
    expect(screen.getByText("Monatsbrutto")).toBeTruthy();
    expect(screen.getByText("Manuell hinterlegt")).toBeTruthy();
    expect(screen.queryByText("Zeitzuschläge")).toBeNull();
    expect(screen.queryByText(/TVöD/)).toBeNull();
  });

  it("keeps year and active months on one compact line", async () => {
    const onOpenMonth = jest.fn();
    const screen = await render(
      <AnalysisYearHeader
        activeMonthCount={7}
        onNext={jest.fn()}
        onOpenMonth={onOpenMonth}
        onPrevious={jest.fn()}
        year={2026}
      />,
    );

    expect(screen.getByRole("header", { name: "Auswertung" })).toHaveStyle({
      fontSize: 34,
      lineHeight: 41,
    });
    expect(screen.getByTestId("analysis-year-toolbar")).toHaveStyle({
      minHeight: 44,
      marginHorizontal: -8,
    });
    expect(screen.getByText("2026 7 Monate mit Einträgen")).toBeTruthy();
    expect(screen.queryByText("7 Monate mit Einträgen")).toBeNull();
    expect(screen.getByRole("button", { name: "Nächstes Jahr, aktuell 2026" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Monatsauswertung öffnen" }));
    expect(onOpenMonth).toHaveBeenCalledTimes(1);
  });
});
