import { useShiftPayPreview } from "./use-shift-pay-preview";
import { useMemo } from "react";
import { quantityText } from "@/ui/quantity-text";
import { StyleSheet, View } from "react-native";
import { usePflegeShiftProfile } from "@/application/pflegeshift-provider";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { absencePayTariffAt } from "@/domain/absence-pay";
import { useAbsencePayPreview } from "./use-absence-pay-preview";
import { employmentProfileAt } from "@/domain/employment-history";
import { DUTY_LABELS } from "@/domain/special-duty";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { ownSalaryMonthPay } from "@/engine/manual-salary-gross";
import { payrollTariffContinuation } from "@/engine/payroll-tariff-continuation";
import { isPayrollTariffContinuation } from "@/engine/payroll-tariff-dates";
import { remunerationShiftDays } from "@/engine/remuneration-shift-days";
import { calculateShiftPremiumBreakdown } from "@/engine/simple-pay";
import { projectRegularPayShifts } from "@/engine/special-duty";
import { getTariffRulePackage } from "@/engine/tariff";
import { formatEuro } from "@/features/analysis/salary-summary-state";
import { provisionalTariffCaption } from "@/features/salary/provisional-tariff-caption";
import type { RuleResolver } from "@/rules/rule-resolver";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { ResponsiveFieldRow } from "@/ui/form-controls";
import { Text } from "@/ui/text";
import { SpecialDutyOverview } from "./special-duty-overview";

const nextDayFormatter = new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "UTC" });

export function shiftOverviewPremium(
  shift: ShiftEntry,
  profile: UserProfile | null,
  resolver: RuleResolver,
) {
  if (!profile) return null;
  const datedProfile = employmentProfileAt(profile, shift.date);
  try {
    if (!datedProfile.tariff) {
      const months = new Set(
        projectRegularPayShifts([shift])
          .flatMap((part) => remunerationShiftDays(part, datedProfile.timeZone))
          .map(({ date }) => date.slice(0, 7)),
      );
      const own = [...months].flatMap((month) => {
        const pay = ownSalaryMonthPay(month, [shift], profile, resolver);
        return pay ? [pay] : [];
      });
      return own.some((pay) => pay.available || pay.timePremiumAmount > 0)
        ? own.reduce((sum, pay) => sum + Math.round(pay.timePremiumAmount * 100), 0) / 100
        : null;
    }
    const payrollResolver = isPayrollTariffContinuation(resolver)
      ? resolver
      : payrollTariffContinuation(resolver, shift.date.slice(0, 7)).resolver;
    if (
      !getTariffRulePackage(shift.date, payrollResolver) ||
      remunerationShiftDays(shift, datedProfile.timeZone).some(
        ({ date }) => date !== shift.date && !getTariffRulePackage(date, payrollResolver),
      )
    )
      return null;
    const { premiumLines, overtimePremiumAmount } = calculateShiftPremiumBreakdown(
      shift,
      datedProfile,
      payrollResolver,
    );
    return premiumLines.reduce((total, line) => total + line.amount, overtimePremiumAmount);
  } catch {
    // A date, draft, or tariff-data error must not prevent opening the shift.
    return null;
  }
}

export function ShiftEditOverview({
  shift,
  outage,
  durationMinutes,
  onOpenBilling,
}: {
  readonly shift: ShiftEntry;
  readonly outage?: ShiftEntry["absencePay"];
  readonly durationMinutes: number | null;
  readonly onOpenBilling?: () => void;
}) {
  const palette = usePalette();
  const { profile, calculationProfile } = usePflegeShiftProfile();
  const { resolver } = useRuleCatalogRuntime();
  const effectiveProfile = calculationProfile ?? profile;
  const { startTime, endTime, specialDuty } = shift;
  const type = outage ? "SICK" : shift.type;
  const bonusCents = shift.substitutionBonusCents ?? 0;
  const native = useShiftPayPreview(
    shift,
    effectiveProfile,
    !outage &&
      (!specialDuty || specialDuty.kind === "SPLIT") &&
      type !== "SICK" &&
      type !== "VACATION" &&
      !!effectiveProfile &&
      !!employmentProfileAt(effectiveProfile, shift.date).tariff,
  );
  const { timePremium, tariffCaption } = useMemo(() => {
    if (native !== undefined)
      return { timePremium: native?.total ?? null, tariffCaption: native?.tariffCaption };
    if (outage || (specialDuty && specialDuty.kind !== "SPLIT"))
      return { timePremium: null, tariffCaption: undefined };
    const continuation = payrollTariffContinuation(resolver, shift.date.slice(0, 7));
    const timePremium = shiftOverviewPremium(shift, effectiveProfile, continuation.resolver);
    return {
      timePremium,
      tariffCaption:
        timePremium === null
          ? undefined
          : provisionalTariffCaption([...continuation.referenceMonths]),
    };
  }, [effectiveProfile, native, outage, resolver, shift, specialDuty]);
  const premiumDetail = [
    bonusCents > 0 ? `Einspringzulage ${formatEuro(bonusCents / 100)}` : undefined,
    tariffCaption,
  ]
    .filter(Boolean)
    .join("\n");
  const showHours = !shift.allDay && !specialDuty && startTime !== null && endTime !== null;
  const timeLabel = showHours
    ? `${startTime} – ${endTime}`
    : specialDuty
      ? DUTY_LABELS[specialDuty.kind]
      : "Ganztägig";
  const nextDay = new Date(`${shift.date}T12:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const endLabel =
    showHours && endTime < startTime ? `Ende am ${nextDayFormatter.format(nextDay)} · ` : "";
  const duration =
    durationMinutes === null
      ? "–"
      : `${Math.floor(durationMinutes / 60)} h ${durationMinutes % 60} min`;

  return (
    <View style={styles.overview} testID="shift-edit-overview">
      <Text
        style={[TYPOGRAPHY.highlightValue, styles.value, { color: palette.text }]}
        accessibilityRole="header"
      >
        {timeLabel}
      </Text>
      {showHours || outage ? (
        <Text style={[TYPOGRAPHY.small, styles.centered, { color: palette.textMuted }]}>
          {outage ? "Krankheitsausfall" : null}
          {showHours ? `${outage ? " · " : ""}${endLabel}${shift.breakMinutes} Min. Pause` : null}
        </Text>
      ) : null}
      {specialDuty && specialDuty.kind !== "SPLIT" ? (
        <SpecialDutyOverview
          key={shift.id}
          shift={shift}
          duration={duration}
          profile={effectiveProfile}
          resolver={resolver}
          onOpenBilling={onOpenBilling}
        />
      ) : effectiveProfile &&
        (type === "VACATION" || type === "SICK") &&
        absencePayTariffAt(effectiveProfile, shift.date) ? (
        <AbsenceOverviewMetrics
          shift={shift}
          type={type}
          profile={effectiveProfile}
          duration={duration}
          outage={outage}
        />
      ) : type === "SICK" ? (
        <OverviewMetrics
          duration={duration}
          durationLabel="Zeitgutschrift"
          label="Gearbeitet"
          amount="0 h"
        />
      ) : (
        <OverviewMetrics
          duration={duration}
          durationLabel={specialDuty ? "Dauer" : "Arbeitszeit"}
          label="Zuschlag gesamt"
          amount={formatEuro(
            native === undefined && bonusCents > 0
              ? (timePremium ?? 0) + bonusCents / 100
              : timePremium,
          )}
          detail={premiumDetail}
        />
      )}
      {specialDuty && specialDuty.kind !== "SPLIT" && bonusCents > 0 ? (
        <Text style={[TYPOGRAPHY.small, styles.centered, { color: palette.textMuted }]}>
          Einspringzulage {formatEuro(bonusCents / 100)}
        </Text>
      ) : null}
    </View>
  );
}

function AbsenceOverviewMetrics({
  shift,
  type,
  profile,
  duration,
  outage,
}: {
  readonly shift: ShiftEntry;
  readonly type: "VACATION" | "SICK";
  readonly profile: UserProfile;
  readonly duration: string;
  readonly outage: ShiftEntry["absencePay"];
}) {
  const preview = useAbsencePayPreview({
    original: shift,
    type,
    profile,
    date: shift.date,
    value: outage ?? shift.absencePay ?? null,
  });
  return (
    <OverviewMetrics
      duration={duration}
      durationLabel={type === "SICK" ? "Zeitgutschrift" : "Arbeitszeit"}
      label={preview.label ?? "U/K-Aufschlag"}
      amount={preview.value}
      detail={preview.reason ? quantityText(preview.reason) : preview.reason}
    />
  );
}

function OverviewMetrics({
  duration,
  durationLabel,
  label,
  amount,
  detail,
}: {
  readonly duration: string;
  readonly durationLabel: string;
  readonly label: string;
  readonly amount: string;
  readonly detail?: string;
}) {
  const palette = usePalette();
  return (
    <>
      <ResponsiveFieldRow style={styles.metrics}>
        <View style={styles.metric}>
          <Text style={[TYPOGRAPHY.screenTitle, styles.value, { color: palette.text }]}>
            {duration}
          </Text>
          <Text style={[TYPOGRAPHY.small, styles.centered, { color: palette.textMuted }]}>
            {durationLabel}
          </Text>
        </View>
        <View style={styles.metric}>
          <Text
            style={[TYPOGRAPHY.screenTitle, styles.value, { color: palette.text }]}
            accessibilityLabel={amount === formatEuro(null) ? "Nicht verfügbar" : undefined}
          >
            {amount}
          </Text>
          <Text style={[TYPOGRAPHY.small, styles.centered, { color: palette.textMuted }]}>
            {label}
          </Text>
        </View>
      </ResponsiveFieldRow>
      {detail ? (
        <Text style={[TYPOGRAPHY.small, styles.centered, { color: palette.textMuted }]}>
          {detail}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  overview: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.lg, gap: SPACING.xs },
  metrics: { marginTop: SPACING.md, gap: SPACING.md },
  metric: { alignItems: "center", gap: SPACING.xs },
  centered: { textAlign: "center" },
  value: { textAlign: "center", fontVariant: ["tabular-nums"] },
});
