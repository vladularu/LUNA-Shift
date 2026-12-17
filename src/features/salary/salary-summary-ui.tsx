import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import Icon from "@/ui/icon";
import { usePalette } from "@/theme/palette";
import { RADII, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { InfoDisclosure } from "../settings/info-disclosure";
import { netPayEuro } from "./net-pay-format";

type Name = ComponentProps<typeof Icon>["name"];
type LineProps = {
  icon: Name;
  title: string;
  amount?: string;
  summary?: string;
  deduction?: boolean;
};
export function SummaryLine({
  icon,
  title,
  amount,
  summary,
  titleAccessory,
  deduction,
}: LineProps & { titleAccessory?: ReactNode }) {
  const p = usePalette();
  const { width, fontScale } = useLunaWindowDimensions();
  const stack =
    amount && (deduction ? width < 365 * Math.max(1, fontScale) : width < 365 || fontScale >= 1.2);
  const name = (
    <Text
      style={{
        ...TYPOGRAPHY.bodyStrong,
        color: p.text,
        ...(titleAccessory ? { flexShrink: 1 } : {}),
      }}
    >
      {title}
    </Text>
  );
  return (
    <View style={styles.line}>
      <Icon name={icon} color={p.text} size={21} />
      <View style={styles.flex}>
        {titleAccessory ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.xxs }}>
            {name}
            {titleAccessory}
          </View>
        ) : (
          name
        )}
        {summary ? (
          <Text style={{ ...TYPOGRAPHY.small, color: p.textMuted }}>{summary}</Text>
        ) : null}
        {stack ? (
          <Text style={[styles.amount, deduction && { textAlign: "right" }, { color: p.text }]}>
            {amount}
          </Text>
        ) : null}
      </View>
      {amount && !stack ? <Text style={[styles.amount, { color: p.text }]}>{amount}</Text> : null}
    </View>
  );
}

export function SummaryHeader(props: LineProps) {
  return (
    <View
      style={styles.header}
      accessible
      accessibilityRole="header"
      accessibilityLabel={props.amount ? props.title + ": " + props.amount : props.title}
    >
      <SummaryLine {...props} />
    </View>
  );
}

export function SalaryFold({
  children,
  initialOpen = false,
  chevronAfterTitle = false,
  ...props
}: LineProps & { children: ReactNode; initialOpen?: boolean; chevronAfterTitle?: boolean }) {
  const header = (chevron?: ReactNode) => (
    <View style={styles.header}>
      <SummaryLine {...props} titleAccessory={chevron} />
    </View>
  );
  return (
    <InfoDisclosure
      monochrome
      title={props.amount ? props.title + ": " + props.amount : props.title}
      initialOpen={initialOpen}
      summary={props.summary}
      label={chevronAfterTitle ? header : header()}
    >
      {children}
    </InfoDisclosure>
  );
}

export function deductionEuro(cents: number) {
  return netPayEuro(cents === 0 ? 0 : -cents);
}

export function shareLabel(amount: number, total: number) {
  return new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1 }).format(
    amount / total,
  );
}
type SplitProps = { first: number; second: number; kind: "net" | "tax" };
export function SalarySplit({ first, second, kind }: SplitProps) {
  const p = usePalette();
  const total = first + second;
  if (first < 0 || second < 0 || total <= 0 || !Number.isSafeInteger(total)) return null;
  const net = kind === "net";
  const tenth = Math.round((first / total) * 1000);
  const left = net ? "Netto" : "Steuerfrei",
    right = net ? "Abzüge" : "Steuerpflichtig";
  const a = net ? shareLabel(tenth, 1000) : netPayEuro(first),
    b = net ? shareLabel(1000 - tenth, 1000) : netPayEuro(second);
  const accent = p.positiveBalance;
  return (
    <View
      style={styles.split}
      testID={net ? "salary-net-split" : "salary-tax-split"}
      accessible
      accessibilityLabel={left + " " + a + " · " + right + " " + b}
    >
      <View style={styles.track}>
        {first > 0 ? (
          <View
            testID={net ? "net-share" : "tax-free-share"}
            style={{ flex: first / total, backgroundColor: accent, borderRadius: RADII.pill }}
          />
        ) : null}
        {second > 0 ? (
          <View
            style={{ flex: second / total, backgroundColor: p.textMuted, borderRadius: RADII.pill }}
          />
        ) : null}
      </View>
      <View style={styles.legend}>
        {[left, right].map((label, i) => {
          const color = !i && !net ? accent : p.textSecondary;
          return (
            <View
              key={label}
              style={{ alignItems: i ? "flex-end" : "flex-start", gap: SPACING.xxs }}
            >
              <View style={styles.key}>
                <View style={[styles.dot, { backgroundColor: i ? p.textMuted : accent }]} />
                <Text style={{ ...TYPOGRAPHY.small, color }}>
                  {label}
                  {net ? " " + (i ? b : a) : ""}
                </Text>
              </View>
              {!net ? (
                <Text style={[styles.amount, { color: i ? p.text : accent }]}>{i ? b : a}</Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: SPACING.xxs },
  line: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    minHeight: 52,
    justifyContent: "center",
    flexShrink: 1,
    flexGrow: 1,
  },
  amount: { ...TYPOGRAPHY.bodyStrong, fontVariant: ["tabular-nums"] },
  split: { marginTop: SPACING.md, gap: SPACING.sm },
  track: { height: 6, flexDirection: "row", gap: 3 },
  legend: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  key: { flexDirection: "row", gap: SPACING.xs, alignItems: "center" },
  dot: { width: 7, height: 7, borderRadius: RADII.pill },
});
