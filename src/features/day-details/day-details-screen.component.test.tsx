import { fireEvent, render, within } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { router } from "expo-router";
import { StyleSheet } from "react-native";

import { DayDetailsScreen } from "@/features/day-details/day-details-screen";
import { SCREEN_LAYOUT } from "@/theme/tokens";
import type { useDayPreview } from "@/features/analysis/use-day-preview";

let mockPreview: ReturnType<typeof useDayPreview>;
jest.mock("@/features/analysis/use-day-preview", () => ({
  useDayPreview: () => mockPreview,
}));

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(), push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ date: "2026-08-04" }),
}));

jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftEntries: () => ({ entries: [] }),
  usePflegeShiftProfile: () => ({
    profile: {
      federalState: "NW",
      weeklyMinutes: 2_400,
      timeZone: "Europe/Berlin",
      tariff: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  }),
  usePflegeShiftStatus: () => ({ error: null, ready: true, reload: jest.fn() }),
}));

jest.mock("@/application/rule-catalog-runtime-provider", () => {
  const { bundledRuleResolver } =
    jest.requireActual<typeof import("@/rules/rule-resolver")>("@/rules/rule-resolver");
  return { useRuleCatalogRuntime: () => ({ resolver: bundledRuleResolver }) };
});

describe("DayDetailsScreen", () => {
  beforeEach(() => {
    mockPreview = undefined;
    jest.mocked(router.push).mockClear();
  });

  it("displays the native date and removes its metrics while pending, failed or mismatched", async () => {
    const date = "2026-08-04";
    const value = {
      date,
      holiday: "Regionaler Feiertag",
      summary: {
        ok: true,
        value: {
          date,
          targetMinutes: 420,
          actualMinutes: 380,
          balanceMinutes: -40,
          targetStatus: "PROVISIONAL",
        },
      },
    };
    mockPreview = { pending: false, failed: false, value };
    const screen = await render(<DayDetailsScreen />);
    expect(screen.getByText("Regionaler Feiertag")).toBeTruthy();
    expect(screen.getByText("7:00")).toBeTruthy();
    expect(screen.getByText("6:20")).toBeTruthy();
    expect(screen.getByText("−0:40")).toBeTruthy();
    expect(screen.getByText(/Sollzeit vorläufig/)).toBeTruthy();
    mockPreview = { pending: true, failed: false, value };
    await screen.rerender(<DayDetailsScreen />);
    expect(screen.queryByText("Regionaler Feiertag")).toBeNull();
    expect(screen.queryByText("Ist")).toBeNull();
    expect(screen.queryByText(/Tageswerte konnten nicht/)).toBeNull();
    for (const invalid of [
      { pending: false, failed: true, value },
      { pending: false, failed: false, value: { ...value, date: "2026-08-05" } },
      {
        pending: false,
        failed: false,
        value: {
          ...value,
          summary: { ok: true, value: { ...value.summary.value, balanceMinutes: 0 } },
        },
      },
    ]) {
      mockPreview = invalid;
      await screen.rerender(<DayDetailsScreen />);
      expect(screen.queryByText("Soll")).toBeNull();
      expect(screen.queryByText("Regionaler Feiertag")).toBeNull();
      expect(screen.getByText(/Tageswerte konnten nicht/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Dienst hinzufügen" })).toBeEnabled();
    }
  });

  it("keeps the working-time notice and holiday when the target is unresolved", async () => {
    const message = "Die Angaben fehlen.";
    mockPreview = {
      pending: false,
      failed: false,
      value: {
        date: "2026-08-04",
        holiday: "Regionaler Feiertag",
        summary: {
          ok: false,
          error: { name: "WorkingTimeTargetError", message },
          failure: {
            kind: "WORKING_TIME",
            code: "WORKING_TIME_TARGET_UNAVAILABLE",
            message,
          },
        },
      },
    };
    const screen = await render(<DayDetailsScreen />);
    expect(screen.getByText("Regionaler Feiertag")).toBeTruthy();
    expect(screen.getByText("Sollzeit noch offen")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText("Soll")).toBeNull();
  });

  it("uses the shared screen rhythm and keeps one clear primary action", async () => {
    const screen = await render(<DayDetailsScreen />);
    expect(screen.getByText("8:00")).toBeTruthy();

    expect(screen.getByTestId("day-details-screen").props.contentContainerStyle).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          gap: SCREEN_LAYOUT.contentGap,
          paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
          paddingTop: SCREEN_LAYOUT.contentTopPadding,
        }),
      ]),
    );
    const scroll = screen.getByTestId("day-details-screen");
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBeGreaterThan(
      SCREEN_LAYOUT.contentBottomPadding,
    );
    expect(within(scroll).queryByRole("button", { name: "Zurück" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Dienst hinzufügen" }));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: "/quick-add",
      params: { date: "2026-08-04" },
    });

    await fireEvent.press(screen.getByRole("button", { name: "Termin hinzufügen" }));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: "/appointment-editor",
      params: { date: "2026-08-04", mode: "APPOINTMENT" },
    });
  });

  it("returns to the calendar after a direct launch without navigation history", async () => {
    jest.mocked(router.canGoBack).mockReturnValueOnce(false);
    const screen = await render(<DayDetailsScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Zurück" }));
    expect(router.replace).toHaveBeenLastCalledWith("/");
  });
});
