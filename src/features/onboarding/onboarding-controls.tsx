import { NumberInput } from "@/ui/number-input";
import { OnboardingOption } from "./onboarding-motion";
import { MONDGLAS as M, ONBOARDING_TYPOGRAPHY, useOnboardingPalette } from "@/theme/onboarding";
import { ChevronRight, type LucideIcon } from "lucide-react-native";
import { Text, TextInput } from "@/ui/text";
import MaterialCommunityIcons from "@/ui/icon";
import { CORNER_CURVE, RADII, SPACING, CONTROL_HEIGHT } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { LunaChoiceMenu } from "@/ui/luna-choice-menu";
import { useState, type RefObject } from "react";
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type BlueprintIconName =
  | "heart-pulse"
  | "ambulance"
  | "account-group-outline"
  | "briefcase-outline"
  | "cash-multiple"
  | "database"
  | "file-document-outline"
  | "clock-outline"
  | "map-marker-outline"
  | "shield-outline";
export function BlueprintIcon({
  name,
  size = 24,
}: {
  readonly name: BlueprintIconName;
  readonly size?: number;
}) {
  const p = useOnboardingPalette();
  return (
    <MaterialCommunityIcons
      name={name}
      size={size}
      color={p.text}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

export function FieldError({ message }: { readonly message?: string }) {
  const p = useOnboardingPalette();
  return message ? (
    <Text accessibilityRole="alert" style={[s.error, { color: p.error }]}>
      {message}
    </Text>
  ) : null;
}
export function Choice({
  title,
  selected,
  onPress,
  icon,
}: {
  readonly title: string;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly icon?: BlueprintIconName;
}) {
  const p = useOnboardingPalette();
  return (
    <OnboardingOption
      accessibilityLabel={title}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[
        s.choice,
        {
          backgroundColor: selected ? p.rose : p.surface,
          borderColor: selected ? p.selectionBorder : p.control,
          borderWidth: 1,
        },
      ]}
    >
      {icon ? <BlueprintIcon name={icon} /> : null}
      <Text style={[s.body, { flex: 1, color: p.text }]}>{title}</Text>
      <View
        accessibilityElementsHidden
        style={[
          s.radio,
          {
            borderColor: selected ? p.selectionBorder : p.control,
            backgroundColor: selected ? p.accent : "transparent",
          },
        ]}
      >
        {selected ? <View style={[s.dot, { backgroundColor: p.onAccent }]} /> : null}
      </View>
    </OnboardingOption>
  );
}
interface SelectFieldProps<T extends string | number> {
  readonly label: string;
  readonly value: T | null;
  readonly options: readonly {
    readonly value: T;
    readonly label: string;
    readonly icon?: BlueprintIconName;
  }[];
  readonly onChange: (value: T) => void;
  readonly error?: string;
  readonly icon?: BlueprintIconName;
  readonly compact?: boolean;
}

export function SelectField<T extends string | number>(props: SelectFieldProps<T>) {
  const { label, value, options, onChange, error, icon, compact = false } = props;
  return (
    <View style={s.field}>
      <LunaChoiceMenu
        label={label}
        value={value === null ? null : String(value)}
        options={options.map((option) => ({ value: String(option.value), label: option.label }))}
        onChange={(selection) => {
          const option = options.find((candidate) => String(candidate.value) === selection);
          if (option) {
            Keyboard.dismiss();
            onChange(option.value);
          }
        }}
        field={{
          inlineLabel: compact,
          onboarding: true,
          leadingSymbol: icon === "map-marker-outline" ? "mappin" : undefined,
          error,
        }}
        testPrefix="onboarding-native"
        fallback={<SelectFieldModal {...props} />}
      />
      <FieldError message={error} />
    </View>
  );
}

function SelectFieldModal<T extends string | number>({
  label,
  value,
  options,
  onChange,
  error,
  icon,
  compact = false,
}: SelectFieldProps<T>) {
  const p = useOnboardingPalette();
  const [open, setOpen] = useState(false);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const maxHeight = Math.max(0, height - insets.top - insets.bottom) * 0.7;
  const selectedLabel = options.find((option) => option.value === value)?.label;
  return (
    <View style={s.field}>
      {!compact ? <Text style={[s.label, { color: p.text }]}>{label}</Text> : null}
      <OnboardingOption
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedLabel ?? "Bitte auswählen"}`}
        accessibilityHint={error ?? "Auswahl öffnen"}
        accessibilityState={{ expanded: open }}
        aria-invalid={Boolean(error)}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        style={[
          s.select,
          { borderRadius: RADII.pill, paddingHorizontal: M.inset.field },
          { backgroundColor: p.surface, borderColor: error ? p.error : p.control },
          compact && s.compactSelect,
        ]}
      >
        {icon ? <BlueprintIcon name={icon} /> : null}
        {compact ? <Text style={[s.label, { flex: 1, color: p.muted }]}>{label}</Text> : null}
        <Text
          style={[
            s.body,
            { flex: compact ? undefined : 1, color: selectedLabel ? p.text : p.muted },
          ]}
        >
          {selectedLabel ?? "Bitte auswählen"}
        </Text>
        <Text accessibilityElementsHidden style={{ color: p.muted }}>
          ⌄
        </Text>
      </OnboardingOption>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View
          style={[
            s.modal,
            { paddingTop: insets.top + SPACING.xl, paddingBottom: insets.bottom + SPACING.xl },
          ]}
        >
          <Pressable
            testID="onboarding-select-backdrop"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            onPress={() => setOpen(false)}
            style={[StyleSheet.absoluteFill, { backgroundColor: p.overlay }]}
          />
          <View
            accessibilityViewIsModal
            onAccessibilityEscape={() => setOpen(false)}
            style={[s.modalCard, { backgroundColor: p.sheet, maxHeight }]}
          >
            <View style={s.modalHeader}>
              <Text accessibilityRole="header" style={[s.modalTitle, { color: p.text }]}>
                {label}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${label} schließen`}
                onPress={() => setOpen(false)}
                style={s.close}
              >
                <Text style={[s.label, { color: p.accentText }]}>Schließen</Text>
              </Pressable>
            </View>
            <ScrollView
              style={s.optionScroll}
              contentContainerStyle={s.options}
              keyboardShouldPersistTaps="handled"
            >
              {options.map((option) => (
                <Choice
                  key={option.value}
                  title={option.label}
                  icon={option.icon}
                  selected={option.value === value}
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                />
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
export function NumberField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  inputRef,
  testID,
  large = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChangeText: (value: string) => void;
  readonly placeholder: string;
  readonly error?: string;
  readonly inputRef: RefObject<TextInput | null>;
  readonly testID: string;
  readonly large?: boolean;
}) {
  const p = useOnboardingPalette();
  return (
    <View style={s.field}>
      {!large ? <Text style={[s.label, { color: p.text }]}>{label}</Text> : null}
      <View
        style={
          large
            ? [
                s.numericCard,
                { backgroundColor: p.surface, borderColor: error ? p.error : p.control },
              ]
            : undefined
        }
      >
        <NumberInput
          ref={inputRef}
          accessibilityLabel={label}
          accessibilityHint={error}
          aria-invalid={Boolean(error)}
          keyboardType="decimal-pad"
          returnKeyType="done"
          placeholder={placeholder}
          placeholderTextColor={p.muted}
          value={value}
          onChangeText={onChangeText}
          testID={testID}
          style={[
            s.input,
            large && s.largeInput,
            { color: p.text, backgroundColor: p.surface, borderColor: error ? p.error : p.control },
          ]}
        />
        {large ? (
          <Text style={[s.numericSubtitle, { color: p.muted }]}>Stunden pro Woche</Text>
        ) : null}
      </View>
      <FieldError message={error} />
    </View>
  );
}
export function PillRow({
  title,
  value,
  onPress,
  icon: Icon,
  accessibilityLabel,
  selected,
  compact = false,
}: {
  readonly title: string;
  readonly value: string;
  readonly onPress: () => void;
  readonly icon: LucideIcon;
  readonly accessibilityLabel?: string;
  readonly selected?: boolean;
  readonly compact?: boolean;
}) {
  const p = useOnboardingPalette();
  return (
    <OnboardingOption
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={value}
      onPress={onPress}
      style={[
        s.pill,
        {
          minHeight: compact ? 60 : 74,
          paddingVertical: compact ? 7 : 9,
          borderColor: p.border,
          backgroundColor: selected ? M.color.highlight : p.surface,
        },
      ]}
    >
      <View style={[s.badge, { width: 41, height: 41, backgroundColor: p.accent }]}>
        <Icon size={22} strokeWidth={1.7} color={p.onAccent} accessible={false} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text
          style={{
            fontWeight: "600",
            fontSize: compact ? M.font.option : M.font.rowTitle,
            letterSpacing: -0.45,
            color: p.text,
          }}
        >
          {title}
        </Text>
        <Text
          style={{
            fontSize: compact ? M.font.progress : M.font.caption,
            letterSpacing: -0.3,
            color: p.muted,
          }}
        >
          {value}
        </Text>
      </View>
      <ChevronRight color={p.text} size={17} accessible={false} />
    </OnboardingOption>
  );
}
const s = StyleSheet.create({
  pill: {
    borderWidth: 1,
    borderRadius: RADII.pill,
    paddingHorizontal: M.inset.row,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  badge: { borderRadius: RADII.pill, alignItems: "center", justifyContent: "center" },
  body: ONBOARDING_TYPOGRAPHY.body,
  label: ONBOARDING_TYPOGRAPHY.label,
  field: { gap: SPACING.sm },
  error: ONBOARDING_TYPOGRAPHY.caption,
  choice: {
    borderCurve: CORNER_CURVE,
    minHeight: 64,
    padding: SPACING.lg,
    borderRadius: RADII.control,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  radio: {
    borderCurve: CORNER_CURVE,
    width: 20,
    height: 20,
    borderRadius: RADII.small,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 10, height: 10, borderRadius: RADII.pill },
  select: {
    borderCurve: CORNER_CURVE,
    minHeight: CONTROL_HEIGHT.large,
    padding: SPACING.md,
    borderWidth: 1,
    borderRadius: RADII.control,
    flexDirection: "row",
    gap: SPACING.md,
    alignItems: "center",
  },
  compactSelect: { minHeight: CONTROL_HEIGHT.compact, padding: 0, borderWidth: 0 },
  numericCard: {
    borderCurve: CORNER_CURVE,
    borderWidth: 1,
    borderRadius: RADII.control,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
  },
  numericSubtitle: {
    ...ONBOARDING_TYPOGRAPHY.caption,
    textAlign: "center",
    paddingBottom: SPACING.sm,
  },
  input: {
    borderCurve: CORNER_CURVE,
    minHeight: CONTROL_HEIGHT.large,
    padding: SPACING.md,
    borderWidth: 1,
    borderRadius: RADII.control,
    ...ONBOARDING_TYPOGRAPHY.body,
  },
  largeInput: {
    ...ONBOARDING_TYPOGRAPHY.numericInput,
    minHeight: 64,
    padding: 0,
    borderWidth: 0,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  modal: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: SPACING.xl },
  modalCard: {
    borderCurve: CORNER_CURVE,
    width: "100%",
    maxWidth: 420,
    borderRadius: RADII.large,
    overflow: "hidden",
  },
  optionScroll: { flexGrow: 0, flexShrink: 1 },
  modalHeader: { flexDirection: "row", alignItems: "center", padding: SPACING.xl, gap: SPACING.md },
  modalTitle: { ...TYPOGRAPHY.screenTitle, flex: 1 },
  close: {
    minHeight: CONTROL_HEIGHT.compact,
    minWidth: CONTROL_HEIGHT.compact,
    justifyContent: "center",
  },
  options: { padding: SPACING.xl, gap: SPACING.md },
});
