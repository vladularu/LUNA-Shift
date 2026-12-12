import { createRef } from "react";
import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform, TextInput as NativeTextInput } from "react-native";

import { DynamicTypeProvider, Text, TextInput } from "@/ui/text";
import { lunaFontScale } from "@/ui/use-luna-window-dimensions";

describe("System native text", () => {
  it.each([
    [0.8, 1],
    [1, 1],
    [1.06, 1.06],
    [1.118, 1.118],
    [1.12, 1.12],
    [3.1, 1.12],
    [NaN, 1],
  ])("bounds iOS scale %s at %s", (raw, expected) => {
    expect(lunaFontScale(raw)).toBe(expected);
  });

  it("keeps other platforms on native sizing", async () => {
    const os = jest.replaceProperty(Platform, "OS", "android");
    try {
      expect(lunaFontScale(3.1)).toBe(3.1);
      expect(lunaFontScale(0.85)).toBe(0.85);
      await render(<Text style={{ fontSize: 17 }}>Android</Text>);
      expect(screen.getByText("Android").props.allowFontScaling).not.toBe(false);
    } finally {
      os.restore();
    }
  });
  it("remeasures mounted labels on scale changes without replacing inputs or compact glyphs", async () => {
    const dimensions = jest.spyOn(
      jest.requireActual<typeof import("react-native")>("react-native"),
      "useWindowDimensions",
    );
    const view = (fontScale: number) => {
      dimensions.mockReturnValue({ width: 393, height: 852, scale: 3, fontScale });
      return (
        <DynamicTypeProvider>
          <Text style={{ fontSize: 17, lineHeight: 22 }} maxFontSizeMultiplier={0}>
            Spät
          </Text>
          <Text style={{ lineHeight: 15 }} maxFontSizeMultiplier={2}>
            Mo
          </Text>
          <TextInput testID="editor" style={{ fontSize: 16, lineHeight: 20 }} defaultValue="LUNA" />
        </DynamicTypeProvider>
      );
    };
    try {
      const result = await render(view(1));
      const editor = screen.getByTestId("editor");
      const regular = screen.getByText("Spät");
      expect(regular).toHaveStyle({ lineHeight: 22 });
      for (const scale of [1.118, 1.3, 3.1]) {
        await result.rerender(view(scale));
        const label = screen.getByText("Spät");
        expect(label).not.toBe(regular);
        const effective = Math.min(scale, 1.12);
        expect(label).toHaveStyle({ fontSize: 17 * effective, lineHeight: 22 * effective });
        expect(label.props.allowFontScaling).toBe(false);
        expect(editor.props.allowFontScaling).toBe(false);
        expect(editor).toHaveStyle({ fontSize: 16 * effective, lineHeight: 20 * effective });
        expect(label.props.maxFontSizeMultiplier).toBe(0);
        expect(screen.getByText("Mo")).toHaveStyle({ lineHeight: 15 });
        expect(screen.getByTestId("editor")).toBe(editor);
      }
      await result.rerender(view(0.8));
      expect(screen.getByText("Spät")).toHaveStyle({ lineHeight: 22 });
    } finally {
      dimensions.mockRestore();
    }
  });

  it("resolves the final style weight while retaining text and accessibility", async () => {
    await render(
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={0}
        selectable
        style={[{ fontWeight: "400", fontSize: 18 }, { fontWeight: "600" }]}
      >
        Schicht bearbeiten
      </Text>,
    );
    const heading = screen.getByRole("header");
    expect(heading).toHaveStyle({ fontFamily: "System", fontSize: 18, fontWeight: "600" });
    expect(heading.props.selectable).toBe(true);
    expect(heading.props.maxFontSizeMultiplier).toBe(0);
  });

  it("preserves input callbacks, refs and the existing keyboard bridge", async () => {
    const onChangeText = jest.fn();
    const inputRef = createRef<TextInput>();
    await render(
      <TextInput
        ref={inputRef}
        accessibilityLabel="Notiz"
        onChangeText={onChangeText}
        style={{ fontWeight: "500" }}
        value=""
      />,
    );
    const input = screen.getByLabelText("Notiz");
    await fireEvent.changeText(input, "Spätdienst");
    expect(onChangeText).toHaveBeenCalledWith("Spätdienst");
    expect(input).toHaveStyle({ fontFamily: "System", fontWeight: "500" });
    expect(inputRef.current).not.toBeNull();
    expect(TextInput.State).toBe(NativeTextInput.State);
  });

  it("replaces legacy Inter overrides while preserving italics and custom fonts", async () => {
    await render(
      <>
        <Text style={{ fontFamily: "Inter-SemiBold", fontWeight: "600", fontStyle: "italic" }}>
          Hinweis
        </Text>
        <Text style={{ fontFamily: "CustomSymbols" }}>Symbol</Text>
      </>,
    );
    expect(screen.getByText("Hinweis")).toHaveStyle({
      fontFamily: "System",
      fontWeight: "600",
      fontStyle: "italic",
    });
    expect(screen.getByText("Symbol")).toHaveStyle({ fontFamily: "CustomSymbols" });
  });
});
