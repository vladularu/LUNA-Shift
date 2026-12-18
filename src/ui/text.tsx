import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import {
  createContext,
  forwardRef,
  useContext,
  type ComponentRef,
  type PropsWithChildren,
} from "react";
import {
  Platform,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from "react-native";

import Animated from "react-native-reanimated";
import { AppearanceTransition, textTransition } from "@/theme/appearance-transition";
import { APP_FONT_FAMILY } from "@/theme/app-font";
import { COMPACT_TEXT_MAX_SCALE, DYNAMIC_TYPE } from "@/theme/typography";

// One dimensions listener for the entire tree, including mounted tabs.
const FontScaleContext = createContext(1);

export function DynamicTypeProvider({ children }: PropsWithChildren) {
  const { fontScale } = useLunaWindowDimensions();
  return <FontScaleContext.Provider value={fontScale}>{children}</FontScaleContext.Provider>;
}

export function useTextScale() {
  return useContext(FontScaleContext);
}

// Calendar transitions must measure the exact same size as the day labels.
export function useCompactTextScale() {
  const { fontScale } = useLunaWindowDimensions();
  return Platform.OS === "ios" ? 1 : Math.min(fontScale, COMPACT_TEXT_MAX_SCALE);
}

export type Text = ComponentRef<typeof NativeText>;
export type TextInput = ComponentRef<typeof NativeTextInput>;

// iOS has no minimum font multiplier. Apply both bounds once, keeping
// inherited sizes implicit so nested text never scales a second time.
export function iosTextMetrics(style: TextStyle | undefined, scale: number): TextStyle | undefined {
  if (Platform.OS !== "ios" || scale === 1) return undefined;
  const { fontSize, lineHeight } = style ?? {};
  return {
    ...(typeof fontSize === "number" && { fontSize: fontSize * scale }),
    ...(typeof lineHeight === "number" && { lineHeight: lineHeight * scale }),
  };
}

function fontStyle(style: TextProps["style"], scale: number): TextStyle {
  const resolved = StyleSheet.flatten(style);
  const family = resolved?.fontFamily;
  return {
    ...iosTextMetrics(resolved, scale),
    fontFamily: family && !family.startsWith("Inter-") ? family : APP_FONT_FAMILY,
  };
}

// Preserve native props, refs, weight, italics, accessibility and Dynamic Type.
// Legacy Inter overrides use the same system font as the rest of the app.
// The native component contract uses the same name for its value and ref type.
// eslint-disable-next-line @typescript-eslint/no-redeclare
export const Text = forwardRef<ComponentRef<typeof NativeText>, TextProps>(function DesignText(
  { style, ...props },
  ref,
) {
  const fontScale = useTextScale();
  const fixed =
    props.allowFontScaling === false || props.maxFontSizeMultiplier === COMPACT_TEXT_MAX_SCALE;
  const font = fontStyle(style, fixed ? 1 : fontScale);
  const scales =
    props.allowFontScaling !== false &&
    !props.maxFontSizeMultiplier &&
    font.fontFamily === APP_FONT_FAMILY;
  const nativeMetrics = scales && fontScale >= DYNAMIC_TYPE.nativeLineMetrics;
  // Re-measure leaf labels when returning from iOS Settings. Never remount
  // interactive descendants or an editor when the preferred size changes.
  const leaf = typeof props.children === "string" || typeof props.children === "number";
  const fade = useContext(AppearanceTransition) && leaf;
  const Label = fade ? Animated.Text : NativeText;
  return (
    <Label
      key={scales && leaf ? fontScale : undefined}
      ref={ref}
      lineBreakStrategyIOS={nativeMetrics ? "standard" : undefined}
      {...props}
      allowFontScaling={Platform.OS === "ios" ? false : props.allowFontScaling}
      style={[style, font, nativeMetrics && { lineHeight: undefined }, fade && textTransition]}
    />
  );
});

// eslint-disable-next-line @typescript-eslint/no-redeclare
export const TextInput = Object.assign(
  forwardRef<ComponentRef<typeof NativeTextInput>, TextInputProps>(function DesignTextInput(
    { style, hitSlop = 2, ...props },
    ref,
  ) {
    const fontScale = useTextScale();
    return (
      <NativeTextInput
        ref={ref}
        {...props}
        hitSlop={hitSlop}
        allowFontScaling={Platform.OS === "ios" ? false : props.allowFontScaling}
        style={[style, fontStyle(style, props.allowFontScaling === false ? 1 : fontScale)]}
      />
    );
  }),
  { State: NativeTextInput.State },
);
