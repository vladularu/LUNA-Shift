import { GlassPillPressable } from "@/ui/glass-surface";
import { SoftScrollAnchor, SoftScrollScope, SoftScrollView } from "@/ui/soft-scroll-layout";
import { SelectionControl } from "@/ui/selection-control";
import { SelectionChip, SelectionRow } from "@/ui/selection-option";
import { TYPOGRAPHY } from "@/theme/typography";
import { Text, TextInput } from "@/ui/text";
import { CORNER_CURVE, RADII } from "@/theme/tokens";
import { INTER_FONTS } from "@/theme/shadcn";
import Ionicons from "@/ui/icon";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type {
  EntryNotification,
  NotificationReference,
  NotificationUnit,
  RecurrenceRule,
} from "@/domain/types";
import { usePalette } from "@/theme/palette";
import { BackFooterLayout } from "@/ui/back-footer-layout";

export function recurrenceLabel(rule: RecurrenceRule | null | undefined): string {
  if (!rule) return "Nie";
  if (rule.frequency === "WEEK" && rule.interval === 1) return "Wöchentlich";
  if (rule.frequency === "WEEK" && rule.interval === 2) return "Alle 2 Wochen";
  if (rule.frequency === "MONTH" && rule.interval === 1) return "Monatlich";
  if (rule.frequency === "YEAR" && rule.interval === 1) return "Jährlich";
  const units = { DAY: "Tage", WEEK: "Wochen", MONTH: "Monate", YEAR: "Jahre" } as const;
  return `Alle ${rule.interval} ${units[rule.frequency]}`;
}

export function notificationLabel(rule: EntryNotification | null | undefined): string {
  if (!rule) return "Keine";
  const units = { MINUTE: "Min.", HOUR: "Std.", DAY: "Tage", WEEK: "Wochen" } as const;
  const direction = rule.direction === "BEFORE" ? "vor" : "nach";
  const reference = rule.reference === "START" ? "Beginn" : "Ende";
  return rule.amount === 0
    ? `Zum ${reference}`
    : `${rule.amount} ${units[rule.unit]} ${direction} ${reference}`;
}

function SheetShell({
  children,
  onClose,
  title,
}: React.PropsWithChildren<{ readonly onClose: () => void; readonly title: string }>) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const headerTop = Math.max(insets.top, 24);
  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen" visible>
      <BackFooterLayout onPress={onClose} style={{ backgroundColor: palette.sheetBackground }}>
        {(bottomPadding) => (
          <View
            style={{
              flex: 1,
              backgroundColor: palette.sheetBackground,
              paddingHorizontal: 20,
            }}
          >
            <SoftScrollScope>
              <SoftScrollAnchor>
                <View
                  style={{
                    minHeight: 48 + headerTop,
                    paddingTop: headerTop,
                    flexDirection: "row",
                    alignItems: "center",
                  }}
                >
                  <Pressable
                    accessibilityLabel="Zurück"
                    accessibilityRole="button"
                    onPress={onClose}
                    style={{
                      width: 48,
                      height: 48,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons color={palette.text} name="close" size={26} />
                  </Pressable>
                  <Text
                    style={{
                      flex: 1,
                      color: palette.text,
                      fontFamily: INTER_FONTS.bold,
                      fontSize: TYPOGRAPHY.screenTitle.fontSize,
                      fontWeight: "700",
                      textAlign: "center",
                    }}
                  >
                    {title}
                  </Text>
                  <View style={{ width: 48 }} />
                </View>
              </SoftScrollAnchor>
              <SoftScrollView
                keyboardShouldPersistTaps="handled"
                style={{ flex: 1 }}
                contentContainerStyle={{ gap: 18, paddingTop: 18, paddingBottom: bottomPadding }}
              >
                {children}
              </SoftScrollView>
            </SoftScrollScope>
          </View>
        )}
      </BackFooterLayout>
    </Modal>
  );
}

function ChoiceButton({
  label,
  onPress,
  selected,
}: {
  label: string;
  onPress: () => void;
  selected: boolean;
}) {
  return <SelectionRow label={label} onPress={onPress} selected={selected} separator />;
}

export function NotificationSheet({
  deferredSelection = false,
  onChange,
  onClose,
  value,
}: {
  readonly deferredSelection?: boolean;
  readonly onChange: (value: EntryNotification | null) => void;
  readonly onClose: () => void;
  readonly value: EntryNotification | null;
}) {
  const palette = usePalette();
  const [amount, setAmount] = useState(String(value?.amount ?? 0));
  const [unit, setUnit] = useState<NotificationUnit>(value?.unit ?? "MINUTE");
  const [direction, setDirection] = useState(value?.direction ?? "BEFORE");
  const [reference, setReference] = useState<NotificationReference>(value?.reference ?? "START");
  const [enabled, setEnabled] = useState(value !== null);
  return (
    <SheetShell onClose={onClose} title="Erinnerung">
      <ChoiceButton
        label="Keine"
        onPress={() => {
          if (deferredSelection) {
            setEnabled(false);
            return;
          }
          onChange(null);
          onClose();
        }}
        selected={!enabled}
      />
      <View
        style={{
          borderCurve: CORNER_CURVE,
          gap: 16,
          borderRadius: RADII.control,
          backgroundColor: palette.surfaceRaised,
          padding: 16,
        }}
      >
        <TextInput
          accessibilityLabel="Erinnerungsabstand"
          keyboardType="number-pad"
          onChangeText={(nextAmount) => {
            setEnabled(true);
            setAmount(nextAmount);
          }}
          style={{
            borderCurve: CORNER_CURVE,
            borderRadius: RADII.control,
            backgroundColor: palette.surfaceMuted,
            color: palette.text,
            fontFamily: INTER_FONTS.regular,
            fontSize: TYPOGRAPHY.value.fontSize,
            padding: 14,
            textAlign: "center",
          }}
          value={amount}
        />
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Erinnerungseinheit"
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
        >
          {(["MINUTE", "HOUR", "DAY", "WEEK"] as const).map((candidate) => (
            <SelectionChip
              key={candidate}
              label={{ MINUTE: "Minuten", HOUR: "Stunden", DAY: "Tage", WEEK: "Wochen" }[candidate]}
              selected={unit === candidate}
              onPress={() => {
                setEnabled(true);
                setUnit(candidate);
              }}
            />
          ))}
        </View>
        <SelectionControl
          accessibilityLabel="Erinnerungsrichtung"
          value={direction}
          items={[
            { value: "BEFORE", label: "vor" },
            { value: "AFTER", label: "nach" },
          ]}
          onChange={(candidate) => {
            setEnabled(true);
            setDirection(candidate);
          }}
        />
        <SelectionControl
          accessibilityLabel="Erinnerungsbezug"
          value={reference}
          items={[
            { value: "START", label: "Beginn" },
            { value: "END", label: "Ende" },
          ]}
          onChange={(candidate) => {
            setEnabled(true);
            setReference(candidate);
          }}
        />
        <GlassPillPressable
          accessibilityLabel="Erinnerung übernehmen"
          accessibilityRole="button"
          onPress={() => {
            onChange(
              enabled
                ? {
                    amount: Math.max(0, Math.min(365, Number(amount) || 0)),
                    unit,
                    direction,
                    reference,
                  }
                : null,
            );
            onClose();
          }}
          style={{
            borderCurve: CORNER_CURVE,
            minHeight: 50,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: RADII.control,
            backgroundColor: palette.primaryAction,
          }}
        >
          <Text
            style={{
              color: palette.onPrimaryAction,
              fontFamily: INTER_FONTS.bold,
              fontSize: TYPOGRAPHY.body.fontSize,
              fontWeight: "700",
            }}
          >
            Fertig
          </Text>
        </GlassPillPressable>
      </View>
    </SheetShell>
  );
}

function pausePickerDate(minutes: number): Date {
  const rounded = Math.min(23 * 60 + 45, Math.max(0, Math.round(minutes / 15) * 15));
  const value = new Date(2000, 0, 1, 0, 0, 0, 0);
  value.setHours(Math.floor(rounded / 60), rounded % 60, 0, 0);
  return value;
}

export function PauseSheet({
  onChange,
  onClose,
  value,
}: {
  readonly onChange: (value: number) => void;
  readonly onClose: () => void;
  readonly value: number;
}) {
  const palette = usePalette();
  const [selected, setSelected] = useState(() => pausePickerDate(value));
  const minutes = selected.getHours() * 60 + selected.getMinutes();
  return (
    <SheetShell onClose={onClose} title="Pause">
      <View
        style={{
          borderCurve: CORNER_CURVE,
          overflow: "hidden",
          borderRadius: RADII.control,
          backgroundColor: palette.surfaceRaised,
          padding: 16,
        }}
      >
        <DateTimePicker
          accessibilityLabel="Pausendauer in 15-Minuten-Schritten"
          display="spinner"
          minuteInterval={15}
          mode="countdown"
          onValueChange={(_, nextValue) => setSelected(nextValue)}
          themeVariant={palette.dark ? "dark" : "light"}
          value={selected}
        />
      </View>
      <GlassPillPressable
        accessibilityLabel={`Pause übernehmen: ${minutes} Minuten`}
        accessibilityRole="button"
        onPress={() => {
          onChange(minutes);
          onClose();
        }}
        style={{
          borderCurve: CORNER_CURVE,
          minHeight: 50,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: RADII.control,
          backgroundColor: palette.primaryAction,
        }}
      >
        <Text
          style={{
            color: palette.onPrimaryAction,
            fontFamily: INTER_FONTS.bold,
            fontSize: TYPOGRAPHY.body.fontSize,
            fontWeight: "700",
          }}
        >
          Fertig
        </Text>
      </GlassPillPressable>
    </SheetShell>
  );
}

export function AlarmSheet({
  startLabel = "Zum Dienstbeginn",
  onChange,
  onClose,
  value,
}: {
  readonly startLabel?: string;
  readonly onChange: (value: boolean) => void;
  readonly onClose: () => void;
  readonly value: boolean;
}) {
  const palette = usePalette();
  return (
    <SheetShell onClose={onClose} title="Wecker">
      <View
        accessibilityRole="radiogroup"
        style={{
          borderCurve: CORNER_CURVE,
          overflow: "hidden",
          borderRadius: RADII.control,
          backgroundColor: palette.surfaceRaised,
        }}
      >
        <ChoiceButton
          label="Aus"
          onPress={() => {
            onChange(false);
            onClose();
          }}
          selected={!value}
        />
        <ChoiceButton
          label={startLabel}
          onPress={() => {
            onChange(true);
            onClose();
          }}
          selected={value}
        />
      </View>
      <Text
        style={{
          color: palette.textSecondary,
          fontFamily: INTER_FONTS.regular,
          fontSize: TYPOGRAPHY.small.fontSize,
          lineHeight: TYPOGRAPHY.small.lineHeight,
        }}
      >
        Fokusmodus und Stummschaltung können den Ton unterdrücken.
      </Text>
    </SheetShell>
  );
}
