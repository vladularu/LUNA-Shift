import { GlassView } from "expo-glass-effect";
import type { PropsWithChildren } from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type PressableStateCallbackType,
  type ViewProps,
} from "react-native";

import { usePalette } from "@/theme/palette";
import { ACTION_METRICS, CORNER_CURVE, MINIMUM_TOUCH_TARGET, RADII } from "@/theme/tokens";
import { useGlassAppearance } from "./glass-appearance";

export function GlassSurface({
  children,
  style,
  fill,
  tint,
  interactive = false,
  radius = RADII.pill,
  colorScheme,
  ...props
}: PropsWithChildren<
  Pick<ViewProps, "onLayout" | "pointerEvents" | "testID"> & {
    readonly style?: ViewProps["style"];
    readonly fill?: string;
    readonly tint?: string;
    readonly interactive?: boolean;
    readonly radius?: number;
    readonly colorScheme?: "dark" | "light";
  }
>) {
  const palette = usePalette();
  const { nativeGlass } = useGlassAppearance();
  const Surface = nativeGlass ? GlassView : View;
  return (
    <Surface
      {...props}
      {...(nativeGlass
        ? {
            glassEffectStyle: "regular" as const,
            tintColor: tint,
            colorScheme: colorScheme ?? (palette.dark ? "dark" : "light"),
            isInteractive: interactive,
          }
        : {})}
      style={[
        {
          borderRadius: radius,
          borderCurve: CORNER_CURVE,
          borderWidth: nativeGlass ? 0 : StyleSheet.hairlineWidth,
          borderColor: palette.border,
          backgroundColor: nativeGlass ? "transparent" : (fill ?? palette.surface),
        },
        style,
      ]}
    >
      {children}
    </Surface>
  );
}

/** Adapts controls that own their content layout while sharing the action material. */
export function GlassPillPressable({ children, style, ...props }: PressableProps) {
  function actionStyle(state: PressableStateCallbackType) {
    return StyleSheet.flatten(typeof style === "function" ? style(state) : style);
  }

  return (
    <Pressable
      {...props}
      style={(state) => {
        const layout = actionStyle(state);
        const iconOnly = typeof layout?.width === "number" && layout.width === layout.height;
        return [
          layout,
          {
            minHeight: Math.max(ACTION_METRICS.size, Number(layout?.minHeight) || 0),
            minWidth: iconOnly ? ACTION_METRICS.size : MINIMUM_TOUCH_TARGET,
            paddingHorizontal: iconOnly ? 0 : ACTION_METRICS.paddingHorizontal,
            gap: ACTION_METRICS.gap,
            borderRadius: RADII.pill,
            borderCurve: CORNER_CURVE,
            borderWidth: 0,
            backgroundColor: "transparent",
          },
        ];
      }}
    >
      {(state) => {
        const color = actionStyle(state)?.backgroundColor;
        const fill = typeof color === "string" && color !== "transparent" ? color : undefined;
        return (
          <>
            <GlassSurface
              testID="glass-action-surface"
              style={StyleSheet.absoluteFill}
              fill={fill}
              tint={fill}
              pointerEvents="none"
            />
            {typeof children === "function" ? children(state) : children}
          </>
        );
      }}
    </Pressable>
  );
}
