import { fireEvent, render } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { router } from "expo-router";

import { SettingsInfoDetailsScreen } from "@/features/settings/settings-info-details-screen";
import { APP_VERSION } from "@/infrastructure/app-version";

let mockParams: { section: string; tariff?: string } = { section: "STORAGE" };

let mockBack: (() => React.ReactElement) | undefined;
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: {
    Screen: ({ options }: { options: { headerLeft?: () => React.ReactElement } }) => {
      mockBack = options.headerLeft;
      return null;
    },
  },
  useLocalSearchParams: () => mockParams,
}));

describe("SettingsInfoDetailsScreen visible information", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = { section: "STORAGE" };
  });
  it("shows the privacy summary and makes details independently accessible", async () => {
    const screen = await render(<SettingsInfoDetailsScreen />);
    expect(screen.getByText(/LUNA funktioniert offline und ohne Konto/)).toBeVisible();
    for (const name of [
      "Auf deinem Gerät",
      "LUNA Cloud",
      "Kalender teilen",
      "Datensicherung",
      "Ortssuche & Karten",
      "Daten löschen",
    ]) {
      expect(screen.getByRole("button", { name, expanded: false })).toBeVisible();
    }
    expect(screen.getByText(/mindestens 90 Tage/)).toBeVisible();
    expect(screen.queryByText(/GPS-Position/)).toBeNull();
    await fireEvent.press(screen.getByText("Auf deinem Gerät"));
    expect(screen.getByText(/Tarifprofil.*ohne Anmeldung/)).toBeVisible();
    await fireEvent.press(screen.getByText("Auf deinem Gerät"));
    expect(screen.queryByText(/Tarifprofil.*ohne Anmeldung/)).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
  });
  it("keeps private cloud, read-only sharing and retention separate", async () => {
    const screen = await render(<SettingsInfoDetailsScreen />);
    await fireEvent.press(screen.getByText("LUNA Cloud"));
    await fireEvent.press(screen.getByText("Kalender teilen"));
    expect(
      screen.getByText(
        /Erst wenn du die private Cloud aktivierst.*Notizen, Ortsangaben, Gehalts- und Steuerdaten.*Kalenderfoto/,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(/keinen Zugriff.*Übertragung und beim Anbieter verschlüsselt/),
    ).toBeVisible();
    expect(
      screen.getByText(
        /aktuelle Sicherung bleibt erhalten.*30 Kalendertage.*höchstens eine ältere Sicherung pro Tag/,
      ),
    ).toBeVisible();
    expect(screen.getByText(/ansehen, aber nicht bearbeiten/)).toBeVisible();
    expect(
      screen.getByText(
        /Annehmen einer Einladung brauchst du ein Konto.*Erstellen der Einladung.*ausgewählten Dienste, Termine und Notizen online.*Profilbild separat/,
      ),
    ).toBeVisible();
    expect(screen.getByText(/Orte sowie Gehalts- und Steuerdaten.*ausgeschlossen/)).toBeVisible();
    expect(
      screen.getByText(
        /jederzeit beenden.*offline höchstens 24 Stunden.*Widerruf erkennt, entfernt/,
      ),
    ).toBeVisible();
  });
  it("shows the TV-L care allowance source through the existing information route", async () => {
    mockParams = { section: "CARE_ALLOWANCE", tariff: "TVL" };
    const screen = await render(<SettingsInfoDetailsScreen />);
    expect(screen.getByText(/Die allgemeine Pflegezulage für Pflegepersonen/)).toBeTruthy();
    expect(screen.getByText(/TV-L Entgeltordnung Anlage A/)).toBeTruthy();
    expect(screen.queryByText(/unterstütztes TVöD-P-Profil/)).toBeNull();
  });
  it("shows the own fixed TV-UK nursing allowance explanation", async () => {
    mockParams = { section: "CARE_ALLOWANCE", tariff: "TVUK" };
    const screen = await render(<SettingsInfoDetailsScreen />);
    expect(screen.getByText(/200 € bei Vollzeit/)).toBeTruthy();
    expect(screen.getByText(/P-UK6 bis P-UK15 einschließlich P-UK9L/)).toBeTruthy();
    expect(screen.getByText(/TV-UK-Entgelt, Anlage D Teil B/)).toBeTruthy();
    expect(screen.queryByText(/TV-L Entgeltordnung Anlage A/)).toBeNull();
  });
  it("shows backup and deletion limits when expanded", async () => {
    const screen = await render(<SettingsInfoDetailsScreen />);
    await fireEvent.press(screen.getByText("Daten löschen"));
    expect(
      screen.getByText(
        /verschwinden sofort.*mindestens 90 Tage verschlüsselt auf deinem Gerät.*Bestätigung des Servers/,
      ),
    ).toBeVisible();
    expect(screen.getByText(/Vorlagen bleiben gespeichert.*Testlabor/)).toBeVisible();
    await fireEvent.press(screen.getByText("Datensicherung"));
    expect(
      screen.getByText(
        /Mehr → Datensicherung.*Datei erstellen.*vor dem Wiederherstellen prüfen.*lokale Daten verloren gehen/,
      ),
    ).toBeVisible();
    expect(screen.getByText(/außerhalb der App/)).toBeVisible();
  });
  it("starts with a worked example and keeps the estimate disclaimer visible", async () => {
    mockParams = { section: "CALCULATION" };
    const screen = await render(<SettingsInfoDetailsScreen />);
    expect(
      screen.getByRole("button", { name: "Arbeitszeit & Zeitkonto", expanded: true }),
    ).toBeVisible();
    for (const value of ["8:30 h", "0:30 h", "8:00 h"])
      expect(screen.getByText(value)).toBeVisible();
    await fireEvent.press(screen.getByText("Arbeitszeit & Zeitkonto"));
    expect(screen.queryByText("8:00 h")).toBeNull();
    for (const title of ["Arbeitszeit", "Gehalt & Zuschläge", "Prüfungen & Genauigkeit"])
      expect(screen.getByRole("header", { name: title })).toBeVisible();
    for (const name of [
      "Pausen",
      "Nachtdienste & Tageswechsel",
      "Urlaub, Krankheit & Abwesenheiten",
      "Gehaltsberechnung",
      "Feiertage & Zuschläge",
      "Tarifliche Überstunden",
      "Steuern & Nettogehalt",
      "Anspruch & Auszahlung",
      "Dienstplan-Check",
      "Mögliche Abweichungen",
    ]) {
      await fireEvent.press(screen.getByRole("button", { name, expanded: false }));
    }
    expect(screen.getByText("18:00–18:30 Uhr")).toBeVisible();
    expect(screen.getByText("00:00–06:00 Uhr")).toBeVisible();
    expect(screen.getByText(/ergänzt LUNA noch 5 Stunden/)).toBeVisible();
    expect(screen.getByText("3.450,00 €")).toBeVisible();
    expect(screen.getByText(/Steuerklasse, Kirchensteuer/)).toBeVisible();
    expect(screen.getByText("Januar")).toBeVisible();
    expect(screen.getByText("März")).toBeVisible();
    expect(screen.getByText(/Im Prüfstatus siehst du/)).toBeVisible();
    expect(screen.getByText(/rückwirkende Korrekturen/)).toBeVisible();
    expect(screen.getByText(/gesamte Pausendauer.*Zeitpunkt/)).toBeVisible();
    expect(screen.getByText(/Überschneidungen.*minutengenau/)).toBeVisible();
    expect(screen.getByText(/Tariflich bestätigt.*Tarifprofil/)).toBeVisible();
    expect(screen.getByText(/Zeiten aus allen Beschäftigungen/)).toBeVisible();
    await fireEvent.press(screen.getByRole("button", { name: "Pausen", expanded: true }));
    expect(screen.queryByText("18:00–18:30 Uhr")).toBeNull();
    expect(screen.getByText("März")).toBeVisible();
    expect(
      screen.getByText(/weder deine Gehaltsabrechnung noch eine Rechtsberatung/),
    ).toBeVisible();
  });
  it("shows brand, features and the configured version without a disclosure", async () => {
    mockParams = { section: "ABOUT" };
    const screen = await render(<SettingsInfoDetailsScreen />);
    expect(screen.getByLabelText("LUNA Shift")).toBeVisible();
    for (const text of [
      "Version " + APP_VERSION,
      "Dienstplanung",
      "Arbeitszeit & Gehalt",
      "Dienstplan-Check",
      "Deine Daten",
    ])
      expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it.each([
    { section: "TVOED_ALLOWANCE", heading: "Geltungsbereich" },
    { section: "CARE_ALLOWANCE", heading: "Tarifprofil" },
  ])("keeps $section details directly readable", async ({ section, heading }) => {
    mockParams = { section };
    const screen = await render(<SettingsInfoDetailsScreen />);
    expect(screen.getByText(heading)).toBeVisible();
    expect(screen.queryByRole("button", { name: heading })).toBeNull();
    expect(screen.getByText(/unterstützte[s]? TVöD-P/)).toBeVisible();
  });
  it.each([{ section: "UNKNOWN" }, { section: "STORAGE", tariff: "UNKNOWN" }])(
    "closes invalid information links through the existing back action: %s",
    async (params) => {
      mockParams = params;
      const screen = await render(<SettingsInfoDetailsScreen />);
      expect(
        screen.getByText("Der Link zur Information enthält einen unbekannten Bereich."),
      ).toBeVisible();
      await fireEvent.press(screen.getByRole("button", { name: "Schließen" }));
      expect(router.back).toHaveBeenCalledTimes(1);
    },
  );
  it("closes the tariff details with their original footer", async () => {
    mockParams = { section: "TVOED_ALLOWANCE" };
    const screen = await render(<SettingsInfoDetailsScreen />);
    await fireEvent.press(screen.getByRole("button", { name: /^Zurück/ }));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
  it.each(["ABOUT", "CALCULATION", "STORAGE"])(
    "keeps %s as a direct native sheet scroll child during resizing",
    async (section) => {
      mockParams = { section };
      const screen = await render(<SettingsInfoDetailsScreen />);
      const rendered = screen.toJSON();
      const root = Array.isArray(rendered) ? rendered[0] : rendered;
      expect(root?.props.testID).toBe("info-details-scroll");
      expect(screen.queryByTestId("info-details-footer")).toBeNull();
      expect(screen.getByTestId("info-details-scroll")).toHaveStyle({ flex: 1 });
      const header = await render(mockBack!());
      await fireEvent.press(header.getByRole("button", { name: "Zurück" }));
      expect(router.back).toHaveBeenCalledTimes(1);
    },
  );
  it("shows the requested information immediately after changing routes", async () => {
    const screen = await render(<SettingsInfoDetailsScreen />);
    mockParams = { section: "CALCULATION" };
    await screen.rerender(<SettingsInfoDetailsScreen />);
    expect(screen.getByText("8:00 h")).toBeVisible();
    expect(screen.queryByText(/Kalender teilen/)).toBeNull();
    mockParams = { section: "STORAGE" };
    await screen.rerender(<SettingsInfoDetailsScreen />);
    expect(screen.getByText(/Kalender teilen/)).toBeVisible();
  });
});

it("shows TV-H dates and eligible nursing groups via the existing info route", async () => {
  mockParams = { section: "CARE_ALLOWANCE", tariff: "TVH" };
  const screen = await render(<SettingsInfoDetailsScreen />);
  expect(screen.getByText(/142,22/)).toBeTruthy();
  expect(screen.getByText(/KR13 bis KR16/)).toBeTruthy();
  expect(screen.queryByText(/200 € bei Vollzeit/)).toBeNull();
});
