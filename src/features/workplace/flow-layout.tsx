import { SelectionSheet } from "@/ui/selection-sheet";
import { SheetBackFooter } from "@/ui/sheet-back-footer";
import { usePalette } from "@/theme/palette";
import { TYPOGRAPHY } from "@/theme/typography";
import { Text as SettingsText } from "@/ui/text";
import { ruleType as typeScale, ruleSurface as surface, useRuleColors } from "@/theme/workplace";
import { RADII, SPACING, SCREEN_LAYOUT } from "@/theme/tokens";
import { SHIFT_COLOR_PAIRS } from "@/theme/shift-colors";
import { Fragment, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Layers,
  Moon,
  Sun,
  Timer,
  type LucideIcon,
} from "lucide-react-native";
import { nativeScrollEdge } from "@/ui/native-scroll-edge";
import { GlassBackButton } from "@/ui/glass-back-button";
import { INTER_FONTS as font } from "@/theme/shadcn";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import type { QuestionId } from "@/domain/workplace-rules";
import {
  OnboardingOption as Option,
  OnboardingReveal,
  useOnboardingReducedMotion,
} from "../onboarding/onboarding-motion";
import { Hint, RuleSky } from "./rule-visuals";

export const sections: readonly [QuestionId, string, LucideIcon][] = [
  ["week", "Arbeitstage pro Woche", CalendarDays],
  ["series", "Arbeitstage am Stück", Layers],
  ["weekend", "Freie Wochenenden", Sun],
  ["night", "Nachtdienste", Moon],
  ["rest", "Ruhezeit & Wechsel", Clock],
  ["duration", "Dauer der Dienste", Timer],
];
export function Headline({ children }: { children: ReactNode }) {
  const c = useRuleColors();
  return (
    <Text
      accessibilityRole="header"
      style={{
        fontFamily: font.bold,
        fontSize: typeScale.heading,
        letterSpacing: -1.35,
        lineHeight: typeScale.headingLine,
        color: c.ink,
        marginBottom: 6,
      }}
    >
      {children}
    </Text>
  );
}
type Action = { label: string; onPress: () => void; disabled?: boolean; icon?: LucideIcon };
export function LinkAction({
  label,
  onPress,
  disabled,
  icon: Icon,
  glass = false,
}: { glass?: boolean } & Action) {
  const c = useRuleColors();
  return (
    <Option
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        backgroundColor: glass ? c.glass : "transparent",
        paddingHorizontal: glass ? SPACING.inset - 1 : SPACING.none,
        borderWidth: glass ? 1 : 0,
        borderColor: c.edge,
        borderRadius: RADII.pill,
      }}
    >
      {Icon && <Icon color={c.copy} size={16} />}
      <Text
        style={{
          flexShrink: 1,
          fontSize: glass ? typeScale.secondary : typeScale.link,
          letterSpacing: -0.32,
          fontFamily: font.semibold,
          color: c.copy,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </Option>
  );
}
export function MainButton({
  label,
  onPress,
  disabled,
  arrow = false,
}: Action & { arrow?: boolean }) {
  const c = useRuleColors();
  return (
    <Option
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        minHeight: 52,
        backgroundColor: disabled ? c.muted : c.accent,
        borderRadius: RADII.pill,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 12,
        paddingHorizontal: surface.controlInset,
        gap: 11,
      }}
    >
      <Text
        style={{
          color: c.on,
          fontSize: typeScale.button,
          letterSpacing: -0.4,
          fontFamily: font.semibold,
          flexShrink: 1,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
      {arrow && <ArrowRight color={c.on} size={18} />}
    </Option>
  );
}
type PageProps = {
  title: string;
  onBack: () => void;
  backInFooter?: boolean;
  backLabel?: string;
  aside?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  pageKey: string;
  busy?: boolean;
  topic?: QuestionId;
  sheet?: ReactNode;
};
export function FlowPage(props: PageProps) {
  const Provider = nativeScrollEdge?.ScrollEdgeEffectProvider ?? Fragment;
  return (
    <Provider>
      {props.backInFooter ? <OverviewBody {...props} /> : <PageBody {...props} />}
    </Provider>
  );
}
function OverviewBody({
  title,
  onBack,
  backLabel,
  aside,
  footer,
  children,
  pageKey,
  busy = false,
}: PageProps) {
  const p = usePalette(),
    safe = useSafeAreaInsets();
  const scrollRef = nativeScrollEdge?.useScrollEdgeEffectRef();
  const [top, setTop] = useState(safe.top + 52),
    [bottom, setBottom] = useState(safe.bottom + 60);
  const Edge = nativeScrollEdge?.ScrollEdgeEffect;
  const header = (
    <View
      pointerEvents="box-none"
      onLayout={(e) => setTop(e.nativeEvent.layout.height)}
      style={{ paddingTop: safe.top, paddingHorizontal: SCREEN_LAYOUT.horizontalPadding }}
    >
      <View
        style={{
          minHeight: 52,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <GlassBackButton label="Zurück" disabled={busy} onPress={onBack} />
        <SettingsText style={{ ...TYPOGRAPHY.bodyStrong, color: p.text }}>{title}</SettingsText>
        <View style={{ minWidth: 44 }}>{aside}</View>
      </View>
    </View>
  );
  const actions = (
    <View
      pointerEvents="box-none"
      onLayout={(e) => setBottom(e.nativeEvent.layout.height)}
      style={{
        paddingTop: SPACING.sm,
        paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
        paddingBottom: Math.max(SPACING.md, safe.bottom),
      }}
    >
      {footer}
      <SheetBackFooter label={backLabel} disabled={busy} onPress={onBack} />
    </View>
  );
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: p.sheetBackground }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {!Edge && header}
      <ScrollView
        key={pageKey}
        ref={scrollRef}
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustsScrollIndicatorInsets={false}
        scrollIndicatorInsets={{ top: Edge ? top : 0, bottom: Edge ? bottom : 0 }}
        contentContainerStyle={{
          paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
          paddingTop: (Edge ? top : 0) + SPACING.lg,
          paddingBottom: (Edge ? bottom : 0) + SPACING.xl,
          gap: SPACING.md,
        }}
      >
        {children}
      </ScrollView>
      {Edge ? (
        <>
          <Edge
            edge="top"
            effect="soft"
            pointerEvents="box-none"
            style={{ position: "absolute", top: 0, left: 0, right: 0 }}
          >
            {header}
          </Edge>
          <Edge
            edge="bottom"
            effect="soft"
            pointerEvents="box-none"
            style={{ position: "absolute", bottom: 0, left: 0, right: 0 }}
          >
            {actions}
          </Edge>
        </>
      ) : (
        actions
      )}
    </KeyboardAvoidingView>
  );
}
export function OverviewLink({
  label,
  onPress,
  disabled,
}: Pick<Action, "label" | "onPress" | "disabled">) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: SPACING.sm }}
    >
      <SettingsText
        style={{
          ...TYPOGRAPHY.small,
          color: p.dark ? SHIFT_COLOR_PAIRS[4].soft : p.primaryAction,
          fontWeight: "600",
        }}
      >
        {label}
      </SettingsText>
    </Pressable>
  );
}
function PageBody({
  title,
  onBack,
  aside,
  footer,
  children,
  pageKey,
  busy,
  topic,
  sheet,
}: PageProps) {
  const c = useRuleColors(),
    safe = useSafeAreaInsets(),
    reduced = useOnboardingReducedMotion();
  const inset = SPACING.dialog;
  const scrollRef = nativeScrollEdge?.useScrollEdgeEffectRef();
  const Edge = nativeScrollEdge?.ScrollEdgeEffect;
  const { width, fontScale } = useLunaWindowDimensions();
  const side = aside ? Math.min(width * 0.25, 74 * fontScale) : 44;
  const header = (
    <View style={{ paddingTop: safe.top, paddingHorizontal: inset }}>
      <View
        style={{
          flexDirection: "row",
          minHeight: 52,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ width: side, alignItems: "flex-start" }}>
          <GlassBackButton label="Zurück" disabled={busy} onPress={onBack} />
        </View>
        <Text
          style={{
            flex: 1,
            fontSize: typeScale.body,
            fontFamily: font.semibold,
            color: c.ink,
            letterSpacing: -0.42,
            textAlign: "center",
            paddingHorizontal: SPACING.xs / 2,
          }}
        >
          {title}
        </Text>
        <View style={{ width: side, alignItems: "flex-end" }}>{aside}</View>
      </View>
    </View>
  );
  const actions = (
    <View
      style={{
        paddingHorizontal: inset,
        paddingTop: 10,
        paddingBottom: Math.max(safe.bottom, 14),
        gap: 3,
      }}
    >
      {footer}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.panel }}>
      <RuleSky topic={topic} />
      <KeyboardAvoidingView
        keyboardVerticalOffset={0}
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        accessibilityElementsHidden={!!sheet}
        importantForAccessibility={sheet ? "no-hide-descendants" : "auto"}
      >
        {Edge ? (
          <Edge edge="top" effect="soft" style={{ position: "relative" }}>
            {header}
          </Edge>
        ) : (
          header
        )}
        <ScrollView
          key={pageKey}
          ref={scrollRef}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustsScrollIndicatorInsets={false}
          contentContainerStyle={{
            paddingHorizontal: inset,
            paddingTop: 4,
            paddingBottom: 9,
          }}
        >
          <OnboardingReveal reduced={reduced} variant="page" style={{ gap: 9 }}>
            {children}
          </OnboardingReveal>
        </ScrollView>
        {Edge ? (
          <Edge edge="bottom" effect="soft" style={{ position: "relative" }}>
            {actions}
          </Edge>
        ) : (
          actions
        )}
      </KeyboardAvoidingView>
      {sheet}
    </View>
  );
}

export function ChoiceSheet({
  title,
  children,
  close,
  action,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  action: Action;
}) {
  return (
    <SelectionSheet
      visible
      luna
      keyboardAware
      closeInHeader="always"
      cancelLabel="Schließen"
      title={title}
      onClose={close}
      footer={<MainButton {...action} />}
    >
      {() => (
        <View style={{ paddingHorizontal: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.md }}>
          {children}
        </View>
      )}
    </SelectionSheet>
  );
}

export function Choices({
  value,
  options,
  onChange,
  compact = false,
}: {
  options: Record<string, string>;
  value: string;
  onChange: (v: string) => void;
  compact?: boolean;
}) {
  const c = useRuleColors();
  return (
    <View style={{ gap: compact ? 7 : 9 }}>
      {Object.entries(options).map(([key, label]) => {
        const active = key === value;
        return (
          <Option
            key={key}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: active }}
            onPress={() => onChange(key)}
            style={{
              backgroundColor: active ? c.accent : c.wash,
              borderColor: active ? c.accent : c.line,
              borderWidth: 1,
              borderRadius: RADII.pill,
              minHeight: compact ? 47 : 51,
              flexDirection: "row",
              paddingHorizontal: surface.controlInset,
              paddingVertical: 10,
              alignItems: "center",
              gap: 9,
            }}
          >
            <Text
              style={{
                flex: 1,
                fontFamily: font.medium,
                fontSize: compact ? typeScale.option : typeScale.body,
                color: active ? c.on : c.ink,
                letterSpacing: -0.4,
              }}
            >
              {label}
            </Text>
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: RADII.pill,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: active ? c.on : c.line,
                backgroundColor: active ? c.on : "transparent",
              }}
            >
              {active && <Check size={15} strokeWidth={2.7} color={c.accent} />}
            </View>
          </Option>
        );
      })}
    </View>
  );
}
export function Progress({ step, id }: { step: number; id: QuestionId }) {
  const c = useRuleColors();
  const suffix =
    step === 4 || step === 5
      ? " · Frage " + (id === "recovery" || id === "switch" ? 2 : 1) + " von 2"
      : "";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      {sections.map(([key], i) => (
        <View
          key={key}
          style={{
            height: 6,
            width: step === i + 1 ? 21 : 6,
            borderRadius: RADII.pill,
            backgroundColor: i + 1 === step ? c.ink : i < step ? c.muted : c.track,
          }}
        />
      ))}
      <Text
        style={{
          flexShrink: 1,
          color: c.muted,
          fontSize: typeScale.small,
          fontFamily: font.semibold,
          marginLeft: 5,
        }}
      >
        {"Thema " + step + " von 6" + suffix}
      </Text>
    </View>
  );
}

export function Welcome({ start }: { start: (key: QuestionId) => void }) {
  const c = useRuleColors();
  return (
    <>
      <Hint message="Ich führe dich durch *6 Themen*. Fehlende Angaben kannst du *später ergänzen*." />
      <View style={{ gap: 3 }}>
        <View style={{ maxWidth: 210 }}>
          <Headline>Wie plant ihr eure Dienste?</Headline>
        </View>
        <Text
          style={{
            color: c.muted,
            fontFamily: font.regular,
            fontSize: typeScale.option,
            lineHeight: typeScale.optionLine,
            letterSpacing: -0.3,
          }}
        >
          Ergänze die Regeln deines Betriebs für den Dienstplan-Check.
        </Text>
      </View>
      <View style={{ gap: 6 }}>
        {sections.map(([id, label, Icon], i) => (
          <Option
            key={id}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => start(id)}
            style={{
              borderRadius: RADII.pill,
              backgroundColor: c.wash,
              borderWidth: 1,
              borderColor: c.edge,
              minHeight: 48,
              paddingVertical: 6,
              paddingLeft: 9,
              paddingRight: 16,
              gap: 9,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: RADII.pill,
                backgroundColor: c.icons[i % 3],
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon size={18} color={c.tones[i % 3]} />
            </View>
            <Text
              style={{
                flex: 1,
                fontFamily: font.semibold,
                letterSpacing: -0.4,
                fontSize: typeScale.body,
                color: c.ink,
              }}
            >
              {label}
            </Text>
            <ChevronRight size={17} color={c.muted} />
          </Option>
        ))}
      </View>
    </>
  );
}

export function ExampleWeek({ days }: { days: number }) {
  const c = useRuleColors();
  return (
    <View
      style={{
        borderRadius: RADII.card,
        borderColor: c.edge,
        borderWidth: 1,
        backgroundColor: c.wash,
        paddingHorizontal: SPACING.inset,
        paddingVertical: 12,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <CalendarDays color={c.ink} size={16} />
        <Text style={{ fontFamily: font.semibold, fontSize: typeScale.caption, color: c.ink }}>
          {"Beispielwoche · " + days + (days === 1 ? " Arbeitstag" : " Arbeitstage")}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 5 }}>
        {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day, i) => {
          const free = i >= days;
          return (
            <View
              key={day}
              accessible
              accessibilityLabel={
                day + (free ? " frei" : [2, 3, 5].includes(i) ? " Spätdienst" : " Frühdienst")
              }
              style={{ flex: 1, gap: 5 }}
            >
              <Text
                style={{
                  fontFamily: font.medium,
                  fontSize: typeScale.small,
                  textAlign: "center",
                  color: c.muted,
                }}
              >
                {day}
              </Text>
              <View
                style={{
                  borderRadius: RADII.pill,
                  backgroundColor: c.icons[free ? 1 : 0],
                  minHeight: 30,
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontFamily: font.semibold,
                    fontSize: typeScale.small,
                    color: c.tones[free ? 1 : 0],
                    textAlign: "center",
                  }}
                >
                  {free ? "frei" : [2, 3, 5].includes(i) ? "S" : "F"}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
