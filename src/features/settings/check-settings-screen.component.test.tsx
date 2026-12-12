import { act, fireEvent, render as renderNative, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import { router } from "expo-router";
import { CheckSettingsScreen } from "./check-settings-screen";
import { CheckPreferencesProvider } from "./check-preferences";
import { AssessmentSummaryCard } from "@/features/analysis/analysis-screen";
import { AnnualReportScreen } from "@/features/analysis/annual-report-view";
import { buildAnnualCoreReport } from "@/features/analysis/annual-core-report";
import { classifyChecks } from "@/features/analysis/check-visibility";
import type { MonthlyComplianceResult } from "@/domain/types";
// These cases exercise check preferences; salary data is covered by the net-pay workflow suite.
jest.mock("@/features/analysis/analysis-net-pay-row", () => ({ AnalysisNetPayRow: () => null }));
jest.mock("@/features/analysis/use-annual-net-pay", () => ({
  useAnnualNetPay: () => ({ report: null, loading: false, error: null }),
}));
jest.mock("@/features/analysis/analysis-salary-inputs", () => ({
  AnalysisSalaryInputsProvider: ({ children }: import("react").PropsWithChildren) => children,
  useAnalysisSalaryInputs: () => ({
    status: "ready",
    saved: null,
    annualPayments: [],
    error: null,
  }),
}));
jest.mock("@/features/salary/use-annual-salary-forecast", () => ({
  useAnnualSalaryForecast: () => ({ payments: [], proposal: null, automatic: false }),
}));
jest.mock("@/features/salary/use-net-pay-profile", () => ({
  useNetPayProfile: () => ({
    status: "ready",
    saved: null,
    timeline: [],
    annualPayments: [],
    error: null,
  }),
}));
jest.mock("@/features/report-export/report-export-button", () => ({
  ReportExportButton: () => null,
}));

const render = (ui: ReactNode) =>
  renderNative(<CheckPreferencesProvider>{ui}</CheckPreferencesProvider>);

const mockDb = {};
jest.mock("@/features/workplace/panel", () => ({ WorkplacePanel: () => null }));
const mockLoadYouth = jest.fn<() => Promise<boolean>>();
const mockSaveYouth = jest.fn<(db: unknown, value: boolean) => Promise<void>>();
jest.mock("expo-sqlite", () => ({ useSQLiteContext: () => mockDb }));
jest.mock("@/infrastructure/database/preferences-repository", () => ({
  loadYouthProtectionPreference: () => mockLoadYouth(),
  saveYouthProtectionPreference: (db: unknown, value: boolean) => mockSaveYouth(db, value),
}));
beforeEach(() => {
  jest.spyOn(router, "back").mockImplementation(() => {});
  mockLoadYouth.mockReset().mockResolvedValue(false);
  mockSaveYouth.mockReset().mockResolvedValue();
});

it("shows the supported checks without the old planning setting", async () => {
  const screen = await render(<CheckSettingsScreen />);
  await screen.findByLabelText("Prüfung für Jugendliche");
  expect(screen.queryByText("Hinweise & Empfehlungen")).toBeNull();
  expect(screen.queryByTestId("planning-settings-card")).toBeNull();
  expect(screen.queryByRole("switch", { name: /Tarif/ })).toBeNull();
  expect(
    screen.getByText("Unterstützte Regeln zu Gesetz und Tarif werden gemeinsam geprüft."),
  ).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Zurück" }));
  expect(router.back).toHaveBeenCalledTimes(1);
  expect(mockSaveYouth).not.toHaveBeenCalled();
});

it("keeps legacy planning findings out of monthly and annual results", async () => {
  const issues: MonthlyComplianceResult["issues"] = [
    {
      id: "legal",
      kind: "LEGAL",
      severity: "critical",
      rule: "REST",
      title: "Gesetzlicher Testhinweis",
      description: "",
      date: "2026-09-01",
      relatedShiftIds: [],
    },
    {
      id: "info",
      kind: "LEGAL",
      severity: "info",
      rule: "EVIDENCE",
      title: "Fehlende Angaben",
      description: "",
      date: "2026-09-01",
      relatedShiftIds: [],
    },
    {
      id: "planning",
      kind: "PLANNING",
      severity: "warning",
      rule: "NIGHTS",
      title: "Freiwilliger Testhinweis",
      description: "",
      date: "2026-09-01",
      relatedShiftIds: [],
    },
  ];
  const compliance: MonthlyComplianceResult = {
    month: "2026-09",
    issues,
    criticalCount: 1,
    warningCount: 1,
    infoCount: 1,
    affectedDates: ["2026-09-01"],
  };
  const core = buildAnnualCoreReport(2026, [], { timeZone: "Europe/Berlin" });
  const report = {
    ...core,
    complianceCoverageComplete: true,
    months: core.months.map((month, index) => ({
      ...month,
      checkCounts: classifyChecks(index === 8 ? issues : []),
    })),
  };
  const screen = await render(
    <>
      <CheckSettingsScreen />
      <AssessmentSummaryCard compliance={compliance} expanded onToggle={() => {}} shifts={[]} />
      <AnnualReportScreen
        report={report}
        testMonths={[]}
        onBackToMonth={() => {}}
        onMoveYear={() => {}}
      />
    </>,
  );
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Dienstplan-Check, 2 Meldungen" })).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Dienstplan-Check, 2 Meldungen, Kritische Meldung enthalten",
      }),
    ).toBeTruthy();
  });
  expect(screen.queryByText("Freiwilliger Testhinweis")).toBeNull();
  expect(screen.getByText("Gesetzlicher Testhinweis")).toBeTruthy();
  expect(screen.getByText("Fehlende Angaben")).toBeTruthy();
});

it("saves the choice and prevents overlapping writes", async () => {
  let resolve!: () => void;
  mockSaveYouth.mockImplementation(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const screen = await render(<CheckSettingsScreen />);
  await waitFor(() => expect(screen.getByLabelText("Prüfung für Jugendliche")).toBeTruthy());
  await fireEvent(screen.getByLabelText("Prüfung für Jugendliche"), "valueChange", true);
  expect(screen.getByLabelText("Prüfung für Jugendliche").props.accessibilityState.disabled).toBe(
    true,
  );
  const back = screen.getByRole("button", { name: "Zurück" });
  expect(back.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(back);
  expect(router.back).not.toHaveBeenCalled();
  expect(mockSaveYouth).toHaveBeenCalledWith(mockDb, true);
  await act(async () => resolve());
  await waitFor(() =>
    expect(screen.getByLabelText("Prüfung für Jugendliche").props.accessibilityState.checked).toBe(
      true,
    ),
  );
  expect(screen.getByRole("button", { name: "Zurück" }).props.accessibilityState.disabled).toBe(
    false,
  );
});

it("offers just one additional switch and keeps the previous youth choice after a failed save", async () => {
  mockSaveYouth.mockRejectedValueOnce(new Error("write failed"));
  const screen = await render(<CheckSettingsScreen />);
  await waitFor(() =>
    expect(screen.getByLabelText("Prüfung für Jugendliche").props.accessibilityState.checked).toBe(
      false,
    ),
  );
  expect(screen.queryAllByRole("textbox")).toHaveLength(0);
  await fireEvent(screen.getByLabelText("Prüfung für Jugendliche"), "valueChange", true);
  await waitFor(() => expect(screen.getByText(/Nicht gespeichert/)).toBeTruthy());
  expect(screen.getByLabelText("Prüfung für Jugendliche").props.accessibilityState.checked).toBe(
    false,
  );
  await fireEvent(screen.getByLabelText("Prüfung für Jugendliche"), "valueChange", true);
  await waitFor(() =>
    expect(screen.getByLabelText("Prüfung für Jugendliche").props.accessibilityState.checked).toBe(
      true,
    ),
  );
  expect(mockSaveYouth).toHaveBeenCalledWith(mockDb, true);
});

it("restores an enabled youth choice on opening and blocks on an unreadable preference", async () => {
  mockLoadYouth.mockRejectedValueOnce(new Error("read failed")).mockResolvedValue(true);
  const screen = await render(<CheckSettingsScreen />);
  await waitFor(() =>
    expect(screen.getByText("Prüfungseinstellungen konnten nicht geladen werden.")).toBeTruthy(),
  );
  expect(screen.queryByLabelText("Prüfung für Jugendliche")).toBeNull();
  await fireEvent.press(screen.getByText("Erneut versuchen"));
  await waitFor(() =>
    expect(screen.getByLabelText("Prüfung für Jugendliche").props.accessibilityState.checked).toBe(
      true,
    ),
  );
  expect(mockSaveYouth).not.toHaveBeenCalled();
});

it("keeps the youth scope visible while extra explanation is optional", async () => {
  const screen = await render(<CheckSettingsScreen />);
  await waitFor(() => expect(screen.getByLabelText("Prüfung für Jugendliche")).toBeTruthy());
  expect(screen.getByText("Gesetz & Tarif")).toBeVisible();
  expect(
    screen.getByText("Unterstützte Regeln zu Gesetz und Tarif werden gemeinsam geprüft."),
  ).toBeVisible();
  expect(screen.getByText("Für 15–17-Jährige ohne Vollzeitschulpflicht.")).toBeTruthy();
  expect(
    screen.queryByText(/Prüft die erfassten Dienstzeiten nach dem Jugendarbeitsschutzgesetz/),
  ).toBeNull();
  await fireEvent.press(
    screen.getByRole("button", {
      name: "Über die Prüfung für Jugendliche. Für 15–17-Jährige ohne Vollzeitschulpflicht.",
    }),
  );
  expect(
    screen.getByText(/Prüft die erfassten Dienstzeiten nach dem Jugendarbeitsschutzgesetz/),
  ).toBeTruthy();
  expect(screen.getByLabelText("Prüfung für Jugendliche").props.accessibilityState.checked).toBe(
    false,
  );
  expect(mockSaveYouth).not.toHaveBeenCalled();
});
