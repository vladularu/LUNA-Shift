import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import type { ComponentProps } from "react";
import { Pressable, View } from "react-native";
import { LiquidTrack } from "./liquid-track";

import { usePalette } from "@/theme/palette";

import { CORNER_CURVE, MINIMUM_TOUCH_TARGET, SELECTION_METRICS, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import Ionicons from "@/ui/icon";
import { Text } from "@/ui/text";
import { GlassSurface } from "@/ui/glass-surface";

type SelectionItem<T extends string> = {
  readonly value: T;
  readonly label: string;
  readonly icon?: ComponentProps<typeof Ionicons>["name"];
  readonly selectedIcon?: ComponentProps<typeof Ionicons>["name"];
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
};

export type SelectionControlProps<T extends string = string> = {
  readonly items: readonly SelectionItem<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
  readonly stacked?: boolean;
  readonly density?: "regular" | "compact";
  readonly kind?: "setting" | "view";
  readonly highContrast?: boolean;
  readonly centered?: boolean;
  readonly accessibilityLabel?: string;
  readonly testID?: string;
};

export function SelectionControl<T extends string>({
  items,
  value,
  onChange,
  disabled = false,
  stacked = false,
  density = "regular",
  kind = "setting",
  highContrast = false,
  centered = false,
  accessibilityLabel,
  testID,
}: SelectionControlProps<T>) {
  const palette = usePalette();
  const { width, fontScale } = useLunaWindowDimensions();
  const vertical =
    stacked ||
    fontScale > SELECTION_METRICS.stackFontScale ||
    (width < SELECTION_METRICS.narrowWidth && items.length > 2);
  const centeredInline = centered && !vertical;
  const compactInline = centeredInline && density === "compact";
  const intrinsicWidth = !centeredInline && kind === "view" && density === "compact";
  const activeInset = vertical ? 0 : compactInline ? SPACING.xs : SELECTION_METRICS.trackInset;
  const optionRadius = SELECTION_METRICS.optionRadius;
  const activeSurface = highContrast
    ? palette.selectionContrastSurface
    : palette.selectionActiveSurface;
  const activeText = highContrast ? palette.selectionContrastText : palette.text;
  const track = {
    accessibilityRole: kind === "setting" ? ("radiogroup" as const) : ("tablist" as const),
    accessibilityLabel,
    testID,
    style: {
      alignSelf: centeredInline ? ("center" as const) : undefined,
      width: centeredInline ? SELECTION_METRICS.centeredWidth : undefined,
      maxWidth: centeredInline ? ("100%" as const) : undefined,
      borderRadius: vertical ? SELECTION_METRICS.stackedTrackRadius : SELECTION_METRICS.trackRadius,
      borderCurve: CORNER_CURVE,
      opacity: disabled ? SELECTION_METRICS.disabledOpacity : 1,
    },
  };
  const background = (
    <GlassSurface
      testID={testID ? testID + ":track" : undefined}
      style={{
        position: "absolute",
        top: compactInline ? SPACING.xxs : 0,
        right: 0,
        bottom: compactInline ? SPACING.xxs : 0,
        left: 0,
      }}
      radius={track.style.borderRadius}
      fill={palette.selectionTrack}
      pointerEvents="none"
    />
  );
  const optionStyle = {
    minHeight: compactInline ? MINIMUM_TOUCH_TARGET : SELECTION_METRICS.optionHeight,
    flexGrow: vertical ? undefined : 1,
    flexShrink: 1,
    flexBasis: vertical || intrinsicWidth ? "auto" : 0,
    minWidth: compactInline ? MINIMUM_TOUCH_TARGET : 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
    paddingHorizontal: density === "compact" ? SPACING.sm : SPACING.md,
    borderRadius: optionRadius,
    borderCurve: CORNER_CURVE,
  } as const;
  const choices = items.map((item) => ({
    id: item.value,
    accessibilityRole: kind === "setting" ? ("radio" as const) : ("tab" as const),
    accessibilityLabel: item.accessibilityLabel ?? item.label,
    accessibilityHint: item.accessibilityHint,
    accessibilityState:
      kind === "setting"
        ? { checked: item.value === value, disabled }
        : { selected: item.value === value, disabled },
  }));
  function label(i: number, selected: boolean) {
    const item = items[i];
    const icon = selected ? (item.selectedIcon ?? item.icon) : item.icon;
    const color = selected ? activeText : palette.textSecondary;
    return (
      <>
        {icon ? (
          <Ionicons
            name={icon}
            size={SELECTION_METRICS.iconSize}
            color={color}
            accessible={false}
          />
        ) : null}
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{
            ...(density === "compact"
              ? TYPOGRAPHY.label
              : selected
                ? TYPOGRAPHY.bodyStrong
                : TYPOGRAPHY.body),
            flexShrink: 1,
            textAlign: "center",
            color,
          }}
        >
          {item.label}
        </Text>
      </>
    );
  }
  const index = items.findIndex((item) => item.value === value);
  const pillID = (testID ?? accessibilityLabel ?? "selection") + ":active-surface";
  const border = highContrast ? activeSurface : palette.selectionActiveBorder;
  if (!vertical && !intrinsicWidth)
    return (
      <LiquidTrack
        track={track}
        background={background}
        choices={choices}
        index={index}
        onSelect={(i) => onChange(items[i].value)}
        label={label}
        optionStyle={optionStyle}
        insetX={SELECTION_METRICS.trackInset}
        insetY={activeInset}
        gap={SELECTION_METRICS.trackInset}
        color={activeSurface}
        border={border}
        disabled={disabled}
        pillID={pillID}
        panID={testID ? testID + ":pan" : undefined}
      />
    );
  // Stacked or intrinsic-width options don't share an equal-width horizontal track.
  return (
    <View
      {...track}
      style={[
        track.style,
        {
          flexDirection: vertical ? "column" : "row",
          gap: SELECTION_METRICS.trackInset,
          paddingHorizontal: SELECTION_METRICS.trackInset,
          paddingVertical: vertical ? SELECTION_METRICS.trackInset : 0,
        },
      ]}
    >
      {background}
      {choices.map(({ id, ...props }, i) => (
        <Pressable
          key={id}
          {...props}
          disabled={disabled}
          onPress={() => onChange(items[i].value)}
          style={({ pressed }) => [
            optionStyle,
            pressed && { opacity: SELECTION_METRICS.pressedOpacity },
          ]}
        >
          {index === i ? (
            <View
              testID={pillID}
              pointerEvents="none"
              style={{
                position: "absolute",
                top: activeInset,
                right: 0,
                bottom: activeInset,
                left: 0,
                borderRadius: optionRadius,
                borderCurve: CORNER_CURVE,
                borderWidth: 1,
                borderColor: border,
                backgroundColor: activeSurface,
              }}
            />
          ) : null}
          {label(i, index === i)}
        </Pressable>
      ))}
    </View>
  );
}
