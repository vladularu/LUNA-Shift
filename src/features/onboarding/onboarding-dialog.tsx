import { OnboardingOption } from "./onboarding-motion";
import { MONDGLAS as M, useOnboardingPalette } from "@/theme/onboarding";
import { Pressable, StyleSheet, View } from "react-native";
import { ArrowRight, Check } from "lucide-react-native";
import { Text } from "@/ui/text";
import type { employmentModelQuestions } from "@/features/settings/employment-model-fields";
import { LunaHint } from "./onboarding-mondglas";

const questions = [
  ["Darfst du an Sonn- und Feiertagen arbeiten?", "Denk an die Regeln für deinen Arbeitsplatz."],
  [
    "Arbeitest du regelmäßig nachts oder in Wechselschicht?",
    "Denk auch an regelmäßige Wechsel zwischen Tag und Nacht.",
  ],
  [
    "Ist dein Arbeitsbereich rund um die Uhr besetzt?",
    "Hier zählt der ganze Bereich, auch wenn du nur tagsüber arbeitest.",
  ],
  [
    "Wie bist du dem Schichtmodell zugeordnet?",
    "Bist du fest eingeteilt oder springst du manchmal ein?",
  ],
] as const;
export function WorkQuestion({
  index,
  question,
  error,
}: {
  readonly index: number;
  readonly question: ReturnType<typeof employmentModelQuestions>[number];
  readonly error?: string;
}) {
  const p = useOnboardingPalette();
  const [title, hint] = questions[index];
  return (
    <>
      <LunaHint text={error ?? hint} error={!!error} />
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Arbeitsmodell"
        accessibilityValue={{ min: 1, now: index + 1, max: 4 }}
        style={d.progress}
      >
        {questions.map(([name], i) => (
          <View
            key={name}
            style={[
              d.dot,
              { width: i === index ? 23 : 7, opacity: i === index ? 1 : i < index ? 0.57 : 0.16 },
            ]}
          />
        ))}
        <Text style={d.progressText}>Frage {index + 1} von 4</Text>
      </View>
      <Text accessibilityRole="header" style={d.title}>
        {title}
      </Text>
      <View style={d.list}>
        {question.options.map(({ value, label }) => {
          const active = question.value === value;
          const color = active ? p.onAccent : p.text;
          return (
            <OnboardingOption
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => question.onChange(value)}
              style={[
                d.answer,
                {
                  backgroundColor: active ? p.accent : p.surface,
                  borderColor: active ? p.accent : p.border,
                },
              ]}
            >
              <Text style={[d.answerText, { color }]}>
                {value === "AROUND_THE_CLOCK" ? "Ja" : label}
              </Text>
              <View
                style={[
                  d.check,
                  {
                    borderColor: active ? p.onAccent : p.border,
                    backgroundColor: active ? p.onAccent : "transparent",
                  },
                ]}
              >
                {active ? <Check size={15} strokeWidth={3} color={p.accent} /> : null}
              </View>
            </OnboardingOption>
          );
        })}
        {question.value === "UNKNOWN" ? (
          <Text style={d.note}>Dieser Teil der Prüfung bleibt offen.</Text>
        ) : null}
      </View>
    </>
  );
}

export function DialogButton({
  label,
  onPress,
  secondary = false,
  arrow = false,
  disabled = false,
  primary = false,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly secondary?: boolean;
  readonly arrow?: boolean;
  readonly disabled?: boolean;
  readonly primary?: boolean;
}) {
  const p = useOnboardingPalette();
  return (
    <Pressable
      testID={primary ? "onboarding-primary-action" : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        d.button,
        {
          opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
          backgroundColor: secondary ? "transparent" : p.accent,
          minHeight: secondary ? 44 : 56,
        },
      ]}
    >
      <Text
        style={[
          d.buttonText,
          {
            color: secondary ? p.text : p.onAccent,
            fontWeight: secondary ? "500" : "600",
            fontSize: secondary ? M.font.option : M.font.action,
          },
        ]}
      >
        {label}
      </Text>
      {arrow ? <ArrowRight color={p.onAccent} size={19} /> : null}
    </Pressable>
  );
}
export const d = StyleSheet.create({
  title: {
    fontSize: M.font.question,
    lineHeight: M.line.question,
    fontWeight: "700",
    color: M.color.ink,
    letterSpacing: -1.6,
    marginBottom: 20,
  },
  sub: {
    fontSize: M.font.subtitle,
    lineHeight: M.line.body,
    letterSpacing: -0.35,
    color: M.color.body,
    marginBottom: 14,
  },
  list: { gap: 10 },
  progress: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 14 },
  progressText: {
    fontSize: M.font.progress,
    fontWeight: "500",
    marginLeft: 5,
    color: M.color.step,
  },
  dot: { height: 7, borderRadius: M.radius.pill, backgroundColor: M.color.ink },
  answer: {
    borderRadius: M.radius.pill,
    borderWidth: 1,
    minHeight: 57,
    paddingVertical: 12,
    paddingHorizontal: M.inset.answer,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  answerText: { fontSize: M.font.action, fontWeight: "500", letterSpacing: -0.45, flex: 1 },
  check: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderRadius: M.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  note: {
    alignSelf: "flex-start",
    fontSize: M.font.caption,
    lineHeight: M.line.note,
    paddingVertical: 11,
    paddingHorizontal: M.inset.field,
    color: M.color.ink,
    backgroundColor: M.color.highlight,
    borderRadius: M.radius.pill,
  },
  button: {
    paddingVertical: 8,
    paddingHorizontal: M.inset.button,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 10,
    borderRadius: M.radius.pill,
  },
  buttonText: { letterSpacing: -0.4, textAlign: "center", flexShrink: 1 },
});
