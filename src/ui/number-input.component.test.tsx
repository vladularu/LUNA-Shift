import { describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Keyboard } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ACTION_METRICS, SPACING } from "@/theme/tokens";
import { BackFooterLayout } from "./back-footer-layout";
import { NumberInput, type NumberInputProps } from "./number-input";

async function setup(props: NumberInputProps = {}) {
  const change = jest.fn();
  const screen = await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { width: 393, height: 852, x: 0, y: 0 },
        insets: { bottom: 34, top: 59, left: 0, right: 0 },
      }}
    >
      <BackFooterLayout footerTestID="number-back" onPress={jest.fn()}>
        {() => (
          <NumberInput
            accessibilityLabel="Zulage"
            testID="field"
            keyboardType="decimal-pad"
            value="125,50"
            numberEditor={{ unit: "€", period: "pro Monat" }}
            {...props}
            onChangeText={change}
          />
        )}
      </BackFooterLayout>
    </SafeAreaProvider>,
  );
  const field = screen.getByTestId("field");
  expect(screen.getByTestId("number-back")).toBeTruthy();
  const open = () => fireEvent(field, "focus");
  const key = async (...keys: string[]) => {
    for (const k of keys) await fireEvent.press(screen.getByTestId("luna-key-" + k));
  };
  const apply = async () => {
    await fireEvent.press(screen.getByRole("button", { name: "Übernehmen" }));
    await waitFor(() => expect(screen.queryByTestId("luna-number-sheet")).toBeNull());
  };
  return { screen, field, change, open, key, apply };
}

describe("LUNA numeric editor", () => {
  it("uses the sheet instead of a second keyboard and restores the glass footer on cancel and apply", async () => {
    const { screen, change, field, open, key, apply } = await setup({ selectTextOnFocus: true });
    expect(field.props.selectTextOnFocus).toBe(false);
    expect(field.props.showSoftInputOnFocus).toBe(false);
    await open();
    expect(screen.queryByTestId("number-back")).toBeNull();
    expect(screen.getByText("Zulage")).toHaveStyle({ textAlign: "center" });
    expect(screen.getByText("Zulage").parent).toHaveStyle({
      marginLeft: ACTION_METRICS.size + SPACING.sm,
    });
    expect(screen.getByText("Zulage").parent?.parent).toHaveStyle({ flexDirection: "row" });
    await fireEvent.press(screen.getByText("+ 50 €"));
    expect(screen.getByTestId("luna-number-value")).toHaveTextContent("175,50 €");
    await fireEvent.press(screen.getByTestId("selection-sheet-header-close"));
    await waitFor(() => expect(screen.getByTestId("number-back")).toBeTruthy());
    expect(change).not.toHaveBeenCalled();
    await open();
    await key("1", "2", ",", "3", ",", "5", "9", "delete", "4");
    expect(change).not.toHaveBeenCalled();
    await apply();
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith("12,34");
    expect(screen.getByTestId("number-back")).toBeTruthy();
  });
  it("preserves integer input limits and offers minute increments", async () => {
    const { screen, key, open, apply, change } = await setup({
      keyboardType: "number-pad",
      value: "",
      maxLength: 3,
      numberEditor: { unit: "Min.", steps: [5, 15, 30] },
    });
    await open();
    expect(screen.queryByTestId("luna-key-,")).toBeNull();
    await key("1", "0", "0", "4");
    await fireEvent.press(screen.getByText("+ 15 Min."));
    await apply();
    expect(change).toHaveBeenCalledWith("115");
  });
  it("retains three decimal places and allows clearing optional values", async () => {
    const { screen, open, key, change, apply } = await setup({
      numberEditor: { precision: 3 },
      value: "0,75",
    });
    await open();
    await key(",", "9", "5", "1");
    await apply();
    expect(change).toHaveBeenCalledWith("0,951");
    await open();
    await fireEvent(screen.getByTestId("luna-key-delete"), "longPress");
    await apply();
    expect(change).toHaveBeenLastCalledWith("");
  });
  it("edits a text draft in the notes sheet and only writes on confirm", async () => {
    const { screen, open, change } = await setup({
      keyboardType: "default",
      textEditorTitle: "Name",
      value: "Luna",
      maxLength: 80,
    });
    await open();
    const field = () => screen.getByLabelText("Name");
    expect(field().props.maxLength).toBe(80);
    await fireEvent.changeText(field(), "Test");
    expect(change).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Abbrechen"));
    expect(change).not.toHaveBeenCalled();
    await open();
    expect(field()).toHaveDisplayValue("Luna");
    await fireEvent.changeText(field(), "Neu");
    await fireEvent.press(screen.getByLabelText("Name übernehmen"));
    expect(change).toHaveBeenCalledWith("Neu");
    expect(screen.queryByTestId("entry-text-sheet")).toBeNull();
  });
  it("leaves text fields native and restores the footer after the system keyboard closes", async () => {
    const listen = jest.spyOn(Keyboard, "addListener");
    try {
      const { field, screen, open } = await setup({ keyboardType: "default" });
      await open();
      expect(field.props.showSoftInputOnFocus).not.toBe(false);
      expect(screen.queryByTestId("luna-number-sheet")).toBeNull();
      const emit = (event: string) => {
        const entry = listen.mock.calls.find(([name]) => name === event);
        if (!entry) throw Error(event);
        (entry[1] as () => void)();
      };
      await act(() => emit("keyboardWillShow"));
      expect(screen.queryByTestId("number-back")).toBeNull();
      await act(() => emit("keyboardDidHide"));
      expect(screen.getByTestId("number-back")).toBeTruthy();
    } finally {
      listen.mockRestore();
    }
  });
});
