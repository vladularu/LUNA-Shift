import { View } from "react-native";
import { Host, HStack, ZStack, Image, Menu, Picker, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityHint,
  accessibilityLabel,
  accessibilityValue,
  background,
  buttonStyle,
  contentShape,
  shapes,
  disabled,
  font,
  foregroundStyle,
  frame,
  menuOrder,
  padding,
  pickerStyle,
  tag,
} from "@expo/ui/swift-ui/modifiers";
import { useOnboardingPalette } from "@/theme/onboarding";
import { usePalette } from "@/theme/palette";
import { CONTROL_HEIGHT, CORNER_CURVE, MINIMUM_TOUCH_TARGET, RADII, SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { Text as LunaText } from "@/ui/text";
import type { LunaChoiceMenuProps } from "./luna-choice-menu";

export function LunaChoiceMenu<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled: locked = false,
  compact = false,
  payroll = false,
  insuranceRow,
  layout,
  displayLabel = label,
  displayValue,
  accessibilityLabel: spokenLabel,
  testPrefix = compact ? "net-pay-native" : "salary-payment-native",
  field,
}: LunaChoiceMenuProps<T>) {
  const base = usePalette();
  const onboard = useOnboardingPalette();
  const palette = field?.onboarding
    ? {
        ...base,
        dark: false,
        text: onboard.text,
        textMuted: onboard.muted,
        surface: onboard.surface,
        border: onboard.control,
        danger: onboard.error,
      }
    : base;
  const selected = options.find((option) => option.value === value);
  const selectedLabel =
    displayValue ?? selected?.label ?? (compact || field ? "Bitte auswählen" : "Auswählen");
  const embedded = payroll || compact || layout !== undefined;

  const inline = layout === "inline";
  const stackedField = layout === "field";
  const inlineField = field?.inlineLabel;
  const isLabelInRow = layout === "row" || inlineField;
  const testIDSuffix = compact || field ? `:${label}` : "";
  const labelModifiers = [foregroundStyle(palette.textMuted)];
  const valueModifiers = inline
    ? [font({ textStyle: "subheadline" }), ...labelModifiers]
    : [foregroundStyle(selected ? palette.text : palette.textMuted)];

  return (
    <View style={{ gap: stackedField ? 0 : SPACING.xs }}>
      {stackedField || (!embedded && !inlineField) ? (
        <LunaText
          accessibilityElementsHidden={stackedField}
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{
            color: field && !stackedField ? palette.text : palette.textMuted,
            ...(stackedField ? TYPOGRAPHY.small : field ? TYPOGRAPHY.label : TYPOGRAPHY.caption),
          }}
        >
          {displayLabel}
        </LunaText>
      ) : null}
      <View
        style={{
          ...(embedded || inlineField
            ? null
            : {
                borderColor: palette.border,
                borderWidth: 1,
                borderRadius: field?.onboarding ? RADII.pill : RADII.control,
              }),
          ...(field && {
            backgroundColor: palette.surface,
            borderColor: field.error ? palette.danger : palette.border,
            borderWidth: inlineField ? 0 : 1,
          }),

          opacity: locked ? 0.55 : 1,
        }}
      >
        <Host
          testID={insuranceRow ? "insurance-type-host" : undefined}
          ignoreSafeArea={insuranceRow ? "container" : undefined}
          matchContents={inline ? true : { vertical: true }}
          colorScheme={palette.dark ? "dark" : "light"}
        >
          <Menu
            testID={`${testPrefix}-menu${testIDSuffix}`}
            label={
              insuranceRow ? (
                <HStack
                  testID="insurance-type-row"
                  alignment="center"
                  spacing={insuranceRow.spacing}
                  modifiers={[
                    // Keep the fill and hit target in the label’s coordinate space as the sheet moves.
                    padding({ horizontal: insuranceRow.inset, vertical: SPACING.dialog }),
                    background(
                      palette.dark ? palette.surfaceRaised : palette.surface,
                      shapes.roundedRectangle({
                        cornerRadius: RADII.card,
                        roundedCornerStyle: CORNER_CURVE,
                      }),
                    ),
                    contentShape(shapes.rectangle()),
                  ]}
                >
                  <ZStack testID="insurance-type-icon">
                    <Image systemName="shield" size={19} color={palette.text} />
                    <Image systemName="plus" size={9} color={palette.text} />
                  </ZStack>
                  <Text
                    testID="insurance-type-label"
                    modifiers={[
                      font({ size: insuranceRow.size, weight: "semibold" }),
                      foregroundStyle(palette.text),
                    ]}
                  >
                    {displayLabel}
                  </Text>
                  <Spacer minLength={0} />
                  <Text
                    testID="insurance-type-value"
                    modifiers={[
                      font({ size: insuranceRow.size }),
                      foregroundStyle(palette.textMuted),
                    ]}
                  >
                    {selectedLabel}
                  </Text>
                  <Image
                    testID="insurance-type-arrows"
                    systemName="chevron.up.chevron.down"
                    size={14}
                    color={palette.textMuted}
                  />
                </HStack>
              ) : (
                <HStack
                  spacing={payroll ? SPACING.sm : stackedField ? SPACING.xs : undefined}
                  modifiers={[
                    padding(
                      inlineField
                        ? { all: 0 }
                        : payroll
                          ? { horizontal: SPACING.lg, vertical: SPACING.md }
                          : layout === "row"
                            ? { horizontal: SPACING.lg, vertical: SPACING.sm }
                            : stackedField
                              ? { horizontal: SPACING.md }
                              : inline
                                ? { vertical: SPACING.xxs }
                                : compact
                                  ? { all: SPACING.lg }
                                  : { horizontal: SPACING.md, vertical: SPACING.xs },
                    ),
                    frame({
                      minHeight:
                        field && !inlineField ? CONTROL_HEIGHT.large : MINIMUM_TOUCH_TARGET,
                    }),
                  ]}
                >
                  {field?.leadingSymbol ? (
                    <Image systemName={field.leadingSymbol} color={palette.textMuted} size={16} />
                  ) : null}
                  {payroll ? (
                    <>
                      <Image systemName="calendar" color={palette.text} size={19} />
                      <VStack alignment="leading" spacing={SPACING.xxs}>
                        <Text
                          testID="salary-payment-summary-title"
                          modifiers={[
                            font({ textStyle: "body", weight: "semibold" }),
                            foregroundStyle(palette.text),
                          ]}
                        >
                          {displayLabel}
                        </Text>
                        <Text
                          modifiers={[
                            font({ textStyle: "subheadline" }),
                            foregroundStyle(palette.textMuted),
                          ]}
                        >
                          {selectedLabel}
                        </Text>
                      </VStack>
                    </>
                  ) : isLabelInRow ? (
                    <>
                      <Text modifiers={labelModifiers}>{displayLabel}</Text>
                      <Spacer />
                      <Text modifiers={valueModifiers}>{selectedLabel}</Text>
                    </>
                  ) : stackedField ? (
                    <Text modifiers={[font({ textStyle: "callout" }), ...valueModifiers]}>
                      {selectedLabel}
                    </Text>
                  ) : compact && !inline ? (
                    <VStack alignment="leading" spacing={SPACING.xs}>
                      <Text
                        modifiers={[
                          font({ textStyle: "footnote" }),
                          foregroundStyle(palette.textMuted),
                        ]}
                      >
                        {displayLabel}
                      </Text>
                      <Text modifiers={valueModifiers}>{selectedLabel}</Text>
                    </VStack>
                  ) : (
                    <Text
                      modifiers={inline || field ? valueModifiers : [foregroundStyle(palette.text)]}
                    >
                      {selectedLabel}
                    </Text>
                  )}
                  {inline || isLabelInRow || stackedField ? null : <Spacer />}
                  <Image
                    systemName={payroll ? "chevron.down" : "chevron.up.chevron.down"}
                    color={payroll ? palette.text : palette.textMuted}
                    size={14}
                  />
                  {stackedField ? <Spacer minLength={0} /> : null}
                </HStack>
              )
            }
            modifiers={[
              buttonStyle("plain"),
              menuOrder("fixed"),
              accessibilityLabel(spokenLabel ?? `${label} auswählen`),
              accessibilityValue(selectedLabel),
              ...(field?.error ? [accessibilityHint(field.error)] : []),
              disabled(locked),
            ]}
          >
            <Picker<T | null>
              testID={`${testPrefix}-options${testIDSuffix}`}
              label={label}
              selection={value}
              onSelectionChange={(selection) => {
                const option = options.find((item) => item.value === selection);
                if (option && !locked) onChange(option.value);
              }}
              modifiers={[pickerStyle("inline")]}
            >
              {options.map((option) => (
                <Text
                  key={option.value}
                  testID={`${testPrefix}-option:${option.label}`}
                  modifiers={[tag(option.value)]}
                >
                  {option.label}
                </Text>
              ))}
            </Picker>
          </Menu>
        </Host>
      </View>
    </View>
  );
}
