import { fireEvent, render, within } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";
import { StyleSheet, Text as MockText } from "react-native";
import type { ReactNode } from "react";
import { NetPaySettingsScreen } from "./net-pay-settings-screen";

const mockNavigate = jest.fn();
const mockBack = jest.fn();
const mockSave = jest.fn();
const mockDb = { getFirstAsync: async () => ({ value: "true" }) };
jest.mock("expo-sqlite", () => ({ useSQLiteContext: () => mockDb }));
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ month: "2027-01" }),
  router: {
    push: (route: unknown) => mockNavigate(route),
    canGoBack: () => true,
    back: () => mockBack(),
  },
  Stack: {
    Screen: () => null,
    Toolbar: Object.assign(({ children }: { children: ReactNode }) => children, {
      View: ({ children }: { children: ReactNode }) => children,
    }),
  },
}));
jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 0,
  HeaderBackButton: () => null,
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual<typeof import("react-native-safe-area-context")>(
    "react-native-safe-area-context",
  ),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftProfile: () => ({ profile: { federalState: "NW" } }),
  usePflegeShiftStatus: () => ({ ready: true, error: null, reload: jest.fn() }),
  usePflegeShiftTestData: () => ({ testMonths: [] }),
}));
jest.mock("./use-net-pay-profile", () => ({
  useNetPayProfile: () => ({
    status: "ready",
    saved: null,
    timeline: [],
    busy: false,
    save: mockSave,
  }),
}));
jest.mock("./net-pay-setup-form", () => ({
  NetPaySetupForm: ({
    renderLayout,
  }: {
    renderLayout: (value: {
      content: ReactNode;
      footer: ReactNode;
      locked: boolean;
      headerAction: ReactNode;
      guideStep: number | null;
    }) => ReactNode;
  }) => {
    const { HeaderSaveAction } =
      jest.requireActual<typeof import("@/ui/form-layout")>("@/ui/form-layout");
    return renderLayout({
      content: <MockText>Bestehendes Netto-Formular</MockText>,
      footer: <MockText>Netto speichern</MockText>,
      locked: false,
      guideStep: null,
      headerAction: <HeaderSaveAction busy={false} label="Speichern" onPress={mockSave} />,
    });
  },
}));

describe("allowance timing entry from net settings", () => {
  it("opens the regular net form without a payout detour after skipping the guide", async () => {
    const screen = await render(<NetPaySettingsScreen />);
    expect(await screen.findByText("Bestehendes Netto-Formular")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Speichern und schließen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Auszahlung der Zulagen" })).toBeNull();
    const footer = screen.getByTestId("net-pay-settings-back-footer");
    expect(footer).toHaveStyle({ position: "absolute" });
    await fireEvent(screen.getByTestId("back-footer-surface"), "layout", {
      nativeEvent: { layout: { height: 74 } },
    });
    expect(
      StyleSheet.flatten(screen.getByTestId("net-pay-settings-screen").props.contentContainerStyle)
        .paddingBottom,
    ).toBeGreaterThan(74);
    await fireEvent.press(
      within(footer).getByRole("button", { name: "Zurück zur Netto-Prognose" }),
    );
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });
});
