import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import Icon from "@/ui/icon";
import { CardSeparator, SurfaceCard } from "@/ui/design-system";
import { SelectionSheet } from "@/ui/selection-sheet";
import { usePalette } from "@/theme/palette";
import { SPACING, RADII } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { premiumCategory } from "@/engine/net-pay-premium-trace";
import { formatMinutes } from "@/engine/working-time";
import { SalaryFold, SalarySplit, SummaryLine } from "./salary-summary-ui";
import { netPayEuro } from "./net-pay-format";
import { salaryServiceDate, salaryShiftTime } from "./salary-service-presentation";
import { SALARY_PREMIUM_CATEGORIES } from "./net-pay-premium-details";
import type { earnedServiceRows } from "./earned-service-pay";

type Row = ReturnType<typeof earnedServiceRows>[number];
type Line = Row["premiumLines"][number];
type Option = { key: string; label: string };
export function ServiceTotals({
  totalCents,
  taxFreeCents,
  title,
}: {
  totalCents: number | null;
  taxFreeCents: number | null;
  title: string;
}) {
  const p = usePalette();
  const amount = totalCents === null ? "Noch offen" : netPayEuro(totalCents);
  return (
    <SurfaceCard>
      <View style={styles.inset}>
        <SummaryLine icon="time-outline" title={title} />
        <Text accessibilityLabel={title + ": " + amount} style={[styles.big, { color: p.text }]}>
          {amount}
        </Text>
        {totalCents !== null &&
        taxFreeCents !== null &&
        taxFreeCents >= 0 &&
        taxFreeCents <= totalCents ? (
          <SalarySplit kind="tax" first={taxFreeCents} second={totalCents - taxFreeCents} />
        ) : (
          <Text style={[TYPOGRAPHY.small, { color: p.textMuted, marginTop: SPACING.sm }]}>
            Steuerliche Aufteilung noch nicht verfügbar.
          </Text>
        )}
      </View>
    </SurfaceCard>
  );
}
export function ServiceFilter({
  count,
  options,
  active,
  onChange,
  amount,
  hasAbsence,
}: {
  count: number;
  options: readonly Option[];
  active: string | null;
  onChange: (value: string | null) => void;
  amount: (key: string | null) => number | null;
  hasAbsence: boolean;
}) {
  const [open, setOpen] = useState(false);
  const palette = usePalette();
  const label = options.find((o) => o.key === active)?.label ?? "Alle";
  const entries = hasAbsence
    ? count === 1
      ? "Eintrag"
      : "Einträge"
    : count === 1
      ? "Dienst"
      : "Dienste";
  return (
    <View style={styles.filter}>
      <Text accessibilityRole="header" style={[TYPOGRAPHY.sectionTitle, { color: palette.text }]}>
        {count} {entries}
      </Text>
      {options.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"Zuschlagsart: " + label}
          onPress={() => setOpen(true)}
          style={[styles.pill, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Icon name="options-outline" size={18} color={palette.text} />
          <Text style={[TYPOGRAPHY.label, { color: palette.text, flexShrink: 1 }]}>{label}</Text>
          <Icon name="chevron-down" size={16} color={palette.text} />
        </Pressable>
      ) : null}
      {open ? (
        <SelectionSheet
          luna
          visible={open}
          title="Zuschlagsart"
          closeInHeader="always"
          cancelLabel="Schließen"
          onClose={() => setOpen(false)}
        >
          {(dismiss) => (
            <View
              style={styles.inset}
              accessibilityRole="radiogroup"
              accessibilityLabel="Zuschlagsart"
            >
              <SurfaceCard>
                {[{ key: null, label: "Alle" }, ...options].map(({ key, label: name }, index) => {
                  const value = amount(key);
                  const text = value === null ? "Noch offen" : netPayEuro(value);
                  return (
                    <View key={key ?? "all"}>
                      {index ? <CardSeparator visible /> : null}
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityLabel={name}
                        accessibilityValue={{ text }}
                        accessibilityState={{ checked: key === active }}
                        onPress={() => {
                          onChange(key);
                          dismiss();
                        }}
                        style={styles.option}
                      >
                        <Text style={{ ...TYPOGRAPHY.body, color: palette.text, flex: 1 }}>
                          {name}
                        </Text>
                        <Text style={[styles.price, { color: palette.text }]}>{text}</Text>
                        <View style={{ width: 20 }}>
                          {active === key ? (
                            <Icon name="checkmark" color={palette.text} size={20} />
                          ) : null}
                        </View>
                      </Pressable>
                    </View>
                  );
                })}
              </SurfaceCard>
              <Text style={[TYPOGRAPHY.small, { color: palette.textMuted, marginTop: SPACING.md }]}>
                Der Filter zeigt nur den gewählten Anteil. Öffne einen Dienst, um alle Zuschläge zu
                sehen.
              </Text>
            </View>
          )}
        </SelectionSheet>
      ) : null}
    </View>
  );
}
function rate(line: Line) {
  const fixed = line.flatHourlyRate || line.ruleId === "tvl-saturday-fixed";
  const hourly = netPayEuro(Math.round(line.hourlyRate * 100)) + "/h";
  return {
    caption: formatMinutes(line.minutes) + " h · " + (fixed ? hourly : line.percentage + " %"),
    hourly,
    fixed,
  };
}
function Part({
  label,
  amount,
  lines,
  initialOpen,
  free,
  taxable,
}: {
  label: string;
  amount: number;
  lines: readonly Line[];
  initialOpen: boolean;
  free?: number;
  taxable?: number;
}) {
  const p = usePalette();
  const single = lines.length === 1 ? lines[0] : undefined;
  const category = single ? premiumCategory(single.key) : null;
  return (
    <SalaryFold
      title={label}
      initialOpen={initialOpen}
      amount={netPayEuro(amount)}
      icon={
        category === "NIGHT" ? "moon-outline" : category === "HOLIDAY" ? "star" : "time-outline"
      }
      summary={single ? rate(single).caption : undefined}
    >
      <View style={styles.details}>
        {lines.map((l, i) => {
          const r = rate(l);
          return (
            <View key={l.key + i} style={{ gap: SPACING.xs }}>
              {lines.length > 1 || l.label !== label ? (
                <Text style={[TYPOGRAPHY.small, { color: p.textSecondary }]}>
                  {l.label}
                  {!single ? " · " + r.caption : ""}
                </Text>
              ) : null}
              <Detail label={r.fixed ? "Fester Zuschlag" : "Stundenbasis"} value={r.hourly} />
            </View>
          );
        })}
        {free !== undefined ? <Detail label="Steuerfrei" value={netPayEuro(free)} green /> : null}
        {taxable !== undefined && taxable > 0 ? (
          <Detail label="Steuerpflichtig" value={netPayEuro(taxable)} />
        ) : null}
      </View>
    </SalaryFold>
  );
}
function Detail({
  label,
  value,
  green = false,
}: {
  label: string;
  value: string;
  green?: boolean;
}) {
  const p = usePalette();
  return (
    <View style={styles.pair}>
      <Text
        style={{
          ...TYPOGRAPHY.small,
          color: green ? p.positiveBalance : p.textSecondary,
          flexShrink: 1,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          ...TYPOGRAPHY.label,
          color: green ? p.positiveBalance : p.text,
          fontVariant: ["tabular-nums"],
        }}
      >
        {value}
      </Text>
    </View>
  );
}
export function ServiceDetail({
  row,
  filtered,
  filterLabel,
}: {
  row: Row;
  filtered?: number | null;
  filterLabel?: string;
}) {
  const p = usePalette();
  const { shift, tax, premiumLines, amountCents } = row;
  const { endDate, interval } = salaryShiftTime(shift);
  const year = endDate && endDate.slice(0, 4) !== row.date.slice(0, 4) ? endDate.slice(0, 4) : "";
  const categories = tax?.premiumBreakdown.filter((x) => x.paidPremiumCents > 0) ?? [];
  const extra = tax
    ? premiumLines.filter(
        (line) => !categories.some((x) => x.category === premiumCategory(line.key)),
      )
    : [];
  return (
    <View style={[styles.inset, { gap: SPACING.lg }]}>
      <View style={{ alignItems: "center", gap: SPACING.xs }}>
        <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>
          Zeitzuschläge für diesen Dienst
        </Text>
        <Text
          accessibilityLabel={
            "Gesamt: " + (amountCents === null ? "Noch offen" : netPayEuro(amountCents))
          }
          style={[styles.big, { color: p.text, textAlign: "center" }]}
        >
          {amountCents === null ? "Noch offen" : netPayEuro(amountCents)}
        </Text>
        {filterLabel && filtered != null && filtered !== amountCents ? (
          <Text style={{ ...TYPOGRAPHY.small, color: p.textSecondary }}>
            {filterLabel} · {netPayEuro(filtered)}
          </Text>
        ) : null}
      </View>
      <SurfaceCard>
        {endDate && shift?.startTime ? (
          <View style={[styles.inset, styles.pair]}>
            <View style={{ flexShrink: 1 }}>
              <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>
                {salaryServiceDate(row.date, true)}
              </Text>
              <Text style={{ ...TYPOGRAPHY.bodyStrong, color: p.text }}>{shift.startTime} Uhr</Text>
            </View>
            <View style={{ flex: 1, height: 1, backgroundColor: p.textMuted }} />
            <View style={{ flexShrink: 1, alignItems: "flex-end" }}>
              <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>
                {salaryServiceDate(endDate, true)}
                {year}
              </Text>
              <Text style={{ ...TYPOGRAPHY.bodyStrong, color: p.text }}>{shift.endTime} Uhr</Text>
            </View>
          </View>
        ) : (
          <Text style={[styles.inset, TYPOGRAPHY.body, { color: p.text }]}>{interval}</Text>
        )}
      </SurfaceCard>
      <Text accessibilityRole="header" style={{ ...TYPOGRAPHY.sectionTitle, color: p.text }}>
        Zuschläge im Detail
      </Text>
      <SurfaceCard>
        {tax
          ? categories.map((c, index) => (
              <View key={c.category}>
                {index ? <CardSeparator visible /> : null}
                <Part
                  label={
                    SALARY_PREMIUM_CATEGORIES.find((x) => x.category === c.category)?.label ??
                    c.category
                  }
                  amount={c.paidPremiumCents}
                  lines={premiumLines.filter((l) => premiumCategory(l.key) === c.category)}
                  free={c.taxFreeCents}
                  taxable={c.taxablePremiumCents}
                  initialOpen={!index}
                />
              </View>
            ))
          : premiumLines.map((l, index) => (
              <View key={l.key + index}>
                {index ? <CardSeparator visible /> : null}
                <Part
                  label={l.label}
                  amount={Math.round(l.amount * 100)}
                  lines={[l]}
                  initialOpen={!index}
                />
              </View>
            ))}
        {extra.length ? (
          <View style={styles.inset}>
            {extra.map((l, i) => (
              <Text key={l.key + i} style={{ ...TYPOGRAPHY.small, color: p.textSecondary }}>
                {l.label} · {rate(l).caption} · {rate(l).hourly}
              </Text>
            ))}
          </View>
        ) : null}
      </SurfaceCard>
      {tax ? (
        <SurfaceCard>
          <SalaryFold
            title="Steuern & Beiträge"
            icon="document-text-outline"
            summary={
              tax.taxablePremiumCents === 0 && tax.socialInsuranceLiablePremiumCents === 0
                ? "Vollständig steuer- und beitragsfrei"
                : netPayEuro(tax.taxFreeCents) + " steuerfrei"
            }
          >
            <View style={styles.details}>
              <Detail label="Steuerfrei" value={netPayEuro(tax.taxFreeCents)} green />
              <Detail label="Steuerpflichtig" value={netPayEuro(tax.taxablePremiumCents)} />
              <CardSeparator visible />
              <Detail
                label="Sozialversicherungsfrei"
                value={netPayEuro(tax.socialInsuranceFreeCents)}
              />
              <Detail
                label="Beitragspflichtig"
                value={netPayEuro(tax.socialInsuranceLiablePremiumCents)}
              />
              <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>
                Für Steuern und Sozialversicherung gelten unterschiedliche Grenzen.
              </Text>
            </View>
          </SalaryFold>
        </SurfaceCard>
      ) : (
        <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>
          Die steuerliche Aufteilung ist noch nicht verfügbar. Richte dafür deine Netto-Angaben ein.
        </Text>
      )}
      <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>
        Die Berechnung basiert auf den geplanten Dienstzeiten.
      </Text>
    </View>
  );
}
const styles = StyleSheet.create({
  inset: { padding: SPACING.lg },
  details: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.lg, gap: SPACING.sm },
  pair: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  big: { ...TYPOGRAPHY.highlightValue, fontVariant: ["tabular-nums"], marginTop: SPACING.xs },
  price: { ...TYPOGRAPHY.bodyStrong, fontVariant: ["tabular-nums"], flexShrink: 1 },
  option: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    gap: SPACING.sm,
  },
  filter: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  pill: {
    minHeight: 44,
    borderRadius: RADII.card,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
});
