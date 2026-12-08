import { Text } from "@/ui/text";
import type { PropsWithChildren, ReactNode } from "react";
import { View, type ScrollViewProps } from "react-native";

import { usePalette } from "@/theme/palette";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import {
  ACTION_METRICS,
  CORNER_CURVE,
  CONTROL_HEIGHT,
  RADII,
  SCREEN_LAYOUT,
  SPACING,
} from "@/theme/tokens";
import { SectionHeader, SurfaceCard } from "@/ui/design-system";
import { ScreenScrollView } from "@/ui/screen-layout";
import { GlassActionButton } from "@/ui/glass-action-button";
import Icon from "@/ui/icon";

export function FormScreen({
  children,
  bottomPadding = SCREEN_LAYOUT.contentBottomPadding,
  testID,
}: PropsWithChildren<{
  readonly bottomPadding?: number;
  readonly testID?: string;
}>) {
  const keyboardDismissMode: ScrollViewProps["keyboardDismissMode"] =
    process.env.EXPO_OS === "ios" ? "interactive" : "on-drag";

  return (
    <ScreenScrollView
      automaticallyAdjustKeyboardInsets
      bottomPadding={bottomPadding}
      keyboardDismissMode={keyboardDismissMode}
      keyboardShouldPersistTaps="handled"
      testID={testID}
    >
      {children}
    </ScreenScrollView>
  );
}

export function FormSection({
  title,
  caption,
  children,
  action,
}: PropsWithChildren<{
  readonly title?: string;
  readonly caption?: string;
  readonly action?: ReactNode;
}>) {
  return (
    <View style={{ gap: SPACING.sm }}>
      {title ? <SectionHeader action={action} caption={caption} title={title} /> : null}
      <SurfaceCard style={{ gap: SPACING.md, padding: SPACING.lg }}>{children}</SurfaceCard>
    </View>
  );
}

export function HeaderSaveAction({
  busy,
  disabled = false,
  onPress,
  label = "Sichern",
  closes = true,
  iconOnly = false,
}: {
  readonly busy: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
  readonly label?: string;
  readonly closes?: boolean;
  readonly iconOnly?: boolean;
}) {
  const palette = usePalette();
  return (
    <GlassActionButton
      label={busy ? "Änderungen werden gespeichert" : closes ? `${label} und schließen` : label}
      busy={busy}
      disabled={disabled}
      onPress={onPress}
      iconOnly={iconOnly}
      backgroundColor={iconOnly ? undefined : palette.primaryAction}
      foregroundColor={iconOnly ? palette.text : palette.onPrimaryAction}
      icon={
        iconOnly ? (
          <Icon
            name="checkmark"
            size={ACTION_METRICS.iconSize}
            color={palette.text}
            accessibilityElementsHidden
          />
        ) : undefined
      }
    >
      {busy ? "" : label}
    </GlassActionButton>
  );
}

export function FormStatus({
  error,
  message,
}: {
  readonly error?: string | null;
  readonly message?: string | null;
}) {
  const palette = usePalette();
  const content = error ?? message;
  if (!content) return null;
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      accessibilityRole={error ? "alert" : undefined}
      style={{
        minHeight: CONTROL_HEIGHT.regular,
        justifyContent: "center",
        borderWidth: 1,
        borderColor: error ? palette.danger : palette.success,
        borderRadius: RADII.control,
        borderCurve: CORNER_CURVE,
        backgroundColor: error ? `${palette.danger}14` : `${palette.success}14`,
        paddingHorizontal: SPACING.md,
        paddingVertical: 10,
      }}
    >
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        selectable
        style={{ color: error ? palette.danger : palette.success, ...TYPOGRAPHY.label }}
      >
        {content}
      </Text>
    </View>
  );
}

export function DestructiveFormAction({
  label,
  disabled = false,
  onPress,
}: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <GlassActionButton
      label={label}
      onPress={onPress}
      disabled={disabled}
      backgroundColor={palette.dangerAction}
      foregroundColor={palette.onDanger}
    />
  );
}
