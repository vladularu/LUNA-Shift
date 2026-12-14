import { beforeEach, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";
import { Platform } from "react-native";

import AppIconScreen from "../../../app/app-icon";
import { appIconAppearances } from "@/theme/app-icon";
import { getCurrentIcon, setIcon, supportsAlternateIcons } from "./app-icon";
import { AppIconRow } from "./app-icon-screen";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: (effect: () => void) => {
    const React = jest.requireActual<typeof import("react")>("react");
    React.useEffect(effect, [effect]);
  },
}));
jest.mock("./app-icon", () => ({
  getCurrentIcon: jest.fn(),
  setIcon: jest.fn(),
  supportsAlternateIcons: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supportsAlternateIcons).mockResolvedValue(true);
  jest.mocked(getCurrentIcon).mockResolvedValue("ls");
  jest.mocked(setIcon).mockResolvedValue(undefined);
});

it("shows the native choice in More and links to the picker", async () => {
  jest.mocked(getCurrentIcon).mockResolvedValue("calendar");
  const screen = await render(<AppIconRow />);
  expect(screen.getByText("Kalender")).toBeTruthy();
  await fireEvent.press(screen.getByText("App-Symbol"));
  expect(router.push).toHaveBeenCalledWith("/app-icon");
});

it("hides the row when native support is missing and blocks direct entry", async () => {
  jest.mocked(supportsAlternateIcons).mockResolvedValue(false);
  const screen = await render(<AppIconRow />);
  expect(screen.queryByText("App-Symbol")).toBeNull();
  await screen.rerender(<AppIconScreen />);
  expect(screen.getByText(/kein Symbolwechsel/)).toBeTruthy();
  expect(getCurrentIcon).not.toHaveBeenCalled();
});

it("skips the native module on Android", async () => {
  const os = jest.replaceProperty(Platform, "OS", "android");
  try {
    const screen = await render(<AppIconRow />);
    expect(screen.queryByText("App-Symbol")).toBeNull();
    expect(supportsAlternateIcons).not.toHaveBeenCalled();
  } finally {
    os.restore();
  }
});

it("switches all three motifs, including reverting to the primary icon", async () => {
  const screen = await render(<AppIconScreen />);
  const button = (name: string) => screen.getByRole("button", { name });
  expect(button("LS")).toBeSelected();
  await fireEvent.press(button("LS"));
  expect(setIcon).not.toHaveBeenCalled();
  for (const [id, label] of [
    ["moon", "Mond"],
    ["calendar", "Kalender"],
    ["ls", "LS"],
  ]) {
    await fireEvent.press(button(label));
    expect(setIcon).toHaveBeenLastCalledWith(id);
    expect(button(label)).toBeSelected();
    for (const appearance of [
      "Hell",
      "Dunkel",
      "Transparent hell",
      "Transparent dunkel",
      "Eingefärbt",
    ]) {
      await fireEvent.press(button(label + " · " + appearance));
      expect(screen.getByText(appearance)).toBeTruthy();
      await fireEvent.press(button("Schließen"));
    }
  }
  expect(setIcon).toHaveBeenCalledTimes(3);
  await fireEvent.press(button("Zurück"));
  expect(router.back).toHaveBeenCalled();
});

it.each([
  ["Transparent hell", appIconAppearances.clearLight.lsBackgroundColor],
  ["Transparent dunkel", appIconAppearances.clearDark.lsBackgroundColor],
])(
  "shows a white LS in the %s thumbnail and enlarged preview",
  async (appearance, backgroundColor) => {
    const screen = await render(<AppIconScreen />);
    const button = screen.getByRole("button", { name: "LS · " + appearance });
    const [thumbnail] = button.queryAll((node) => node.props.source != null);
    expect(thumbnail).toHaveStyle({ tintColor: "#FFFFFF" });
    expect(thumbnail.parent).toHaveStyle({ backgroundColor });
    await fireEvent.press(button);
    const dialog = screen.getByText(appearance).parent!;
    const [enlarged] = dialog.queryAll((node) => node.props.source != null);
    expect(enlarged).toHaveStyle({ tintColor: "#FFFFFF" });
    expect(enlarged.parent).toHaveStyle({ backgroundColor });
  },
);

it("keeps the previous selection on failure and refuses overlapping requests", async () => {
  let rejectChange!: () => void;
  jest.mocked(setIcon).mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        rejectChange = reject;
      }),
  );
  const screen = await render(<AppIconScreen />);
  await fireEvent.press(screen.getByText("Mond"));
  expect(screen.getByRole("button", { name: "Kalender" })).toBeDisabled();
  await fireEvent.press(screen.getByText("Kalender"));
  expect(setIcon).toHaveBeenCalledTimes(1);
  await act(async () => rejectChange());
  expect(screen.getByText(/nicht geändert/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "LS" })).toBeSelected();
  await fireEvent.press(screen.getByText("Mond"));
  expect(screen.queryByText(/nicht geändert/)).toBeNull();
});

it("retries a failed native read", async () => {
  jest.mocked(getCurrentIcon).mockRejectedValueOnce(new Error("unavailable"));
  const screen = await render(<AppIconScreen />);
  await fireEvent.press(screen.getByText("Erneut versuchen"));
  expect(screen.getByRole("button", { name: "LS" })).toBeSelected();
});
