import { fireEvent, render, within } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { router } from "expo-router";
import { Platform } from "react-native";
import type { UserProfile } from "@/domain/types";

import { SettingsScreen } from "@/features/settings/settings-screen";
import * as appIcon from "./app-icon";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { AppearanceContext, type AppearanceValue } from "@/theme/appearance-context";
import { resolvePalette } from "@/theme/theme-catalog";
import {
  isDeveloperModeEnabled,
  setDeveloperMode,
} from "@/infrastructure/database/dev-tools-repository";

const mockBaseProfile = {
  federalState: "NW",
  holidayRegion: "NONE",
  weeklyMinutes: 2_400,
  timeZone: "Europe/Berlin",
  manualMonthlyGrossCents: null as number | null,
  tariff: null as UserProfile["tariff"],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
let mockProfile = { ...mockBaseProfile };
let mockDevToolsAvailable = false;
let mockFontScale = 1;

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 430, height: 932, scale: 3, fontScale: mockFontScale }),
}));

jest.mock("expo-sqlite", () => ({
  useSQLiteContext: () => ({}),
}));

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useFocusEffect: (effect: () => void) => effect(),
}));

jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftStatus: () => ({ error: null, ready: true, reload: jest.fn() }),
  usePflegeShiftProfile: () => ({
    profile: mockProfile,
  }),
  usePflegeShiftTariff: () => ({
    workPatternSettings: {
      workplaceCoverage: "UNKNOWN",
      assignment: "UNKNOWN",
      updatedAt: null,
    },
  }),
}));

jest.mock("@/features/calendar/calendar-preferences", () => ({
  useCalendarPreferences: () => ({
    viewMode: "MONTH",
    showShifts: true,
    showAppointments: true,
    showHolidays: true,
    labelMode: "FULL",
    showShiftTimes: false,
    showShiftDuration: false,
    error: null,
    saving: false,
    retry: jest.fn(),
  }),
}));

jest.mock("@/infrastructure/database/dev-tools-repository", () => ({
  isDeveloperModeEnabled: jest.fn(),
  setDeveloperMode: jest.fn(),
}));

jest.mock("@/infrastructure/dev-tools-policy", () => ({
  get DEV_TOOLS_AVAILABLE() {
    return mockDevToolsAvailable;
  },
}));

describe("SettingsScreen production gates", () => {
  it.each(["light", "dark"] as const)(
    "uses primary text for More card titles while preserving secondary lines in %s mode",
    async (mode) => {
      const palette = resolvePalette("standard", mode === "dark");
      const appearance: AppearanceValue = {
        themeId: "standard",
        mode,
        ready: true,
        saving: false,
        error: null,
        setMode: jest.fn(),
        setTheme: jest.fn(),
        reset: jest.fn(),
        retry: jest.fn(),
      };
      const screen = await render(
        <AppearanceContext value={appearance}>
          <SettingsScreen />
        </AppearanceContext>,
      );
      for (const title of [
        "Arbeitgeber",
        "Arbeit & Gehalt",
        "Kalender gestalten",
        "Datensicherung",
        "Lokale Datenspeicherung",
        "Berechnungshinweise",
        "Über LUNA Shift",
      ]) {
        expect(screen.getByText(title)).toHaveStyle({ ...TYPOGRAPHY.body, color: palette.text });
      }
      expect(screen.getByText("Deine Daten auf diesem Gerät")).toHaveStyle({
        ...TYPOGRAPHY.caption,
        color: palette.textMuted,
      });
    },
  );
  it("opens the shared account from the LUNA Cloud section", async () => {
    const screen = await render(<SettingsScreen />);
    expect(screen.getAllByText("LUNA Cloud")).toHaveLength(2);
    await fireEvent.press(screen.getByRole("button", { name: "Konto" }));
    expect(router.push).toHaveBeenCalledWith("/account");
    expect(screen.queryByText("Cloud-Konto")).toBeNull();
  });
  it("keeps the Sollzeit explanation in analysis instead of a second settings entry", async () => {
    const screen = await render(<SettingsScreen />);
    expect(screen.queryByText("Sollzeitberechnung")).toBeNull();
    expect(screen.queryByText("Arbeitszeitmodell & Gültigkeit")).toBeNull();
  });
  it("places the iOS app icon picker first under Deine App, before the calendar", async () => {
    const os = jest.replaceProperty(Platform, "OS", "ios");
    const supported = jest.spyOn(appIcon, "supportsAlternateIcons").mockResolvedValue(true);
    const current = jest.spyOn(appIcon, "getCurrentIcon").mockResolvedValue("ls");
    try {
      const screen = await render(<SettingsScreen />);
      const titles = screen.getAllByText(/^(Deine App|App-Symbol|Kalender gestalten|Daten & App)$/);
      expect(titles.map((title) => title.props.children)).toEqual([
        "Deine App",
        "App-Symbol",
        "Kalender gestalten",
        "Daten & App",
      ]);
      await fireEvent.press(screen.getByText("App-Symbol"));
      expect(router.push).toHaveBeenLastCalledWith("/app-icon");
    } finally {
      current.mockRestore();
      supported.mockRestore();
      os.restore();
    }
  });
  it("opens employment editors directly from More and retains appearance selection", async () => {
    const screen = await render(<SettingsScreen />);
    expect(screen.queryByRole("button", { name: "Arbeitsprofil bearbeiten" })).toBeNull();
    for (const [label, section] of [
      ["Arbeitgeber", "EMPLOYER"],
      ["Arbeit & Gehalt", "EMPLOYMENT"],
    ]) {
      await fireEvent.press(screen.getByText(label));
      expect(router.push).toHaveBeenLastCalledWith({
        pathname: "/settings-editor",
        params: { section, origin: "settings" },
      });
    }
    await fireEvent.press(screen.getByText("Kalender gestalten"));
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/calendar-design",
      params: { origin: "settings" },
    });
    expect(screen.queryByText("Darstellung")).toBeNull();
    expect(screen.queryByText("Kalenderdarstellung")).toBeNull();
  });
  beforeEach(() => {
    mockProfile = { ...mockBaseProfile };
    mockDevToolsAvailable = false;
    mockFontScale = 1;
  });

  it.each([0.82, 1, 1.12, 1.29, 1.3, 2, 3.1])(
    "keeps all iOS More rows stable at font scale %s",
    async (fontScale) => {
      mockFontScale = fontScale;
      mockDevToolsAvailable = true;
      jest.mocked(isDeveloperModeEnabled).mockResolvedValue(true);
      const os = jest.replaceProperty(Platform, "OS", "ios");
      try {
        const screen = await render(<SettingsScreen />);
        const rows = screen.getAllByRole("button");
        expect(rows.length).toBeGreaterThan(10);
        expect(screen.getAllByText("LUNA Cloud")).toHaveLength(2);
        let descriptionsChecked = 0;
        for (const row of rows) {
          const texts = within(row)
            .getAllByText(/.+/)
            .filter((text) => text.props.maxFontSizeMultiplier === 0);
          if (texts.length === 2) {
            descriptionsChecked += 1;
            expect(texts[1].parent).toHaveStyle({
              gap: SPACING.xxs,
            });
          }
        }
        expect(descriptionsChecked).toBeGreaterThanOrEqual(9);
        expect(screen.getByText("Testlabor")).toBeTruthy();
        expect(screen.getByText("Performancediagnose starten")).toBeTruthy();
      } finally {
        os.restore();
      }
    },
  );

  it("reacts to font size changes while More stays open", async () => {
    const os = jest.replaceProperty(Platform, "OS", "android");
    try {
      const screen = await render(<SettingsScreen />);
      for (const fontScale of [3.1, 1]) {
        mockFontScale = fontScale;
        await screen.rerender(<SettingsScreen />);
        const subtitle = screen.getByText("Deine Daten auf diesem Gerät");
        expect(subtitle.parent).toHaveStyle({ gap: fontScale >= 1.3 ? SPACING.sm : SPACING.xxs });
      }
      await fireEvent.press(screen.getByText("Lokale Datenspeicherung"));
      expect(router.push).toHaveBeenCalledWith({
        pathname: "/info-details",
        params: { section: "STORAGE" },
      });
    } finally {
      os.restore();
    }
  });

  it("ignores stale developer preferences and exposes no activation path", async () => {
    const screen = await render(<SettingsScreen />);

    expect(screen.queryByText("Intern")).toBeNull();
    expect(screen.queryByText("Testlabor")).toBeNull();
    expect(screen.queryByText("Onboarding testen")).toBeNull();
    expect(isDeveloperModeEnabled).not.toHaveBeenCalled();
    expect(setDeveloperMode).not.toHaveBeenCalled();
    expect(screen.getByText("Über LUNA Shift")).toBeTruthy();
    expect(screen.getByText("Datensicherung")).toBeTruthy();
    expect(screen.getByText("Arbeitgeber")).toBeTruthy();
    expect(screen.queryByText("Schichtmodell")).toBeNull();
  });

  it("shows a manual monthly gross without TVöD-only settings", async () => {
    mockProfile = { ...mockBaseProfile, manualMonthlyGrossCents: 345_050 };

    const screen = await render(<SettingsScreen />);

    expect(screen.getByText(/Manuell.*3\.450,50/)).toBeTruthy();
    expect(screen.queryByText("Schichtmodell")).toBeNull();
  });

  it("keeps work and shift-model inputs in one shared employment entry", async () => {
    mockProfile = {
      ...mockBaseProfile,
      tariff: {
        payGroup: "P8",
        payLevel: 4,
        sector: "BT_K",
        tariffRegion: "OTHER",
        fullTimeWeeklyMinutes: 2310,
      },
    };
    const screen = await render(<SettingsScreen />);
    expect(screen.queryByText("Schichtmodell")).toBeNull();
    await fireEvent.press(screen.getByText("Arbeit & Gehalt"));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: "/settings-editor",
      params: { section: "EMPLOYMENT", origin: "settings" },
    });
  });

  it("opens a non-persisting onboarding preview in internal builds", async () => {
    mockDevToolsAvailable = true;
    jest.mocked(isDeveloperModeEnabled).mockResolvedValue(false);
    const screen = await render(<SettingsScreen />);
    await fireEvent.press(screen.getByText("Onboarding testen"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/onboarding", params: { preview: "1" } });
    expect(screen.queryByText("Testlabor")).toBeNull();
  });
});
