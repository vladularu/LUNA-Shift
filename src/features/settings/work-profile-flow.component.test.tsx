import { Temporal } from "@js-temporal/polyfill";
import { captureEmploymentProfile } from "@/domain/employment-history";
import { remunerationDataFromLegacy } from "@/domain/remuneration-profile";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Alert, Dimensions, type TextStyle } from "react-native";
import { isValidElement } from "react";
import { router } from "expo-router";
import type { SaveProfileInput, UserProfile } from "@/domain/types";
import type { NavigationAction } from "expo-router/react-navigation";
import { DARK_PALETTE, LIGHT_PALETTE } from "@/theme/palette-values";
import {
  SettingsEditorTestFlow,
  selectSettingsChoice as select,
} from "./settings-choice-test-helpers";
let mockSection = "WORK";
let mockOrigin: string | undefined;
let mockReviewMonth: string | undefined;
let mockFocus: string | undefined;
let mockProfile: UserProfile;
let mockPalette = LIGHT_PALETTE;
const mockUpdate = jest.fn<(input: SaveProfileInput) => Promise<UserProfile>>();
const mockDispatch = jest.fn();
const mockNavigation = { dispatch: mockDispatch };
type MockHeaderOptions = {
  title?: string;
  headerTitle?: string | ((props: { children: string }) => React.ReactNode);
  headerBackVisible?: boolean;
  presentation?: string;
  headerLeft?: () => React.ReactNode;
  headerRight?: () => React.ReactNode;
};
let mockHeaderOptions: MockHeaderOptions;
let mockToolbarPlacement: string | undefined;
let mockToolbarHidesSharedBackground: boolean | undefined;
let mockGuard: {
  active: boolean;
  callback: (event: { data: { action: NavigationAction } }) => void;
};
jest.mock("expo-router/react-navigation", () => ({
  HeaderTitle: jest.fn(),
  usePreventRemove: (active: boolean, callback: typeof mockGuard.callback) => {
    mockGuard = { active, callback };
  },
}));
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({
    section: mockSection,
    origin: mockOrigin,
    reviewMonth: mockReviewMonth,
    focus: mockFocus,
  }),
  useNavigation: () => mockNavigation,
  Stack: {
    Toolbar: Object.assign(
      ({ children, placement }: React.PropsWithChildren<{ placement?: string }>) => {
        mockToolbarPlacement = placement;
        return children;
      },
      {
        View: ({
          children,
          hidesSharedBackground,
        }: React.PropsWithChildren<{ hidesSharedBackground?: boolean }>) => {
          mockToolbarHidesSharedBackground = hidesSharedBackground;
          return children;
        },
      },
    ),
    Screen: ({ options }: { options: MockHeaderOptions }) => {
      mockHeaderOptions = { ...mockHeaderOptions, ...options };
      return (
        <>
          {options.headerLeft?.()}
          {options.headerRight?.()}
        </>
      );
    },
  },
}));
jest.mock("@/theme/palette", () => ({ usePalette: () => mockPalette }));
jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftProfile: () => ({ profile: mockProfile, updateProfile: mockUpdate }),
  usePflegeShiftStatus: () => ({ ready: true, error: null }),
}));
function saveButton(screen: Awaited<ReturnType<typeof render>>) {
  return screen.getByRole("button", { name: "Speichern" });
}
describe("work profile draft flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHeaderOptions = {};
    mockToolbarPlacement = undefined;
    mockToolbarHidesSharedBackground = undefined;
    mockSection = "WORK";
    mockOrigin = undefined;
    mockReviewMonth = undefined;
    mockFocus = undefined;
    mockPalette = LIGHT_PALETTE;
    mockProfile = {
      displayName: "Alex",
      employerName: "Klinikum",
      federalState: "NW",
      holidayRegion: "NONE",
      weeklyMinutes: 2310,
      timeZone: "Europe/Berlin",
      industry: "HEALTHCARE",
      tariff: {
        payGroup: "P5",
        payLevel: 1,
        sector: "BT_K",
        tariffRegion: "OTHER",
        fullTimeWeeklyMinutes: 2310,
      },
      regularRotatingNightWork: null,
      sundayHolidayWorkEligible: false,
      allEmploymentWorkRecorded: true,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    };
    mockUpdate.mockImplementation(async (input) => {
      mockProfile = { ...mockProfile, ...input };
      return mockProfile;
    });
  });

  async function openSave(screen: Awaited<ReturnType<typeof render>>) {
    await fireEvent.press(saveButton(screen));
  }
  async function whole(screen: Awaited<ReturnType<typeof render>>) {
    await fireEvent.press(screen.getByRole("radio", { name: "Rückwirkend berichtigen" }));
    await fireEvent.press(screen.getByRole("button", { name: "Gesamten Zeitraum berichtigen" }));
  }
  it.each([
    [
      "Sonn- und Feiertagsarbeit",
      "Sonn- & Feiertage",
      "Ist Sonn- und Feiertagsarbeit für deine Tätigkeit erlaubt?",
    ],
    [
      "Regelmäßige Nacht- oder Wechselschicht",
      "Schichtarbeit",
      "Arbeitest du regelmäßig nachts oder in Wechselschicht?",
    ],
    [
      "Alle Arbeitszeiten einschließlich Nebenjob erfasst",
      "Arbeitszeiten",
      "Hast du alle Arbeitszeiten einschließlich Nebenjob erfasst?",
    ],
  ])("shows a short header and the full question for %s", async (label, title, prompt) => {
    mockSection = "EMPLOYMENT";
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.press(screen.getByRole("button", { name: new RegExp(`^${label}:`) }));

    expect(mockHeaderOptions.title).toBe(title);
    const page = within(screen.getByTestId("profile-selection-content"));
    const renderTitle = mockHeaderOptions.headerTitle;
    const header = typeof renderTitle === "function" ? renderTitle({ children: title }) : null;
    if (!isValidElement<{ style: TextStyle }>(header)) {
      throw new Error("Expected a bounded iOS header title");
    }
    expect(header.props.style.maxWidth).toBeLessThan(Dimensions.get("window").width);
    expect(page.getByRole("header", { name: prompt }).props.numberOfLines).toBeUndefined();
    expect(page.getByRole("button", { name: "Zurück zu Arbeit & Gehalt" })).toBeEnabled();
    for (const answer of ["Ja", "Nein", "Weiß ich nicht"]) {
      expect(page.getByRole("button", { name: answer })).toBeEnabled();
    }
  });

  it("shows no period question or writes when the editor is unchanged", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    expect(screen.queryByText("Ab wann gilt die Änderung?")).toBeNull();
    expect(screen.queryByLabelText("Gültig ab")).toBeNull();
    await fireEvent.press(saveButton(screen));
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("marks the missing payroll field and suggests the claim month only in the validity dialog", async () => {
    mockSection = "MODEL";
    mockReviewMonth = "2026-11";
    mockFocus = "ASSIGNMENT";
    const screen = await render(<SettingsEditorTestFlow />);
    expect(screen.getByText("Angaben zur Zulage für November 2026")).toBeVisible();
    const highlighted = within(screen.getByTestId("employment-model-open-ASSIGNMENT"));
    expect(
      highlighted.getByTestId("profile-native-options:Zuordnung zum Schichtmodell"),
    ).toBeTruthy();
    expect(screen.queryByTestId("employment-model-open-COVERAGE")).toBeNull();
    await select(screen, "Zuordnung zum Schichtmodell", "Dauerhaft");
    expect(screen.queryByTestId("employment-model-open-ASSIGNMENT")).toBeNull();
    await openSave(screen);
    expect(mockUpdate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("radio", { name: "Ab einem Datum" }));
    await fireEvent.press(screen.getByRole("button", { name: "Ab 01.11.2026 speichern" }));
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        validity: expect.objectContaining({ effectiveFrom: "2026-11-01" }),
      }),
    );
  });
  it.each([true, false])(
    "keeps the native salary basis switch available with a stored tariff: %s",
    async (hasTariff) => {
      mockSection = "EMPLOYMENT";
      mockOrigin = "settings";
      if (!hasTariff) mockProfile = { ...mockProfile, tariff: null };
      const screen = await render(<SettingsEditorTestFlow />);
      const basis = () => screen.getByTestId("profile-native-options:Gehaltsgrundlage");

      expect(basis().props.selection).toBe("TARIFF");
      expect(
        screen.getByRole("button", { name: hasTariff ? "Tarif: TVöD-P" : "Tarif: Bitte wählen" }),
      ).toBeTruthy();

      await select(screen, "Gehaltsgrundlage", "Eigenes Brutto");
      expect(basis().props.selection).toBe("MANUAL");
      await fireEvent.changeText(screen.getByLabelText("Monatliches Brutto in Euro"), "3500");
      expect(screen.queryByRole("button", { name: /^Tarif:/ })).toBeNull();

      await select(screen, "Gehaltsgrundlage", "Nach Tarif");
      expect(basis().props.selection).toBe("TARIFF");
      if (!hasTariff) {
        const tariffs = await select(screen, "Tarif", "TVöD-P");
        expect(tariffs).toContain("TVöD-P");
        expect(tariffs).not.toContain("Monatsbrutto selbst eintragen");
        await select(screen, "Entgeltgruppe", "P5");
      }
      await select(screen, "Stufe", "Stufe 2");

      await select(screen, "Gehaltsgrundlage", "Eigenes Brutto");
      expect(screen.getByLabelText("Monatliches Brutto in Euro").props.value).toBe("3500");
      await select(screen, "Gehaltsgrundlage", "Nach Tarif");
      expect(screen.getByRole("button", { name: "Tarif: TVöD-P" })).toBeTruthy();
      expect(screen.getByTestId("profile-native-options:Stufe").props.selection).toBe("2");
      expect(mockUpdate).not.toHaveBeenCalled();
    },
  );
  it("uses the native LUNA menus in Arbeitsmodell when opened from the check", async () => {
    mockSection = "MODEL";
    const screen = await render(<SettingsEditorTestFlow />);
    expect(screen.getAllByTestId(/^profile-native-options:/)).toHaveLength(5);
    await select(screen, "Sonn- und Feiertagsarbeit", "Ja");
    expect(router.push).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
    await openSave(screen);
    await whole(screen);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ sundayHolidayWorkEligible: true }),
    );
  });
  it.each(["WORK", "TARIFF", "EMPLOYMENT", "MODEL"])(
    "uses one header save for %s from More and preserves draft state",
    async (section) => {
      mockSection = section;
      mockOrigin = "settings";
      const screen = await render(<SettingsEditorTestFlow />);
      expect(mockHeaderOptions.headerRight).toBeUndefined();
      expect(mockToolbarPlacement).toBe("right");
      expect(mockToolbarHidesSharedBackground).toBe(true);
      expect(screen.getAllByRole("button", { name: "Speichern" })).toHaveLength(1);
      expect(screen.queryByText("Änderungen speichern")).toBeNull();
      expect(saveButton(screen)).toBeDisabled();
      if (section === "TARIFF") {
        await select(screen, "Stufe", "Stufe 2");
      } else if (section === "MODEL") {
        await select(screen, "Sonn- und Feiertagsarbeit", "Ja");
      } else {
        await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
      }
      expect(saveButton(screen)).toBeEnabled();
      await openSave(screen);
      expect(screen.getByText("Ab wann gilt die Änderung?")).toBeTruthy();
      expect(mockUpdate).not.toHaveBeenCalled();
      await whole(screen);
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      expect(saveButton(screen)).toBeDisabled();
    },
  );
  it("shows the employer as an editable value and saves it from the right toolbar", async () => {
    mockSection = "EMPLOYER";
    mockOrigin = "settings";
    const screen = await render(<SettingsEditorTestFlow />);
    const field = screen.getByLabelText("Name des Arbeitgebers");
    const save = screen.getByRole("button", { name: "Speichern und schließen" });
    expect(mockToolbarPlacement).toBe("right");
    expect(mockHeaderOptions.headerRight).toBeUndefined();
    expect(screen.queryByRole("button", { name: "Speichern" })).toBeNull();
    expect(field.props.value).toBe("Klinikum");
    expect(save).toBeDisabled();
    await fireEvent.changeText(field, "Vitos Klinikum");
    await fireEvent.press(save);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: "Alex", employerName: "Vitos Klinikum" }),
    );
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("keeps the weekly input decimal and the unit outside the editable value", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    const field = screen.getByLabelText("Wochenarbeitszeit in Stunden");
    expect(field.props.value).toBe("38,5");
    expect(field.props.keyboardType).toBe("decimal-pad");
    expect(field.props.selectTextOnFocus).toBe(false);
    expect(screen.getByText("Std.")).toBeTruthy();
  });

  it("asks for the period only after saving a changed value", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await openSave(screen);
    expect(screen.getByText("Ab wann gilt die Änderung?")).toBeTruthy();
    const sheet = within(screen.getByTestId("dropdown-modal-content"));
    expect(sheet.queryByLabelText(/, bisher .*, neu /)).toBeNull();
    expect(sheet.getByRole("radio", { name: "Ab einem Datum" })).not.toBeChecked();
    expect(sheet.getByRole("radio", { name: "Rückwirkend berichtigen" })).not.toBeChecked();
    const saveFooter = within(sheet.getByTestId("back-footer-surface"));
    expect(saveFooter.getByRole("button", { name: "Speichern" })).toBeDisabled();
    expect(sheet.getByText("Frühere Berechnungen werden angepasst.")).toBeTruthy();
    expect(screen.queryByLabelText("Gültig ab")).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalled();
    await whole(screen);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        weeklyMinutes: 1800,
        validity: expect.objectContaining({
          effectiveFrom: null,
          fields: ["weeklyMinutes"],
          correctionFields: ["weeklyMinutes"],
        }),
      }),
    );
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.getByText("Gespeichert · bisherige Angaben berichtigt")).toBeTruthy();
  });
  it("sets a concrete effective day at the end and preserves the original guard", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await openSave(screen);
    await fireEvent.press(screen.getByRole("radio", { name: "Ab einem Datum" }));
    const today = Temporal.Now.plainDateISO("Europe/Berlin")
      .toString()
      .split("-")
      .reverse()
      .join(".");
    expect(screen.getByRole("button", { name: `Ab ${today} speichern` })).toBeEnabled();
    await fireEvent(
      screen.getByLabelText("Gültig ab"),
      "valueChange",
      {},
      new Date(2026, 10, 1, 12),
    );
    expect(mockUpdate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Ab 01.11.2026 speichern" }));
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        validity: expect.objectContaining({
          effectiveFrom: "2026-11-01",
          expectedTimeline: "[]",
          expectedProfileUpdatedAt: "2026-01-01T00:00:00Z",
        }),
      }),
    );
  });
  it.each([LIGHT_PALETTE, DARK_PALETTE])(
    "matches the validity surfaces and centers the date in both themes",
    async (palette) => {
      mockPalette = palette;
      const screen = await render(<SettingsEditorTestFlow />);
      await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
      await openSave(screen);
      await fireEvent.press(screen.getByRole("radio", { name: "Ab einem Datum" }));

      const sheet = within(screen.getByTestId("dropdown-modal-content"));
      expect(sheet.getByTestId("employment-validity-options")).toHaveStyle({
        backgroundColor: palette.surface,
      });
      const dateSurface = sheet.getByTestId("employment-validity-date");
      expect(dateSurface).toHaveStyle({ backgroundColor: palette.surface });
      expect(within(dateSurface).getByTestId("profile-date-field-row")).toHaveStyle({
        alignContent: "center",
        alignItems: "center",
      });
      expect(sheet.getByTestId("back-footer-surface")).toHaveStyle({
        backgroundColor: palette.primaryAction,
      });
    },
  );
  it("returns from the period dialog without losing the draft", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await openSave(screen);
    const close = screen.getByRole("button", { name: "Zurück zu deinen Angaben" });
    expect(close).toBe(screen.getByTestId("selection-sheet-header-close"));
    await fireEvent.press(close);
    await waitFor(() => expect(screen.queryByText("Ab wann gilt die Änderung?")).toBeNull());
    expect(screen.getByLabelText("Wochenarbeitszeit in Stunden").props.value).toBe("30");
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("does not create a period after returning a draft value to its original value", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "38,5");
    expect(saveButton(screen)).toBeDisabled();
    await fireEvent.press(saveButton(screen));
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(screen.queryByText("Ab wann gilt die Änderung?")).toBeNull();
  });
  it("shares one draft and one period for hours, tariff level and Sunday answers", async () => {
    mockSection = "EMPLOYMENT";
    mockOrigin = "settings";
    const screen = await render(<SettingsEditorTestFlow />);
    expect(screen.queryByRole("button", { name: "Name & Arbeitgeber" })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await select(screen, "Stufe", "Stufe 2");
    await select(screen, "Sonn- und Feiertagsarbeit", "Ja");
    expect(mockUpdate).not.toHaveBeenCalled();
    await openSave(screen);
    const sheet = within(screen.getByTestId("dropdown-modal-content"));
    expect(sheet.queryByText("Tarif & Gehalt")).toBeNull();
    expect(sheet.queryByLabelText(/, bisher .*, neu /)).toBeNull();
    await whole(screen);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        weeklyMinutes: 1800,
        sundayHolidayWorkEligible: true,
        tariff: expect.objectContaining({ payLevel: 2 }),
        validity: expect.objectContaining({
          effectiveFrom: null,
          fields: expect.arrayContaining(["weeklyMinutes", "tariff", "sundayHolidayWorkEligible"]),
        }),
      }),
    );
  });
  it("preserves untouched tariff data when changing hours in the shared editor", async () => {
    mockSection = "EMPLOYMENT";
    mockProfile = {
      ...mockProfile,
      tariff: { ...mockProfile.tariff!, fullTimeWeeklyMinutes: 2340 },
    };
    const tariff = mockProfile.tariff;
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await openSave(screen);
    await whole(screen);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        tariff,
        validity: expect.objectContaining({ fields: ["weeklyMinutes"] }),
      }),
    );
  });
  it("does not revalidate an untouched historical salary basis for a model-only correction", async () => {
    const clock = jest
      .spyOn(Temporal.Now, "plainDateISO")
      .mockReturnValue(Temporal.PlainDate.from("2027-01-05"));
    try {
      mockSection = "EMPLOYMENT";
      mockProfile = {
        ...mockProfile,
        tariff: null,
        weeklyMinutes: 2400,
        tvlKrTariff: { payGroup: "KR8", payLevel: 4, universityRegion: "EAST" },
      };
      const tariff = mockProfile.tvlKrTariff;
      const screen = await render(<SettingsEditorTestFlow />);
      await select(screen, "Sonn- und Feiertagsarbeit", "Ja");
      await openSave(screen);
      await whole(screen);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          weeklyMinutes: 2400,
          tvlKrTariff: tariff,
          sundayHolidayWorkEligible: true,
          validity: expect.objectContaining({ fields: ["sundayHolidayWorkEligible"] }),
        }),
      );
    } finally {
      clock.mockRestore();
    }
  });
  it("lets a directly opened model change choose its own period at save time", async () => {
    mockSection = "MODEL";
    const screen = await render(<SettingsEditorTestFlow />);
    expect(screen.queryByText("Angaben zur Prüfung")).toBeNull();
    await select(screen, "Sonn- und Feiertagsarbeit", "Ja");
    await openSave(screen);
    expect(mockUpdate).not.toHaveBeenCalled();
    await whole(screen);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        sundayHolidayWorkEligible: true,
        weeklyMinutes: 2310,
        validity: expect.objectContaining({ correctionFields: ["sundayHolidayWorkEligible"] }),
      }),
    );
  });
  it("discards all local changes without writing", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen verwerfen" }));
    expect(screen.getByLabelText("Wochenarbeitszeit in Stunden").props.value).toBe("38,5");
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("requests an actual guarded undo rather than adding a dated reverse change", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await openSave(screen);
    await whole(screen);
    await fireEvent.press(screen.getByRole("button", { name: "Letzte Änderung rückgängig" }));
    expect(mockUpdate).toHaveBeenCalledTimes(2);
    expect(mockUpdate.mock.calls[1][0]).toMatchObject({
      weeklyMinutes: 2310,
      validity: { effectiveFrom: null, restoreTimeline: [], expectedTimeline: "[]" },
    });
    expect(screen.getByText("Letzte Änderung zurückgenommen.")).toBeTruthy();
  });
  it("keeps a failed save and its input available for correction", async () => {
    mockUpdate.mockRejectedValueOnce(new Error("storage"));
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await openSave(screen);
    await whole(screen);
    expect(screen.getByText("Ab wann gilt die Änderung?")).toBeTruthy();
    expect(screen.getByText("Die Angaben konnten nicht gespeichert werden.")).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });
  it("blocks duplicate commits while storage is pending", async () => {
    let resolve!: (p: UserProfile) => void;
    mockUpdate.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await openSave(screen);
    await fireEvent.press(screen.getByRole("radio", { name: "Rückwirkend berichtigen" }));
    await fireEvent.press(screen.getByRole("button", { name: "Gesamten Zeitraum berichtigen" }));
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ ...mockProfile, weeklyMinutes: 1800 }));
  });
  it("validates hours before asking for a period", async () => {
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "");
    await openSave(screen);
    expect(screen.queryByText("Ab wann gilt die Änderung?")).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("uses a visible reference wage when saving a percentage premium", async () => {
    mockSection = "TARIFF";
    mockProfile = { ...mockProfile, tariff: null, manualMonthlyGrossCents: 350000 };
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.press(screen.getByRole("button", { name: "Sonntag einrichten" }));
    await fireEvent.changeText(screen.getByLabelText("Zuschlag in Prozent"), "25");
    await fireEvent.changeText(screen.getByLabelText("Bezugsstundenlohn in Euro"), "20");
    await fireEvent.press(screen.getByRole("button", { name: "Übernehmen" }));
    await waitFor(() => expect(screen.queryByTestId("dropdown-modal-content")).toBeNull());
    await openSave(screen);
    await whole(screen);
    expect(mockUpdate.mock.calls[0][0].ownRemuneration).toMatchObject({
      percentageBasisHourlyCents: 2000,
      timePremiums: {
        rules: [{ type: "sunday", rate: { kind: "percent", basisPoints: 2500 } }],
      },
    });
  });
  it.each(["30,00", "20,"])(
    "keeps Sunday's percentage basis after switching a night premium to euros with draft %s",
    async (editedBasis) => {
      mockSection = "TARIFF";
      mockProfile = {
        ...mockProfile,
        tariff: null,
        manualMonthlyGrossCents: 350000,
        ownRemuneration: {
          base: { kind: "monthly", personalCents: 350000, partialMonth: "unconfirmed" },
          percentageBasisHourlyCents: 2000,
          timePremiums: {
            combination: "highest",
            rules: [
              {
                id: "sunday",
                type: "sunday",
                window: null,
                rate: { kind: "percent", basisPoints: 2500 },
              },
            ],
          },
          fixedAllowances: [],
          specialPayments: [],
          overtime: null,
        },
      };
      const screen = await render(<SettingsEditorTestFlow />);
      await fireEvent.press(screen.getByRole("button", { name: "Nacht einrichten" }));
      const explanation = "Der Bezugslohn gilt für alle deine Prozentzuschläge.";
      expect(screen.getByText(explanation)).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText("Bezugsstundenlohn in Euro"), editedBasis);
      await fireEvent.press(screen.getByRole("radio", { name: "€/Std." }));
      expect(screen.queryByText(explanation)).toBeNull();
      await fireEvent.changeText(screen.getByLabelText("Zuschlag in Euro pro Stunde"), "4");
      await fireEvent.press(screen.getByRole("button", { name: "Übernehmen" }));
      await waitFor(() => expect(screen.queryByTestId("dropdown-modal-content")).toBeNull());
      await openSave(screen);
      await whole(screen);
      expect(mockUpdate.mock.calls[0][0].ownRemuneration).toMatchObject({
        percentageBasisHourlyCents: 2000,
        timePremiums: {
          rules: [
            { type: "sunday", rate: { kind: "percent", basisPoints: 2500 } },
            { type: "night", rate: { kind: "hourly", centsPerHour: 400 } },
          ],
        },
      });
    },
  );
  it("keeps the premium columns at fixed widths while the empty amount is edited", async () => {
    const nativeModule = jest.requireActual<typeof import("react-native")>("react-native");
    const dimensions = jest.spyOn(nativeModule, "useWindowDimensions").mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 1,
    });
    try {
      mockSection = "TARIFF";
      mockProfile = { ...mockProfile, tariff: null, manualMonthlyGrossCents: 350000 };
      const screen = await render(<SettingsEditorTestFlow />);
      await fireEvent.press(screen.getByRole("button", { name: "Sonntag einrichten" }));
      const amount = screen.getByLabelText("Zuschlag in Prozent");
      const basis = screen.getByLabelText("Bezugsstundenlohn in Euro");
      for (const value of ["", "2", "25,00", "125,99", ""]) {
        await fireEvent.changeText(amount, value);
        await fireEvent.changeText(basis, "25,00");
        expect(screen.getByTestId("own-premium-amount-column")).toHaveStyle({
          width: 128,
          flexShrink: 0,
        });
        expect(screen.getByTestId("own-premium-reference-column")).toHaveStyle({
          width: 128,
          flexShrink: 0,
        });
      }
      await fireEvent.press(screen.getByRole("radio", { name: "€/Std." }));
      expect(screen.queryByTestId("own-premium-reference-column")).toBeNull();
      expect(screen.getByTestId("own-premium-amount-column")).toHaveStyle({
        width: 128,
        flexShrink: 0,
      });
    } finally {
      dimensions.mockRestore();
    }
  });

  it("reuses the explicit date of a historical correction and guards the current timeline", async () => {
    const before = { ...mockProfile };
    mockProfile = {
      ...before,
      employmentTimeline: [
        {
          effectiveFrom: "2026-10-10",
          employment: captureEmploymentProfile({ ...before, weeklyMinutes: 1800 }),
          data: remunerationDataFromLegacy({ ...before, weeklyMinutes: 1800 }),
          revision: 1,
          createdAt: before.createdAt,
          updatedAt: before.updatedAt,
        },
      ],
    };
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.press(screen.getByRole("button", { name: "Änderungsverlauf" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "Angaben ab 10.10.2026 berichtigen" }),
    );
    expect(screen.getByLabelText("Wochenarbeitszeit in Stunden").props.value).toBe("30");
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "38,5");
    await openSave(screen);
    expect(
      screen.getByRole("radio", { name: "Ab einem Datum" }).props.accessibilityState.checked,
    ).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "Ab 10.10.2026 speichern" }));
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        weeklyMinutes: 2310,
        validity: expect.objectContaining({
          effectiveFrom: "2026-10-10",
          baseline: expect.objectContaining({ weeklyMinutes: 1800 }),
          fields: ["weeklyMinutes"],
        }),
      }),
    );
  });
  it("validates the dated full-time basis at the chosen historical date", async () => {
    const clock = jest
      .spyOn(Temporal.Now, "plainDateISO")
      .mockReturnValue(Temporal.PlainDate.from("2027-01-05"));
    try {
      mockSection = "TARIFF";
      mockProfile = {
        ...mockProfile,
        tariff: null,
        weeklyMinutes: 2400,
        tvlKrTariff: { payGroup: "KR8", payLevel: 4, universityRegion: "EAST" },
      };
      const screen = await render(<SettingsEditorTestFlow />);
      await select(screen, "Stufe", "Stufe 5");
      await openSave(screen);
      await fireEvent.press(screen.getByRole("radio", { name: "Ab einem Datum" }));
      await fireEvent(
        screen.getByLabelText("Gültig ab"),
        "valueChange",
        {},
        new Date(2026, 9, 1, 12),
      );
      await fireEvent.press(screen.getByRole("button", { name: "Ab 01.10.2026 speichern" }));
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          weeklyMinutes: 2400,
          tvlKrTariff: expect.objectContaining({ payLevel: 5 }),
          validity: expect.objectContaining({ effectiveFrom: "2026-10-01" }),
        }),
      );
    } finally {
      clock.mockRestore();
    }
  });
  it("stores the first unconfigured setup without a redundant period question", async () => {
    mockProfile = {
      ...mockProfile,
      tariff: null,
      regularRotatingNightWork: null,
      sundayHolidayWorkEligible: null,
      allEmploymentWorkRecorded: null,
    };
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await openSave(screen);
    expect(screen.queryByText("Ab wann gilt die Änderung?")).toBeNull();
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ validity: expect.objectContaining({ effectiveFrom: null }) }),
    );
  });
  it("keeps the unsaved draft when continuing after a back-navigation warning", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      const screen = await render(<SettingsEditorTestFlow />);
      await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
      expect(mockGuard.active).toBe(true);
      await act(async () => mockGuard.callback({ data: { action: { type: "GO_BACK" } } }));
      expect(alert).toHaveBeenCalledWith(
        "Änderungen verwerfen?",
        expect.any(String),
        expect.any(Array),
      );
      await act(async () =>
        alert.mock.calls[0][2]?.find((button) => button.text === "Weiter bearbeiten")?.onPress?.(),
      );
      expect(screen.getByLabelText("Wochenarbeitszeit in Stunden").props.value).toBe("30");
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    } finally {
      alert.mockRestore();
    }
  });
  it("restores unsaved TVoED-P details after a manual gross roundtrip", async () => {
    mockSection = "TARIFF";
    const screen = await render(<SettingsEditorTestFlow />);
    await select(screen, "Stufe", "Stufe 2");
    await fireEvent.press(screen.getByRole("radio", { name: "Eigenes Brutto" }));
    await fireEvent.changeText(screen.getByLabelText("Monatliches Brutto in Euro"), "3900,50");
    await fireEvent.press(screen.getByRole("radio", { name: "Nach Tarif" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Eigenes Brutto" }));
    expect(screen.getByLabelText("Monatliches Brutto in Euro").props.value).toBe("3900,50");
    await fireEvent.press(screen.getByRole("radio", { name: "Nach Tarif" }));

    await openSave(screen);
    await whole(screen);

    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        tariff: expect.objectContaining({ payGroup: "P5", payLevel: 2, sector: "BT_K" }),
        manualMonthlyGrossCents: null,
        validity: expect.objectContaining({ fields: expect.arrayContaining(["tariff"]) }),
      }),
    );
  });

  it("keeps monthly and hourly gross drafts separate and saves the selected hourly basis", async () => {
    mockSection = "TARIFF";
    mockProfile = { ...mockProfile, tariff: null, manualMonthlyGrossCents: 350000 };
    const screen = await render(<SettingsEditorTestFlow />);
    const monthly = screen.getByLabelText("Monatliches Brutto in Euro");
    expect(monthly.props.value).toBe("3500,00");
    await fireEvent.changeText(monthly, "4200,75");
    await fireEvent.press(screen.getByRole("radio", { name: "Stündlich" }));
    const hourly = screen.getByLabelText("Bruttostundenlohn in Euro");
    expect(hourly.props.value).toBe("");
    await fireEvent.changeText(hourly, "24,50");
    await fireEvent.press(screen.getByRole("radio", { name: "Monatlich" }));
    expect(screen.getByLabelText("Monatliches Brutto in Euro").props.value).toBe("4200,75");
    await fireEvent.press(screen.getByRole("radio", { name: "Stündlich" }));
    expect(screen.getByLabelText("Bruttostundenlohn in Euro").props.value).toBe("24,50");

    await openSave(screen);
    await whole(screen);

    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        manualMonthlyGrossCents: null,
        ownRemuneration: expect.objectContaining({
          base: expect.objectContaining({ kind: "hourly", centsPerHour: 2450 }),
        }),
      }),
    );
  });

  it("saves a fixed allowance and percentage premium together with manual monthly pay", async () => {
    mockSection = "TARIFF";
    mockProfile = { ...mockProfile, tariff: null, manualMonthlyGrossCents: 350000 };
    const screen = await render(<SettingsEditorTestFlow />);

    await fireEvent.press(screen.getByRole("button", { name: "Zulage hinzufügen" }));
    await fireEvent.changeText(screen.getByLabelText("Bezeichnung"), "Fachzulage");
    await fireEvent.changeText(screen.getByLabelText("Betrag pro Monat in Euro"), "250");
    await fireEvent.press(screen.getByRole("button", { name: "Übernehmen" }));
    await waitFor(() => expect(screen.queryByTestId("dropdown-modal-content")).toBeNull());

    await fireEvent.press(screen.getByRole("button", { name: "Sonntag einrichten" }));
    await fireEvent.changeText(screen.getByLabelText("Zuschlag in Prozent"), "25");
    await fireEvent.changeText(screen.getByLabelText("Bezugsstundenlohn in Euro"), "20");
    await fireEvent.press(screen.getByRole("button", { name: "Übernehmen" }));
    await waitFor(() => expect(screen.queryByTestId("dropdown-modal-content")).toBeNull());

    await openSave(screen);
    await whole(screen);

    expect(mockUpdate.mock.calls[0][0].ownRemuneration).toMatchObject({
      base: { kind: "monthly", personalCents: 350000 },
      percentageBasisHourlyCents: 2000,
      timePremiums: {
        rules: [{ type: "sunday", rate: { kind: "percent", basisPoints: 2500 } }],
      },
      fixedAllowances: [expect.objectContaining({ title: "Fachzulage", monthlyCents: 25000 })],
    });
  });

  it("saves edited work hours, federal state, and regional holiday setting together", async () => {
    mockSection = "WORK";
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Wochenarbeitszeit in Stunden"), "30");
    await select(screen, "Bundesland", "Bayern");
    await select(screen, "Regionale Feiertage", "Stadt Augsburg");

    await openSave(screen);
    await whole(screen);

    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        federalState: "BY",
        holidayRegion: "BY_AUGSBURG",
        weeklyMinutes: 1800,
        validity: expect.objectContaining({
          fields: expect.arrayContaining(["federalState", "holidayRegion", "weeklyMinutes"]),
        }),
      }),
    );
  });

  it("saves personal name and employer without rewriting work or tariff fields", async () => {
    mockSection = "PERSONAL";
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.changeText(screen.getByLabelText("Name"), "Alexandra");
    await fireEvent.changeText(screen.getByLabelText("Arbeitgeber"), "Vitos Klinikum");
    await fireEvent.press(screen.getByRole("button", { name: "Speichern und schließen" }));

    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate.mock.calls[0][0]).toMatchObject({
      displayName: "Alexandra",
      employerName: "Vitos Klinikum",
      weeklyMinutes: 2310,
      tariff: { payGroup: "P5", payLevel: 1 },
    });
  });

  it("blocks an hourly gross above the allowed range before asking for a period", async () => {
    mockSection = "TARIFF";
    mockProfile = { ...mockProfile, tariff: null, manualMonthlyGrossCents: 350000 };
    const screen = await render(<SettingsEditorTestFlow />);
    await fireEvent.press(screen.getByRole("radio", { name: "Stündlich" }));
    await fireEvent.changeText(screen.getByLabelText("Bruttostundenlohn in Euro"), "10000,01");

    await openSave(screen);

    expect(screen.queryByText("Ab wann gilt die Änderung?")).toBeNull();
    expect(
      screen.getAllByText("Bitte einen Stundenlohn zwischen 0,01 € und 10.000 € angeben."),
    ).toHaveLength(1);
    await fireEvent.changeText(screen.getByLabelText(/^Bruttostundenlohn in Euro/), "9999,00");
    expect(
      screen.queryByText("Bitte einen Stundenlohn zwischen 0,01 € und 10.000 € angeben."),
    ).toBeNull();
    await openSave(screen);
    expect(screen.getByText("Ab wann gilt die Änderung?")).toBeTruthy();
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
