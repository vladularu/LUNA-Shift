import { NumberInput } from "@/ui/number-input";
import { ruleType as typeScale, ruleSurface as surface, useRuleColors } from "@/theme/workplace";
import { RADII, SPACING } from "@/theme/tokens";
import { Text, View } from "react-native";

import {
  ChevronRight,
  Info,
  Minus,
  Plus,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";
import { INTER_FONTS as font } from "@/theme/shadcn";
import { OnboardingOption as Option } from "../onboarding/onboarding-motion";

import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import type { QuestionId } from "@/domain/workplace-rules";

export function RuleField({
  icon: Icon,
  label,
  value,
  onPress,
  summary = false,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  onPress: () => void;
  summary?: boolean;
}) {
  const c = useRuleColors();
  return (
    <Option
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: value }}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        minHeight: 54,
        borderBottomWidth: 1,
        borderColor: c.edge,
        gap: 10,
        paddingVertical: 9,
        ...(summary
          ? {
              borderWidth: 1,
              borderRadius: RADII.pill,
              paddingHorizontal: SPACING.lg - 1,
              backgroundColor: c.wash,
              minHeight: 49,
            }
          : {}),
      }}
    >
      {!summary && <Icon color={c.ink} size={18} />}
      <Text
        style={{
          flex: 1,
          fontSize: typeScale.option,
          letterSpacing: -0.4,
          fontFamily: summary ? font.semibold : font.medium,
          color: c.ink,
        }}
      >
        {summary ? value : label}
      </Text>
      {summary ? (
        <Icon color={c.ink} size={17} />
      ) : (
        <>
          <Text
            style={{
              flexShrink: 1,
              maxWidth: "55%",
              textAlign: "right",
              fontFamily: font.medium,
              fontSize: typeScale.secondary,
              letterSpacing: -0.3,
              color: c.muted,
            }}
          >
            {value}
          </Text>
          <ChevronRight size={16} color={c.muted} />
        </>
      )}
    </Option>
  );
}
export function Explanation({ text }: { text: string }) {
  const c = useRuleColors();
  return (
    <Text
      style={{
        fontFamily: font.regular,
        fontSize: typeScale.body,
        lineHeight: typeScale.bodyLine,
        letterSpacing: -0.3,
        color: c.muted,
      }}
    >
      {text}
    </Text>
  );
}
export function PeriodNote({
  all,
  date,
  compact = false,
}: {
  all: boolean;
  date: string;
  compact?: boolean;
}) {
  const c = useRuleColors(),
    Mark = all ? TriangleAlert : Info,
    color = all ? c.warn : c.muted;
  return (
    <View
      style={{
        backgroundColor: all ? c.warning : c.wash,
        flexDirection: "row",
        alignItems: "flex-start",
        padding: 13,
        gap: 9,
        borderRadius: surface.noticeRadius,
        marginTop: 10,
        marginBottom: 4,
      }}
    >
      <Mark color={color} size={17} />
      <Text
        style={{
          flex: 1,
          color,
          fontSize: typeScale.caption,
          lineHeight: typeScale.noticeLine,
          letterSpacing: -0.22,
          fontFamily: font.regular,
        }}
      >
        {all && compact ? (
          <>
            Ersetzt die bisherigen Zeiträume{" "}
            <Text style={{ fontFamily: font.bold }}>nur für diese Regel</Text>, auch für frühere
            Dienste.
          </>
        ) : (
          <>
            <Text style={{ fontFamily: font.bold }}>
              {all ? "Auch für frühere Dienste. " : "Ab " + date + ". "}
            </Text>
            {all
              ? "Beim Speichern ersetzt du alle bisherigen Zeiträume dieser Regel."
              : "Frühere Einträge bleiben erhalten."}
          </>
        )}
      </Text>
    </View>
  );
}
export function LimitInput({
  id,
  count,
  change,
}: {
  id: QuestionId;
  count: string;
  change: (n: string) => void;
}) {
  const c = useRuleColors(),
    max = id === "week" ? 7 : 366,
    value = Number(count) || 0,
    night = id === "night";
  const { fontScale } = useLunaWindowDimensions();
  return (
    <View style={{ gap: 3 }}>
      <Explanation text="Höchstens" />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 9 }}>
          <NumberInput
            numberEditor={{ unit: night ? "Nächte" : "Tage" }}
            accessibilityLabel={night ? "Anzahl Nächte" : "Anzahl Tage"}
            keyboardType="number-pad"
            keyboardAppearance={c.dark ? "dark" : "light"}
            selectTextOnFocus
            maxLength={3}
            placeholder="–"
            placeholderTextColor={c.muted}
            value={count}
            onChangeText={(v) => change(v.replace(/[^0-9]/g, ""))}
            style={{
              fontFamily: font.bold,
              letterSpacing: -2,
              fontSize: typeScale.number,
              color: c.ink,
              width: Math.max(34, count.length * 31 + 4) * fontScale,
              minHeight: 58,
              padding: 0,
              fontVariant: ["tabular-nums"],
            }}
          />
          <Text style={{ fontFamily: font.medium, fontSize: typeScale.unit, color: c.ink }}>
            {night ? (count === "1" ? "Nacht" : "Nächte") : count === "1" ? "Tag" : "Tage"}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            borderRadius: RADII.pill,
            borderWidth: 1,
            borderColor: c.edge,
            backgroundColor: c.wash,
          }}
        >
          {[-1, 1].map((delta) => {
            const Icon = delta < 0 ? Minus : Plus,
              disabled = delta < 0 ? value <= 1 : value >= max;
            return (
              <Option
                key={delta}
                accessibilityRole="button"
                accessibilityLabel={delta < 0 ? "Anzahl verringern" : "Anzahl erhöhen"}
                disabled={disabled}
                accessibilityState={{ disabled }}
                onPress={() => change(String(Math.max(1, Math.min(max, value + delta))))}
                style={{ width: 53, height: 45, justifyContent: "center", alignItems: "center" }}
              >
                {delta > 0 && (
                  <View
                    style={{
                      position: "absolute",
                      left: 0,
                      width: 1,
                      height: 19,
                      backgroundColor: c.edge,
                    }}
                  />
                )}
                <Icon size={20} color={disabled ? c.track : c.ink} />
              </Option>
            );
          })}
        </View>
      </View>
    </View>
  );
}
