import { useShiftPayPreview } from "./use-shift-pay-preview";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { SfnPremiumCategory } from "@/domain/net-pay-sfn";
import { knownSpecialDutyCashCents, type SpecialDutyPayLine } from "@/domain/special-duty-pay";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { payrollTariffContinuation } from "@/engine/payroll-tariff-continuation";
import { calculateSpecialDutyPay } from "@/engine/special-duty-pay";
import { formatPreciseMinutes } from "@/engine/working-time";
import { formatEuro } from "@/features/analysis/salary-summary-state";
import { provisionalTariffCaption } from "@/features/salary/provisional-tariff-caption";
import type { RuleResolver } from "@/rules/rule-resolver";
import { usePalette } from "@/theme/palette";
import { CONTROL_HEIGHT, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { ResponsiveFieldRow } from "@/ui/form-controls";
import Ionicons from "@/ui/icon";
import { WarningSymbol } from "@/ui/warning-symbol";
import { Text } from "@/ui/text";

const premiumLabels: Record<SfnPremiumCategory, string> = {
  NIGHT: "Nachtzuschlag",
  HOLIDAY: "Feiertagszuschlag",
  SUNDAY: "Sonntagszuschlag",
  SATURDAY: "Samstagszuschlag",
  OTHER: "Weitere Zeitzuschläge",
};

function cashDetails(line: SpecialDutyPayLine, timeOff: boolean) {
  const standby = line.standbyPay;
  if (standby) {
    return timeOff
      ? ([["Nachtzuschlag", standby.cashAmountCents]] as const)
      : ([
          ["Bereitschaftsentgelt", standby.baseAmountCents],
          ["Feiertagszuschlag", standby.holidayPremiumCents],
          ["Nachtzuschlag", standby.nightPremiumCents],
          ["Sonntagszuschlag", standby.sundayPremiumCents],
          ["Überstundenzuschlag", standby.overtimePremiumCents],
        ] as const);
  }
  const callout = line.calloutPay;
  if (!callout) return [];
  const premiums = new Map<SfnPremiumCategory, number>();
  for (const trace of callout.payrollTraces ?? []) {
    for (const payment of trace.payments) {
      const category = payment.category ?? "OTHER";
      premiums.set(category, (premiums.get(category) ?? 0) + payment.amountCents);
    }
  }
  return [
    ["Rufbereitschaftspauschale", line.baseAmountCents],
    ["Einsatzvergütung", (callout.baseAmountCents ?? 0) + (callout.overtimePremiumCents ?? 0)],
    ...Array.from(premiums, ([category, cents]) => [premiumLabels[category], cents] as const),
  ] as const;
}

export function SpecialDutyOverview({
  shift,
  duration,
  profile,
  resolver,
  onOpenBilling,
}: {
  readonly shift: ShiftEntry;
  readonly duration: string;
  readonly profile: UserProfile | null;
  readonly resolver: RuleResolver;
  readonly onOpenBilling?: () => void;
}) {
  const palette = usePalette();
  const [expanded, setExpanded] = useState(false);
  const native = useShiftPayPreview(shift, profile, true);
  const { line, tariffCaption } = useMemo(() => {
    if (native !== undefined)
      return { line: native?.duty?.line, tariffCaption: native?.tariffCaption };
    if (!profile) return { line: undefined, tariffCaption: undefined };
    const month = shift.date.slice(0, 7);
    const continuation = payrollTariffContinuation(resolver, month);
    const [line] = calculateSpecialDutyPay(month, [shift], profile, continuation.resolver);
    return { line, tariffCaption: provisionalTariffCaption([...continuation.referenceMonths]) };
  }, [native, profile, resolver, shift]);
  const duty = shift.specialDuty;
  const timeOff = duty?.settlement === "TIME_OFF";
  const amount =
    native !== undefined
      ? (native?.duty?.amountCents ?? null)
      : line
        ? knownSpecialDutyCashCents(line)
        : null;
  const available = !!line?.complete;
  const minutes = line?.standbyPay?.timeCreditMinutes ?? line?.calloutPay?.timeCreditMinutes ?? 0;
  const credit = minutes > 0 ? `${formatPreciseMinutes(minutes)} h` : null;
  const onlyTime = available && timeOff && amount === 0 && credit !== null;
  const value = onlyTime ? credit : amount === null ? "Noch offen" : formatEuro(amount / 100);
  const label = onlyTime
    ? "Freizeitausgleich"
    : duty?.kind === "ON_CALL" && amount !== null && (!available || !line?.calloutPay)
      ? "Pauschale · brutto"
      : amount === null && duty?.kind === "STANDBY"
        ? "Bereitschaftsvergütung"
        : amount === null
          ? "Rufbereitschaftsvergütung"
          : "Vergütung · brutto";
  const details =
    available && line
      ? (native?.duty && line.calloutPay && !line.standbyPay
          ? [
              ["Rufbereitschaftspauschale", line.baseAmountCents] as const,
              ["Einsatzvergütung", native.duty.calloutCents] as const,
              ...native.duty.premiums.map(
                ([category, cents]) => [premiumLabels[category], cents] as const,
              ),
            ]
          : cashDetails(line, timeOff)
        ).filter(([, cents]) => (cents ?? 0) > 0)
      : [];
  const expandable =
    details.length > 1 ||
    (details.length > 0 && timeOff) ||
    (!onlyTime && credit !== null && available);
  const review =
    !available &&
    line?.source &&
    onOpenBilling &&
    ((duty?.kind === "STANDBY" &&
      !!line.standbyPay &&
      line.standbyPay.factorBasisPoints === null) ||
      (duty?.kind === "ON_CALL" && (!duty.calloutsComplete || duty.settlement === "UNKNOWN")))
      ? onOpenBilling
      : undefined;
  const note = available
    ? undefined
    : duty?.kind === "ON_CALL" && amount !== null && !duty.calloutsComplete
      ? "Einsätze bestätigen"
      : (line?.notes[0] ?? "Für die Vergütung fehlt eine Abrechnungsgrundlage.");
  const metric = (
    <>
      <View style={styles.metricValue}>
        {amount === null ? <WarningSymbol /> : null}
        <Text
          style={{
            ...TYPOGRAPHY.screenTitle,
            color: amount === null ? palette.warningText : palette.text,
            textAlign: "center",
            fontVariant: ["tabular-nums"],
          }}
        >
          {value}
        </Text>
        {expandable ? (
          <Ionicons
            accessible={false}
            name={expanded ? "chevron-up" : "chevron-down"}
            size={16}
            color={palette.textMuted}
          />
        ) : null}
      </View>
      <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted, textAlign: "center" }}>
        {label}
      </Text>
    </>
  );
  return (
    <>
      <ResponsiveFieldRow style={styles.metrics}>
        <View style={styles.metric}>
          <Text
            style={{
              ...TYPOGRAPHY.screenTitle,
              color: palette.text,
              textAlign: "center",
              fontVariant: ["tabular-nums"],
            }}
          >
            {duration}
          </Text>
          <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted }}>Dauer</Text>
        </View>
        {expandable || (review && amount === null) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}, ${value}`}
            accessibilityState={expandable ? { expanded } : undefined}
            onPress={expandable ? () => setExpanded(!expanded) : review}
            style={styles.metric}
          >
            {metric}
          </Pressable>
        ) : (
          <View style={styles.metric}>{metric}</View>
        )}
      </ResponsiveFieldRow>
      {!available && amount !== null ? (
        <DetailRow label="Einsatzvergütung und Zuschläge" value="Noch offen" />
      ) : null}
      {note && review ? (
        <Pressable accessibilityRole="button" onPress={review} style={styles.recovery}>
          <WarningSymbol />
          <Text style={{ ...TYPOGRAPHY.small, color: palette.warningText, flex: 1 }}>{note}</Text>
          <Ionicons accessible={false} name="chevron-forward" size={15} color={palette.warning} />
        </Pressable>
      ) : note ? (
        <Text
          style={{
            ...TYPOGRAPHY.small,
            color: palette.textMuted,
            textAlign: "center",
            paddingVertical: SPACING.sm,
          }}
        >
          {note}
        </Text>
      ) : null}
      {amount !== null && tariffCaption ? (
        <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted, textAlign: "center" }}>
          {tariffCaption}
        </Text>
      ) : null}
      {available && expanded ? (
        <View>
          {details.map(([title, cents]) => (
            <DetailRow key={title} label={title} value={formatEuro(cents! / 100)} />
          ))}
          {credit !== null ? <DetailRow label="Zeitgutschrift" value={credit} /> : null}
        </View>
      ) : null}
    </>
  );
}

function DetailRow({ label, value }: { readonly label: string; readonly value: string }) {
  const palette = usePalette();
  return (
    <View style={[styles.detail, { borderTopColor: palette.cardSeparator }]}>
      <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted, flex: 1 }}>{label}</Text>
      <Text
        style={{
          ...TYPOGRAPHY.small,
          color: palette.text,
          textAlign: "right",
          flexShrink: 1,
          fontVariant: ["tabular-nums"],
        }}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  metrics: { marginTop: SPACING.md, gap: SPACING.md },
  metric: { alignItems: "center", gap: SPACING.xs, minHeight: CONTROL_HEIGHT.regular },
  metricValue: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.xxs,
  },
  detail: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  recovery: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: CONTROL_HEIGHT.regular,
    gap: SPACING.xs,
  },
});
