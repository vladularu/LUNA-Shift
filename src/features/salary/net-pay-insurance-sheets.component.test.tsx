import { expect, it, jest } from "@jest/globals";
import { fireEvent, render, within } from "@testing-library/react-native";
import { selectNativeNetPayOption } from "@/testing/net-pay-menu-test-helpers";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { HealthSheet, PensionSheet } from "./net-pay-insurance-sheets";

const mockRegister = jest.fn();
jest.mock("@/ui/native-scroll-edge", () => ({
  nativeScrollEdge: {
    ScrollEdgeEffectProvider: ({ children }: React.PropsWithChildren) => children,
    ScrollEdgeEffect: jest.requireActual<typeof import("react-native")>("react-native").View,
    useScrollEdgeEffectRef: () => mockRegister,
  },
}));
const metrics = {
  frame: { height: 852, width: 393, x: 0, y: 0 },
  insets: { bottom: 34, left: 0, right: 0, top: 59 },
};
const layout = (height: number) => ({
  nativeEvent: { layout: { height, width: 393, x: 0, y: 0 } },
});

it.each<["GKV" | "PRIVATE_INSURANCE" | "OTHER_INSURANCE_STATUS", string]>([
  ["GKV", "Gesetzlich"],
  ["PRIVATE_INSURANCE", "Privat"],
  ["OTHER_INSURANCE_STATUS", "Anderer Fall"],
])("centers the insurance label, %s value and arrows together", async (insurance, value) => {
  const onInsurance = jest.fn();
  const screen = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <HealthSheet
        insurance={insurance}
        custom={false}
        rate="2,90"
        onInsurance={onInsurance}
        onCustom={jest.fn()}
        onRate={jest.fn()}
        onClose={jest.fn()}
        disabled={false}
      />
    </SafeAreaProvider>,
  );
  const host = screen.getByTestId("insurance-type-host");
  expect(host).toHaveProp("ignoreSafeArea", "container");
  expect(host).toHaveProp("matchContentsVertical", true);
  const menu = within(host).getByTestId("net-pay-native-menu:Versicherungsart");
  const card = within(menu).getByTestId("insurance-type-row");
  expect(card.props.alignment).toBe("center");
  expect(card.props.modifiers).toMatchObject([
    { $type: "padding", vertical: 20 },
    {
      $type: "background",
      shape: "roundedRectangle",
      cornerRadius: 24,
      roundedCornerStyle: "continuous",
    },
    { $type: "contentShape", shape: "rectangle" },
  ]);
  expect(within(card).getByTestId("insurance-type-icon")).toBeTruthy();
  expect(within(card).getByTestId("insurance-type-arrows")).toBeTruthy();
  expect(within(card).getByTestId("insurance-type-label")).toHaveProp("text", "Versicherungsart");
  expect(within(card).getByTestId("insurance-type-value")).toHaveProp("text", value);
  await selectNativeNetPayOption(screen, "Versicherungsart", value);
  expect(onInsurance).not.toHaveBeenCalled();
  const next = insurance === "GKV" ? "Privat" : "Gesetzlich";
  expect(await selectNativeNetPayOption(screen, "Versicherungsart", next)).toBe(true);
  expect(onInsurance).toHaveBeenCalledWith(insurance === "GKV" ? "PRIVATE_INSURANCE" : "GKV");
  const edge = screen.getByTestId("selection-sheet-bottom-edge");
  expect(edge.props).toMatchObject({ edge: "bottom", effect: "soft" });
  expect(within(edge).getByRole("button", { name: "Schließen" })).toBeTruthy();
});

it("keeps the native insurance picker locked when disabled and the bottom inset is zero", async () => {
  const onInsurance = jest.fn();
  const screen = await render(
    <SafeAreaProvider initialMetrics={{ ...metrics, insets: { ...metrics.insets, bottom: 0 } }}>
      <HealthSheet
        insurance="GKV"
        custom={false}
        rate="2,90"
        onInsurance={onInsurance}
        onCustom={jest.fn()}
        onRate={jest.fn()}
        onClose={jest.fn()}
        disabled
      />
    </SafeAreaProvider>,
  );
  const host = screen.getByTestId("insurance-type-host");
  expect(host).toHaveProp("ignoreSafeArea", "container");
  expect(within(host).getByTestId("insurance-type-value")).toHaveProp("text", "Gesetzlich");
  expect(await selectNativeNetPayOption(screen, "Versicherungsart", "Privat")).toBe(true);
  expect(onInsurance).not.toHaveBeenCalled();
});

it("measures title, hint and search together and keeps both soft edges attached while filtering", async () => {
  const screen = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PensionSheet selected="VBL_EAST" onSelect={jest.fn()} onClose={jest.fn()} disabled={false} />
    </SafeAreaProvider>,
  );
  const anchor = screen.getByTestId("soft-scroll-anchor");
  const head = within(anchor);
  expect(head.getByText("Zusatzversorgung")).toBeTruthy();
  expect(head.getByText("Die Kasse steht auf deiner Gehaltsabrechnung.")).toBeTruthy();
  const search = head.getByLabelText("Zusatzversorgung suchen");
  expect(head.getByTestId("soft-scroll-edge").props).toMatchObject({ edge: "top", effect: "soft" });
  const list = screen.getByTestId("selection-sheet-list");
  const footer = screen.getByTestId("selection-sheet-floating-footer");
  const edge = within(footer).getByTestId("selection-sheet-bottom-edge");
  expect(edge.props).toMatchObject({ edge: "bottom", effect: "soft" });
  expect(within(edge).getByRole("button", { name: "Auswahl abbrechen" })).toBeTruthy();
  await fireEvent(list, "layout", layout(624));
  await fireEvent(anchor, "layout", layout(158));
  await fireEvent(footer, "layout", layout(90));
  expect(StyleSheet.flatten(list.props.contentContainerStyle)).toMatchObject({
    paddingTop: 158,
    paddingBottom: 90,
  });
  expect(list.props.scrollIndicatorInsets).toMatchObject({ top: 158, bottom: 90 });
  expect(footer).toHaveStyle({ marginTop: -90 });
  await fireEvent.changeText(search, "Darmstadt");
  expect(screen.getByTestId("selection-sheet-list")).toBe(list);
  expect(within(list).getAllByRole("radio")).toHaveLength(3);
  await fireEvent(anchor, "layout", layout(180));
  await fireEvent(footer, "layout", layout(72));
  expect(StyleSheet.flatten(list.props.contentContainerStyle)).toMatchObject({
    paddingTop: 180,
    paddingBottom: 72,
  });
  expect(footer).toHaveStyle({ marginTop: -72 });
});
