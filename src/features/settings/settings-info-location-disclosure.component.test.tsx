import { fireEvent, render } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";

import { SettingsInfoDetailsScreen } from "@/features/settings/settings-info-details-screen";

jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ section: "STORAGE" }),
}));

describe("SettingsInfoDetailsScreen location disclosure", () => {
  it("names the external providers and the no-tracking boundary", async () => {
    const screen = await render(<SettingsInfoDetailsScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Ortssuche & Karten" }));
    expect(
      screen.getByText(/Ab drei Zeichen.*iPhone an Apple.*Android an den Suchdienst des Systems/),
    ).toBeVisible();
    expect(
      screen.getByText(
        /nicht an einen LUNA-Server.*keine GPS-Position.*Android kann trotzdem eine Standortberechtigung verlangen/,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        /Karten von Apple oder Google.*Apple Karten oder Google Maps.*Koordinaten.*Datenschutzbedingungen/,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(/Ortsname, Adresse und Koordinaten bleiben verschlüsselt/),
    ).toBeVisible();
  });
});
