import { useMemo, useState, type PropsWithChildren } from "react";
import { Text } from "@/ui/text";
import { View } from "react-native";
import type { MonthlyPayEstimate, ShiftEntry } from "@/domain/types";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { CardSeparator, EmptyState, SurfaceCard } from "@/ui/design-system";
import { SelectionSheet } from "@/ui/selection-sheet";
import { absencePaymentMonth } from "@/domain/salary-payment";
import { formatMonthTitle } from "@/engine/calendar";
import { useSalaryPaymentPreferences } from "./salary-payment-preferences";
import { ServiceTotals, ServiceFilter, ServiceDetail } from "./service-summary-ui";
import { premiumCategory } from "@/engine/net-pay-premium-trace";
import { buildPremiumBreakdown } from "@/features/analysis/premium-breakdown";
import { netPayEuro } from "./net-pay-format";
import { SalaryAmountRow } from "./salary-ui";
import {
  salaryServiceRows,
  salaryServiceDate,
  salaryShiftTime,
  type SalaryClassification,
} from "./salary-service-presentation";
import { SALARY_PREMIUM_CATEGORIES } from "./net-pay-premium-details";
import { ABSENCE_PAY_FILTER, earnedServiceRows, SPECIAL_DUTY_FILTER } from "./earned-service-pay";
import { SpecialDutyPayCard } from "./special-duty-pay-card";

export function NetPayServiceDetails({
  classification,
  shifts,
  pay,
  includeSpecialDutyPay = false,
  children,
}: PropsWithChildren<{
  readonly classification: SalaryClassification | null;
  readonly shifts: readonly ShiftEntry[];
  readonly pay?: MonthlyPayEstimate;
  readonly includeSpecialDutyPay?: boolean;
}>) {
  const palette = usePalette();
  const [filter, setFilter] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const allRows = useMemo<ReturnType<typeof earnedServiceRows>>(
    () =>
      includeSpecialDutyPay
        ? earnedServiceRows(pay, classification, shifts, null)
        : salaryServiceRows(pay, classification, shifts),
    [pay, classification, shifts, includeSpecialDutyPay],
  );
  const selected = allRows.find((row) => row.id === selectedId) ?? null;
  const specialRows = allRows.filter((row) => row.specialDuty);
  const hasSpecialPremiums = pay?.specialDutyBreakdowns?.some(
    (line) => line.standbyPay?.payrollTrace || line.calloutPay?.payrollTraces?.length,
  );
  const premiumCategories =
    hasSpecialPremiums && (classification || includeSpecialDutyPay)
      ? SALARY_PREMIUM_CATEGORIES.map(({ category, label }) => ({
          key: `sfn:${category}`,
          label,
          amount: includeSpecialDutyPay
            ? earnedServiceRows(pay, classification, shifts, `sfn:${category}`).reduce(
                (sum, row) => sum + (row.amountCents ?? 0),
                0,
              )
            : classification!.shifts.reduce(
                (sum, shift) =>
                  sum +
                  shift.premiumBreakdown
                    .filter((p) => p.category === category)
                    .reduce((n, p) => n + p.paidPremiumCents, 0),
                0,
              ),
        })).filter((row) => row.amount > 0)
      : pay
        ? buildPremiumBreakdown(pay.shiftBreakdowns, shifts, null).categories.filter(
            (row) => row.amount > 0,
          )
        : [];
  const hasAbsence = allRows.some((row) => row.absence);
  const categories = [
    ...premiumCategories,
    ...(specialRows.length
      ? [{ key: SPECIAL_DUTY_FILTER, label: "Bereitschaften", amount: 0 }]
      : []),
    ...(hasAbsence
      ? [{ key: ABSENCE_PAY_FILTER, label: "U/K-Aufschlag", amount: pay?.absencePayAmount ?? 0 }]
      : []),
  ];
  const activeFilter = categories.some((category) => category.key === filter) ? filter : null;
  const rows = useMemo<ReturnType<typeof earnedServiceRows>>(
    () =>
      includeSpecialDutyPay
        ? earnedServiceRows(pay, classification, shifts, activeFilter)
        : salaryServiceRows(pay, classification, shifts, activeFilter),
    [pay, classification, shifts, activeFilter, includeSpecialDutyPay],
  );
  function sumRows(entries: typeof rows, key: string | null) {
    return hasAbsence || specialRows.length || key !== null
      ? entries.some((row) => row.amountCents === null)
        ? null
        : entries.reduce((sum, row) => sum + (row.amountCents ?? 0), 0)
      : (classification?.paidPremiumCents ?? Math.round((pay?.timePremiumAmount ?? 0) * 100));
  }
  const totalCents = sumRows(rows, activeFilter);
  const taxCategory = activeFilter?.startsWith("sfn:")
    ? activeFilter.slice(4)
    : activeFilter === null
      ? null
      : premiumCategory(activeFilter);
  const taxLines = (classification?.shifts ?? [])
    .flatMap((shift) => shift.premiumBreakdown)
    .filter((line) => line.category === taxCategory);
  // A raw tariff key may share an SFN category with other keys (e.g. preholiday).
  // Show its tax split only when the classified cash identifies that selection exactly.
  const taxFreeCents =
    activeFilter === ABSENCE_PAY_FILTER
      ? 0
      : classification === null
        ? null
        : activeFilter === null
          ? classification.taxFreeCents
          : activeFilter === SPECIAL_DUTY_FILTER
            ? specialRows.reduce((sum, row) => sum + (row.tax?.taxFreeCents ?? 0), 0)
            : taxLines.reduce((sum, line) => sum + line.paidPremiumCents, 0) === totalCents
              ? taxLines.reduce((sum, line) => sum + line.taxFreeCents, 0)
              : null;
  const filterLabel = categories.find((c) => c.key === activeFilter)?.label;
  const filterAmount = (key: string | null) => {
    if (key === activeFilter) return totalCents;
    const entries =
      key === null
        ? allRows
        : includeSpecialDutyPay
          ? earnedServiceRows(pay, classification, shifts, key)
          : salaryServiceRows(pay, classification, shifts, key);
    return sumRows(entries, key);
  };
  return (
    <>
      <ServiceTotals
        totalCents={totalCents}
        taxFreeCents={taxFreeCents}
        title={
          activeFilter === ABSENCE_PAY_FILTER
            ? "U/K-Aufschlag"
            : (specialRows.length || hasAbsence) && activeFilter === null
              ? "Zuschläge erarbeitet"
              : activeFilter === SPECIAL_DUTY_FILTER
                ? "Bereitschaftsvergütung"
                : "Zeitzuschläge"
        }
      />
      {children}
      <ServiceFilter
        count={rows.length}
        options={categories.length > 1 || specialRows.length || hasAbsence ? categories : []}
        active={activeFilter}
        onChange={setFilter}
        hasAbsence={rows.some((r) => !!r.absence)}
        amount={filterAmount}
      />
      <View testID="net-pay-service-details" style={{ gap: SPACING.md }}>
        <SurfaceCard>
          {!rows.length ? (
            <EmptyState
              title="Keine Zeitzuschläge"
              message="In diesem Monat wurden keine Zeitzuschläge berechnet."
            />
          ) : (
            rows.map((row, index) => {
              const time = salaryShiftTime(row.shift);
              return (
                <View key={row.id}>
                  {index ? <CardSeparator visible /> : null}
                  <SalaryAmountRow
                    quiet
                    emphasizeValue
                    icon={
                      row.absence || row.specialDuty
                        ? "calendar-outline"
                        : time.nextDay || row.shift?.title.toLowerCase().includes("nacht")
                          ? "moon-outline"
                          : "sunny-outline"
                    }
                    attention={row.specialDuty?.complete === false}
                    label={row.date ? salaryServiceDate(row.date, true) : "Dienst"}
                    value={row.amountCents === null ? "Noch offen" : netPayEuro(row.amountCents)}
                    subtitle={
                      row.absence
                        ? "U/K-Aufschlag · " +
                          (row.absence.type === "SICK" ? "Krankheit" : "Urlaub")
                        : `${row.shift?.title ?? "Dienst"} · ${time.interval}${time.nextDay ? " · Folgetag" : ""}`
                    }
                    onPress={() => setSelectedId(row.id)}
                  />
                </View>
              );
            })
          )}
        </SurfaceCard>
        <SelectionSheet
          luna
          visible={selected !== null}
          title={
            selected
              ? `${selected.shift?.title ?? "Dienst"} · ${selected.date ? salaryServiceDate(selected.date, true) : ""}`
              : "Dienst"
          }
          closeInHeader="always"
          cancelLabel="Schließen"
          onClose={() => setSelectedId(null)}
          contentKey={selected?.id}
        >
          {() =>
            selected?.absence ? (
              <AbsenceAmountRow day={selected.absence} />
            ) : selected?.specialDuty ? (
              <View style={{ padding: SPACING.lg, gap: SPACING.lg }} testID="premium-duty-detail">
                <Text
                  accessibilityRole="header"
                  style={{ ...TYPOGRAPHY.sectionTitle, color: palette.text }}
                >
                  Berechnung dieses Dienstes
                </Text>
                <SpecialDutyPayCard plain lines={[selected.specialDuty]} />
                <CardSeparator inset={0} />
                <SalaryAmountRow
                  quiet
                  label="Gesamt"
                  value={
                    selected.amountCents === null ? "Noch offen" : netPayEuro(selected.amountCents)
                  }
                  emphasizeValue
                />
                {classification && selected.amountCents !== null ? (
                  <>
                    <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted }}>
                      Steuerfrei {netPayEuro(selected.tax?.taxFreeCents ?? 0)} · Steuerpflichtig{" "}
                      {netPayEuro(selected.amountCents - (selected.tax?.taxFreeCents ?? 0))}
                    </Text>
                    <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted }}>
                      Sozialversicherungsfrei{" "}
                      {netPayEuro(selected.tax?.socialInsuranceFreeCents ?? 0)} · Beitragspflichtig{" "}
                      {netPayEuro(
                        selected.amountCents - (selected.tax?.socialInsuranceFreeCents ?? 0),
                      )}
                    </Text>
                  </>
                ) : null}
              </View>
            ) : selected ? (
              <ServiceDetail
                row={selected}
                filterLabel={filterLabel}
                filtered={rows.find((x) => x.id === selected.id)?.amountCents}
              />
            ) : null
          }
        </SelectionSheet>
      </View>
    </>
  );
}

function AbsenceAmountRow({
  day,
}: {
  day: NonNullable<MonthlyPayEstimate["absencePayDays"]>[number];
}) {
  const payment = useSalaryPaymentPreferences();
  const month =
    payment.ready && !payment.error
      ? formatMonthTitle(absencePaymentMonth(payment.preferences, day.date.slice(0, 7)))
      : null;
  const details = [
    day.type === "SICK" ? "Krankheit" : "Urlaub",
    day.manual ? "laut Abrechnung" : "geschätzter Tagessatz",
    "steuerpflichtig",
    ...(month ? ["Auszahlung im " + month] : []),
  ];
  return (
    <SalaryAmountRow
      label="U/K-Aufschlag"
      value={netPayEuro(day.dailyRateCents)}
      subtitle={details.join(" · ")}
    />
  );
}
