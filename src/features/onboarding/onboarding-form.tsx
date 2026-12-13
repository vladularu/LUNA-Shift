import { MONDGLAS as M, useOnboardingPalette } from "@/theme/onboarding";
import { useRef, useLayoutEffect, useState, type RefObject } from "react";
import { GlassActionButton } from "@/ui/glass-action-button";
import { Check, Info } from "lucide-react-native";
import {
  Keyboard,
  Platform,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ScrollView,
} from "react-native";
import { Text } from "@/ui/text";

// Keep the check in the keyboard-avoiding layout. A recycled iOS TextInput
// can lose its native accessory binding when the same form is opened again.
export function NumberAccessory() {
  const p = useOnboardingPalette();
  const [visible, setVisible] = useState(() => Keyboard.isVisible());
  useLayoutEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", () => setVisible(true));
    const hide = Keyboard.addListener("keyboardWillHide", () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  if (!visible) return null;
  return (
    <View style={form.accessory}>
      <GlassActionButton
        iconOnly
        colorScheme="light"
        label="Tastatur schließen"
        accessibilityHint="Deine Eingabe bleibt erhalten. Du bleibst auf dieser Seite."
        icon={<Check size={22} strokeWidth={2} color={p.text} accessible={false} />}
        onPress={Keyboard.dismiss}
        testID="onboarding-dismiss-keyboard"
      />
    </View>
  );
}

// The viewport already excludes the keyboard and fixed actions. The content
// origin includes any overlap from the native scroll edge behind the header.
export function numberScrollOffset(top: number, height: number, available: number) {
  return Math.max(0, Math.min(top, top + height - available));
}

export function useNumberKeyboard(
  scroll: RefObject<ScrollView | null>,
  reduced: boolean,
  page: string,
) {
  const content = useRef<View>(null);
  const group = useRef<View>(null);
  const layout = useRef({ height: 0, top: 0, focused: false });

  useLayoutEffect(() => {
    layout.current.focused = false;
  }, [page]);
  function reveal() {
    const area = group.current;
    const container = content.current;
    if (!area || !container || !layout.current.focused || !layout.current.height) return;
    area.measureLayout(container, (_, top, _width, height) => {
      if (!layout.current.focused || area !== group.current) return;
      const available = layout.current.height - layout.current.top - 14;
      // Keep the input first if a larger text size makes the presets wrap.
      scroll.current?.scrollTo({
        y: numberScrollOffset(top, height, available),
        animated: !reduced,
      });
    });
  }

  return {
    content: {
      ref: content,
      collapsable: false,
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        layout.current.top = nativeEvent.layout.y;
        reveal();
      },
    },
    onViewportLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      layout.current.height = nativeEvent.layout.height;
      reveal();
    },
    field: {
      group: { ref: group, collapsable: false, onLayout: reveal },
      input: {
        keyboardType: "decimal-pad" as const,
        ...(Platform.OS === "ios"
          ? {
              keyboardAppearance: "light" as const,
              selectTextOnFocus: true,
              onFocus: () => {
                layout.current.focused = true;
                if (Keyboard.isVisible()) reveal();
              },
              onBlur: () => {
                layout.current.focused = false;
              },
            }
          : { returnKeyType: "done" as const }),
      },
    },
  };
}

export type NumberField = ReturnType<typeof useNumberKeyboard>["field"];

export function FormInfo({ text }: { readonly text: string }) {
  const p = useOnboardingPalette();
  return (
    <View style={form.info}>
      <Info size={18} strokeWidth={1.7} color={p.muted} accessible={false} />
      <Text style={[form.caption, form.infoText, { color: p.muted }]}>{text}</Text>
    </View>
  );
}

export const form = StyleSheet.create({
  accessory: { alignItems: "flex-end", paddingRight: M.inset.row, paddingBottom: 4 },
  title: {
    fontSize: M.font.form,
    lineHeight: M.line.form,
    letterSpacing: -1.55,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: M.font.subtitle,
    lineHeight: M.line.body,
    letterSpacing: -0.3,
    marginTop: 8,
    marginBottom: 14,
  },
  panel: { paddingHorizontal: M.inset.number },
  numberRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  number: {
    fontSize: M.font.hours,
    fontWeight: "700",
    letterSpacing: -2.8,
    flexShrink: 1,
    minHeight: 74,
    padding: 0,
  },
  unit: {
    fontSize: M.font.option,
    lineHeight: M.line.option,
    letterSpacing: -0.25,
    fontWeight: "500",
  },
  caption: { fontSize: M.font.caption, lineHeight: M.line.note, letterSpacing: -0.25 },
  info: { flexDirection: "row", alignItems: "flex-start", gap: 9, paddingTop: 1 },
  infoText: { flex: 1 },
  pill: { borderWidth: 1, borderRadius: M.radius.pill },
  option: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
