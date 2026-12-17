import { annualPlot } from "./annual-hours-plot";
import { splitFindings, monthCategory, MonthCheckSummary } from "./annual-check-split";
import { fireEvent, render, within } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import { router } from "expo-router";
import { annualDetailsRoute } from "@/navigation/routes";

import type { MonthlyComplianceResult, ShiftEntry, ShiftType } from "@/domain/types";
import { WorkplaceDataContext } from "@/features/workplace/store";
import { LIGHT_PALETTE } from "@/theme/palette";
import type { AnnualReport } from "@/features/analysis/annual-report";
import { AnnualReportScreen, AnnualReportDetails } from "@/features/analysis/annual-report-view";
import { summarizeAnnualNetPay } from "./annual-net-pay";
import type { AnnualNetPayState } from "./use-annual-net-pay";
jest.mock("@/features/report-export/report-export-button", () => ({
  ReportExportButton: () => null,
}));
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual<{ default: object }>("react-native-safe-area-context/jest/mock").default,
);
let mockAnnualNet: AnnualNetPayState = { report: null, loading: true, error: null };
jest.mock("./use-annual-salary-payments", () => ({
  useAnnualSalaryPayments: (report: AnnualReport) => ({
    report,
    loading: false,
    error: null,
    net: mockAnnualNet,
  }),
}));

const report: AnnualReport = {
  year: 2026,
  salarySource: "TARIFF",
  months: Array.from({ length: 12 }, (_, index) => ({
    month: `2026-${String(index + 1).padStart(2, "0")}`,
    entryCount: index === 7 ? 20 : 0,
    targetMinutes: 9_600,
    actualMinutes: index === 7 ? 9_570 : 0,
    balanceMinutes: index === 7 ? -30 : -9_600,
    estimatedGrossAmount: index < 7 ? 4_100 : null,
    premiumAmount: index < 7 ? 210 : 0,
    criticalCount: index === 7 ? 1 : 0,
    warningCount: index === 7 ? 2 : 0,
  })),
  targetMinutes: 115_200,
  actualMinutes: 108_000,
  balanceMinutes: -7_200,
  workMinutes: 106_000,
  trainingMinutes: 2_000,
  vacationDays: 24,
  sickDays: 3,
  freeDays: 90,
  entryCount: 190,
  activeMonthCount: 8,
  availablePayMonthCount: 7,
  estimatedGrossAmount: 28_700,
  premiumAmount: 1_470,
  overtimeAmount: 300,
  allowanceAmount: 1_750,
  criticalCount: 1,
  warningCount: 2,
  distribution: new Map<ShiftType, number>([["EARLY", 90]]),
  worktimeCoverageComplete: true,
  complianceCoverageComplete: true,
};

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
let mockEntries: ShiftEntry[] = [];
jest.mock("@/application/pflegeshift-provider", () => ({
  ...jest.requireActual<object>("@/application/pflegeshift-provider"),
  usePflegeShiftEntries: () => ({ entries: mockEntries }),
  usePflegeShiftProfile: () => ({ profile: { timeZone: "Europe/Berlin" } }),
}));
jest.mock("@/features/settings/check-preferences", () => ({
  useCheckPreferences: () => ({ youthEnabled: false, error: null }),
}));

const props = { report, testMonths: [], onBackToMonth: jest.fn(), onMoveYear: jest.fn() };

describe("annual report view", () => {
  it("shows annual scope with access to its month and no missing-input action or warnings", async () => {
    const scoped: AnnualReport = {
      ...report,
      months: report.months.map((month, index) => ({
        ...month,
        checkCounts: {
          legal: {
            criticalCount: 0,
            warningCount: 0,
            infoCount: 0,
            ...(index === 7 ? { scopeCount: 1 } : {}),
          },
          planning: { criticalCount: 0, warningCount: 0, infoCount: 0 },
        },
      })),
    };
    const screen = await render(<AnnualReportScreen {...props} report={scoped} />);
    expect(
      screen.getByRole("button", { name: "Dienstplan-Check, Prüfung eingeschränkt" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Warnungen/)).toBeNull();
    const select = jest.fn();
    await screen.rerender(
      <AnnualReportDetails
        report={scoped}
        section="CHECK"
        testMonths={[]}
        onSelectMonth={select}
      />,
    );
    expect(screen.queryByRole("button", { name: "Angaben ergänzen" })).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: "Prüfstatus: Prüfumfang eingeschränkt" }),
    );
    expect(screen.getByTestId("check-scope-details")).toBeVisible();
    await fireEvent.press(screen.getByRole("button", { name: "Schließen" }));
    await fireEvent.press(
      screen.getByRole("button", { name: /^August 2026, Prüfung eingeschränkt/ }),
    );
    expect(select).toHaveBeenCalledWith("2026-08");
  });
  it("keeps months with open prerequisites accessible without counting them as warnings", async () => {
    const limited: AnnualReport = {
      ...report,
      months: report.months.map((month, index) => ({
        ...month,
        checkCounts: {
          legal: {
            criticalCount: 0,
            warningCount: 0,
            infoCount: 0,
            ...(index === 7 ? { prerequisiteCount: 3 } : {}),
          },
          planning: { criticalCount: 0, warningCount: 0, infoCount: 0 },
        },
      })),
    };
    const screen = await render(<AnnualReportScreen {...props} report={limited} />);
    expect(
      screen.getByRole("button", { name: "Dienstplan-Check, Prüfung eingeschränkt" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Warnungen/)).toBeNull();
    const onSelectMonth = jest.fn();
    await screen.rerender(
      <AnnualReportDetails
        report={limited}
        section="CHECK"
        testMonths={[]}
        onSelectMonth={onSelectMonth}
      />,
    );
    expect(screen.queryByRole("button", { name: "Angaben ergänzen" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Prüfstatus: 3 Angaben offen" }));
    expect(screen.queryByRole("button", { name: "Angaben ergänzen" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Schließen" }));
    await fireEvent.press(
      screen.getByRole("button", { name: /^August 2026, Prüfung eingeschränkt/ }),
    );
    expect(onSelectMonth).toHaveBeenCalledWith("2026-08");
  });
  it("announces critical and warning months with distinct severity names", async () => {
    const separated: AnnualReport = {
      ...report,
      months: report.months.map((month, index) => ({
        ...month,
        criticalCount: index === 7 ? 1 : 0,
        warningCount: index === 8 ? 1 : 0,
        infoCount: 0,
      })),
    };
    const screen = await render(
      <AnnualReportDetails
        report={separated}
        section="CHECK"
        testMonths={[]}
        onSelectMonth={() => {}}
      />,
    );

    for (const month of ["08", "09"]) {
      expect(
        screen.getByTestId(`analysis-month-severity-2026-${month}`, {
          includeHiddenElements: true,
        }),
      ).toHaveStyle({ width: 24, height: 24, backgroundColor: "#B91C1C" });
    }
    expect(
      screen.getByRole("button", {
        name: "August 2026, 1 Meldung, Kritische Meldung enthalten",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "September 2026, 1 Meldung, Warnung enthalten",
      }),
    ).toBeTruthy();
  });
  it.each([0, 1])(
    "separates annual tariff prerequisites from %s general prerequisites",
    async (generalCount) => {
      const limited: AnnualReport = {
        ...report,
        months: report.months.map((month, index) => ({
          ...month,
          checkCounts: {
            legal: {
              criticalCount: 0,
              warningCount: 0,
              infoCount: 0,
              ...(index === 7
                ? { prerequisiteCount: 1 + generalCount, tariffPrerequisiteCount: 1 }
                : {}),
            },
            planning: { criticalCount: 0, warningCount: 0, infoCount: 0 },
          },
        })),
      };
      const onSelectMonth = jest.fn();
      const screen = await render(
        <AnnualReportDetails
          report={limited}
          section="CHECK"
          testMonths={[]}
          onSelectMonth={onSelectMonth}
        />,
      );
      await fireEvent.press(
        screen.getByRole("button", {
          name: generalCount
            ? "Prüfstatus: 1 Angabe offen · Tarifprüfung eingeschränkt"
            : "Prüfstatus: Tarifprüfung eingeschränkt",
        }),
      );
      expect(screen.getByText("Tarifgrundlagen unvollständig")).toBeVisible();
      expect(screen.getByText("Einzelheiten findest du in den Monatsprüfungen.")).toBeVisible();
      if (generalCount) {
        expect(screen.queryByRole("button", { name: "Angaben ergänzen" })).toBeNull();
      } else {
        expect(screen.queryByRole("button", { name: "Angaben ergänzen" })).toBeNull();
      }
      await fireEvent.press(screen.getByRole("button", { name: "Schließen" }));
      await fireEvent.press(
        screen.getByRole("button", { name: /^August 2026, Prüfung eingeschränkt/ }),
      );
      expect(onSelectMonth).toHaveBeenCalledWith("2026-08");
      expect(screen.queryByText(/Warnungen/)).toBeNull();
    },
  );
  beforeEach(() => {
    mockEntries = [];
    mockAnnualNet = { report: null, loading: true, error: null };
  });
  it("limits the clear yearly result to supported checks", async () => {
    const empty: AnnualReport = {
      ...report,
      criticalCount: 0,
      warningCount: 0,
      infoCount: 0,
      months: report.months.map((month) => ({
        ...month,
        criticalCount: 0,
        warningCount: 0,
        infoCount: 0,
      })),
    };
    const screen = await render(
      <AnnualReportDetails
        report={empty}
        section="CHECK"
        testMonths={[]}
        onSelectMonth={() => {}}
      />,
    );
    expect(screen.getByText("Keine Auffälligkeiten in den unterstützten Prüfungen.")).toBeVisible();
    expect(screen.queryByText("Prüfung abgeschlossen")).toBeNull();
  });
  it("uses calm list cards and retains the selected year", async () => {
    const screen = await render(<AnnualReportScreen {...props} />);
    expect(screen.getByRole("header", { name: "Auswertung" })).toBeTruthy();
    expect(screen.queryByLabelText(/^Monatswert /)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^Gesetz & Tarif:/ }));
    expect(router.push).toHaveBeenLastCalledWith(annualDetailsRoute(2026, "CHECK", "legal"));

    expect(screen.getByTestId("analysis-year-toolbar")).toBeTruthy();
    expect(screen.queryByText("Dienstverteilung")).toBeNull();
    expect(screen.queryByText("Jahresverlauf")).toBeNull();
    expect(screen.queryByText("Berücksichtigte Monate")).toBeNull();
    expect(screen.getByLabelText("Ist: 1800:00 h")).toBeTruthy();
    expect(screen.getByLabelText("Soll: 1920:00 h")).toBeTruthy();
    expect(screen.getByLabelText("Stundensaldo: −120:00 h")).toBeTruthy();
    expect(screen.getByText("Brutto-Teilsumme · 7 von 12 Monaten")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Stunden,/ }));
    expect(router.push).toHaveBeenLastCalledWith(annualDetailsRoute(2026, "WORK"));
    await fireEvent.press(screen.getByRole("button", { name: "Dienstplan-Check, 3 Meldungen" }));
    expect(router.push).toHaveBeenLastCalledWith(annualDetailsRoute(2026, "CHECK"));
    await fireEvent.press(screen.getByRole("button", { name: /^Gehalt,/ }));
    expect(router.push).toHaveBeenLastCalledWith(annualDetailsRoute(2026, "PAY"));
    expect(screen.queryByRole("button", { name: "Schichten: Details öffnen" })).toBeNull();
    await fireEvent.press(screen.getByLabelText(/Nächstes Jahr, aktuell/));
    expect(props.onMoveYear).toHaveBeenCalledWith(1);
    await fireEvent.press(screen.getByLabelText(/Vorheriges Jahr, aktuell/));
    expect(props.onMoveYear).toHaveBeenCalledWith(-1);
    await fireEvent.press(screen.getByLabelText("Monatsauswertung öffnen"));
    expect(props.onBackToMonth).toHaveBeenCalled();
  });

  it("does not show provisional pay or checks as finished results", async () => {
    const screen = await render(<AnnualReportScreen {...props} pending />);
    expect(screen.getByRole("button", { name: "Dienstplan-Check, Wird geprüft …" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gehalt, Wird berechnet …" })).toBeTruthy();
    expect(screen.getByLabelText("Soll: Wird berechnet")).toBeTruthy();
    expect(screen.getByLabelText("Stundensaldo: Wird berechnet")).toBeTruthy();
    expect(screen.getByText("Erfasste Zeiten · Soll und Saldo werden berechnet.")).toBeTruthy();
    expect(screen.queryByText(/Soll und Saldo nicht berechenbar/)).toBeNull();
    expect(screen.queryByText("28.700,00 €")).toBeNull();
    expect(screen.queryByText("3 Meldungen")).toBeNull();
  });

  it("retains hours and shift details with month navigation", async () => {
    const onSelectMonth = jest.fn();
    const screen = await render(
      <AnnualReportDetails
        report={report}
        testMonths={["2026-08"]}
        section="WORK"
        onSelectMonth={onSelectMonth}
      />,
    );
    expect(screen.getByText("Jahresverlauf")).toBeTruthy();
    expect(screen.getByText("Dienstverteilung")).toBeTruthy();
    expect(screen.getByLabelText("1 Testmonate enthalten")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^August 2026,/ }));
    expect(onSelectMonth).toHaveBeenCalledWith("2026-08");
  });

  it("shows Soll, Ist and Saldo and keeps each month's target mark fixed", async () => {
    const hours: AnnualReport = {
      ...report,
      months: [
        { ...report.months[0], targetMinutes: 6_000, actualMinutes: 3_000, balanceMinutes: -3_000 },
        { ...report.months[1], targetMinutes: 9_600, actualMinutes: 9_600, balanceMinutes: 0 },
        {
          ...report.months[2],
          targetMinutes: 6_000,
          actualMinutes: 6_000,
          timeAccountMinutes: 7_500,
          balanceMinutes: 1_500,
        },
        { ...report.months[3], targetMinutes: null, balanceMinutes: null },
        { ...report.months[4], timeAccountMinutes: null, balanceMinutes: null },
        { ...report.months[5], targetMinutes: 0, balanceMinutes: 0 },
      ],
    };
    const screen = await render(
      <AnnualReportDetails
        report={hours}
        section="WORK"
        testMonths={[]}
        onSelectMonth={jest.fn()}
      />,
    );
    const below = within(
      screen.getByRole("button", {
        name: "Januar 2026, Soll 100:00 h · Ist 50:00 h · Saldo −50:00 h",
      }),
    );
    const exact = within(screen.getByRole("button", { name: /^Februar 2026,/ }));
    const above = within(
      screen.getByRole("button", {
        name: "März 2026, Soll 100:00 h · Ist 125:00 h · Saldo +25:00 h",
      }),
    );
    const hidden = { includeHiddenElements: true };

    for (const row of [below, exact, above]) {
      expect(row.getByTestId("monthly-hours-target", hidden)).toHaveStyle({ left: "80%" });
    }
    expect(below.getByTestId("monthly-hours-fill", hidden)).toHaveStyle({
      width: "40%",
      backgroundColor: LIGHT_PALETTE.danger,
    });
    expect(exact.getByTestId("monthly-hours-fill", hidden)).toHaveStyle({
      width: "80%",
      backgroundColor: LIGHT_PALETTE.primary,
    });
    expect(above.getByTestId("monthly-hours-fill", hidden)).toHaveStyle({
      width: "80%",
      backgroundColor: LIGHT_PALETTE.primary,
    });
    expect(exact.queryByTestId("monthly-hours-overtime", hidden)).toBeNull();
    expect(above.getByTestId("monthly-hours-overtime", hidden)).toHaveStyle({
      width: "20%",
      backgroundColor: LIGHT_PALETTE.positiveBalance,
    });

    expect(screen.getByRole("button", { name: /April 2026, Soll Nicht verfügbar/ })).toBeVisible();
    expect(
      screen.getByRole("button", { name: /Mai 2026, .*Ist Noch offen · Saldo Noch offen/ }),
    ).toBeVisible();
    expect(screen.getAllByTestId("monthly-hours-target", hidden)).toHaveLength(3);
    await screen.rerender(
      <AnnualReportDetails
        report={hours}
        pending
        section="WORK"
        testMonths={[]}
        onSelectMonth={jest.fn()}
      />,
    );
    expect(screen.queryByTestId("monthly-hours-target", hidden)).toBeNull();
  });

  it("shows a workplace-only month without listing individual workplace findings", async () => {
    mockEntries = ["2026-11-14", "2026-11-21"].map(
      (date) =>
        ({
          kind: "SHIFT",
          id: date,
          date,
          title: "Frühdienst",
          type: "EARLY",
          color: "#336699",
          symbol: "sun",
          startTime: "06:00",
          endTime: "14:00",
          breakMinutes: 30,
          revision: 1,
          deletedAt: null,
        }) as ShiftEntry,
    );
    const onSelectMonth = jest.fn();
    const screen = await render(
      <WorkplaceDataContext.Provider
        value={{
          handled: true,
          exceptions: [],
          history: [
            {
              from: "2026-01-01",
              rules: {
                weekend: { mode: "alternate", anchor: null, onRequest: false, source: "agreed" },
              },
            },
          ],
        }}
      >
        <AnnualReportDetails
          report={report}
          testMonths={[]}
          section="CHECK"
          onSelectMonth={onSelectMonth}
        />
      </WorkplaceDataContext.Provider>,
    );
    expect(screen.getByRole("button", { name: /^August 2026, 3 Meldungen/ })).toBeVisible();
    expect(screen.queryByText("Betriebsregeln")).toBeNull();
    expect(screen.queryByText("2 Wochenenden hintereinander mit Dienst")).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: /^November 2026, 1 Betriebshinweis/ }),
    );
    expect(onSelectMonth).toHaveBeenCalledWith("2026-11");
    await fireEvent.press(screen.getByRole("tab", { name: "Betriebshinweise" }));
    expect(screen.queryByRole("button", { name: /^August 2026,/ })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^November 2026,/ }));
    expect(onSelectMonth).toHaveBeenLastCalledWith("2026-11", "workplace");
  });

  it("opens the affected month from the full year check details", async () => {
    const onSelectMonth = jest.fn();
    const screen = await render(
      <AnnualReportDetails
        report={report}
        testMonths={[]}
        section="CHECK"
        onSelectMonth={onSelectMonth}
      />,
    );
    expect(screen.queryByRole("header", { name: "3 Meldungen" })).toBeNull();
    expect(screen.getByText("2026")).toBeVisible();

    expect(screen.queryByText("0 Hinweise")).toBeNull();
    expect(screen.queryByText("Deine Jahresprüfung")).toBeNull();
    expect(screen.getByRole("header", { name: "Monatsprüfungen" })).toBeVisible();
    await fireEvent.press(screen.getByRole("button", { name: /^August 2026, 3 Meldungen/ }));
    expect(onSelectMonth).toHaveBeenCalledWith("2026-08");
  });

  it("omits old planning counts from the compact annual summary", async () => {
    const classified: AnnualReport = {
      ...report,
      months: report.months.map((month) => ({
        ...month,
        checkCounts: {
          legal: { criticalCount: month.criticalCount, warningCount: 0, infoCount: 0 },
          planning: { criticalCount: 0, warningCount: month.warningCount, infoCount: 0 },
        },
      })),
    };
    const details = (
      <AnnualReportDetails
        report={classified}
        testMonths={[]}
        section="CHECK"
        onSelectMonth={jest.fn()}
      />
    );
    const screen = await render(details);
    expect(screen.queryByRole("button", { name: /^August 2026, 3 Meldungen/ })).toBeNull();
    expect(screen.queryByRole("header", { name: "1 Meldung" })).toBeNull();
    expect(screen.queryByText("Planungshinweise: 2")).toBeNull();
    expect(screen.queryByText("2 Warnungen")).toBeNull();
    expect(screen.getByRole("button", { name: /^August 2026, 1 Meldung/ })).toBeVisible();
  });

  it("withholds a provisional year result and its month destinations", async () => {
    const screen = await render(
      <AnnualReportDetails
        report={report}
        pending
        testMonths={[]}
        section="CHECK"
        onSelectMonth={jest.fn()}
      />,
    );
    expect(screen.getByText("Die Jahresprüfung wird berechnet …")).toBeVisible();
    expect(screen.queryByRole("header", { name: "3 Meldungen" })).toBeNull();
    expect(screen.queryByText("Monate mit Meldungen")).toBeNull();
    expect(screen.queryByText("Keine sichtbaren Auffälligkeiten")).toBeNull();
    expect(screen.queryByRole("button", { name: "Über die Prüfung" })).toBeNull();
  });

  it("shows the existing year salary sum and all twelve month destinations", async () => {
    const onSelectMonth = jest.fn();
    const screen = await render(
      <AnnualReportDetails
        report={report}
        testMonths={[]}
        section="PAY"
        onSelectMonth={onSelectMonth}
      />,
    );
    expect(screen.getByText("28.700,00 €")).toBeTruthy();
    expect(screen.getByText("Brutto-Teilsumme · 7 von 12 Monaten")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Monatswert / })).toHaveLength(12);
    await fireEvent.press(screen.getByLabelText(/^Monatswert März 2026:/));
    expect(onSelectMonth).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText(/^Details für März/));
    expect(onSelectMonth).toHaveBeenCalledWith("2026-03");

    expect(screen.getByText("1.470,00 €")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /2026,/ })).toHaveLength(12);
    expect(screen.getByRole("button", { name: /^Zeitzuschläge:/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Juli 2026,/ }));
    expect(onSelectMonth).toHaveBeenCalledWith("2026-07");
    expect(screen.getByRole("button", { name: "August 2026, Nicht verfügbar" })).toBeTruthy();
  });

  it("labels unavailable sections and never invents zero values or a clear check", async () => {
    const partial: AnnualReport = {
      ...report,
      targetMinutes: null,
      balanceMinutes: null,
      availablePayMonthCount: 0,
      estimatedGrossAmount: 0,
      worktimeCoverageComplete: false,
      complianceCoverageComplete: false,
      months: report.months.map((month) => ({ ...month, estimatedGrossAmount: null })),
    };
    const screen = await render(<AnnualReportScreen {...props} report={partial} />);
    expect(screen.getByLabelText("Soll: Nicht verfügbar")).toBeTruthy();
    expect(screen.getByLabelText("Stundensaldo: Nicht verfügbar")).toBeTruthy();
    expect(screen.getByText("Erfasste Zeiten · Soll und Saldo nicht berechenbar")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dienstplan-Check, Nicht verfügbar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gehalt, Nicht verfügbar" })).toBeTruthy();
    expect(screen.queryByText("Keine sichtbaren Auffälligkeiten")).toBeNull();
    await screen.rerender(
      <AnnualReportDetails
        report={partial}
        testMonths={[]}
        section="WORK"
        onSelectMonth={jest.fn()}
      />,
    );
    expect(
      screen.getByText(
        "Feiertagsdaten fehlen: Soll, Saldo und Zeitgutschriften sind nicht berechenbar.",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Ist: 1800:00 h")).toBeTruthy();
    expect(screen.getByLabelText("Soll: Nicht verfügbar")).toBeTruthy();
    await screen.rerender(
      <AnnualReportDetails
        report={partial}
        pending
        testMonths={[]}
        section="WORK"
        onSelectMonth={jest.fn()}
      />,
    );
    expect(screen.getByLabelText("Soll: Wird berechnet")).toBeTruthy();
    expect(screen.queryByText(/Zeitgutschriften sind nicht berechenbar/)).toBeNull();
    await screen.rerender(
      <AnnualReportDetails
        report={partial}
        testMonths={[]}
        section="PAY"
        onSelectMonth={jest.fn()}
      />,
    );
    expect(screen.getByText(/keine Beträge ausgewiesen/)).toBeTruthy();
    expect(screen.queryByText("0,00 €")).toBeNull();
    await screen.rerender(
      <AnnualReportDetails
        report={partial}
        testMonths={[]}
        section="CHECK"
        onSelectMonth={jest.fn()}
      />,
    );
    expect(
      screen.getByText(/Für die vollständige Jahresprüfung fehlen Berechnungsdaten/),
    ).toBeTruthy();
    expect(screen.queryByText(/keine Auffälligkeiten erkannt/)).toBeNull();
  });
});

it("opens yearly premiums separately and keeps the selected month for the detailed calculation", async () => {
  const withPremiums: AnnualReport = {
    ...report,
    salarySource: "TARIFF",
    months: report.months.map((month, index) => ({
      ...month,
      timePremiumAmount: index < 7 ? 210 : null,
    })),
  };
  const overview = await render(<AnnualReportScreen {...props} report={withPremiums} />);
  expect(overview.queryByRole("button", { name: /^Zeitzuschläge:/ })).toBeNull();
  await fireEvent.press(overview.getByRole("button", { name: "Zuschläge erarbeitet" }));
  expect(router.push).toHaveBeenLastCalledWith(annualDetailsRoute(2026, "PREMIUM"));

  await overview.rerender(
    <AnnualReportDetails
      report={withPremiums}
      testMonths={[]}
      section="PAY"
      onSelectMonth={jest.fn()}
    />,
  );
  await fireEvent.press(overview.getByRole("button", { name: /^Zeitzuschläge:/ }));
  expect(router.push).toHaveBeenLastCalledWith(annualDetailsRoute(2026, "PREMIUM"));
  await overview.unmount();
  const onSelectMonth = jest.fn();
  const details = await render(
    <AnnualReportDetails
      report={withPremiums}
      pending={false}
      testMonths={[]}
      section="PREMIUM"
      onSelectMonth={onSelectMonth}
    />,
  );
  expect(details.getByLabelText("Gesamt: 1.470,00 €")).toBeTruthy();
  await fireEvent.press(details.getByRole("button", { name: "Juli 2026: 210,00 €" }));
  expect(onSelectMonth).toHaveBeenCalledWith("2026-07");
  expect(details.queryByRole("button", { name: /August 2026/ })).toBeNull();
  await details.rerender(
    <AnnualReportDetails
      report={{ ...withPremiums, salarySource: "MANUAL" }}
      testMonths={[]}
      section="PREMIUM"
      onSelectMonth={onSelectMonth}
    />,
  );
  expect(details.getByText("Keine tarifliche Berechnung")).toBeTruthy();
  expect(details.queryByText("0,00 €")).toBeNull();
});

it("shows manual annual gross without invented supplement rows", async () => {
  const screen = await render(
    <AnnualReportDetails
      report={{
        ...report,
        salarySource: "MANUAL",
        premiumAmount: 0,
        allowanceAmount: 0,
        overtimeAmount: 0,
      }}
      testMonths={[]}
      section="PAY"
      onSelectMonth={jest.fn()}
    />,
  );
  expect(screen.getByText("28.700,00 €")).toBeTruthy();
  expect(screen.queryByText("Zeitzuschläge")).toBeNull();
  expect(screen.queryByText("Zulagen")).toBeNull();
});

describe("independent annual net", () => {
  it("shows its own partial total and opens twelve individual net months", async () => {
    mockAnnualNet = {
      loading: false,
      error: null,
      report: summarizeAnnualNetPay(
        2026,
        Array.from({ length: 12 }, (_, index) => ({
          month: `2026-${String(index + 1).padStart(2, "0")}`,
          netCents: index < 2 ? 200000 : null,
          status: index < 2 ? null : "Noch nicht eingerichtet",
          notes: [],
          preliminary: false,
        })),
      ),
    };
    const screen = await render(<AnnualReportScreen {...props} />);
    expect(
      within(screen.getByTestId("analysis-card-body-Netto")).getByText("4.000,00 €"),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId("analysis-card-body-Gehalt")).queryByText(
        "Voraussichtliches Netto",
      ),
    ).toBeNull();
    expect(screen.getByText("Netto-Teilsumme · 2 von 12 Monaten")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Netto" }));
    expect(router.push).toHaveBeenLastCalledWith(annualDetailsRoute(2026, "NET"));
    const select = jest.fn();
    await screen.rerender(<AnnualReportDetails {...props} section="NET" onSelectMonth={select} />);
    expect(screen.queryByText("Netto-Prognose")).toBeNull();
    expect(screen.getByText("Netto-Teilsumme")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Monatswert Dezember 2026: Nicht verfügbar"));
    expect(screen.getByLabelText("Details für Dezember · Nicht verfügbar")).toBeTruthy();

    expect(screen.queryByText("Noch nicht eingerichtet")).toBeNull();
    expect(screen.getByRole("button", { name: "Dezember 2026: Nicht verfügbar" })).toBeTruthy();
    expect(screen.queryByText("Gehaltsprognose")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^Januar 2026:/ }));
    expect(select).toHaveBeenLastCalledWith("2026-01");
    await fireEvent.press(screen.getByRole("button", { name: /^Dezember 2026:/ }));
    expect(select).toHaveBeenLastCalledWith("2026-12");
  });
  it("shows pending and failed annual net without a false zero", async () => {
    mockAnnualNet = { report: null, loading: true, error: null };
    const screen = await render(
      <AnnualReportDetails {...props} section="NET" onSelectMonth={jest.fn()} />,
    );
    expect(screen.getByText("Netto-Prognosen werden berechnet …")).toBeTruthy();
    mockAnnualNet = { report: null, loading: false, error: "Netto-Angaben nicht verfügbar" };
    await screen.rerender(
      <AnnualReportDetails {...props} section="NET" onSelectMonth={jest.fn()} />,
    );
    expect(screen.getByText("Netto-Angaben nicht verfügbar")).toBeTruthy();
    expect(screen.queryByText("0,00 €")).toBeNull();
  });
});
it("shows only the month and hours below the curve and retains accessible balances", async () => {
  const select = jest.fn();
  const months = report.months.map((m, i) =>
    i === 11
      ? { ...m, actualMinutes: 10026, targetMinutes: 8778, balanceMinutes: 1248 }
      : i === 8
        ? { ...m, actualMinutes: 10134, targetMinutes: 10164, balanceMinutes: -30 }
        : m,
  );
  const screen = await render(
    <AnnualReportDetails
      {...props}
      section="WORK"
      report={{ ...report, months }}
      onSelectMonth={select}
    />,
  );
  expect(screen.queryByText(/über Soll/i)).toBeNull();
  const december = within(screen.getByLabelText(/^Details für Dezember .*\+20:48 h$/));
  expect(december.getByText("Dezember")).toBeTruthy();
  expect(december.getByText("167:06 h")).toBeTruthy();
  expect(december.queryByText(/Soll|\+20:48/)).toBeNull();
  await fireEvent.press(screen.getByLabelText(/^Monatswert September/));
  const september = within(screen.getByLabelText(/^Details für September .*0:30 h unter Soll$/));
  expect(september.getByText("September")).toBeTruthy();
  expect(september.getByText("168:54 h")).toBeTruthy();
  expect(september.queryByText(/Soll|0:30/)).toBeNull();
  await fireEvent.press(screen.getByLabelText(/^Monatswert August/));
  await fireEvent.press(screen.getByLabelText(/^Details für August/));
  expect(select).toHaveBeenLastCalledWith("2026-08");
});
it("breaks the Soll line at missing targets and marks small excesses without changing the scale", () => {
  const plot = annualPlot([
    { month: "01", value: 9785, target: 9702 },
    { month: "02", value: 23, target: null },
    { month: "03", value: null, target: 8000 },
    { month: "04", value: 0, target: 0 },
  ]);
  expect(plot.line.match(/M/g)).toHaveLength(2);
  expect(plot.points.map((p) => p.excess)).toEqual([true, false, false, false]);
  expect(plot.points[0].small).toBe(true);
  expect(plot.points[2].top).toBeNull();
});
it("separates tariff from statutory and counts youth findings once", async () => {
  const source = {
    issues: ["JARBSCHG_8_WEEK", "TARIFF_SHIFT", "ARBZG_5_REST", "TARIFF_SCOPE"].map((rule, i) => ({
      id: String(i),
      rule,
      kind: "LEGAL",
      severity: i === 0 ? "critical" : "warning",
      date: "2026-08-03",
    })),
  } as unknown as MonthlyComplianceResult;
  const split = splitFindings(source);
  expect(split).toMatchObject({ statutory: 2, tariff: 1, youth: 1 });
  const summary = await render(<MonthCheckSummary result={source} />);
  expect(summary.getByText("Davon 1 zur Jugendprüfung")).toBeTruthy();
  expect(summary.getByText("2 Hinweise")).toBeTruthy();
  expect(summary.getByText("1 Hinweis")).toBeTruthy();
  await summary.unmount();
  expect(monthCategory(source, "statutory").issues).toHaveLength(2);
  expect(monthCategory(source, "tariff").issues.map((i) => i.rule)).toEqual(["TARIFF_SHIFT"]);
  const select = jest.fn();
  const screen = await render(
    <AnnualReportDetails
      {...props}
      section="CHECK"
      report={report}
      splits={{ "2026-08": split }}
      onSelectMonth={select}
    />,
  );
  await fireEvent.press(screen.getByRole("tab", { name: "Gesetz" }));
  expect(screen.getByText("2 Gesetz · davon 1 zur Jugendprüfung")).toBeTruthy();
  await fireEvent.press(screen.getByRole("tab", { name: "Tarif" }));
  await fireEvent.press(screen.getByText("1 Tarif"));
  expect(select).toHaveBeenLastCalledWith("2026-08", "tariff");
});
