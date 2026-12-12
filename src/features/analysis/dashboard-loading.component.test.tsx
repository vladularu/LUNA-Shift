import { render, within } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";
import { StyleSheet } from "react-native";
import { PayListCard, CheckListCard } from "./dashboard-cards";
jest.mock("lucide-react-native", () => {
  const NativeView = jest.requireActual<typeof import("react-native")>("react-native").View;
  return {
    ...jest.requireActual<object>("lucide-react-native"),
    Info: (props: object) => <NativeView testID="info-glyph" {...props} />,
    AlertTriangle: (props: object) => <NativeView testID="triangle-glyph" {...props} />,
    AlertCircle: (props: object) => <NativeView testID="circle-glyph" {...props} />,
  };
});

const amounts = {
  base: 4075.58,
  premiums: 399.87,
  overtime: 88.61,
  allowances: 416.82,
  gross: 4980.88,
};
const onPress = jest.fn();
const weekendAssessment = {
  policyVersion: "2026-11-09-four-weeks",
  month: "2026-11",
  weekends: [],
  windows: [],
  totalCount: 5,
  occupiedCount: 3,
  freeCount: 1,
  unknownCount: 1,
};
function Pay({
  loading,
  annual = false,
  present = false,
}: {
  loading: boolean;
  annual?: boolean;
  present?: boolean;
}) {
  return (
    <PayListCard
      reserveLoadingSpace
      {...amounts}
      onPress={onPress}
      loading={loading}
      caption="Unverbindliche Schätzung"
      annualPaymentExpected={annual}
      annualPaymentPresent={present}
      annualPayments={present ? 4084.53 : 0}
    />
  );
}
type Screen = Awaited<ReturnType<typeof render>>;
const labels = (screen: Screen) =>
  screen
    .getAllByLabelText(/.+: .+/)
    .map((row) => String(row.props.accessibilityLabel).split(": ")[0]);
const height = (screen: Screen, busy: boolean) => {
  const body = screen.getByTestId("analysis-card-body-Gehalt");
  expect(body.props.accessibilityState.busy).toBe(busy);
  return StyleSheet.flatten(body.props.style)?.minHeight;
};

describe("stable analysis card loading rows", () => {
  it("distinguishes a blocked annual forecast from an explicitly saved zero", async () => {
    const screen = await render(
      <PayListCard
        {...amounts}
        onPress={onPress}
        caption="Geschätzt"
        annualPaymentExpected
        annualIssue={{ code: "TARIFF_CHANGE" }}
      />,
    );
    expect(screen.getByLabelText("Jahressonderzahlung: Tarifwechsel prüfen")).toBeTruthy();
    expect(screen.queryByText("Nicht hinterlegt")).toBeNull();
    await screen.rerender(
      <PayListCard
        {...amounts}
        onPress={onPress}
        caption="Geschätzt"
        annualPaymentExpected
        annualPaymentPresent
        annualPayments={0}
        annualIssue={{ code: "TARIFF_CHANGE" }}
      />,
    );
    expect(screen.getByLabelText(/^Jahressonderzahlung: 0,00/)).toBeTruthy();
    expect(screen.queryByText("Tarifwechsel prüfen")).toBeNull();
  });
  it.each([true, false])(
    "keeps an honest open status without permanent weekend statistics (planning %s)",
    async (showPlanning) => {
      const counts = { criticalCount: 0, warningCount: 0, infoCount: 0 };
      const screen = await render(
        <CheckListCard
          counts={counts}
          categories={{ legal: counts, planning: counts }}
          showPlanning={showPlanning}
          onPress={onPress}
          weekendAssessment={weekendAssessment}
        />,
      );
      expect(
        screen.getByRole("button", { name: "Dienstplan-Check, Prüfung eingeschränkt" }),
      ).toBeVisible();
      expect(Boolean(screen.queryByText("Hinweise & Empfehlungen"))).toBe(showPlanning);
      expect(screen.queryByLabelText(/^Belegte Wochenenden:/)).toBeNull();
      expect(screen.queryByLabelText(/^Vollständig freie Wochenenden:/)).toBeNull();
      expect(screen.queryByLabelText(/^Offene Wochenenden:/)).toBeNull();
      expect(screen.queryByRole("button", { name: /Wochenendübersicht/ })).toBeNull();
      await screen.rerender(
        <CheckListCard
          counts={counts}
          showPlanning={showPlanning}
          onPress={onPress}
          weekendAssessment={weekendAssessment}
          status="Keine Dienste eingetragen"
        />,
      );
      expect(screen.getByText("Keine Dienste eingetragen")).toBeVisible();
      expect(screen.queryByLabelText(/^Offene Wochenenden:/)).toBeNull();
      await screen.rerender(
        <CheckListCard
          counts={counts}
          showPlanning={showPlanning}
          onPress={onPress}
          weekendAssessment={weekendAssessment}
          loading
          status="Wird geprüft …"
        />,
      );
      expect(screen.getByLabelText("Gesetz & Tarif: Wird geprüft …")).toBeVisible();
      expect(screen.queryByLabelText(/^Belegte Wochenenden:/)).toBeNull();
      await screen.rerender(
        <CheckListCard
          counts={counts}
          showPlanning={showPlanning}
          onPress={onPress}
          weekendAssessment={weekendAssessment}
          status="Nicht verfügbar"
        />,
      );
      expect(screen.getByText("Nicht verfügbar")).toBeVisible();
      expect(screen.queryByLabelText(/^Vollständig freie Wochenenden:/)).toBeNull();
    },
  );
  it("keeps the complete salary row structure while gross finishes without embedding net", async () => {
    const screen = await render(<Pay loading />);
    const before = labels(screen),
      reserved = height(screen, true);
    expect(before).toContain("Grundgehalt");
    expect(before).toContain("Überstundenvergütung");
    expect(before).not.toContain("Status");
    expect(screen.getByLabelText("Brutto geschätzt: Wird berechnet …")).toBeTruthy();
    await screen.rerender(<Pay loading={false} />);
    expect(labels(screen)).toEqual(before);
    expect(height(screen, false)).toBe(reserved);
    expect(screen.getByLabelText(/Brutto geschätzt:.*4.980,88/)).toBeTruthy();
  });
  it("reserves the regular annual-payment row without fabricating an amount", async () => {
    const screen = await render(<Pay loading annual />);
    const before = labels(screen),
      reserved = height(screen, true);
    expect(screen.getByLabelText("Jahressonderzahlung: —")).toBeTruthy();
    await screen.rerender(<Pay loading={false} annual present />);
    expect(labels(screen)).toEqual(before);
    expect(height(screen, false)).toBe(reserved);
    expect(screen.getByLabelText(/Jahressonderzahlung:.*4.084,53/)).toBeTruthy();
    await screen.rerender(<Pay loading={false} annual />);
    expect(screen.getByLabelText("Jahressonderzahlung: Nicht hinterlegt")).toBeTruthy();
    expect(labels(screen)).toEqual(before);
  });
  it("keeps legal and planning result rows while checks finish", async () => {
    const counts = { criticalCount: 0, warningCount: 0, infoCount: 0 };
    const screen = await render(
      <CheckListCard
        reserveLoadingSpace
        onPress={onPress}
        counts={counts}
        showPlanning
        loading
        status="Wird geprüft …"
      />,
    );
    const before = labels(screen);
    expect(before).toEqual(["Gesetz & Tarif", "Hinweise & Empfehlungen"]);
    expect(screen.queryByTestId("planning-check-summary")).toBeNull();
    await screen.rerender(
      <CheckListCard
        reserveLoadingSpace
        onPress={onPress}
        counts={counts}
        showPlanning
        categories={{ legal: counts, planning: counts }}
      />,
    );
    expect(labels(screen)).toEqual(before);
    expect(screen.queryByTestId("planning-check-summary")).toBeNull();
    expect(screen.getByLabelText("Gesetz & Tarif: Keine Auffälligkeiten")).toBeTruthy();
    await screen.rerender(
      <CheckListCard
        onPress={onPress}
        counts={{ ...counts, warningCount: 3 }}
        showPlanning
        categories={{
          legal: { ...counts, warningCount: 1 },
          planning: { ...counts, warningCount: 2 },
        }}
      />,
    );
    const planning = screen.getByLabelText("Hinweise & Empfehlungen: 2 Hinweise");
    expect(
      within(planning).getByTestId("info-glyph", { includeHiddenElements: true }),
    ).toBeTruthy();
    const legal = screen.getByLabelText("Gesetz & Tarif: 1 Warnung");
    const symbols = within(legal);
    const hidden = { includeHiddenElements: true };
    expect(symbols.queryByTestId("triangle-glyph", hidden)).toBeNull();
    expect(symbols.getByTestId("warning-symbol", hidden)).toHaveStyle({
      width: 24,
      height: 24,
      backgroundColor: "#B91C1C",
    });
    const circle = symbols.getByTestId("circle-glyph", hidden);
    expect(circle).toHaveProp("size", 15);
    expect(circle.props.color.toUpperCase()).toBe("#FFFFFF");
    expect(within(planning).queryByTestId("circle-glyph", hidden)).toBeNull();
  });
});
