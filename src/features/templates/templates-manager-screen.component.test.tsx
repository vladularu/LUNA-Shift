import { fireEvent, render, within } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { router } from "expo-router";
import { Platform, StyleSheet } from "react-native";

import { TemplatesManagerScreen } from "@/features/templates/templates-manager-screen";
import { LIGHT_PALETTE } from "@/theme/palette-values";
import { RADII } from "@/theme/tokens";
import { FeedbackProvider } from "@/ui/feedback";
import { DynamicTypeProvider } from "@/ui/text";

const mockMoveTemplate = jest.fn<() => Promise<void>>();
const mockRemoveTemplate = jest.fn<() => Promise<void>>();
let mockFontScale = 1;

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }),
}));

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: { Screen: () => null },
  useFocusEffect: (effect: () => void) => effect(),
}));

jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftStatus: () => ({ error: null, ready: true, reload: jest.fn() }),
  usePflegeShiftTemplates: () => ({
    templates: [
      {
        id: "early",
        name: "Früh",
        type: "EARLY",
        startTime: "06:00",
        endTime: "14:00",
        breakMinutes: 30,
        color: "#7954C7",
        symbol: "F",
        sortOrder: 10,
        revision: 1,
        deletedAt: null,
      },
      {
        id: "late",
        name: "Spät",
        type: "LATE",
        startTime: "14:00",
        endTime: "22:00",
        breakMinutes: 30,
        color: "#C94D5C",
        symbol: "S",
        sortOrder: 20,
        revision: 1,
        deletedAt: null,
      },
    ],
    moveTemplateToIndex: mockMoveTemplate,
    removeTemplate: mockRemoveTemplate,
  }),
}));

const mockPush = jest.mocked(router.push);

describe("TemplatesManagerScreen", () => {
  beforeEach(() => {
    mockFontScale = 1;
    mockPush.mockClear();
    mockMoveTemplate.mockClear();
    mockRemoveTemplate.mockClear();
  });

  it("opens a template directly when its row is pressed", async () => {
    const screen = await render(
      <FeedbackProvider>
        <TemplatesManagerScreen />
      </FeedbackProvider>,
    );

    await fireEvent.press(screen.getByText("Früh"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/template-editor",
      params: { id: "early" },
    });
    expect(screen.queryByText("Meine Dienste")).toBeNull();
    expect(screen.getByTestId("templates-manager-scroll").props.contentContainerStyle).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ width: "100%", maxWidth: 560, alignSelf: "center" }),
      ]),
    );
    expect(screen.getByTestId("template-manager-list")).toHaveStyle({
      borderRadius: RADII.card,
    });
    expect(screen.getByTestId("template-manager-row-early")).toHaveStyle({ minHeight: 68 });
    expect(screen.getByTestId("template-manager-row-early-badge")).toHaveStyle({
      width: 30,
      height: 30,
      borderRadius: RADII.pill,
    });
    expect(screen.queryByRole("button", { name: "Früh bearbeiten" })).toBeNull();
    expect(screen.queryByTestId("template-manager-add-button")).toBeNull();
    expect(screen.getByTestId("template-manager-add-row")).toHaveStyle({ minHeight: 64 });
    await fireEvent.press(screen.getByRole("button", { name: "Neue Dienstvorlage erstellen" }));
    expect(mockPush).toHaveBeenCalledWith("/template-editor");
  });

  it("preserves row typography, badges and card appearance while swapping edit chevrons for drag handles", async () => {
    const screen = await render(
      <FeedbackProvider>
        <TemplatesManagerScreen />
      </FeedbackProvider>,
    );
    const title = StyleSheet.flatten(screen.getByText("Früh").props.style);
    const subtitle = StyleSheet.flatten(
      screen.getByText("06:00–14:00 · 30 Min. Pause").props.style,
    );
    const row = StyleSheet.flatten(screen.getByTestId("template-manager-row-early").props.style);
    const badge = StyleSheet.flatten(
      screen.getByTestId("template-manager-row-early-badge").props.style,
    );
    const card = StyleSheet.flatten(screen.getByTestId("template-manager-list").props.style);
    expect(
      screen.getByTestId("template-manager-row-early-edit", { includeHiddenElements: true }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Vorlagen sortieren" }));
    const hidden = { includeHiddenElements: true };
    expect(StyleSheet.flatten(screen.getByText("Früh", hidden).props.style)).toEqual(title);
    expect(
      StyleSheet.flatten(screen.getByText("06:00–14:00 · 30 Min. Pause", hidden).props.style),
    ).toEqual(subtitle);
    expect(
      StyleSheet.flatten(screen.getByTestId("template-manager-row-early", hidden).props.style),
    ).toEqual(row);
    expect(
      StyleSheet.flatten(
        screen.getByTestId("template-manager-row-early-badge", hidden).props.style,
      ),
    ).toEqual(badge);
    expect(screen.getByTestId("template-manager-sort")).toHaveStyle({
      ...card,
      overflow: "visible",
    });
    expect(screen.getByTestId("template-manager-sort")).toHaveStyle({ height: 138 });
    expect(screen.getByTestId("template-manager-sort-row-early")).toHaveStyle({
      paddingHorizontal: 0,
      paddingVertical: 0,
      borderTopWidth: 0,
    });
    expect(screen.queryByTestId("template-manager-row-early-edit", hidden)).toBeNull();
    expect(screen.getByTestId("template-manager-row-early-drag", hidden)).toBeTruthy();
    await fireEvent.press(screen.getByText("Früh", hidden));
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Sortieren beenden" }));
    await fireEvent.press(screen.getByTestId("template-manager-row-early-edit", hidden));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("uses the accent sort toggle and confines move actions to sort mode", async () => {
    const screen = await render(
      <FeedbackProvider>
        <TemplatesManagerScreen />
      </FeedbackProvider>,
    );

    expect(screen.queryByRole("button", { name: "Nach unten" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Vorlagen sortieren" }));
    expect(screen.getByTestId("template-manager-sort-button").parent).toHaveStyle({
      backgroundColor: LIGHT_PALETTE.sortAction,
    });
    expect(screen.queryByTestId("template-manager-add-row")).toBeNull();
    await fireEvent(screen.getByTestId("template-manager-sort-row-early"), "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
    expect(mockMoveTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: "early" }), 1);
    await fireEvent.press(screen.getByRole("button", { name: "Sortieren beenden" }));
    expect(screen.getByTestId("template-manager-add-row")).toBeVisible();
  });

  it("reserves wrapped text height for sortable rows at large Dynamic Type sizes", async () => {
    mockFontScale = 3.1;
    const os = jest.replaceProperty(Platform, "OS", "android");
    try {
      const screen = await render(
        <FeedbackProvider>
          <DynamicTypeProvider>
            <TemplatesManagerScreen />
          </DynamicTypeProvider>
        </FeedbackProvider>,
      );

      await fireEvent.press(screen.getByRole("button", { name: "Vorlagen sortieren" }));

      const rowHeight = StyleSheet.flatten(
        screen.getByTestId("template-manager-sort-row-early").props.style,
      ).minHeight;
      expect(rowHeight).toBeGreaterThan(68);
      expect(screen.getByText("Früh", { includeHiddenElements: true })).toHaveProp(
        "maxFontSizeMultiplier",
        0,
      );
    } finally {
      os.restore();
    }
  });

  it("keeps regular template rows intrinsically sized at large Dynamic Type sizes", async () => {
    mockFontScale = 3.1;
    const os = jest.replaceProperty(Platform, "OS", "android");
    try {
      const screen = await render(
        <FeedbackProvider>
          <DynamicTypeProvider>
            <TemplatesManagerScreen />
          </DynamicTypeProvider>
        </FeedbackProvider>,
      );

      const row = screen.getByTestId("template-manager-row-early");
      expect(row).toHaveStyle({ minHeight: 68 });
      expect(row).not.toHaveStyle({ height: 68 });
      for (const text of [
        screen.getByText("Früh"),
        screen.getByText("06:00–14:00 · 30 Min. Pause"),
      ]) {
        expect(StyleSheet.flatten(text.props.style).lineHeight).toBeUndefined();
        expect(text).toHaveProp("maxFontSizeMultiplier", 0);
      }
    } finally {
      os.restore();
    }
  });

  it("keeps sortable row estimates at the supported iOS font bound", async () => {
    mockFontScale = 1.12;
    const os = jest.replaceProperty(Platform, "OS", "ios");
    try {
      const screen = await render(
        <FeedbackProvider>
          <DynamicTypeProvider>
            <TemplatesManagerScreen />
          </DynamicTypeProvider>
        </FeedbackProvider>,
      );

      await fireEvent.press(screen.getByRole("button", { name: "Vorlagen sortieren" }));

      expect(screen.getByTestId("template-manager-sort-row-early")).toHaveStyle({ minHeight: 68 });
    } finally {
      os.restore();
    }
  });

  it("has one editing action per template row without inline deletion", async () => {
    const screen = await render(
      <FeedbackProvider>
        <TemplatesManagerScreen />
      </FeedbackProvider>,
    );

    for (const id of ["early", "late"]) {
      expect(
        within(screen.getByTestId(`template-manager-row-${id}`)).getAllByRole("button"),
      ).toHaveLength(1);
    }
    expect(screen.queryByRole("button", { name: "Früh bearbeiten" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Spät bearbeiten" })).toBeNull();
    await fireEvent.press(
      within(screen.getByTestId("template-manager-row-early")).getByRole("button"),
    );

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/template-editor",
      params: { id: "early" },
    });
    expect(screen.queryByRole("button", { name: "Löschen" })).toBeNull();
    expect(mockRemoveTemplate).not.toHaveBeenCalled();
  });
});
