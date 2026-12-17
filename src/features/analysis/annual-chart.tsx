import { AnnualHoursPlot, HoursLegend } from "./annual-hours-plot";
import { useAnnualScrub } from "./use-annual-scrub";
import { formatMinutes, formatPreciseMinutes } from "@/engine/working-time";
import { useState, type ComponentProps } from "react";
import { Pressable, View } from "react-native";
import { formatMonthTitle } from "@/engine/calendar";
import { Text } from "@/ui/text";
import Icon from "@/ui/icon";
import { selectionFeedback } from "@/ui/haptics";
import { usePalette } from "@/theme/palette";
import { RADII, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY, TEXT_MAX_SCALE } from "@/theme/typography";
import { CardSeparator } from "@/ui/design-system";

export function AnnualHeading({
  icon,
  title,
}: {
  readonly icon: ComponentProps<typeof Icon>["name"];
  readonly title: string;
}) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm }}>
      <Icon name={icon} color={p.text} size={20} accessibilityElementsHidden />
      <Text
        accessibilityRole="header"
        style={{ ...TYPOGRAPHY.bodyStrong, color: p.text, flexShrink: 1 }}
      >
        {title}
      </Text>
    </View>
  );
}

interface MonthBar {
  readonly month: string;
  readonly value: number | null;
  readonly display: string;
  readonly target?: number | null;
  readonly balance?: number | null;
  readonly disabled?: boolean;
}
export function annualMonthName(month: string) {
  return formatMonthTitle(month).replace(/ \d{4}$/u, "");
}
export function AnnualChart({
  months,
  onSelectMonth,
  net = false,
  hoursLabel,
}: {
  readonly months: readonly MonthBar[];
  readonly onSelectMonth: (month: string) => void;
  readonly hoursLabel?: string;
  readonly net?: boolean;
}) {
  const p = usePalette();
  const [selection, setSelection] = useState<string>();
  const available = months.filter((m) => m.value !== null);
  const selected = months.find((m) => m.month === selection) ?? available.at(-1);
  const scrub = useAnnualScrub(months.length, (i) => {
    const item = months[i];
    if (item && !item.disabled) {
      selectionFeedback();
      setSelection(item.month);
    }
  });
  if (!selected) return null;
  const target = selected.target == null ? null : "Soll " + formatMinutes(selected.target) + " h";
  const delta =
    selected.balance == null || selected.value === null || !target
      ? null
      : selected.balance > 0
        ? "+" + formatPreciseMinutes(selected.balance) + " h"
        : selected.balance === 0
          ? "Soll erreicht"
          : formatPreciseMinutes(-selected.balance) + " h unter Soll";
  const max = Math.max(1, ...available.map((m) => Math.abs(m.value ?? 0)));
  const color = net ? p.positiveBalance : p.text;
  const selectedLabel = annualMonthName(selected.month);
  return (
    <View style={{ gap: SPACING.md, paddingTop: SPACING.md }}>
      <View
        {...scrub.handlers}
        onLayout={(e) => scrub.layout(e.nativeEvent.layout.width)}
        style={{ flexDirection: "row" }}
      >
        {hoursLabel ? <AnnualHoursPlot months={months} selection={selected.month} /> : null}
        {months.map((item, index) => {
          const chosen = item.month === selected.month;
          const name = annualMonthName(item.month);
          const missing = item.value === null;
          return (
            <Pressable
              key={item.month}
              onTouchStart={() => scrub.begin(index)}
              disabled={item.disabled}
              accessibilityRole={item.disabled ? "image" : "button"}
              accessibilityLabel={
                "Monatswert " + formatMonthTitle(item.month) + ": " + item.display
              }
              accessibilityState={{ selected: chosen }}
              onPress={() => {
                selectionFeedback();
                setSelection(item.month);
              }}
              style={({ pressed }) => ({
                flex: 1,
                alignItems: "center",
                gap: SPACING.xs,
                opacity: pressed ? 0.65 : 1,
              })}
            >
              {hoursLabel ? (
                <View style={{ height: 144 }} />
              ) : (
                <View
                  style={{ height: 92, width: "64%", maxWidth: 19, justifyContent: "flex-end" }}
                >
                  {missing ? (
                    <View
                      style={{
                        height: "100%",
                        borderRadius: RADII.small / 2,
                        borderWidth: 1,
                        borderStyle: "dashed",
                        borderColor: chosen ? p.textMuted : p.separator,
                        backgroundColor: p.surfaceMuted,
                      }}
                    />
                  ) : (
                    <View
                      style={{
                        height: Math.max(3, Math.round((92 * Math.abs(item.value ?? 0)) / max)),
                        borderRadius: RADII.small / 2,
                        backgroundColor: (item.value ?? 0) < 0 ? p.danger : color,
                        opacity: chosen ? 1 : 0.46,
                      }}
                    />
                  )}
                </View>
              )}
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={{
                  ...TYPOGRAPHY.caption,
                  color: chosen ? color : p.textMuted,
                  fontWeight: chosen ? "600" : "400",
                }}
              >
                {name[0]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {hoursLabel ? (
        <HoursLegend label={hoursLabel} hasTarget={months.some((m) => m.target != null)} />
      ) : null}
      <CardSeparator inset={0} visible />
      <Pressable
        accessibilityRole="button"
        disabled={selected.disabled}
        accessibilityLabel={
          "Details für " +
          selectedLabel +
          " · " +
          selected.display +
          (target ? " · " + target : "") +
          (delta ? " · " + delta : "")
        }
        onPress={() => {
          selectionFeedback();
          onSelectMonth(selected.month);
        }}
        style={({ pressed }) => ({
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACING.sm,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Text style={{ flex: 1, ...TYPOGRAPHY.bodyStrong, color: p.text }}>{selectedLabel}</Text>
        <Text
          accessibilityLiveRegion="polite"
          style={{
            flexShrink: 1,
            ...TYPOGRAPHY.bodyStrong,
            color: selected.value === null ? p.textMuted : color,
            textAlign: "right",
            fontVariant: ["tabular-nums"],
          }}
        >
          {selected.display}
        </Text>
        {!selected.disabled ? <Icon name="chevron-forward" size={17} color={p.textMuted} /> : null}
      </Pressable>
    </View>
  );
}
