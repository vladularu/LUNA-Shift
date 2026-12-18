import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { SelectionControl, type SelectionControlProps } from "@/ui/selection-control";
import { Text, useTextScale } from "@/ui/text";
import { INTER_FONTS } from "@/theme/shadcn";
import Ionicons from "@/ui/icon";
import { AppearanceTransition, surfaceTransition } from "@/theme/appearance-transition";
import { useContext, type PropsWithChildren, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import { usePalette } from "@/theme/palette";

import { DYNAMIC_TYPE, TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { ACTION_METRICS, CORNER_CURVE, RADII, SHADOWS, SPACING } from "@/theme/tokens";
import { CARD_METRICS, cardHeaderFrame } from "@/theme/card-layout";
import { cardTextStyle } from "@/theme/card-typography";
import { accessibleChipBackgroundColor, chipTextColor } from "@/theme/color-contrast";
import { usePressMotion } from "@/ui/press-motion";
import { ShiftSymbol } from "@/ui/shift-symbol";
import { GlassActionButton } from "@/ui/glass-action-button";

export function SurfaceCard({
  children,
  style,
  accessibilityLabel,
  testID,
}: PropsWithChildren<{
  readonly style?: ViewStyle;
  readonly accessibilityLabel?: string;
  readonly testID?: string;
}>) {
  const palette = usePalette();
  const fade = useContext(AppearanceTransition);
  const Card = fade ? Animated.View : View;
  return (
    <Card
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={{
        overflow: "hidden",
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        borderRadius: RADII.card,
        borderCurve: CORNER_CURVE,
        backgroundColor: palette.surface,
        ...(fade && surfaceTransition),
        boxShadow: palette.dark ? SHADOWS.card : SHADOWS.cardLight,
        ...style,
      }}
    >
      {children}
    </Card>
  );
}

export function CardHeader({
  title,
  caption,
  action,
}: {
  readonly title: string;
  readonly caption?: string;
  readonly action?: ReactNode;
}) {
  const palette = usePalette();
  return (
    <View
      style={{
        ...cardHeaderFrame(palette.dark, CARD_METRICS.contentInset),
        minHeight: CARD_METRICS.headingMinHeight,
        justifyContent: "center",
        flexDirection: "row",
        alignItems: "center",
        gap: SPACING.sm,
        paddingVertical: CARD_METRICS.headingPaddingVertical,
        backgroundColor: "transparent",
        borderBottomWidth: 0,
        borderBottomColor: palette.cardSeparator,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          selectable
          style={{
            alignSelf: "stretch",
            ...TYPOGRAPHY.sectionTitle,
            ...cardTextStyle(palette, "title"),
          }}
        >
          {title}
        </Text>
        {caption ? (
          <Text
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{
              ...TYPOGRAPHY.caption,
              ...cardTextStyle(palette, "note"),
            }}
          >
            {caption}
          </Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export function SectionHeader({
  actionAlignment = "flex-end",
  title,
  caption,
  action,
}: {
  readonly actionAlignment?: "flex-end" | "center";
  readonly title: string;
  readonly caption?: string;
  readonly action?: ReactNode;
}) {
  const palette = usePalette();
  return (
    <View
      style={{
        minHeight: 26,
        flexDirection: "row",
        alignItems: actionAlignment,
        justifyContent: "space-between",
        gap: SPACING.md,
      }}
    >
      <View style={{ flex: 1, gap: SPACING.xxs }}>
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          selectable
          style={{ color: palette.text, ...TYPOGRAPHY.screenTitle }}
        >
          {title}
        </Text>
        {caption ? (
          <Text
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            selectable
            style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}
          >
            {caption}
          </Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export function MetricCard({
  label,
  value,
  accent,
  compact = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly accent?: string;
  readonly compact?: boolean;
}) {
  const palette = usePalette();
  return (
    <View
      accessibilityLabel={`${label}: ${value}`}
      accessible
      style={{
        minHeight: compact ? 72 : 82,
        flex: 1,
        justifyContent: "space-between",
        gap: SPACING.sm,
        borderWidth: 1,
        borderColor: palette.separator,
        borderRadius: RADII.card,
        borderCurve: CORNER_CURVE,
        backgroundColor: palette.surface,
        padding: compact ? SPACING.md : SPACING.lg,
      }}
    >
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        selectable
        style={{ ...TYPOGRAPHY.label, ...cardTextStyle(palette, "label") }}
      >
        {label}
      </Text>
      <Text
        selectable
        style={{
          color: accent ?? palette.text,
          ...TYPOGRAPHY.value,
          fontFamily: INTER_FONTS.regular,
          fontSize: compact ? 18 : TYPOGRAPHY.value.fontSize,
          fontVariant: ["tabular-nums"],
          letterSpacing: -0.4,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

export function RowButton({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  destructive = false,
  disabled = false,
  onLongPress,
  delayLongPress,
  accessibilityHint,
  accessibilityLabel,
  accessibilityState,
  subtitleBelow = false,
  titleColor,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly leading?: ReactNode;
  readonly trailing?: ReactNode;
  readonly onPress?: () => void;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly onLongPress?: () => void;
  readonly delayLongPress?: number;
  readonly accessibilityHint?: string;
  readonly accessibilityLabel?: string;
  readonly accessibilityState?: import("react-native").AccessibilityState;
  readonly subtitleBelow?: boolean;
  readonly titleColor?: string;
}) {
  const palette = usePalette();
  const pressMotion = usePressMotion();
  const fullWidth = useTextScale() >= DYNAMIC_TYPE.fullWidthLabels;
  const end =
    trailing ??
    (onPress ? (
      <Ionicons
        accessibilityElementsHidden
        color={palette.textMuted}
        name="chevron-forward"
        size={18}
      />
    ) : null);
  const copy = (
    <View style={{ flex: fullWidth ? undefined : 1, minWidth: 0, gap: SPACING.xxs }}>
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        selectable
        style={{
          ...TYPOGRAPHY.body,
          ...cardTextStyle(palette, onPress || onLongPress ? "action" : "label"),
          ...(titleColor ? { color: titleColor } : {}),
          ...(destructive ? { color: palette.danger } : {}),
        }}
      >
        {title}
      </Text>
      {subtitle && (!subtitleBelow || fullWidth) ? (
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          selectable
          style={{ ...TYPOGRAPHY.caption, ...cardTextStyle(palette, "note") }}
        >
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
  const rowContent = (
    <>
      {leading}
      {copy}
      {end}
    </>
  );

  const content = fullWidth ? (
    <View style={{ flex: 1, minWidth: 0, gap: SPACING.sm }}>
      {leading || end ? (
        <View
          style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACING.sm }}
        >
          {leading}
          <View style={{ flex: 1 }} />
          {end}
        </View>
      ) : null}
      {copy}
    </View>
  ) : subtitleBelow && subtitle ? (
    <View style={{ flex: 1, minWidth: 0, gap: SPACING.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.md }}>
        {rowContent}
      </View>
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        selectable
        style={{ ...TYPOGRAPHY.caption, ...cardTextStyle(palette, "note") }}
      >
        {subtitle}
      </Text>
    </View>
  ) : (
    rowContent
  );

  if (!onPress && !onLongPress) {
    return (
      <View
        style={{
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACING.md,
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.sm,
        }}
      >
        {content}
      </View>
    );
  }

  return (
    <Animated.View style={[{ minHeight: 56 }, pressMotion.animatedStyle]}>
      <Pressable
        accessibilityHint={accessibilityHint}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ ...accessibilityState, disabled }}
        accessibilityRole="button"
        delayLongPress={delayLongPress}
        disabled={disabled}
        onPressIn={pressMotion.onPressIn}
        onPressOut={pressMotion.onPressOut}
        onLongPress={onLongPress}
        onPress={onPress ?? (() => undefined)}
        style={({ pressed }) => ({
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACING.md,
          backgroundColor: pressed ? palette.surfaceMuted : "transparent",
          opacity: disabled ? 0.45 : 1,
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.sm,
        })}
      >
        {content}
      </Pressable>
    </Animated.View>
  );
}

export function CardSeparator({
  inset = SPACING.lg,
  visible = false,
}: {
  readonly inset?: number;
  readonly visible?: boolean;
}) {
  const palette = usePalette();
  return (
    <View
      style={{
        height: visible ? StyleSheet.hairlineWidth : 0,
        backgroundColor: palette.cardSeparator,
        marginLeft: inset,
      }}
    />
  );
}

export function CardFooterLine({
  caption,
  children,
}: { readonly caption?: string; readonly children?: ReactNode } = {}) {
  const palette = usePalette();
  const { fontScale } = useLunaWindowDimensions();
  const infoHeight = Math.max(
    CARD_METRICS.infoMinHeight,
    TYPOGRAPHY.footnote.lineHeight * fontScale + 2 * CARD_METRICS.infoPaddingVertical,
  );
  return (
    <View testID="card-footer" style={{ marginHorizontal: CARD_METRICS.contentInset }}>
      <CardSeparator inset={0} visible />
      <View
        testID="card-info-zone"
        style={{
          minHeight: infoHeight,
          justifyContent: "center",
          paddingVertical: children ? 0 : CARD_METRICS.infoPaddingVertical,
        }}
      >
        {children}
        {caption ? (
          <Text
            testID="analysis-card-caption"
            numberOfLines={children && fontScale < 1.3 ? 1 : undefined}
            style={{ ...TYPOGRAPHY.footnote, ...cardTextStyle(palette, "note") }}
          >
            {caption}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  readonly title: string;
  readonly message: string;
  readonly action?: ReactNode;
}) {
  const palette = usePalette();
  return (
    <View
      accessibilityLabel={`${title}. ${message}`}
      accessible
      style={{
        minHeight: 180,
        alignItems: "center",
        justifyContent: "center",
        gap: SPACING.sm,
        padding: SPACING.xxl,
      }}
    >
      <View
        accessibilityElementsHidden
        style={{
          borderCurve: CORNER_CURVE,
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: RADII.control,
          backgroundColor: palette.primarySoft,
        }}
      >
        <Ionicons color={palette.primary} name="calendar-clear-outline" size={21} />
      </View>
      <Text
        accessibilityElementsHidden
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        selectable
        style={{ color: palette.text, textAlign: "center", ...TYPOGRAPHY.sectionTitle }}
      >
        {title}
      </Text>
      <Text
        accessibilityElementsHidden
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        selectable
        style={{ maxWidth: 290, color: palette.textMuted, textAlign: "center", ...TYPOGRAPHY.body }}
      >
        {message}
      </Text>
      {action}
    </View>
  );
}

export function InlineNotice({
  message,
  tone = "info",
}: {
  readonly message: string;
  readonly tone?: "info" | "error" | "warning";
}) {
  const palette = usePalette();
  const accent =
    tone === "error" ? palette.danger : tone === "warning" ? palette.warning : palette.info;
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === "error" ? "alert" : undefined}
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACING.sm,
        borderWidth: 1,
        borderColor: `${accent}52`,
        borderRadius: RADII.control,
        borderCurve: CORNER_CURVE,
        backgroundColor: `${accent}14`,
        paddingHorizontal: SPACING.md,
        paddingVertical: 10,
      }}
    >
      <Ionicons
        accessibilityElementsHidden
        color={accent}
        name={
          tone === "error"
            ? "alert-circle-outline"
            : tone === "warning"
              ? "warning-outline"
              : "information-circle-outline"
        }
        size={18}
      />
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        selectable
        style={{
          minWidth: 0,
          flex: 1,
          color: tone === "warning" ? palette.warningText : accent,
          ...TYPOGRAPHY.label,
        }}
      >
        {message}
      </Text>
    </View>
  );
}

export function SegmentedControl(props: SelectionControlProps) {
  return <SelectionControl {...props} />;
}

export function HeaderAction({
  label,
  onPress,
  emphasis = false,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly emphasis?: boolean;
}) {
  const palette = usePalette();
  const color = emphasis ? palette.onPrimaryAction : palette.text;
  return (
    <GlassActionButton
      label={label}
      onPress={onPress}
      backgroundColor={emphasis ? palette.primaryAction : undefined}
      foregroundColor={color}
      iconOnly={label === "+"}
      icon={
        label === "+" ? (
          <Ionicons
            accessibilityElementsHidden
            name="add"
            size={ACTION_METRICS.iconSize}
            color={color}
          />
        ) : undefined
      }
    />
  );
}

export function ColorBadge({
  color,
  label,
  size = 42,
}: {
  readonly color: string;
  readonly label: string;
  readonly size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: size / 2,
        backgroundColor: accessibleChipBackgroundColor(color),
      }}
    >
      <ShiftSymbol color={chipTextColor} size={size * 0.48} value={label} />
    </View>
  );
}
