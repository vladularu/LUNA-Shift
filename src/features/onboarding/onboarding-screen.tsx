import { MONDGLAS as M, useOnboardingPalette, ONBOARDING_INSET } from "@/theme/onboarding";
import { SoftScrollAnchor, SoftScrollScope, SoftScrollView } from "@/ui/soft-scroll-layout";
import { Text, TextInput } from "@/ui/text";
import { Clock3, ShieldCheck, Wallet, MapPin } from "lucide-react-native";
import { DialogButton, WorkQuestion, d } from "./onboarding-dialog";
import { LunaHint, MondglasBackground, MondglasWelcome } from "./onboarding-mondglas";
import { s } from "./onboarding-screen.styles";
import { router } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  type ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePflegeShiftProfile } from "@/application/pflegeshift-provider";
import { defaultHolidayRegion, holidayRegionsForState } from "@/domain/employment-profile";
import { userFacingErrorMessage } from "@/domain/errors";
import {
  FEDERAL_STATES,
  FEDERAL_STATE_LABELS,
  HOLIDAY_REGION_LABELS,
  type FederalState,
  type HolidayRegion,
} from "@/domain/types";
import {
  manualMonthlyGrossFieldError,
  parseManualMonthlyGrossCents,
} from "@/features/settings/settings-form-values";
import { focusInvalidField, weeklyHoursFieldError } from "@/ui/form-validation";
import { PillRow, FieldError, SelectField } from "./onboarding-controls";
import { NumberAccessory, useNumberKeyboard } from "./onboarding-form";
import { OnboardingWorkTime } from "./onboarding-work-time";
import { SALARY_BASIS_OPTIONS } from "@/features/settings/salary-basis-options";
import { OnboardingSalary, type OnboardingSalaryView } from "./onboarding-salary";
import { OnboardingBrand } from "./onboarding-brand";
import { OnboardingStart } from "./onboarding-start";
import { OnboardingHeader } from "./onboarding-header";
import Animated from "react-native-reanimated";
import { GlassTransition, useGlassMotion } from "./onboarding-glass-transition";
import { GlassFloor } from "./onboarding-glass-art";

import { OnboardingReveal, useOnboardingReducedMotion } from "./onboarding-motion";
import {
  employmentModelInput,
  employmentModelQuestions,
  type EmploymentModelDraft,
} from "@/features/settings/employment-model-fields";
import {
  EMPTY_TARIFF_SELECTION,
  onboardingTariffErrors,
  onboardingTariffProfile,
  isTrainingTariff,
  type OnboardingTariffSelection,
} from "./onboarding-tariff-values";

type SalaryMode = "MANUAL" | "TARIFF" | "LATER";
const STEP_ORDER = [4, 3, "model", 5] as const;
type Step = (typeof STEP_ORDER)[number] | "plan" | "welcome" | "start";
type Errors = Partial<
  Record<
    | "salary"
    | "gross"
    | "group"
    | "level"
    | "sector"
    | "hours"
    | "state"
    | "region"
    | "tariff"
    | "tariffRegion"
    | "year"
    | "fulltime"
    | "model",
    string
  >
>;

/** Shared settings conversion, retaining decimal-comma and decimal-point compatibility. */
export function parseWeeklyHours(value: string): number {
  const hours = Number(value.trim().replace(",", "."));
  if (!Number.isFinite(hours)) throw new Error("Bitte gültige Wochenstunden angeben.");
  return Math.round(hours * 60);
}
/** Normalize correctly grouped German thousands before using the existing salary parser. */
export function normalizeOnboardingGross(value: string): string {
  const trimmed = value.trim();
  return /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(trimmed) ? trimmed.replace(/\./g, "") : trimmed;
}
export function OnboardingScreen({
  preview = false,
  setupPlan = false,
}: {
  readonly preview?: boolean;
  readonly setupPlan?: boolean;
}) {
  const p = useOnboardingPalette();
  const reduced = useOnboardingReducedMotion();
  const insets = useSafeAreaInsets();
  const { profile, updateProfile } = usePflegeShiftProfile();
  const [replay] = useState(profile != null);
  const testMode = preview || replay;
  const [model, setModel] = useState<Partial<EmploymentModelDraft>>({});
  const modelQuestions = employmentModelQuestions(model, (changes) => {
    setModel((previous) => ({ ...previous, ...changes }));
    clearError("model");
  });
  const modelComplete = modelQuestions.every((question) => question.value !== null);
  const modelUnknownCount = modelQuestions.filter(
    (question) => question.value === "UNKNOWN",
  ).length;
  const firstStep = setupPlan ? "welcome" : STEP_ORDER[0];
  const [step, setStep] = useState<Step>(firstStep);
  const [leavingSummary, setLeavingSummary] = useState(false);
  const [landing, setLanding] = useState(false);
  const glass = useGlassMotion(landing);
  const showGlass = setupPlan && step === 5 && Platform.OS === "ios";
  const [workReady, setWorkReady] = useState(false);
  const [salaryMode, setSalaryMode] = useState<SalaryMode | null>(null);
  const [salaryView, setSalaryView] = useState<OnboardingSalaryView>("choice");
  const [gross, setGross] = useState("");
  const [tariffSelection, setTariffSelection] =
    useState<OnboardingTariffSelection>(EMPTY_TARIFF_SELECTION);
  const [weeklyHours, setWeeklyHours] = useState("38,5");
  const [percentageBasis, setPercentageBasis] = useState(38.5);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [loginOnly, setLoginOnly] = useState(false);
  const savingRef = useRef(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    if (!testMode && profile && signedIn && !savingRef.current) {
      router.replace("/");
    }
  }, [testMode, profile, signedIn]);
  const lastSection = useRef<Step>("plan");
  const [federalState, setFederalState] = useState<FederalState | null>(null);
  const [holidayRegion, setHolidayRegion] = useState<HolidayRegion>("UNKNOWN");
  const [errors, setErrors] = useState<Errors>({});
  const [saveError, setSaveError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const keyboard = useNumberKeyboard(scrollRef, reduced, String(step) + salaryView);
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [step, salaryView, questionIndex]);
  const grossRef = useRef<TextInput>(null);
  const hoursRef = useRef<TextInput>(null);
  const [returnPage, setReturnPage] = useState<"plan" | 5 | null>(null);
  function draft() {
    return {
      salaryMode,
      salaryView,
      gross,
      tariffSelection,
      weeklyHours,
      percentageBasis,
      federalState,
      holidayRegion,
      model,
    };
  }
  const editSnapshot = useRef<ReturnType<typeof draft> | null>(null);
  const atStart = step === firstStep && returnPage === null;
  const displayStep = STEP_ORDER.findIndex((item) => item === step) + 1;

  function moveTo(next: Step) {
    if (savingRef.current) return;
    if (next !== "start") glass.progress.set(0);
    setLanding(false);
    setLeavingSummary(false);
    setErrors({});
    setSaveError(undefined);
    setQuestionIndex(0);
    if (next === 3)
      setSalaryView(
        salaryMode === "MANUAL"
          ? "manual"
          : salaryMode === "TARIFF"
            ? tariffSelection.mode
              ? "details"
              : "tariffs"
            : "choice",
      );
    setStep(next);
  }
  function clearError(key: keyof Errors) {
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  }
  function moveSalary(view: OnboardingSalaryView) {
    if (savingRef.current) return;
    setSalaryView(view);
    setErrors({});
  }
  function skipSalary() {
    if (savingRef.current) return;
    setSalaryMode("LATER");
    setSalaryView("choice");
    if (setupPlan) {
      completeTopic(true);
      return;
    }
    const next = returnPage ?? "model";
    setReturnPage(null);
    editSnapshot.current = null;
    moveTo(next);
  }
  function edit(target: Step, from: "plan" | 5 = 5) {
    if (savingRef.current) return;
    editSnapshot.current = draft();
    setReturnPage(from);
    moveTo(target);
  }
  function cancelEdit(target: Step) {
    const previous = editSnapshot.current;
    if (previous) {
      setSalaryMode(previous.salaryMode);
      setSalaryView(previous.salaryView);
      setGross(previous.gross);
      setTariffSelection(previous.tariffSelection);
      setWeeklyHours(previous.weeklyHours);
      setPercentageBasis(previous.percentageBasis);
      setFederalState(previous.federalState);
      setHolidayRegion(previous.holidayRegion);
      setModel(previous.model);
    }
    editSnapshot.current = null;
    setReturnPage(null);
    moveTo(target);
  }
  function back() {
    if (savingRef.current) return;
    if (loginOnly) {
      setLoginOnly(false);
      moveTo("welcome");
      return;
    }
    if (step === "model" && questionIndex > 0) {
      setQuestionIndex(questionIndex - 1);
      setErrors({});
      return;
    }
    if (step === 3 && salaryView !== "choice") {
      moveSalary(salaryView === "details" ? "tariffs" : "choice");
      return;
    }
    if (returnPage !== null) cancelEdit(returnPage);
    else if (step === "start") moveTo(5);
    else if (step === "plan") moveTo("welcome");
    else if (step === 5 && setupPlan && lastSection.current !== "plan") {
      edit(lastSection.current, "plan");
      if (lastSection.current === "model") setQuestionIndex(modelQuestions.length - 1);
    } else moveTo(setupPlan ? "plan" : STEP_ORDER[Math.max(0, displayStep - 2)]);
  }
  function completeTopic(skipped = false) {
    const next =
      returnPage === 5
        ? 5
        : !workReady && step !== 4
          ? 4
          : !modelComplete && step !== "model"
            ? "model"
            : salaryMode === null && step !== 3
              ? 3
              : 5;
    if (next === 5 && step !== 3 && salaryMode === "TARIFF") {
      const invalid = onboardingTariffErrors(tariffSelection, parseWeeklyHours(weeklyHours));
      if (Object.values(invalid).some(Boolean)) {
        edit(3, "plan");
        setErrors(invalid);
        return;
      }
    }
    if (next === 5) {
      if (returnPage !== 5) lastSection.current = step;
      editSnapshot.current = null;
      setReturnPage(null);
      moveTo(5);
    } else {
      // Commit the current topic before opening the next editable draft.
      editSnapshot.current = { ...draft(), salaryMode: skipped ? "LATER" : salaryMode };
      setReturnPage("plan");
      moveTo(next);
    }
  }
  function advance() {
    if (savingRef.current) return;
    const nextErrors: Errors = {};
    if (step === 3) {
      if (!salaryMode) nextErrors.salary = "Bitte wähle eine Gehaltsgrundlage aus.";
      if (salaryMode === "MANUAL")
        nextErrors.gross =
          manualMonthlyGrossFieldError(normalizeOnboardingGross(gross)) ?? undefined;
      if (salaryMode === "TARIFF")
        Object.assign(
          nextErrors,
          onboardingTariffErrors(
            tariffSelection,
            setupPlan && !workReady ? 0 : parseWeeklyHours(weeklyHours),
          ),
        );
    }
    if (step === 4) {
      nextErrors.hours = /^\d+(?:[,.]\d{1,2})?$/.test(weeklyHours.trim())
        ? (weeklyHoursFieldError(weeklyHours.trim()) ?? undefined)
        : "Bitte gültige Wochenstunden angeben.";
      const numericHours = Number(weeklyHours.trim().replace(",", "."));
      if (!nextErrors.hours && (numericHours < 1 || numericHours > 80))
        nextErrors.hours = "Die Wochenarbeitszeit muss zwischen 1 und 80 Stunden liegen.";
      if (!federalState) nextErrors.state = "Bitte wähle das Bundesland deines Arbeitsorts.";
      if (federalState && holidayRegion === "UNKNOWN")
        nextErrors.region = "Bitte die Feiertagsregion am Arbeitsort auswählen.";
    }
    if (setupPlan && step === "model") {
      if (modelQuestions[questionIndex].value === null) {
        const message = "Wähle eine Antwort oder „Weiß ich nicht“.";
        setErrors({ model: message });
        AccessibilityInfo.announceForAccessibility(message);
        return;
      }
      if (questionIndex < modelQuestions.length - 1) {
        setQuestionIndex(questionIndex + 1);
        return;
      }
    }
    if (step === "model" && !modelComplete)
      nextErrors.model = "Bitte wähle für jede Frage eine Antwort.";
    setErrors(nextErrors);
    const firstError = Object.values(nextErrors).find(Boolean);
    if (firstError) {
      if (nextErrors.gross) focusInvalidField(grossRef, nextErrors.gross);
      else if (nextErrors.hours) focusInvalidField(hoursRef, nextErrors.hours);
      else AccessibilityInfo.announceForAccessibility(firstError);
      return;
    }
    if (step === 4) setWorkReady(true);
    if (setupPlan) {
      completeTopic();
      return;
    }
    if (returnPage !== null) {
      editSnapshot.current = null;
      setReturnPage(null);
      moveTo(returnPage);
    } else {
      const next = STEP_ORDER[displayStep];
      if (next) moveTo(next);
    }
  }
  const nextSection = !workReady
    ? ({ target: 4, label: "Mit der Arbeitszeit starten" } as const)
    : !modelComplete
      ? ({ target: "model", label: "Weiter zum Arbeitsmodell" } as const)
      : salaryMode === null
        ? ({ target: 3, label: "Weiter zum Gehalt" } as const)
        : ({ target: 5, label: "Angaben prüfen" } as const);
  function continuePlan() {
    if (nextSection.target === 5) {
      if (salaryMode === "TARIFF") {
        const invalid = onboardingTariffErrors(tariffSelection, parseWeeklyHours(weeklyHours));
        if (Object.values(invalid).some(Boolean)) {
          edit(3, "plan");
          setErrors(invalid);
          return;
        }
      }
      lastSection.current = "plan";
      moveTo(5);
    } else edit(nextSection.target, "plan");
  }
  async function finishLogin() {
    if (testMode) {
      await finish();
      return;
    }
    setSignedIn(true);
    setLoginOnly(false);
    moveTo("plan");
  }
  async function finish() {
    if (savingRef.current) return;
    if (testMode) {
      savingRef.current = true;
      router.back();
      return;
    }
    if (profile) {
      router.replace("/");
      return;
    }
    if (!salaryMode || !federalState || holidayRegion === "UNKNOWN" || !modelComplete) return;
    if (salaryMode === "TARIFF") {
      const tariffErrors = onboardingTariffErrors(tariffSelection, parseWeeklyHours(weeklyHours));
      if (Object.values(tariffErrors).some(Boolean)) {
        editSnapshot.current = draft();
        setSalaryView("details");
        setErrors(tariffErrors);
        setReturnPage(5);
        setStep(3);
        return;
      }
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(undefined);
    try {
      await updateProfile({
        ...employmentModelInput(null, model),
        industry: "HEALTHCARE",
        federalState,
        holidayRegion,
        weeklyMinutes: parseWeeklyHours(weeklyHours),
        timeZone: "Europe/Berlin",
        ...(salaryMode === "TARIFF"
          ? onboardingTariffProfile(tariffSelection, parseWeeklyHours(weeklyHours))
          : {
              tariff: null,
              manualMonthlyGrossCents:
                salaryMode === "MANUAL"
                  ? parseManualMonthlyGrossCents(normalizeOnboardingGross(gross))
                  : null,
            }),
      });
      router.replace("/");
    } catch (error) {
      savingRef.current = false;
      setSaveError(
        userFacingErrorMessage(error, "Einrichtung fehlgeschlagen. Bitte erneut versuchen."),
      );
    } finally {
      setSaving(false);
    }
  }
  const glassStart = setupPlan && !loginOnly && Platform.OS === "ios" && !reduced;
  const startPage =
    step === "start" || landing ? (
      <Animated.View
        pointerEvents={landing ? "none" : "auto"}
        accessibilityElementsHidden={landing}
        importantForAccessibility={landing ? "no-hide-descendants" : "auto"}
        style={[StyleSheet.absoluteFill, landing ? glass.start : { opacity: 1 }]}
      >
        <OnboardingStart
          testMode={testMode}
          preview={preview}
          reducedMotion={reduced || glassStart}
          glass={glassStart ? glass : undefined}
          onBack={back}
          loginOnly={loginOnly}
          onClose={testMode ? () => void finish() : undefined}
          onFinish={loginOnly ? finishLogin : finish}
          saveError={saveError}
        />
      </Animated.View>
    ) : null;
  const titles = {
    start: "Startauswahl",
    3: "Gehalt",
    4: "Arbeitszeit",
    5: "Übersicht",
    plan: "Einrichtung",
    welcome: undefined,
    model: "Arbeitsmodell",
  };
  const tone =
    step === "welcome"
      ? "welcome"
      : step === 3
        ? "salary"
        : step === 5
          ? "ready"
          : step === "plan"
            ? "start"
            : "time";
  const grossCents = parseManualMonthlyGrossCents(normalizeOnboardingGross(gross));
  const salaryLabel =
    salaryMode === "LATER"
      ? "Später einrichten"
      : salaryMode === "MANUAL"
        ? `${((grossCents ?? 0) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € brutto / Monat`
        : `${SALARY_BASIS_OPTIONS.find((option) => option.value === tariffSelection.mode)?.label ?? "Tarif"} · ${isTrainingTariff(tariffSelection.mode) ? `${tariffSelection.trainingYear}. Ausbildungsjahr` : `${tariffSelection.group} · Stufe ${tariffSelection.level}`}`;
  const modelStatus = !modelComplete
    ? "Für Dienstplan-Check und Auswertung"
    : modelUnknownCount > 0
      ? modelUnknownCount === 1
        ? "1 Angabe offen"
        : `${modelUnknownCount} Angaben offen`
      : "Angaben erfasst";
  function actionLabel() {
    if (step === 5) return setupPlan ? "Weiter zum Start" : "Zum Kalender";
    if (step === "plan") return nextSection.label;
    if (step === "welcome") return "Jetzt starten";
    if (step === 3 && salaryView === "choice")
      return setupPlan ? "Ohne Gehalt weiter" : "Später einrichten";
    if (!setupPlan) return returnPage !== null ? "Übernehmen" : "Weiter";
    if (step === "model") return questionIndex === 3 ? "Arbeitsmodell übernehmen" : "Weiter";
    if (step === 3) return salaryView === "manual" ? "Betrag übernehmen" : "Angaben übernehmen";
    return returnPage === 5 ? "Änderungen übernehmen" : "Weiter";
  }
  function primaryAction() {
    if (step === "welcome") moveTo("plan");
    else if (step === "plan") continuePlan();
    else if (step === 5 && setupPlan) moveTo("start");
    else if (step === 5) void finish();
    else if (step === 3 && salaryView === "choice") skipSalary();
    else advance();
  }
  const jump = setupPlan && (step === 3 || step === 4 || step === "model");
  const busy = saving || leavingSummary;
  const workplace = federalState ? FEDERAL_STATE_LABELS[federalState] : "";
  const rows = [
    {
      target: 4,
      title: step === "plan" ? "Arbeitszeit festlegen" : "Arbeitszeit",
      icon: Clock3,
      value:
        step === "plan"
          ? workReady
            ? weeklyHours + " h · " + workplace
            : "Wochenstunden und Arbeitsort"
          : weeklyHours + " h / Woche",
    },
    {
      target: 4,
      title: "Arbeitsort",
      icon: MapPin,
      value:
        workplace +
        (federalState && holidayRegionsForState(federalState).length > 1
          ? " · " + HOLIDAY_REGION_LABELS[holidayRegion]
          : ""),
    },
    {
      target: "model",
      title: step === "plan" ? "Dienstplan prüfen" : "Arbeitsmodell",
      icon: ShieldCheck,
      value: modelComplete ? modelStatus : "4 Fragen zum Arbeitsmodell",
    },
    {
      target: 3,
      title: step === "plan" ? "Gehalt schätzen" : "Gehalt",
      icon: Wallet,
      value: salaryMode ? salaryLabel : "Optional · Tarif oder Monatsbrutto",
    },
  ] as const;
  const page =
    step === "start" ? null : (
      <View
        style={[
          s.safe,
          {
            backgroundColor: p.canvas,
            paddingLeft: insets.left,
            paddingRight: insets.right,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <StatusBar barStyle="dark-content" />
        <MondglasBackground tone={tone} />
        {showGlass && <GlassFloor progress={glass.progress} />}
        <KeyboardAvoidingView
          style={s.safe}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <SoftScrollScope>
            <SoftScrollAnchor>
              <OnboardingHeader
                title={setupPlan ? titles[step] : "LUNA Shift"}
                onBack={back}
                busy={busy}
                atStart={atStart}
                onClose={testMode ? () => void finish() : undefined}
                onTopics={jump ? () => cancelEdit("plan") : undefined}
              >
                {step === "welcome" ? <OnboardingBrand reduced={reduced} welcome /> : null}
                {!setupPlan ? (
                  <View
                    accessible
                    accessibilityLabel={`Schritt ${displayStep} von ${STEP_ORDER.length}`}
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 1, max: STEP_ORDER.length, now: displayStep }}
                  >
                    <Text style={[s.caption, { color: p.text }]}>
                      {displayStep} / {STEP_ORDER.length}
                    </Text>
                  </View>
                ) : null}
              </OnboardingHeader>
            </SoftScrollAnchor>
            <Animated.View
              style={[s.safe, showGlass && glass.summary]}
              pointerEvents={leavingSummary ? "none" : "auto"}
              accessibilityElementsHidden={leavingSummary}
              importantForAccessibility={leavingSummary ? "no-hide-descendants" : "auto"}
            >
              <SoftScrollView
                testID="onboarding-scroll-content"
                style={s.scrollViewport}

                ref={scrollRef}
                onLayout={keyboard.onViewportLayout}
                keyboardShouldPersistTaps="handled"
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustContentInsets={false}
                keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
                contentContainerStyle={{
                  flexGrow: 1,
                  paddingHorizontal: step === "welcome" ? M.inset.poster : ONBOARDING_INSET,
                  paddingTop: step === "welcome" ? 23 : 13,
                  paddingBottom: 14,
                }}
              >
                <View {...keyboard.content} pointerEvents={saving ? "none" : "auto"}>
                  <OnboardingReveal
                    reduced={reduced}
                    key={step === "model" ? step + questionIndex : step}
                    variant="page"
                  >
                    {step === "welcome" ? <MondglasWelcome /> : null}
                    {!setupPlan && step === firstStep ? (
                      <OnboardingBrand reduced={reduced} />
                    ) : null}
                    {step === "plan" || step === 5 ? (
                      <View>
                        <LunaHint
                          size={step === 5 ? "medium" : "regular"}
                          glass={showGlass && !reduced ? glass : undefined}
                          text={
                            step === 5
                              ? "Tippe auf eine Angabe, um sie zu ändern."
                              : signedIn
                                ? "Du bist angemeldet. Wir richten jetzt dein Profil ein."
                                : nextSection.target === 5
                                  ? "Du kannst deine Angaben noch ändern."
                                  : "Ich begleite dich Schritt für Schritt."
                          }
                        />
                        <Text
                          accessibilityRole="header"
                          style={[d.title, step === 5 && { marginBottom: 8 }]}
                        >
                          {step === 5 ? "Passt alles?" : "Womit möchtest du anfangen?"}
                        </Text>
                        {step === 5 && (
                          <Text style={d.sub}>Deine Einstellungen kannst du später anpassen.</Text>
                        )}
                        <View style={d.list}>
                          {rows.map((row, index) =>
                            step === "plan" && index === 1 ? null : (
                              <PillRow
                                key={row.title}
                                title={row.title}
                                icon={row.icon}
                                value={row.value}
                                accessibilityLabel={
                                  step === 5 ? row.title + " bearbeiten" : row.title
                                }
                                onPress={() => edit(row.target, step)}
                              />
                            ),
                          )}
                          {step === 5 && modelUnknownCount > 0 ? (
                            <Text style={d.sub}>
                              {setupPlan
                                ? "Offen: " +
                                  modelQuestions
                                    .flatMap((q, i) =>
                                      q.value === "UNKNOWN"
                                        ? [
                                            [
                                              "Sonn- und Feiertage",
                                              "Nachtarbeit",
                                              "24/7-Betrieb",
                                              "Zuordnung",
                                            ][i],
                                          ]
                                        : [],
                                    )
                                    .join(", ") +
                                  ". Der Check bleibt hier eingeschränkt."
                                : "Einzelne Prüfungen oder Auswertungen können offenbleiben. Du kannst die Angaben unter Mehr › Arbeit & Gehalt › Arbeitsmodell ergänzen."}
                            </Text>
                          ) : null}
                          {step === 5 && !setupPlan ? (
                            <Text style={[s.caption, s.centered, { color: p.muted }]}>
                              Ohne Konto. Auf deinem Gerät.
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    ) : null}
                    {step === "model" && setupPlan ? (
                      <WorkQuestion
                        index={questionIndex}
                        question={modelQuestions[questionIndex]}
                        error={errors.model}
                      />
                    ) : null}
                    {step === "model" && !setupPlan && (
                      <View style={s.modelFields}>
                        <Text accessibilityRole="header" style={d.title}>
                          Arbeitsmodell
                        </Text>
                        <Text style={d.sub}>Für Sollzeit, Zulagen und Dienstplan-Check.</Text>
                        {modelQuestions.map((question) => (
                          <SelectField
                            key={question.label}
                            label={question.onboardingLabel ?? question.label}
                            value={question.value}
                            options={question.options}
                            onChange={question.onChange}
                          />
                        ))}
                      </View>
                    )}
                    {step === 3 ? (
                      <>
                        {!setupPlan && salaryView !== "choice" ? (
                          <DialogButton
                            secondary
                            label="Gehaltsgrundlage"
                            onPress={() => moveSalary("choice")}
                          />
                        ) : null}
                        <OnboardingSalary
                          view={salaryView}
                          reduced={reduced}
                          selection={tariffSelection}
                          errors={errors}
                          federalState={federalState}
                          gross={gross}
                          grossRef={grossRef}
                          field={keyboard.field}
                          onGrossChange={(value) => {
                            setGross(value);
                            clearError("gross");
                          }}
                          onSelectionChange={(value) => {
                            setTariffSelection(value);
                            setErrors({});
                          }}
                          onModeChange={(mode) => {
                            setSalaryMode(mode);
                            moveSalary(
                              mode === "MANUAL"
                                ? "manual"
                                : tariffSelection.mode
                                  ? "details"
                                  : "tariffs",
                            );
                          }}
                          onTariffChange={(mode) => {
                            if (tariffSelection.mode !== mode)
                              setTariffSelection({ ...EMPTY_TARIFF_SELECTION, mode });
                            moveSalary("details");
                          }}
                          onTariffPicker={() => moveSalary("tariffs")}
                        />
                      </>
                    ) : null}
                    {step === 4 ? (
                      <OnboardingWorkTime
                        hours={weeklyHours}
                        basis={percentageBasis}
                        onBasisChange={setPercentageBasis}
                        onHoursChange={(value) => {
                          setWeeklyHours(value);
                          clearError("hours");
                        }}

                        inputRef={hoursRef}
                        field={keyboard.field}
                        error={errors.hours}
                      >
                        <SelectField
                          label={
                            setupPlan ? "Bundesland am Arbeitsort" : "Bundesland deines Arbeitsorts"
                          }
                          value={federalState}
                          options={FEDERAL_STATES.map((value) => ({
                            value,
                            label: FEDERAL_STATE_LABELS[value],
                          }))}
                          error={errors.state}
                          onChange={(value) => {
                            setFederalState(value);
                            setHolidayRegion(defaultHolidayRegion(value));
                            setErrors((previous) => ({
                              ...previous,
                              state: undefined,
                              region: undefined,
                            }));
                          }}
                        />
                        {federalState && holidayRegionsForState(federalState).length > 1 ? (
                          <SelectField
                            label="Regionale Feiertage am Arbeitsort"
                            value={holidayRegion === "UNKNOWN" ? null : holidayRegion}
                            options={holidayRegionsForState(federalState)
                              .filter((value) => value !== "UNKNOWN")
                              .map((value) => ({ value, label: HOLIDAY_REGION_LABELS[value] }))}
                            error={errors.region}
                            onChange={(value) => {
                              setHolidayRegion(value);
                              clearError("region");
                            }}
                          />
                        ) : null}
                      </OnboardingWorkTime>
                    ) : null}
                  </OnboardingReveal>
                </View>
              </SoftScrollView>
              <View
                style={{
                  paddingHorizontal: ONBOARDING_INSET,
                  paddingTop: 8,
                  paddingBottom: 10,
                  gap: 6,
                }}
                testID="onboarding-fixed-footer"
              >
                <FieldError message={saveError ?? (!setupPlan ? errors.model : undefined)} />
                {showGlass ? (
                  <View style={{ height: Math.max(112, 148 - insets.bottom) }} />
                ) : step === 3 && salaryView === "tariffs" ? (
                  <DialogButton
                    secondary
                    label="Tarif fehlt? Monatsbrutto eingeben"
                    onPress={() => {
                      setSalaryMode("MANUAL");
                      moveSalary("manual");
                    }}
                  />
                ) : (
                  <DialogButton
                    primary
                    disabled={busy}
                    label={saving ? "LUNA Shift wird eingerichtet" : actionLabel()}
                    onPress={primaryAction}
                    secondary={step === "plan" && nextSection.target !== 5}
                    arrow={setupPlan && step !== 3 && (step !== "plan" || nextSection.target === 5)}
                  />
                )}
                {step === 3 && salaryView !== "choice" ? (
                  <DialogButton
                    disabled={busy}
                    secondary
                    label={setupPlan ? "Gehalt später einrichten" : "Später einrichten"}
                    onPress={skipSalary}
                  />
                ) : null}
                {step === firstStep && Platform.OS === "ios" && (setupPlan || !preview) ? (
                  <DialogButton
                    secondary
                    label="Schon ein Konto? Anmelden"
                    onPress={() => {
                      if (!setupPlan) return router.push("/account");
                      setLoginOnly(true);
                      moveTo("start");
                    }}
                  />
                ) : null}
              </View>
            </Animated.View>
            {Platform.OS === "ios" && (step === 4 || (step === 3 && salaryView === "manual")) ? (
              <NumberAccessory key={step} />
            ) : null}
          </SoftScrollScope>
        </KeyboardAvoidingView>
      </View>
    );
  return (
    <View style={s.safe}>
      {page}
      {startPage}
      {showGlass && (
        <GlassTransition
          motion={glass}
          reduced={reduced}
          bottom={insets.bottom}
          onLock={setLeavingSummary}
          onCommit={() => {
            setLeavingSummary(true);
            setLanding(true);
          }}
          onFinish={() => {
            glass.progress.set(1);
            moveTo("start");
          }}
        />
      )}
    </View>
  );
}
