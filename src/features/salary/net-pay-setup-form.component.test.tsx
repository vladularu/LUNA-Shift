import * as Native from "react-native";
import { fireEvent, render, waitFor, within } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";
import { automatedSettings } from "@/domain/net-pay-automation-test-fixtures";
import type { MonthlyNetPaySettings } from "@/domain/net-pay-profile";
import { NET_PAY_PENSION_OPTIONS } from "@/domain/net-pay-pension-schemes";
import { selectNativeNetPayOption } from "@/testing/net-pay-menu-test-helpers";
import { NetPaySetupForm } from "./net-pay-setup-form";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual<typeof import("react-native-safe-area-context")>(
    "react-native-safe-area-context",
  ),
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));

type NetPaySetupSection = "tax" | "family" | "insurance";

const mockSaved = jest.fn<(onLeave?: () => void) => void>();
const mockGuard = jest.fn<(dirty: boolean, saving: boolean) => void>();
jest.mock("@/features/settings/use-profile-leave-guard", () => ({
  useProfileLeaveGuard: (dirty: boolean, saving: boolean) => {
    mockGuard(dirty, saving);
    return { saved: mockSaved };
  },
}));

async function selectSettingOption(
  screen: Awaited<ReturnType<typeof render>>,
  label: string,
  option: string,
) {
  if (await selectNativeNetPayOption(screen, label, option)) return;
  const name = label + ": " + option;
  if (!screen.queryByRole("radio", { name })) {
    const selector = screen
      .getAllByRole("button")
      .find((button) => button.props.accessibilityLabel?.startsWith(label + " auswählen"));
    if (!selector) throw new Error("Auswahlzeile fehlt: " + label);
    let nativeSelection = false;
    const native = jest
      .spyOn(Native.ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementationOnce((config, callback) => {
        nativeSelection = true;
        const index = config.options.indexOf(option);
        expect(index).toBeGreaterThanOrEqual(0);
        callback(index);
      });
    try {
      await fireEvent.press(selector);
    } finally {
      native.mockRestore();
    }
    if (nativeSelection) return;
  }
  await fireEvent.press(screen.getByRole("radio", { name }));
  if (screen.queryByTestId("dropdown-modal-content")) {
    await waitFor(() => expect(screen.queryByRole("radio", { name })).toBeNull());
  }
}

async function chooseBirthDate(screen: Awaited<ReturnType<typeof render>>, value: string) {
  const input = screen.queryByLabelText("Geburtsdatum (TT.MM.JJJJ)");
  if (input) {
    await fireEvent.changeText(input, value);
    return;
  }
  await fireEvent.press(screen.getByRole("button", { name: /^Geburtsdatum auswählen:/ }));
  const [day, month, year] = value.split(".").map(Number);
  await fireEvent(screen.getByTestId("net-pay-native-birth-date"), "dateChange", {
    nativeEvent: { date: new Date(year, month - 1, day, 12).toISOString() },
  });
  await fireEvent(screen.getByTestId("net-pay-date-confirm"), "buttonPress");
}
function expectNativeValue(
  screen: Awaited<ReturnType<typeof render>>,
  field: string,
  label: string,
) {
  const picker = screen.getByTestId(`net-pay-native-options:${field}`);
  const option = within(picker).getByTestId(`net-pay-native-option:${label}`);
  expect(picker).toHaveProp("selection", option.props.modifiers[0].tag);
}

function setup(
  initial: MonthlyNetPaySettings | null = null,
  busy = false,
  _section?: NetPaySetupSection,
) {
  const onSave = jest
    .fn<(value: MonthlyNetPaySettings) => Promise<void>>()
    .mockResolvedValue(undefined);
  return {
    onSave,
    element: (
      <NetPaySetupForm
        month="2026-07"
        initial={initial}
        worksInSaxony={false}
        churchTaxDefaultPercent={9}
        busy={busy}
        onSave={onSave}
      />
    ),
  };
}

describe("one continuous net forecast settings page", () => {
  it("uses selectable summary rows for the upper sections without changing their saved values", async () => {
    const { element, onSave } = setup(automatedSettings());
    const screen = await render(element);
    expectNativeValue(screen, "Gültig ab", "Juli 2026");
    expectNativeValue(screen, "Steuerklasse", "1");
    expectNativeValue(screen, "Zahlst du Kirchensteuer?", "Nein");
    expectNativeValue(screen, "Hast du Kinder?", "Nein");
    expect(screen.queryByRole("radio", { name: "Steuerklasse: 1" })).toBeNull();
    expect(screen.getByRole("button", { name: "Geburtsdatum auswählen: 15.01.1990" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(automatedSettings());
  });

  it("saves date, numeric, boolean and conditional upper rows together with the chosen validity month", async () => {
    const stored = automatedSettings();
    const initial = {
      ...stored,
      automation: {
        ...stored.automation!,
        additionalRecurringGrossCents: 12550,
        additionalNetDeductionCents: 2000,
      },
    };
    const { element, onSave } = setup(initial);
    const screen = await render(element);
    await selectSettingOption(screen, "Gültig ab", "Mai 2026");
    await selectSettingOption(screen, "Steuerklasse", "4");
    await selectSettingOption(screen, "Zahlst du Kirchensteuer?", "Ja");
    await selectSettingOption(screen, "Dein Wohnort", "Bayern / Baden-Württemberg");
    await selectSettingOption(screen, "Faktorverfahren", "Mit Faktor");
    await fireEvent.changeText(screen.getByLabelText("Faktor laut Gehaltsabrechnung"), "0,950");
    await fireEvent.changeText(
      screen.getByLabelText("Kinderfreibetrag laut Gehaltsabrechnung"),
      "0,5",
    );
    await fireEvent.changeText(screen.getByLabelText("Monatlicher Steuerfreibetrag (€)"), "75,50");
    await chooseBirthDate(screen, "20.04.1988");
    await selectSettingOption(screen, "Hast du Kinder?", "Ja");
    await selectSettingOption(screen, "Wie viele Kinder sind unter 25?", "2");
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({
          taxClass: 4,
          churchTaxRatePercent: 8,
          factorPermille: 950,
          childAllowanceHalfUnits: 1,
          monthlyTaxAllowanceCents: 7550,
          birthDate: "1988-04-20",
          isParent: true,
          childrenUnder25: 2,
        }),
        automation: expect.objectContaining({
          additionalRecurringGrossCents: 12550,
          additionalNetDeductionCents: 2000,
          pensionScheme: "NONE",
        }),
      }),
      "2026-05",
    );
  });

  it("keeps insurance choices behind its summary and retains the edited rate when closed", async () => {
    const { element, onSave } = setup(automatedSettings());
    const screen = await render(element);
    expect(screen.queryByRole("radio", { name: "Versicherungsart: Gesetzlich" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^Krankenversicherung bearbeiten/ }));
    expectNativeValue(screen, "Versicherungsart", "Gesetzlich");
    expect(screen.getByText("Zusatzbeitrag für die Prognose")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Eigener Zusatzbeitrag" }));
    await fireEvent.changeText(
      screen.getByLabelText("Zusatzbeitrag deiner Krankenkasse (%)"),
      "3,40",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Schließen" }));
    await waitFor(() =>
      expect(screen.queryByLabelText("Zusatzbeitrag deiner Krankenkasse (%)")).toBeNull(),
    );
    expect(
      screen.getByRole("button", { name: "Krankenversicherung bearbeiten: Gesetzlich · 3,40 %" }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({ healthAdditionalRateBps: 340 }),
      }),
    );
  });

  it("offers only the two calculated monthly amounts for a regular profile", async () => {
    const { element, onSave } = setup(automatedSettings());
    const screen = await render(element);
    const gross = screen.getByLabelText("Weitere feste monatliche Zulage (€)");
    expect(gross.props.value).toBe("0,00");
    await fireEvent(gross, "focus");
    await fireEvent.changeText(gross, "125,50");
    await fireEvent(gross, "blur");
    await fireEvent.changeText(screen.getByLabelText("Weitere monatliche Netto-Abzüge (€)"), "20");
    expect(screen.getByLabelText("Weitere monatliche Netto-Abzüge (€)").props.value).toBe("20,00");
    expect(screen.queryByTestId("net-pay-native-menu:Beschäftigungsart")).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Weitere Abzüge vor Steuer / SV" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        specialCases: [],
        automation: expect.objectContaining({
          additionalRecurringGrossCents: 12550,
          additionalNetDeductionCents: 2000,
          pensionScheme: "NONE",
        }),
      }),
    );
  });

  it("keeps malformed row input visible and blocks a partial save", async () => {
    const { element, onSave } = setup(automatedSettings());
    const screen = await render(element);
    await fireEvent.changeText(screen.getByLabelText("Weitere feste monatliche Zulage (€)"), "1e3");
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Weitere feste monatliche Zulage (€)").props.value).toBe("1e3");
  });

  it("lets users confirm or discard numbers without saving the settings", async () => {
    const dismiss = jest.spyOn(Native.Keyboard, "dismiss").mockImplementation(() => {});
    const { element, onSave } = setup(automatedSettings());
    const screen = await render(element);
    for (const label of [
      "Kinderfreibetrag laut Gehaltsabrechnung",
      "Monatlicher Steuerfreibetrag (€)",
      "Weitere feste monatliche Zulage (€)",
      "Weitere monatliche Netto-Abzüge (€)",
    ]) {
      const input = screen.getByLabelText(label);
      expect(input.props.selectTextOnFocus).toBe(false);
      expect(input.props.showSoftInputOnFocus).toBe(false);
      expect(input.props.inputAccessoryViewButtonLabel).toBeUndefined();
      await fireEvent(input, "focus");
      await fireEvent.press(screen.getByTestId("selection-sheet-header-close"));
      await waitFor(() => expect(screen.queryByTestId("luna-number-sheet")).toBeNull());
    }
    await fireEvent(screen.getByLabelText("Weitere feste monatliche Zulage (€)"), "focus");
    for (const k of "25,50") await fireEvent.press(screen.getByTestId("luna-key-" + k));
    await fireEvent.press(within(screen.getByTestId("luna-number-sheet")).getByText("Übernehmen"));
    await waitFor(() => expect(screen.queryByTestId("luna-number-sheet")).toBeNull());
    expect(dismiss).toHaveBeenCalledTimes(5);
    expect(onSave).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        automation: expect.objectContaining({ additionalRecurringGrossCents: 2550 }),
      }),
    );
  });

  it("preserves stored cases on unrelated edits and removes only a deselected case", async () => {
    const initial = automatedSettings();
    const { element, onSave } = setup({
      ...initial,
      specialCases: ["MIDIJOB", "ADDITIONAL_DEDUCTIONS", "ONE_OFF_PAYMENT"],
    });
    const screen = await render(element);
    expect(screen.queryByRole("checkbox", { name: "Minijob" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Midijob" })).toBeChecked();
    const deductions = screen.getByRole("checkbox", { name: "Weitere Abzüge vor Steuer / SV" });
    expect(deductions).toBeChecked();
    await fireEvent.changeText(screen.getByLabelText("Weitere monatliche Netto-Abzüge (€)"), "10");
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({
        specialCases: ["MIDIJOB", "ADDITIONAL_DEDUCTIONS", "ONE_OFF_PAYMENT"],
      }),
    );
    await fireEvent.press(deductions);
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ specialCases: ["MIDIJOB", "ONE_OFF_PAYMENT"] }),
    );
  });

  it("locks compact insurance, amount and previously saved checkbox rows during a save", async () => {
    const { element } = setup(
      { ...automatedSettings(), specialCases: ["ADDITIONAL_DEDUCTIONS"] },
      true,
    );
    const screen = await render(element);
    expect(screen.getByRole("button", { name: /^Krankenversicherung bearbeiten/ })).toBeDisabled();
    expect(screen.getByLabelText("Weitere feste monatliche Zulage (€)").props.editable).toBe(false);
    expect(screen.getByRole("button", { name: /^Geburtsdatum auswählen:/ })).toBeDisabled();
    expect(screen.getByTestId("net-pay-native-menu:Gültig ab").props.modifiers).toContainEqual(
      expect.objectContaining({ $type: "disabled", disabled: true }),
    );
    expect(screen.getByRole("checkbox", { name: "Weitere Abzüge vor Steuer / SV" })).toBeDisabled();
  });

  it.each<NetPaySetupSection>(["tax", "family", "insurance"])(
    "lets a later %s change start in a chosen month without another step",
    async (section) => {
      const initial = automatedSettings();
      const { element, onSave } = setup(initial, false, section);
      const screen = await render(element);
      expect(
        within(screen.getByTestId("net-pay-native-options:Gültig ab")).getAllByTestId(
          /^net-pay-native-option:/,
        ),
      ).toHaveLength(12);
      await selectSettingOption(screen, "Gültig ab", "Januar 2026");
      await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
      expect(onSave).toHaveBeenCalledWith({ ...initial, month: "2026-07" }, "2026-01");
    },
  );
  it.each([
    ["ZVK_DARMSTADT_I", "ZVK Darmstadt · Verband I"],
    ["ZVK_DARMSTADT_II", "ZVK Darmstadt · Verband II"],
  ])(
    "distinguishes and saves municipal Darmstadt %s from the evangelical fund",
    async (scheme, label) => {
      const prior = automatedSettings();
      const { element, onSave } = setup(
        {
          ...prior,
          automation: {
            ...prior.automation!,
            pensionScheme: "EZVK_DARMSTADT",
            pensionEmployeeRateBps: 100,
          },
        },
        false,
        "insurance",
      );
      const screen = await render(element);
      await fireEvent.press(screen.getByRole("button", { name: /^Zusatzversorgung auswählen/ }));
      await fireEvent.changeText(screen.getByLabelText("Zusatzversorgung suchen"), "darmstadt");
      expect(screen.queryAllByRole("radio", { name: /^Zusatzversorgung:/ })).toHaveLength(3);
      expect(
        screen.getByRole("radio", { name: "Zusatzversorgung: EZVK · Bestand Darmstadt" }),
      ).toBeTruthy();
      await fireEvent.press(screen.getByRole("radio", { name: `Zusatzversorgung: ${label}` }));
      expect(screen.queryByLabelText("Dein EZVK-Eigenanteil laut Abrechnung (%)")).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          automation: expect.objectContaining({ pensionScheme: scheme }),
        }),
      );
      expect(onSave.mock.calls[0]![0].automation).not.toHaveProperty("pensionEmployeeRateBps");
    },
  );
  it("finds and saves an additional fund through the compact search", async () => {
    const { element, onSave } = setup(automatedSettings(), false, "insurance");
    const screen = await render(element);
    expect(screen.queryByLabelText("Zusatzversorgung suchen")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^Zusatzversorgung auswählen/ }));
    await fireEvent.changeText(screen.getByLabelText("Zusatzversorgung suchen"), "  sachsen  ");
    expect(screen.queryAllByRole("radio", { name: /^Zusatzversorgung:/ })).toHaveLength(1);
    await selectSettingOption(screen, "Zusatzversorgung", "ZVK Sachsen · ATV-K");
    expect(screen.queryByLabelText("Zusatzversorgung suchen")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        automation: expect.objectContaining({ pensionScheme: "ZVK_SACHSEN" }),
      }),
    );
  });
  it("keeps the search above all 22 options and distinguishes no pension from unknown", async () => {
    const { element } = setup(automatedSettings());
    const screen = await render(element);
    await fireEvent.press(screen.getByRole("button", { name: /^Zusatzversorgung auswählen/ }));
    const list = within(screen.getByTestId("selection-sheet-list"));
    expect(list.queryByLabelText("Zusatzversorgung suchen")).toBeNull();
    expect(list.getAllByRole("radio")).toHaveLength(NET_PAY_PENSION_OPTIONS.length);
    expect(list.getByText("Versorgungskassen")).toBeTruthy();
    expect(list.getByText("Weiß ich nicht")).toBeTruthy();
    expect(list.getByText("Keine Zusatzversorgung")).toBeTruthy();
    expect(list.getByText("BAT-KF")).toBeTruthy();
    const search = screen.getByLabelText("Zusatzversorgung suchen");
    await fireEvent.changeText(search, "koln");
    expect(screen.getAllByRole("radio", { name: /^Zusatzversorgung:/ })).toHaveLength(1);
    expect(screen.getByText("KZVK Köln")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Auswahl abbrechen" }));
    await waitFor(() => expect(screen.queryByLabelText("Zusatzversorgung suchen")).toBeNull());
  });
  it("restores the forecast rate and hides the contribution for private insurance", async () => {
    const { element } = setup(automatedSettings());
    const screen = await render(element);
    await fireEvent.press(screen.getByRole("button", { name: /^Krankenversicherung bearbeiten/ }));
    await fireEvent.press(screen.getByRole("radio", { name: "Eigener Zusatzbeitrag" }));
    await fireEvent.changeText(
      screen.getByLabelText("Zusatzbeitrag deiner Krankenkasse (%)"),
      "3,75",
    );
    await fireEvent.press(screen.getByRole("radio", { name: "Durchschnitt" }));
    expect(screen.getByRole("radio", { name: "Durchschnitt", checked: true })).toBeTruthy();
    expect(screen.getByText("2,90 %")).toBeTruthy();
    await selectSettingOption(screen, "Versicherungsart", "Privat");
    expect(screen.queryByText("Durchschnitt")).toBeNull();
    expect(
      within(screen.getByTestId("selection-sheet-list")).getByText(
        "Privat versichert · Standardprognose nicht verfügbar",
      ),
    ).toBeTruthy();
    await selectSettingOption(screen, "Versicherungsart", "Gesetzlich");
    await fireEvent.press(screen.getByRole("radio", { name: "Eigener Zusatzbeitrag" }));
    expect(screen.getByLabelText("Zusatzbeitrag deiner Krankenkasse (%)").props.value).toBe("2,90");
  });
  it("shows an empty search and resets it on reopening the fund list", async () => {
    const { element } = setup(automatedSettings(), false, "insurance");
    const screen = await render(element);
    const open = () =>
      fireEvent.press(screen.getByRole("button", { name: /^Zusatzversorgung auswählen/ }));
    await open();
    await fireEvent.changeText(
      screen.getByLabelText("Zusatzversorgung suchen"),
      "unbekannte-suche",
    );
    expect(screen.getByText("Keine passende Kasse gefunden.")).toBeTruthy();
    await open();
    await open();
    expect(screen.getByLabelText("Zusatzversorgung suchen").props.value).toBe("");
    expect(screen.getByRole("radio", { name: "Zusatzversorgung: VBL West" })).toBeTruthy();
  });
  it.each<[string, number | null]>([
    ["", null],
    ["0", 0],
    ["1,00", 100],
  ])("saves the optional EZVK own share %s", async (own, expected) => {
    const { element, onSave } = setup(automatedSettings(), false, "insurance");
    const screen = await render(element);
    await fireEvent.press(screen.getByRole("button", { name: /^Zusatzversorgung auswählen/ }));
    await selectSettingOption(screen, "Zusatzversorgung", "EZVK · Bestand Darmstadt");
    await fireEvent.changeText(
      screen.getByLabelText("Dein EZVK-Eigenanteil laut Abrechnung (%)"),
      own,
    );
    expect(Boolean(screen.queryByText(/Netto vor Zusatzversorgung/))).toBe(own === "");
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        automation: expect.objectContaining({
          pensionScheme: "EZVK_DARMSTADT",
          pensionEmployeeRateBps: expected,
        }),
      }),
    );
  });
  it("keeps an existing EZVK share while editing another personal area", async () => {
    const prior = automatedSettings();
    const initial = {
      ...prior,
      automation: {
        ...prior.automation!,
        pensionScheme: "EZVK_KARLSRUHE" as const,
        pensionEmployeeRateBps: 100,
      },
    };
    const { element, onSave } = setup(initial, false, "tax");
    const screen = await render(element);
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith({ ...initial, month: "2026-07" });
  });
  it("shows four open sections and one save action without a section overview", async () => {
    const { element } = setup(automatedSettings());
    const screen = await render(element);
    for (const title of ["Steuern", "Familie", "Versicherung & Vorsorge", "Weitere Angaben"])
      expect(screen.getByRole("header", { name: title })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Änderungen speichern" })).toHaveLength(1);
    expect(screen.getAllByTestId("net-pay-native-menu:Gültig ab")).toHaveLength(1);
    expect(screen.getByLabelText("Kinderfreibetrag laut Gehaltsabrechnung")).toBeTruthy();
    expect(screen.getByLabelText("Weitere feste monatliche Zulage (€)")).toBeTruthy();
    expect(screen.queryByTestId("net-pay-settings-overview")).toBeNull();
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
  });
  it("validates all areas without saving a partial draft", async () => {
    const platform = jest.replaceProperty(Native.Platform, "OS", "web");
    try {
      const { element, onSave } = setup(automatedSettings());
      const screen = await render(element);
      await chooseBirthDate(screen, "31.02.1990");
      await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Geburtsdatum (TT.MM.JJJJ)").props.value).toBe("31.02.1990");
      await chooseBirthDate(screen, "15.01.1990");
      await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ profile: expect.objectContaining({ birthDate: "1990-01-15" }) }),
      );
    } finally {
      platform.restore();
    }
  });
  it("sets up annual net data on one page with an explicitly unknown pension", async () => {
    const { element, onSave } = setup();
    const screen = await render(element);
    expect(screen.getByText("Für das ganze Jahr 2026")).toBeTruthy();
    expect(screen.queryByTestId("net-pay-native-menu:Gültig ab")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(screen.getByText("Bitte deine Steuerklasse auswählen.")).toBeTruthy();
    await selectSettingOption(screen, "Steuerklasse", "1");
    await selectSettingOption(screen, "Zahlst du Kirchensteuer?", "Nein");
    await chooseBirthDate(screen, "15.01.1990");
    await selectSettingOption(screen, "Hast du Kinder?", "Nein");
    await fireEvent.press(screen.getByRole("button", { name: "Zusatzversorgung auswählen" }));
    await selectSettingOption(screen, "Zusatzversorgung", "Weiß ich nicht");
    expect(screen.getByText(/Netto vor Zusatzversorgung/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        version: 2,
        month: "2026-07",
        profile: expect.objectContaining({
          taxClass: 1,
          isParent: false,
          healthAdditionalRateBps: 290,
        }),
        automation: expect.objectContaining({ pensionScheme: "UNKNOWN" }),
      }),
    );
  });
  it("keeps prior factor, child allowance, health rate, pension and deductions without opening details", async () => {
    const prior = automatedSettings();
    const initial = {
      ...prior,
      profile: {
        ...prior.profile,
        taxClass: 4 as const,
        factorPermille: 875,
        healthAdditionalRateBps: 350,
        childAllowanceHalfUnits: 3,
        isParent: true,
        childrenUnder25: 6,
      },
      automation: {
        ...prior.automation!,
        pensionScheme: "VBL_WEST" as const,
        additionalRecurringGrossCents: 10000,
        additionalNetDeductionCents: 1500,
      },
    };
    const { element, onSave } = setup(initial);
    const screen = await render(element);
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ profile: initial.profile, automation: initial.automation }),
    );
  });
  it("lets the user correct the church home region and separates adult children from under-25 children", async () => {
    const { element, onSave } = setup(automatedSettings());
    const screen = await render(element);
    await selectSettingOption(screen, "Zahlst du Kirchensteuer?", "Ja");
    await selectSettingOption(screen, "Dein Wohnort", "Bayern / Baden-Württemberg");
    await selectSettingOption(screen, "Hast du Kinder?", "Ja");
    await selectSettingOption(screen, "Wie viele Kinder sind unter 25?", "0");
    await fireEvent.press(screen.getByRole("button", { name: /^Krankenversicherung bearbeiten/ }));
    await fireEvent.press(screen.getByRole("radio", { name: "Eigener Zusatzbeitrag" }));
    await fireEvent.changeText(
      screen.getByLabelText("Zusatzbeitrag deiner Krankenkasse (%)"),
      "3,40",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({
          churchTaxRatePercent: 8,
          isParent: true,
          childrenUnder25: 0,
          healthAdditionalRateBps: 340,
        }),
      }),
    );
  });
  it("clears incompatible optional child allowances on tax class change and keeps errors in the current step", async () => {
    const { element, onSave } = setup(automatedSettings());
    const screen = await render(element);
    await fireEvent.changeText(
      screen.getByLabelText("Kinderfreibetrag laut Gehaltsabrechnung"),
      "0,7",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(screen.getByText(/Schritten von 0,5/)).toBeTruthy();
    await selectSettingOption(screen, "Steuerklasse", "5");
    expect(screen.queryByLabelText("Kinderfreibetrag laut Gehaltsabrechnung")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({ taxClass: 5, childAllowanceHalfUnits: 0 }),
      }),
    );
  });
  it("tracks the full draft and blocks all input while saving", async () => {
    const { element } = setup(automatedSettings());
    const screen = await render(element);
    expect(mockGuard).toHaveBeenLastCalledWith(false, false);
    await selectSettingOption(screen, "Steuerklasse", "2");
    expect(mockGuard).toHaveBeenLastCalledWith(true, false);
    await selectSettingOption(screen, "Steuerklasse", "1");
    expect(mockGuard).toHaveBeenLastCalledWith(false, false);
    await screen.rerender(setup(automatedSettings(), true).element);
    expect(mockGuard).toHaveBeenLastCalledWith(false, true);
    expect(screen.getByRole("button", { name: "Wird gespeichert" })).toBeDisabled();
    expect(screen.getByTestId("net-pay-native-menu:Steuerklasse").props.modifiers).toContainEqual(
      expect.objectContaining({ $type: "disabled", disabled: true }),
    );
  });
  it("keeps supplementary pension selection compact and preserves it when reopening", async () => {
    const { element, onSave } = setup(automatedSettings(), false, "insurance");
    const screen = await render(element);
    expect(screen.queryAllByRole("radio", { name: /^Zusatzversorgung:/ })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Bearbeitung abbrechen" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^Zusatzversorgung auswählen/ }));
    await selectSettingOption(screen, "Zusatzversorgung", "VBL West");
    expect(screen.queryAllByRole("radio", { name: /^Zusatzversorgung:/ })).toHaveLength(0);
    await fireEvent.press(
      screen.getByRole("button", { name: "Zusatzversorgung auswählen: VBL West" }),
    );
    expect(
      screen.getByRole("radio", { name: "Zusatzversorgung: VBL West" }).props.accessibilityState
        .selected,
    ).toBe(true);
    await fireEvent.press(
      screen.getByRole("button", { name: "Zusatzversorgung auswählen: VBL West" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        automation: expect.objectContaining({ pensionScheme: "VBL_WEST" }),
      }),
    );
  });
  it.each(["tax", "family", "insurance"] as const)(
    "edits only %s without repeating setup or dropping stored details",
    async (section) => {
      const initial = automatedSettings();
      const custom: MonthlyNetPaySettings = {
        ...initial,
        profile: {
          ...initial.profile,
          taxClass: 4 as const,
          factorPermille: 875,
          childAllowanceHalfUnits: 3,
          monthlyTaxAllowanceCents: 12000,
          healthAdditionalRateBps: 340,
          isParent: true,
          childrenUnder25: 2,
        },
        automation: {
          ...initial.automation!,
          pensionScheme: "VBL_WEST" as const,
          additionalRecurringGrossCents: 9000,
          additionalNetDeductionCents: 1700,
        },
        specialCases: ["PRIVATE_INSURANCE" as const],
      };
      const { element, onSave } = setup(custom, false, section);
      const screen = await render(element);
      expectNativeValue(screen, "Gültig ab", "Juli 2026");
      expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Zurück" })).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "Änderungen speichern" }));
      expect(onSave).toHaveBeenCalledWith({ ...custom, month: "2026-07" });
    },
  );
});
