import { NumberInput } from "@/ui/number-input";
import { Check, CircleHelp, CircleMinus, Info, Search } from "lucide-react-native";
import { useState, type PropsWithChildren } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { NET_PAY_PENSION_OPTIONS } from "@/domain/net-pay-pension-schemes";
import type { NetPayPensionScheme } from "@/domain/net-pay-automation";
import { MOTION } from "@/theme/motion";
import { usePalette } from "@/theme/palette";
import { CONTROL_CORNERS, MINIMUM_TOUCH_TARGET, RADII, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { SelectionSheet } from "@/ui/selection-sheet";
import { Text, TextInput } from "@/ui/text";
import { InsuranceTypeRow } from "./net-pay-insurance-row";
import { NetPaySettingChoice } from "./net-pay-setting-rows";
import { NET_PAY_HEALTH_FORECAST_RATE } from "./net-pay-setup-values";

type SheetProps = { readonly disabled: boolean; readonly onClose: () => void };
export const insuranceOptions = [
  { value: "GKV", label: "Gesetzlich" },
  { value: "PRIVATE_INSURANCE", label: "Privat" },
  { value: "OTHER_INSURANCE_STATUS", label: "Anderer Fall" },
] as const;
type Insurance = (typeof insuranceOptions)[number]["value"];

function Group({ children }: PropsWithChildren) {
  const p = usePalette();
  return (
    <View style={[styles.group, { backgroundColor: p.dark ? p.surfaceRaised : p.surface }]}>
      {children}
    </View>
  );
}

function Divider({ inset = false }: { readonly inset?: boolean }) {
  const p = usePalette();
  return (
    <View
      style={{
        marginLeft: inset ? SPACING.xxl : 0,
        height: StyleSheet.hairlineWidth,
        backgroundColor: p.dark ? p.border : p.separator,
      }}
    />
  );
}

export function HealthSheet({
  disabled,
  onClose,
  insurance,
  onInsurance,
  custom,
  onCustom,
  rate,
  onRate,
}: SheetProps & {
  readonly insurance: Insurance;
  readonly onInsurance: (value: Insurance) => void;
  readonly custom: boolean;
  readonly onCustom: (value: boolean) => void;
  readonly rate: string;
  readonly onRate: (value: string) => void;
}) {
  const p = usePalette();
  const picker = {
    label: "Versicherungsart",
    value: insurance,
    options: insuranceOptions,
    disabled,
    onChange: onInsurance,
    compact: true,
  };
  const progress = useSharedValue(custom ? 1 : 0);
  const [rowHeight, setRowHeight] = useState(MINIMUM_TOUCH_TARGET + SPACING.sm * 2);
  const reveal = useAnimatedStyle(() => ({
    height: progress.get() * rowHeight,
    opacity: progress.get(),
  }));
  function choose(next: boolean) {
    if (next === custom) return;
    Keyboard.dismiss();
    progress.set(
      withTiming(next ? 1 : 0, {
        duration: MOTION.duration.scene,
        easing: MOTION.easing.calm,
        reduceMotion: MOTION.reduceMotion,
      }),
    );
    onCustom(next);
  }
  return (
    <SelectionSheet
      softFooter
      luna
      visible
      keyboardAware
      closeInHeader
      disabled={disabled}
      title="Krankenversicherung"
      cancelLabel="Schließen"
      onClose={onClose}
    >
      {() => (
        <View style={styles.content}>
          {Platform.OS === "ios" ? (
            <InsuranceTypeRow {...picker} />
          ) : (
            <Group>
              <NetPaySettingChoice {...picker} />
            </Group>
          )}
          {insurance === "GKV" ? (
            <>
              <Text accessibilityRole="header" style={[styles.heading, { color: p.text }]}>
                Zusatzbeitrag für die Prognose
              </Text>
              <Group>
                {[false, true].map((own) => {
                  const checked = custom === own;
                  const label = own ? "Eigener Zusatzbeitrag" : "Durchschnitt";
                  const textStyle = checked ? TYPOGRAPHY.bodyStrong : TYPOGRAPHY.body;
                  return (
                    <View key={label}>
                      {own ? <Divider inset /> : null}
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityLabel={label}
                        accessibilityValue={
                          own ? undefined : { text: NET_PAY_HEALTH_FORECAST_RATE + " %" }
                        }
                        accessibilityState={{ checked, disabled }}
                        aria-checked={checked}
                        disabled={disabled}
                        onPress={() => choose(own)}
                        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.65 : 1 }]}
                      >
                        <View
                          style={[
                            styles.circle,
                            {
                              borderColor: checked ? p.text : p.textMuted,
                              backgroundColor: checked ? p.text : "transparent",
                            },
                          ]}
                        >
                          {checked ? (
                            <Check
                              size={15}
                              strokeWidth={2.5}
                              color={p.sheetBackground}
                              accessible={false}
                            />
                          ) : null}
                        </View>
                        <Text style={{ ...textStyle, flex: 1, color: p.text }}>{label}</Text>
                        {!own ? (
                          <Text style={{ ...textStyle, color: checked ? p.text : p.textMuted }}>
                            {NET_PAY_HEALTH_FORECAST_RATE} %
                          </Text>
                        ) : null}
                      </Pressable>
                    </View>
                  );
                })}
                <Animated.View
                  style={[styles.clip, reveal]}
                  accessibilityElementsHidden={!custom}
                  importantForAccessibility={custom ? "auto" : "no-hide-descendants"}
                  pointerEvents={custom ? "auto" : "none"}
                >
                  <View
                    style={styles.measure}
                    onLayout={(e) => {
                      const h = e.nativeEvent.layout.height;
                      if (h > 0) setRowHeight(h);
                    }}
                  >
                    <Divider inset />
                    <View style={styles.row}>
                      <Text style={{ flex: 1, ...TYPOGRAPHY.body, color: p.text }}>
                        Dein Beitragssatz
                      </Text>
                      <NumberInput
                        numberEditor={{ title: "Zusatzbeitrag", unit: "%", steps: [0.1, 0.5, 1] }}
                        accessibilityLabel="Zusatzbeitrag deiner Krankenkasse (%)"
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                        value={rate}
                        onChangeText={onRate}
                        editable={custom && !disabled}
                        returnKeyType="done"
                        inputAccessoryViewButtonLabel="Fertig"
                        onSubmitEditing={Keyboard.dismiss}
                        style={[
                          styles.rate,
                          { color: p.text, backgroundColor: p.dark ? p.surface : p.surfaceMuted },
                        ]}
                      />
                      <Text style={{ ...TYPOGRAPHY.body, color: p.text }}>%</Text>
                    </View>
                  </View>
                </Animated.View>
              </Group>
            </>
          ) : null}
          <View style={styles.hint}>
            <Info size={16} color={p.textMuted} accessible={false} />
            <Text style={{ flex: 1, ...TYPOGRAPHY.small, color: p.textMuted }}>
              {insurance === "GKV"
                ? "Den aktuellen Zusatzbeitrag findest du auf der Website deiner Krankenkasse."
                : insurance === "PRIVATE_INSURANCE"
                  ? "Privat versichert · Standardprognose nicht verfügbar"
                  : "Abweichender Versicherungsfall · Standardprognose nicht verfügbar"}
            </Text>
          </View>
        </View>
      )}
    </SelectionSheet>
  );
}

type Option = (typeof NET_PAY_PENSION_OPTIONS)[number];
const titleFor = (item: Option) => (item.value === "NONE" ? "Keine Zusatzversorgung" : item.label);
function FundGroup({
  items,
  selected,
  disabled,
  select,
}: {
  readonly items: readonly Option[];
  readonly selected: NetPayPensionScheme | null;
  readonly disabled: boolean;
  readonly select: (value: NetPayPensionScheme) => void;
}) {
  const p = usePalette();
  if (!items.length) return null;
  return (
    <Group>
      {items.map((item, index) => {
        const [title, detail] = titleFor(item).split(" · ");
        const Icon =
          item.value === "NONE" ? CircleMinus : item.value === "UNKNOWN" ? CircleHelp : null;
        const checked = item.value === selected;
        return (
          <View key={item.value}>
            {index > 0 ? <Divider inset={!!Icon} /> : null}
            <Pressable
              accessibilityRole="radio"
              aria-checked={checked}
              accessibilityState={{ checked, selected: checked, disabled }}
              accessibilityLabel={"Zusatzversorgung: " + titleFor(item)}
              disabled={disabled}
              onPress={() => select(item.value)}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.65 : 1 }]}
            >
              {Icon ? <Icon color={p.text} size={19} accessible={false} /> : null}
              <View style={{ flex: 1, gap: SPACING.xxs }}>
                <Text
                  style={{ ...(checked ? TYPOGRAPHY.bodyStrong : TYPOGRAPHY.body), color: p.text }}
                >
                  {title}
                </Text>
                {detail ? (
                  <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>{detail}</Text>
                ) : null}
              </View>
              {checked ? <Check color={p.text} size={21} accessible={false} /> : null}
            </Pressable>
          </View>
        );
      })}
    </Group>
  );
}
const general = (item: Option) => item.value === "UNKNOWN" || item.value === "NONE";
const normalize = (text: string) =>
  text
    .trim()
    .toLocaleLowerCase("de-DE")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export function PensionSheet({
  selected,
  onSelect,
  onClose,
  disabled,
}: SheetProps & {
  readonly selected: NetPayPensionScheme | null;
  readonly onSelect: (value: NetPayPensionScheme) => void;
}) {
  const p = usePalette();
  const [query, setQuery] = useState("");
  const search = normalize(query);
  const matches = NET_PAY_PENSION_OPTIONS.filter((item) =>
    normalize(titleFor(item)).includes(search),
  );
  const fixedHeader = (
    <View style={styles.searchHeader}>
      <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>
        Die Kasse steht auf deiner Gehaltsabrechnung.
      </Text>
      <View style={[styles.search, { backgroundColor: p.dark ? p.surfaceRaised : p.surface }]}>
        <Search size={18} color={p.textMuted} accessible={false} />
        <TextInput
          accessibilityLabel="Zusatzversorgung suchen"
          editable={!disabled}
          value={query}
          onChangeText={setQuery}
          placeholder="Kasse oder Region suchen"
          placeholderTextColor={p.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          enablesReturnKeyAutomatically={false}
          onSubmitEditing={Keyboard.dismiss}
          style={{
            flex: 1,
            ...TYPOGRAPHY.body,
            color: p.text,
            minHeight: MINIMUM_TOUCH_TARGET,
            padding: 0,
          }}
        />
      </View>
    </View>
  );
  return (
    <SelectionSheet
      softFooter
      visible
      luna
      keyboardAware
      title="Zusatzversorgung"
      disabled={disabled}
      onClose={onClose}
      fixedHeader={fixedHeader}
      contentKey={search}
    >
      {(dismiss) => {
        const group = {
          disabled,
          selected,
          select: (value: NetPayPensionScheme) => {
            Keyboard.dismiss();
            onSelect(value);
            dismiss();
          },
        };
        return (
          <View style={styles.results}>
            {!search ? <FundGroup {...group} items={matches.filter(general)} /> : null}
            <Text accessibilityRole="header" style={[styles.heading, { color: p.text }]}>
              {search ? "Suchergebnisse" : "Versorgungskassen"}
            </Text>
            {matches.length ? (
              <FundGroup
                {...group}
                items={search ? matches : matches.filter((item) => !general(item))}
              />
            ) : (
              <Text
                accessibilityLiveRegion="polite"
                style={{ ...TYPOGRAPHY.body, color: p.textMuted }}
              >
                Keine passende Kasse gefunden.
              </Text>
            )}
          </View>
        );
      }}
    </SelectionSheet>
  );
}
const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md },
  group: { ...CONTROL_CORNERS, borderRadius: RADII.card, paddingHorizontal: SPACING.inset },
  row: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
  circle: {
    height: 22,
    width: 22,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  heading: { ...TYPOGRAPHY.bodyStrong, marginTop: SPACING.sm, marginHorizontal: SPACING.xxs },
  hint: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.sm, padding: SPACING.xxs },
  rate: {
    ...TYPOGRAPHY.body,
    textAlign: "right",
    minWidth: 80,
    minHeight: MINIMUM_TOUCH_TARGET,
    borderRadius: RADII.small,
    paddingHorizontal: SPACING.md,
  },
  clip: { overflow: "hidden" },
  measure: { position: "absolute", top: 0, left: 0, right: 0 },
  searchHeader: { paddingHorizontal: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.md },
  search: {
    ...CONTROL_CORNERS,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  results: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.lg, gap: SPACING.md },
});
