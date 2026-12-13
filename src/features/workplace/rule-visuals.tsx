import {
  ruleType as typeScale,
  ruleSurface as surface,
  ruleSkyColors,
  useRuleColors,
} from "@/theme/workplace";
import { RADII, SPACING } from "@/theme/tokens";
import { Image, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Rect, Path } from "react-native-svg";

import { INTER_FONTS as font } from "@/theme/shadcn";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import type { QuestionId } from "@/domain/workplace-rules";
import type { Draft } from "./questions";

export function RuleSky({ topic }: { topic?: QuestionId }) {
  const { dark } = useRuleColors();
  const warm = topic === "weekend" || topic === "duration",
    night = topic === "night" || topic === "recovery";
  const { left, right, base, end } = ruleSkyColors(dark, warm, night);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
      <Svg width="100%" height="100%" viewBox="0 0 393 852" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="base" x1="0%" y1="0%" x2="83%" y2="55%">
            <Stop offset="0" stopColor={base} />
            <Stop offset="1" stopColor={end} />
          </LinearGradient>
          <RadialGradient id="left" cx="0%" cy="6%" rx="79%" ry="59%">
            <Stop offset="0" stopColor={left} />
            <Stop offset="1" stopColor={left} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="right" cx="91%" cy="8%" rx="74%" ry="40%">
            <Stop offset="0" stopColor={right} />
            <Stop offset="1" stopColor={right} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        {["base", "left", "right"].map((id) => (
          <Rect key={id} width="393" height="852" fill={"url(#" + id + ")"} />
        ))}
      </Svg>
    </View>
  );
}

const prompts: Record<QuestionId, string> = {
  week: "Zähle die Tage von *Montag bis Sonntag*.",
  series: "Die Tage zählen auch *über den Sonntag hinaus*.",
  weekend: "Das ganze Wochenende zählt, wenn *Samstag und Sonntag* frei sind.",
  night: "Zähle nur *direkt aufeinanderfolgende* Nachtdienste.",
  recovery: "Zählt ihr *Stunden ab Dienstende* oder *ganze freie Tage*?",
  rest: "Die Ruhezeit läuft vom *Dienstende* bis zum *nächsten Beginn*.",
  switch: "Zum Beispiel *vom Spätdienst direkt in den Frühdienst*.",
  duration: "Denk auch an *Bereitschaftsdienste* und daran, ob Pausen mitzählen.",
};
export function ruleHint(id: QuestionId, draft?: Draft) {
  if (!draft) return prompts[id];
  switch (draft.mode) {
    case "unknown":
      return "Mit *„Weiß ich nicht“* bleibt diese Angabe offen.";
    case "none":
      return id === "rest" || id === "duration"
        ? "Du hast *keine Sonderregel* angegeben. Das kannst du jederzeit ändern."
        : "Du hast *keine feste Regel* angegeben. Du kannst sie später ergänzen.";
    case "average":
      return "Der *Durchschnitt* zählt. Einzelne Wochen können mehr Arbeitstage haben.";
    case "alternate":
      return "Ein *freier Samstag* zeigt mir, wann dein Rhythmus beginnt.";
    case "short":
      return "Du hast *10 Stunden mit Ausgleich* gewählt. Wie ist das bei euch geregelt?";
    case "rolling":
    case "monthly":
    case "off":
      if (id === "weekend") return "Für ein freies Wochenende zählen *beide Tage*.";
      if (id === "night") return "Du hast *keine Nachtdienste* angegeben.";
      break;
    case "limit": {
      if (id === "series") return "Zähle über das *Wochenende* hinweg weiter.";
      if (id === "night") return "Ein freier Tag *unterbricht die Folge* deiner Nachtdienste.";
      if (id === "week") {
        const n = Number(draft.count);
        if (n >= 1 && n <= 7 && Number.isInteger(n))
          return (
            "Bei *" +
            n +
            (n === 1 ? " Arbeitstag" : " Arbeitstagen") +
            "* " +
            (n === 7
              ? "bleibt kein Tag frei."
              : n === 6
                ? "bleibt *ein Tag frei*."
                : "bleiben *" + (7 - n) + " Tage frei*.")
          );
        return "Die Grenze gilt für *jede Woche* von Montag bis Sonntag.";
      }
      break;
    }
  }
  return prompts[id];
}

export function Hint({ message, compact = false }: { message: string; compact?: boolean }) {
  const c = useRuleColors(),
    { width, fontScale } = useLunaWindowDimensions();
  const size = (compact ? 82 : 102) * Math.min(1, width / 390, 1.35 / fontScale);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        minHeight: compact ? 112 : 138,
        gap: 14,
      }}
    >
      <View
        style={{
          flex: 1,
          borderRadius: RADII.card,
          backgroundColor: c.bubble,
          paddingHorizontal: compact ? SPACING.lg - 1 : SPACING.lg,
          paddingVertical: compact ? 13 : 15,
          shadowOffset: { width: 0, height: 7 },
          shadowColor: surface.bubbleShadow,
          shadowOpacity: 0.05,
          shadowRadius: 15,
        }}
      >
        <Svg width={17} height={15} style={{ position: "absolute", bottom: 15, right: -12 }}>
          <Path d="M0 0 Q7 10 17 10 Q12 14 0 13Z" fill={c.bubble} />
        </Svg>
        <Text
          accessibilityLabel={message.replaceAll("*", "")}
          style={{
            fontFamily: font.medium,
            fontSize: compact ? typeScale.option : typeScale.button,
            lineHeight: compact ? typeScale.optionLine : typeScale.bodyLine,
            letterSpacing: -0.45,
            color: c.copy,
          }}
        >
          {message.split("*").map((part, i) =>
            i % 2 ? (
              <Text key={i} style={{ fontFamily: font.bold }}>
                {part}
              </Text>
            ) : (
              part
            ),
          )}
        </Text>
      </View>
      <View
        style={{
          borderRadius: size / 2,
          shadowColor: surface.moonShadow,
          shadowOpacity: 0.17,
          shadowRadius: 7,
          shadowOffset: { width: 0, height: 6 },
        }}
      >
        <Image
          accessible={false}
          resizeMode="contain"
          source={require("../../../assets/brand/lunashift/mondglas.png")}
          style={{ width: size, height: size }}
        />
      </View>
    </View>
  );
}

export const questionTitles: Record<QuestionId, string> = {
  week: "Gibt es eine Obergrenze für Arbeitstage pro Woche?",
  series: "Gibt es eine Grenze für Arbeitstage am Stück?",
  weekend: "Wie oft hast du ein ganzes Wochenende frei?",
  night: "Gibt es eine Grenze für Nächte am Stück?",
  recovery: "Wie viel Zeit bleibt nach einem Nachtblock frei?",
  rest: "Welche Ruhezeit gilt bei euch?",
  switch: "Welche Wechsel soll der Dienstplan vermeiden?",
  duration: "Gibt es für einzelne Dienste eine eigene Höchstdauer?",
};
export const shortAnswers: Partial<Record<QuestionId, Record<string, string>>> = {
  week: { limit: "Feste Grenze pro Woche", average: "Durchschnitt über mehrere Wochen" },
  series: { limit: "Ja, es gibt eine feste Grenze" },
  weekend: {
    monthly: "Mindestanzahl pro Monat",
    rolling: "Feste Anzahl über mehrere Wochen",
    off: "Jedes Wochenende",
  },
  night: { limit: "Ja, es gibt eine feste Grenze" },
  rest: {
    standard: "Mindestens 11 Stunden",
    short: "10 Stunden mit Ausgleich in der Pflege",
    rest: "Eine andere Ruhezeit",
  },
  switch: { switch: "Bestimmten Wechsel vermeiden" },
};
