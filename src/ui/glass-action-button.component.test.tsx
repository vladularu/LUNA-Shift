import { expect, it, jest } from "@jest/globals";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, type ViewProps } from "react-native";
import { DARK_PALETTE, LIGHT_PALETTE } from "@/theme/palette-values";
import { GlassActionButton } from "./glass-action-button";

jest.mock("expo-glass-effect", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    GlassView: (props: ViewProps) => <View {...props} testID="native-material" />,
    isGlassEffectAPIAvailable: () => true,
    isLiquidGlassAvailable: () => true,
  };
});

it("blocks presses and glass interaction while an action is busy", async () => {
  const onPress = jest.fn();
  const screen = await render(<GlassActionButton label="Backup" busy onPress={onPress} />);
  expect(screen.getByTestId("native-material")).toHaveProp("isInteractive", false);
  await fireEvent.press(screen.getByRole("button", { name: "Backup" }));
  expect(onPress).not.toHaveBeenCalled();
  await screen.rerender(<GlassActionButton label="Backup" onPress={onPress} />);
  expect(screen.getByTestId("native-material")).toHaveProp("isInteractive", true);
  await fireEvent.press(screen.getByRole("button", { name: "Backup" }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it.each([LIGHT_PALETTE, DARK_PALETTE])(
  "uses the requested palette for both native glass and its label ($dark)",
  async (palette) => {
    const colorScheme = palette.dark ? "dark" : "light";
    const scheme = jest
      .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
      .mockReturnValue(palette.dark ? "light" : "dark");
    try {
      const screen = await render(
        <GlassActionButton colorScheme={colorScheme} label="Abbrechen" onPress={jest.fn()} />,
      );
      expect(screen.getByTestId("native-material")).toHaveProp("colorScheme", colorScheme);
      expect(screen.getByText("Abbrechen")).toHaveStyle({ color: palette.text });
    } finally {
      scheme.mockRestore();
    }
  },
);

it("keeps the action available when the user reduces transparency", async () => {
  const preference = jest
    .spyOn(AccessibilityInfo, "isReduceTransparencyEnabled")
    .mockResolvedValue(true);
  try {
    const onPress = jest.fn();
    const screen = await render(<GlassActionButton label="Backup" onPress={onPress} />);
    await waitFor(() => expect(screen.queryByTestId("native-material")).toBeNull());
    await fireEvent.press(screen.getByRole("button", { name: "Backup" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  } finally {
    preference.mockRestore();
  }
});

it.each([LIGHT_PALETTE, DARK_PALETTE])(
  "preserves the action colors on glass and opaque surfaces ($dark)",
  async (palette) => {
    const preference = jest
      .spyOn(AccessibilityInfo, "isReduceTransparencyEnabled")
      .mockResolvedValue(false);
    const renderAction = () =>
      render(
        <GlassActionButton
          backgroundColor={palette.primary}
          foregroundColor={palette.onPrimary}
          label="Bericht exportieren"
          onPress={jest.fn()}
        />,
      );
    try {
      const glass = await renderAction();
      expect(glass.getByTestId("native-material")).toHaveProp("tintColor", palette.primary);
      expect(glass.getByText("Bericht exportieren")).toHaveStyle({ color: palette.onPrimary });
      await glass.unmount();
      preference.mockResolvedValue(true);
      const opaque = await renderAction();
      await waitFor(() => expect(opaque.queryByTestId("native-material")).toBeNull());
      expect(opaque.root).toHaveStyle({ backgroundColor: palette.primary });
      expect(opaque.getByText("Bericht exportieren")).toHaveStyle({ color: palette.onPrimary });
    } finally {
      preference.mockRestore();
    }
  },
);
