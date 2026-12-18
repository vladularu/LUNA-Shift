import { render } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";
import { StyleSheet } from "react-native";
import { AnnualNetPayCard, AnnualNetPayDetails } from "./annual-net-pay-view";
import { summarizeAnnualNetPay } from "./annual-net-pay";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

describe("annual net loading layout", () => {
  it("keeps monthly pension and bonus details out of both year views", async () => {
    const screen = await render(<AnnualNetPayCard year={2026} />);
    expect(screen.queryByTestId("annual-net-notes")).toBeNull();
    expect(screen.getByText("Wird berechnet …")).toBeTruthy();
    expect(screen.getByTestId("analysis-card-body-Netto").props.accessibilityState.busy).toBe(true);
    const notes = ["Zusatzversorgung nicht berücksichtigt", "Jahressonderzahlung enthalten"];
    const report = summarizeAnnualNetPay(2026, [
      { month: "2026-01", netCents: 200000, status: null, preliminary: false, notes },
    ]);
    await screen.rerender(
      <AnnualNetPayCard year={2026} data={{ report, loading: false, error: null }} />,
    );
    expect(screen.queryByTestId("annual-net-notes")).toBeNull();
    for (const note of notes) expect(screen.queryByText(note)).toBeNull();
    expect(screen.queryByText("Wird berechnet …")).toBeNull();
    expect(screen.getByTestId("analysis-card-body-Netto").props.accessibilityState.busy).toBe(
      false,
    );
    await screen.rerender(
      <AnnualNetPayDetails
        year={2026}
        data={{ report, loading: false, error: null }}
        onSelectMonth={jest.fn()}
      />,
    );
    for (const note of notes) expect(screen.queryByText(note)).toBeNull();
    expect(report.months[0].notes).toEqual(notes);
  });
  it("allows long and additional notes to grow without hiding financial qualifications", async () => {
    const notes = [
      "2027 vorläufig · Lohnsteuer nach Stand 2026",
      "Jahreswechsel geschätzt · Auszahlung zum Monatsende, Jahresbrutto hochgerechnet.",
      "Zusatzversorgung nicht berücksichtigt",
    ];
    const report = summarizeAnnualNetPay(2027, [
      { month: "2027-01", netCents: 200000, status: null, preliminary: true, notes },
    ]);
    const screen = await render(
      <AnnualNetPayCard year={2027} data={{ report, loading: false, error: null }} />,
    );
    const style = StyleSheet.flatten(screen.getByTestId("annual-net-notes").props.style) ?? {};
    expect(style.height).toBeUndefined();
    expect(style.maxHeight).toBeUndefined();
    expect(style.overflow).not.toBe("hidden");
    expect(screen.queryByText(notes[2])).toBeNull();
    for (const note of notes.slice(0, 2)) {
      const text = screen.getByText(note);
      expect(text.props.numberOfLines).toBeUndefined();
    }
  });
});
