import {
  DEFAULT_SALARY_PAYMENT_PREFERENCES,
  setSalaryPaymentLag,
  type SalaryPaymentPreferences,
} from "@/domain/salary-payment";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Alert, Platform } from "react-native";
import type { ReactNode } from "react";
import { ReportExportButton } from "./report-export-button";
import type { ReportInput } from "./report-data";
import type { ReportDocument, ReportOptions } from "./report-document";
import { ReportExportError } from "./report-export-error";

const mockShare =
  jest.fn<(report: ReportDocument, format: string, options: ReportOptions) => Promise<void>>();
const mockBuild = jest.fn<(input: ReportInput) => void>();
const mockNative = jest.fn<() => Promise<ReportDocument> | null>(() => null);
jest.mock("./report-native-export", () => ({
  prepareNativeReport: () => mockNative(),
}));
const mockLoadNetTimeline = jest.fn<() => Promise<readonly unknown[]>>().mockResolvedValue([]);
const mockLoadPaymentPreferences = jest
  .fn<() => Promise<SalaryPaymentPreferences>>()
  .mockResolvedValue(DEFAULT_SALARY_PAYMENT_PREFERENCES);
const mockSavedProfile = { timeZone: "Europe/Berlin" };
let mockCalculationProfile: { timeZone: string; manualMonthlyGrossCents: number } | null = null;
let mockReady = true;
let mockYouth: boolean | null = false;
let mockSchedule: (() => void) | null = null;
jest.mock("@/features/workplace/store", () => ({
  readWorkplaceData: async () => ({ handled: false, history: [], exceptions: [] }),
}));
jest.mock("@/infrastructure/database/training-repository", () => ({
  loadTrainingSnapshot: async () => ({ profiles: [], shifts: [] }),
}));
jest.mock("expo-sqlite", () => ({ useSQLiteContext: () => ({}) }));
jest.mock("@/infrastructure/database/net-pay-profile-repository", () => ({
  loadNetPayProfileTimeline: () => mockLoadNetTimeline(),
}));
jest.mock("@/infrastructure/database/salary-payment-repository", () => ({
  loadSalaryPaymentPreferences: () => mockLoadPaymentPreferences(),
}));
jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftStatus: () => ({ ready: mockReady, error: null }),
  usePflegeShiftEntries: () => ({ entries: [] }),
  usePflegeShiftProfile: () => ({
    profile: mockSavedProfile,
    calculationProfile: mockCalculationProfile,
  }),
  usePflegeShiftTariff: () => ({ tariffDecisions: [], workPatternSettings: {} }),
  usePflegeShiftTestData: () => ({ testMonths: [] }),
}));
jest.mock("@/application/rule-catalog-runtime-provider", () => ({
  useRuleCatalogRuntime: () => ({ resolver: {} }),
}));
jest.mock("@/features/settings/check-preferences", () => ({
  useCheckPreferences: () => ({ youthEnabled: mockYouth }),
}));
jest.mock("./share-report", () => ({
  shareReport: (report: ReportDocument, format: string, options: ReportOptions) =>
    mockShare(report, format, options),
}));
jest.mock("./report-data", () => ({
  buildReportSteps: function* (input: ReportInput) {
    mockBuild(input);
    yield;
    return { period: input.period, createdAt: input.createdAt, rows: [], entries: [] };
  },
}));
jest.mock("@/ui/selection-sheet", () => ({
  SelectionSheet: ({
    visible,
    children,
    onClose,
  }: {
    visible: boolean;
    children: (dismiss: () => void) => ReactNode;
    onClose: () => void;
  }) => (visible ? children(onClose) : null),
}));
jest.mock("@/ui/schedule-idle-work", () => ({
  scheduleIdleWork: (work: () => void) => {
    mockSchedule = work;
    return () => {
      mockSchedule = null;
    };
  },
}));

describe("Exportbedienung", () => {
  beforeEach(() => {
    mockNative.mockReturnValue(null);
    mockReady = true;
    mockCalculationProfile = null;
    mockYouth = false;
    mockSchedule = null;
    mockShare.mockResolvedValue(undefined);
    mockLoadNetTimeline.mockResolvedValue([]);
    mockLoadPaymentPreferences.mockResolvedValue(DEFAULT_SALARY_PAYMENT_PREFERENCES);
    jest.replaceProperty(Platform, "OS", "ios");
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });
  it("teilt den nativen Bericht ohne zweite Berechnung oder Profilladung", async () => {
    const report = { period: "2027", createdAt: "2026-12-19", rows: [] };
    mockNative.mockReturnValue(Promise.resolve(report));
    const screen = await render(<ReportExportButton period="2027" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    await waitFor(() => expect(mockShare).toHaveBeenCalledWith(report, "PDF", expect.anything()));
    expect(mockBuild).not.toHaveBeenCalled();
    expect(mockLoadNetTimeline).not.toHaveBeenCalled();
    expect(mockLoadPaymentPreferences).not.toHaveBeenCalled();
  });
  it("bricht bei einem nativen Fehler ohne Ersatzberechnung ab", async () => {
    mockNative.mockImplementationOnce(async () => {
      throw new Error("private diagnostic");
    });
    const screen = await render(<ReportExportButton period="2027-01" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith("Export nicht möglich", expect.any(String)),
    );
    expect(mockBuild).not.toHaveBeenCalled();
    expect(mockShare).not.toHaveBeenCalled();
    expect(JSON.stringify(jest.mocked(Alert.alert).mock.calls)).not.toContain("private diagnostic");
  });
  it.each(["2026-08", "2026"])(
    "öffnet PDF mit Standard und Gehalt und übernimmt die Auswahl für %s",
    async (period) => {
      const screen = await render(<ReportExportButton period={period} />);
      await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
      const layout = screen.getByTestId("report-export-options:Berichtsumfang");
      expect(layout).toHaveProp("selection", "standard");
      expect(screen.getByRole("switch", { name: "Gehaltsprognose einfügen" })).toBeChecked();
      await fireEvent(layout, "selectionChange", { nativeEvent: { selection: "compact" } });
      expect(screen.getByText(/auf 1 Seite/)).toBeTruthy();
      await fireEvent.press(screen.getByRole("switch", { name: "Gehaltsprognose einfügen" }));
      await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
      expect(mockLoadNetTimeline).not.toHaveBeenCalled();
      expect(mockLoadPaymentPreferences).not.toHaveBeenCalled();
      await act(async () => {
        mockSchedule?.();
      });
      expect(mockShare).toHaveBeenCalledWith(expect.objectContaining({ period }), "PDF", {
        layout: "compact",
        includeSalary: false,
      });
    },
  );
  it("öffnet den bestehenden Exportablauf über die Kopfleistenaktion", async () => {
    const screen = await render(<ReportExportButton period="2026-08" variant="icon" />);
    expect(screen.queryByText(/Monatsbericht als PDF/)).toBeNull();
    const action = screen.getByRole("button", { name: "Bericht exportieren" });
    expect(action.props.accessibilityState.disabled).toBe(false);
    await fireEvent.press(action);
    const format = screen.getByTestId("report-export-options:Dateiformat");
    expect(format).toHaveProp("selection", "PDF");
    await fireEvent(format, "selectionChange", { nativeEvent: { selection: "CSV" } });
    const content = screen.getByTestId("report-export-options:CSV-Inhalt");
    expect(content).toHaveProp("selection", "entries");
    await fireEvent(content, "selectionChange", { nativeEvent: { selection: "checks" } });
    expect(screen.getByText(/Alle sichtbaren Befunde/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "CSV erstellen und teilen" }));
    await act(async () => {
      mockSchedule?.();
    });
    expect(mockShare).toHaveBeenCalledWith(
      expect.objectContaining({ period: "2026-08" }),
      "CSV",
      expect.objectContaining({ csvContent: "checks" }),
    );
  });
  it.each(["2026-08", "2026"])(
    "exportiert CSV für %s ohne Gehaltsangaben und blockiert doppelte Exporte",
    async (period) => {
      const screen = await render(<ReportExportButton period={period} />);
      await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
      await fireEvent(screen.getByTestId("report-export-options:Dateiformat"), "selectionChange", {
        nativeEvent: { selection: "CSV" },
      });
      expect(screen.queryByTestId("report-export-options:Berichtsumfang")).toBeNull();
      expect(screen.queryByRole("switch", { name: "Gehaltsprognose einfügen" })).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "CSV erstellen und teilen" }));
      expect(screen.getByRole("button", { name: "Bericht wird erstellt …" })).toBeDisabled();
      await fireEvent.press(screen.getByRole("button", { name: "Bericht wird erstellt …" }));
      await act(async () => {
        mockSchedule?.();
      });
      expect(mockShare).toHaveBeenCalledTimes(1);
      expect(mockShare).toHaveBeenCalledWith(expect.objectContaining({ period }), "CSV", {
        layout: "standard",
        includeSalary: true,
      });
      expect(mockLoadNetTimeline).not.toHaveBeenCalled();
      expect(mockLoadPaymentPreferences).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Bericht exportieren" })).toBeEnabled(),
      );
    },
  );
  it("exportiert den gewählten Monat mit derselben gespeicherten Auszahlungszuordnung wie die Gehaltsansicht", async () => {
    const preferences = setSalaryPaymentLag(DEFAULT_SALARY_PAYMENT_PREFERENCES, "2026-01", 2);
    mockLoadPaymentPreferences.mockResolvedValue(preferences);
    mockCalculationProfile = { timeZone: "Europe/Berlin", manualMonthlyGrossCents: 900000 };
    const screen = await render(<ReportExportButton period="2026-11" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    await act(async () => {
      mockSchedule?.();
    });
    expect(mockLoadPaymentPreferences).toHaveBeenCalledTimes(1);
    expect(mockBuild).toHaveBeenCalledWith(
      expect.objectContaining({
        period: "2026-11",
        salaryPaymentPreferences: preferences,
        profile: mockCalculationProfile,
        netPayProfile: mockSavedProfile,
      }),
    );
    expect(mockShare).toHaveBeenCalledWith(expect.objectContaining({ period: "2026-11" }), "PDF", {
      layout: "standard",
      includeSalary: true,
    });
  });
  it("verhindert ein Monats-PDF mit Gehalt wenn Auszahlungsangaben nicht geladen werden können", async () => {
    mockLoadPaymentPreferences.mockRejectedValue(new Error("private payment database path"));
    const screen = await render(<ReportExportButton period="2026-11" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    expect(mockBuild).not.toHaveBeenCalled();
    expect(mockShare).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenLastCalledWith("Export nicht möglich", expect.any(String));
    expect(JSON.stringify(jest.mocked(Alert.alert).mock.calls)).not.toContain(
      "private payment database path",
    );
  });
  it("exportiert das gewählte Jahr mit den gespeicherten Netto-Grundlagen", async () => {
    const preferences = setSalaryPaymentLag(DEFAULT_SALARY_PAYMENT_PREFERENCES, "2026-01", 2);
    mockLoadPaymentPreferences.mockResolvedValue(preferences);
    mockCalculationProfile = { timeZone: "Europe/Berlin", manualMonthlyGrossCents: 900000 };
    const screen = await render(<ReportExportButton period="2026" />);
    expect(screen.getByText(/Jahresbericht als PDF/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    expect(screen.getByText(/12 Monatszeilen/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    await act(async () => {
      mockSchedule?.();
    });
    expect(mockLoadNetTimeline).toHaveBeenCalledTimes(1);
    expect(mockLoadPaymentPreferences).toHaveBeenCalledTimes(1);
    expect(mockBuild).toHaveBeenCalledWith(
      expect.objectContaining({
        salaryPaymentPreferences: preferences,
        profile: mockCalculationProfile,
        netPayProfile: mockSavedProfile,
      }),
    );
    expect(mockShare).toHaveBeenCalledWith(expect.objectContaining({ period: "2026" }), "PDF", {
      layout: "standard",
      includeSalary: true,
    });
  });
  it("verhindert ein Jahres-PDF mit Gehalt wenn Auszahlungsangaben nicht geladen werden können", async () => {
    mockLoadPaymentPreferences.mockRejectedValue(new Error("private payment database path"));
    const screen = await render(<ReportExportButton period="2026" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    expect(mockBuild).not.toHaveBeenCalled();
    expect(mockShare).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenLastCalledWith("Export nicht möglich", expect.any(String));
    expect(JSON.stringify(jest.mocked(Alert.alert).mock.calls)).not.toContain(
      "private payment database path",
    );
  });
  it("wartet auf Daten und Prüfungseinstellungen", async () => {
    mockReady = false;
    const screen = await render(<ReportExportButton period="2026-08" />);
    expect(screen.getByRole("button")).toBeDisabled();
    mockReady = true;
    mockYouth = null;
    await screen.rerender(<ReportExportButton period="2026-08" />);
    expect(screen.getByRole("button")).toBeDisabled();
  });
  it("teilt nach dem Verlassen der Ansicht keinen Bericht", async () => {
    const screen = await render(<ReportExportButton period="2026-08" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    await screen.unmount();
    expect(mockSchedule).toBeNull();
    expect(mockShare).not.toHaveBeenCalled();
  });
  it("zeigt verständliche Fehler und erlaubt einen erneuten Versuch", async () => {
    mockShare.mockRejectedValue(new Error("private path"));
    const screen = await render(<ReportExportButton period="2026-08" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    await act(async () => {
      mockSchedule?.();
    });
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenLastCalledWith("Export nicht möglich", expect.any(String)),
    );
    expect(screen.getByRole("button")).toBeEnabled();
    expect(JSON.stringify(jest.mocked(Alert.alert).mock.calls)).not.toContain("private path");
  });
  it("zeigt die sichere PDF-Fehlerphase statt ausschließlich der allgemeinen Meldung", async () => {
    mockShare.mockRejectedValue(new ReportExportError("iOS hat keine gültige PDF-Datei erstellt."));
    const screen = await render(<ReportExportButton period="2026-08" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    await act(async () => {
      mockSchedule?.();
    });
    expect(Alert.alert).toHaveBeenLastCalledWith(
      "Export nicht möglich",
      "iOS hat keine gültige PDF-Datei erstellt.",
    );
  });
  it("verhindert ein PDF mit Gehalt wenn die gespeicherten Netto-Angaben nicht lesbar sind", async () => {
    mockLoadNetTimeline.mockRejectedValue(new Error("private database path"));
    const screen = await render(<ReportExportButton period="2026-08" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bericht exportieren" }));
    await fireEvent.press(screen.getByRole("button", { name: "PDF erstellen und teilen" }));
    expect(mockShare).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenLastCalledWith("Export nicht möglich", expect.any(String));
    expect(JSON.stringify(jest.mocked(Alert.alert).mock.calls)).not.toContain(
      "private database path",
    );
  });
});
