import { MONDGLAS as M, ONBOARDING_INSET, useOnboardingPalette } from "@/theme/onboarding";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication";
import { Smartphone } from "lucide-react-native";
import { usePrivateCloud } from "@/features/private-cloud/private-cloud-context";
import {
  createSharingAuthPort,
  isSharingAppleSignInAvailable,
} from "@/infrastructure/auth/sharing-auth";
import { userFacingErrorMessage } from "@/domain/errors";
import { MOTION } from "@/theme/motion";
import { MINIMUM_TOUCH_TARGET, SPACING } from "@/theme/tokens";
import { Text } from "@/ui/text";
import { FieldError } from "./onboarding-controls";
import { LunaHint, MondglasBackground } from "./onboarding-mondglas";
import { s } from "./onboarding-screen.styles";
import Reanimated, { useAnimatedStyle } from "react-native-reanimated";
import type { GlassMotion } from "./onboarding-glass-transition";
import { smooth } from "./onboarding-glass-motion";
import { OnboardingHeader } from "./onboarding-header";

export function OnboardingStart({
  testMode,
  glass,
  preview = false,
  loginOnly = false,
  onClose,
  reducedMotion,
  onBack,
  onFinish,
  saveError,
}: {
  readonly testMode: boolean;
  readonly glass?: GlassMotion;
  readonly preview?: boolean;
  readonly loginOnly?: boolean;
  readonly onClose?: () => void;
  readonly reducedMotion: boolean;
  readonly onBack: () => void;
  readonly onFinish: () => Promise<void>;
  readonly saveError?: string;
}) {
  const progress = glass?.progress;
  const enterSheet = useAnimatedStyle(() => {
    const value = progress ? smooth(0.75, 0.982, progress.get()) : 1;
    return { opacity: value, transform: [{ translateY: 31 * (1 - value) }] };
  });
  const p = useOnboardingPalette();
  const insets = useSafeAreaInsets();
  const { fontScale } = useLunaWindowDimensions();
  const cloud = usePrivateCloud();
  const auth = useMemo(() => createSharingAuthPort(), []);
  const [appleAvailable, setAppleAvailable] = useState<boolean | null>(null);
  const [hero] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [sheet] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [entered, setEntered] = useState(reducedMotion);
  useEffect(() => {
    if (reducedMotion) {
      hero.setValue(1);
      sheet.setValue(1);
      setEntered(true);
      return;
    }
    if (entered) return;
    const timing = { toValue: 1, useNativeDriver: true, easing: MOTION.easing.navigation };
    const entrance = Animated.sequence([
      Animated.timing(hero, { ...timing, duration: MOTION.duration.normal }),
      Animated.timing(sheet, { ...timing, duration: MOTION.duration.deliberate }),
    ]);
    entrance.start(({ finished }) => {
      if (finished) setEntered(true);
    });
    return () => entrance.stop();
  }, [entered, hero, reducedMotion, sheet]);
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<string>();
  const working = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    void isSharingAppleSignInAvailable().then((value) => {
      if (active) setAppleAvailable(value);
    });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, []);

  async function start(provider?: "apple" | "google") {
    if (working.current || (loginOnly && !provider && !cloud.user)) return;
    working.current = true;
    setBusy(true);
    setAuthError(undefined);
    try {
      if (provider && !cloud.user) {
        const user = provider === "apple" ? await auth.signInApple() : await auth.signInGoogle();
        if (!user || !mounted.current) return;
        await cloud.refreshAccount();
      }
      if (mounted.current) await onFinish();
    } catch (error) {
      if (mounted.current)
        setAuthError(
          userFacingErrorMessage(
            error,
            "Die Anmeldung ist fehlgeschlagen. Bitte versuche es erneut.",
          ),
        );
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const existing = !!cloud.user && (!testMode || loginOnly);
  const unavailable =
    cloud.initializationError ||
    (!auth.isConfigured ? "Dein LUNA-Konto ist gerade nicht erreichbar." : undefined);
  const authDisabled = busy || !cloud.ready || !!unavailable;
  const buttonHeight = Math.max(52, Math.ceil(24 * fontScale) + SPACING.xl);
  const hint = preview
    ? "Hier kannst du alles ausprobieren."
    : loginOnly
      ? "Melde dich wie gewohnt an."
      : "Dein Plan ist bereit!";
  const title = preview
    ? "Du bist im Test"
    : loginOnly || existing
      ? "Willkommen zurück."
      : "Wie möchtest du starten?";
  const description = cloud.user
    ? "Du bist bereits mit deinem LUNA-Konto angemeldet."
    : preview
      ? "Apple und Google melden dich auch im Test mit deinem echten Konto an. Deine Testangaben werden verworfen."
      : loginOnly
        ? "Wähle die Anmeldemethode deines LUNA-Kontos."
        : "Als Gast bleibt dein Plan auf diesem Gerät. Mit Konto kannst du ihn synchronisieren.";
  return (
    <View
      style={[
        s.safe,
        { backgroundColor: p.canvas, paddingLeft: insets.left, paddingRight: insets.right },
      ]}
    >
      <MondglasBackground tone="ready" />
      <OnboardingHeader
        title={preview ? "Testmodus" : "Startauswahl"}
        onBack={onBack}
        busy={busy}
        onClose={testMode ? (loginOnly ? onClose : () => void start()) : undefined}
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, SPACING.xl) + 6 },
        ]}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
      >
        <Animated.View
          style={[
            styles.hero,
            {
              opacity: reducedMotion ? 1 : hero,
              transform: [
                {
                  scale: reducedMotion
                    ? 1
                    : hero.interpolate({
                        inputRange: [0, 1],
                        outputRange: [MOTION.scale.enter, 1],
                      }),
                },
              ],
            },
          ]}
        >
          <LunaHint size="end" text={hint} glass={glass} />
          <Text accessibilityRole="header" style={[s.title, styles.title, { color: p.text }]}>
            {title}
          </Text>
          <Text
            style={[
              s.body,
              styles.description,
              { color: p.muted },
              (loginOnly || preview) && styles.narrow,
            ]}
          >
            {description}
          </Text>
        </Animated.View>
        <Reanimated.View style={glass?.landing ? enterSheet : { opacity: 1 }}>
          <Animated.View
            testID="onboarding-start-sheet"
            pointerEvents={entered || reducedMotion ? "auto" : "none"}
            accessibilityElementsHidden={!entered && !reducedMotion}
            importantForAccessibility={entered || reducedMotion ? "auto" : "no-hide-descendants"}
            style={[
              styles.sheet,
              {
                opacity: reducedMotion ? 1 : sheet,
                transform: [
                  {
                    translateY: reducedMotion
                      ? 0
                      : sheet.interpolate({ inputRange: [0, 1], outputRange: [SPACING.xl, 0] }),
                  },
                ],
              },
            ]}
          >
            {(existing || (!loginOnly && !preview)) && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void start()}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: p.accent, opacity: pressed || busy ? 0.6 : 1 },
                ]}
              >
                {!existing && <Smartphone accessible={false} size={20} color={p.onAccent} />}
                <Text style={[s.buttonText, styles.buttonText, { color: p.onAccent }]}>
                  {existing ? "Mit diesem Konto fortfahren" : "Als Gast starten"}
                </Text>
              </Pressable>
            )}
            {!existing && (
              <>
                <Text style={[s.caption, styles.caption, { color: p.muted }]}>
                  {preview
                    ? "Anmeldung im Test"
                    : loginOnly
                      ? "Mit Konto anmelden"
                      : "oder mit Konto"}
                </Text>
                {appleAvailable === null && Platform.OS === "ios" && (
                  <View
                    testID="onboarding-apple-placeholder"
                    style={{ height: buttonHeight }}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  />
                )}
                {appleAvailable && (
                  <View
                    pointerEvents={authDisabled ? "none" : "auto"}
                    style={{ opacity: authDisabled ? 0.5 : 1 }}
                  >
                    <AppleAuthenticationButton
                      buttonType={AppleAuthenticationButtonType.CONTINUE}
                      buttonStyle={
                        p.dark
                          ? AppleAuthenticationButtonStyle.WHITE
                          : AppleAuthenticationButtonStyle.BLACK
                      }
                      cornerRadius={buttonHeight / 2}
                      style={{ width: "100%", height: buttonHeight }}
                      accessibilityState={{ disabled: authDisabled }}
                      onPress={() => {
                        if (!authDisabled) void start("apple");
                      }}
                    />
                  </View>
                )}
                <Pressable
                  accessibilityRole="button"
                  disabled={authDisabled}
                  onPress={() => void start("google")}
                  style={({ pressed }) => [
                    styles.google,
                    {
                      minHeight: buttonHeight,
                      borderColor: p.text + "38",
                      backgroundColor: p.canvas,
                      opacity: pressed || authDisabled ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text style={[s.buttonText, styles.buttonText, { color: p.text }]}>
                    Mit Google fortfahren
                  </Text>
                </Pressable>
              </>
            )}
            {(loginOnly || preview) && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={loginOnly ? onBack : () => void start()}
                style={({ pressed }) => [styles.secondary, { opacity: pressed || busy ? 0.5 : 1 }]}
              >
                <Text style={[styles.secondaryText, { color: p.text }]}>
                  {loginOnly ? "Zurück zur Einrichtung" : "Als Gast testen und beenden"}
                </Text>
              </Pressable>
            )}
            {(busy || (!existing && !cloud.ready && !unavailable)) && (
              <ActivityIndicator
                accessibilityLabel={busy ? "Einrichtung läuft" : "Konto wird geladen"}
                color={p.muted}
              />
            )}
            <FieldError message={authError || saveError || unavailable || undefined} />
          </Animated.View>
        </Reanimated.View>
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: ONBOARDING_INSET },
  hero: {
    flexGrow: 1,
    paddingVertical: SPACING.xl,
    justifyContent: "center",
    alignItems: "center",
  },
  title: { textAlign: "center", fontWeight: "800", letterSpacing: -1.35 },
  description: {
    textAlign: "center",
    maxWidth: 330,
    marginTop: SPACING.sm,
    fontSize: M.font.body,
    lineHeight: M.line.body,
  },
  narrow: { maxWidth: 268 },
  sheet: { gap: 10 },
  caption: {
    textAlign: "center",
    fontSize: M.font.caption,
    lineHeight: M.line.caption,
    marginVertical: 5,
  },
  primary: {
    minHeight: 56,
    borderRadius: M.radius.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  google: {
    borderRadius: M.radius.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonText: { flexShrink: 1, textAlign: "center", fontSize: M.font.action, fontWeight: "600" },
  secondary: { minHeight: MINIMUM_TOUCH_TARGET, justifyContent: "center", alignItems: "center" },
  secondaryText: { textAlign: "center", fontSize: M.font.option, fontWeight: "500" },
});
