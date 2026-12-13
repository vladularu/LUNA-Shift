import { expect, it, jest } from "@jest/globals";
import { fireEvent, render, within } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "@/ui/text";
import { FlowPage } from "./flow-layout";

jest.mock("@/ui/native-scroll-edge", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  const ctx = React.createContext(false);
  return {
    nativeScrollEdge: {
      ScrollEdgeEffectProvider: ({ children }: PropsWithChildren) =>
        React.createElement(ctx.Provider, { value: true }, children),
      useScrollEdgeEffectRef: () => {
        if (!React.useContext(ctx)) throw Error("Missing scroll provider");
        return jest.fn();
      },
      ScrollEdgeEffect: ({
        edge,
        effect,
        style,
        children,
      }: PropsWithChildren<{
        edge: string;
        effect: string;
        style?: import("react-native").ViewProps["style"];
      }>) => React.createElement(View, { testID: edge + "-" + effect, style }, children),
    },
  };
});
it("places the shared glass back button and footer on separate soft edges of the scroll page", async () => {
  const s = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 59, bottom: 34, left: 0, right: 0 }}>
      <FlowPage
        title="Sonderregelungen"
        pageKey="series"
        onBack={() => {}}
        footer={<Text>Weiter</Text>}
      >
        <Text>Arbeitstage am Stück</Text>
      </FlowPage>
    </SafeAreaInsetsContext.Provider>,
  );
  expect(s.getByTestId("top-soft")).toContainElement(s.getByLabelText("Zurück"));
  expect(s.getByTestId("bottom-soft")).toContainElement(s.getByText("Weiter"));
  expect(s.getByText("Arbeitstage am Stück")).toBeVisible();
});

it("adds an overview back action on the bottom soft edge and keeps the header arrow", async () => {
  const onBack = jest.fn();
  const screen = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 59, bottom: 34, left: 0, right: 0 }}>
      <FlowPage title="Dienstplan-Check" pageKey="overview" onBack={onBack} backInFooter>
        <Text>Deine Betriebsregeln</Text>
      </FlowPage>
    </SafeAreaInsetsContext.Provider>,
  );

  expect(screen.getByTestId("top-soft")).toHaveStyle({ position: "absolute", top: 0 });
  expect(screen.getByTestId("bottom-soft")).toHaveStyle({ position: "absolute", bottom: 0 });
  const header = within(screen.getByTestId("top-soft"));
  const footer = within(screen.getByTestId("bottom-soft"));
  await fireEvent.press(header.getByRole("button", { name: "Zurück" }));
  await fireEvent.press(footer.getByRole("button", { name: "Zurück" }));
  expect(onBack).toHaveBeenCalledTimes(2);
});
