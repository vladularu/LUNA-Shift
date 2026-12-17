import Ionicons from "@expo/vector-icons/Ionicons";
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication";
import { useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { InlineNotice, SurfaceCard } from "@/ui/design-system";
import { GlassActionButton } from "@/ui/glass-action-button";
import { Text } from "@/ui/text";
import { ScreenScrollView } from "@/ui/screen-layout";
import type { SharingController } from "./sharing-ui-contract";

export function SharingParagraph({ children }: { readonly children: string }) {
  const palette = usePalette();
  return (
    <Text
      maxFontSizeMultiplier={TEXT_MAX_SCALE}
      selectable
      style={{ ...TYPOGRAPHY.body, color: palette.textMuted }}
    >
      {children}
    </Text>
  );
}
export function SharingUnavailableScreen({
  bottomPadding,
}: { readonly bottomPadding?: number } = {}) {
  return (
    <ScreenScrollView surface="groupedBackground" bottomPadding={bottomPadding}>
      <SurfaceCard style={{ padding: SPACING.lg, gap: SPACING.md }}>
        <SharingParagraph>Kalenderfreigaben sind noch nicht eingerichtet.</SharingParagraph>
        <SharingParagraph>Dein Kalender bleibt ohne Konto nutzbar.</SharingParagraph>
      </SurfaceCard>
    </ScreenScrollView>
  );
}
const DEFAULT_SHARING_ERROR = "Freigaben konnten nicht aktualisiert werden. Versuche es erneut.";

export function useSharingAction(controller: SharingController) {
  const locked = useRef(false);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [failureMessage, setFailureMessage] = useState(DEFAULT_SHARING_ERROR);
  const busy = working || controller.busy;
  async function run(
    action: () => Promise<void>,
    message = DEFAULT_SHARING_ERROR,
  ): Promise<boolean> {
    if (locked.current || controller.busy) return false;
    locked.current = true;
    setWorking(true);
    setFailed(false);
    try {
      await action();
      return true;
    } catch {
      setFailureMessage(message);
      setFailed(true);
      return false;
    } finally {
      locked.current = false;
      setWorking(false);
    }
  }
  return {
    busy,
    failed: failed || controller.error,
    failureMessage: failed ? failureMessage : DEFAULT_SHARING_ERROR,
    run,
  };
}
export function SharingStatus({
  failed,
  busy,
  message = DEFAULT_SHARING_ERROR,
}: {
  readonly failed: boolean;
  readonly busy: boolean;
  readonly message?: string;
}) {
  return (
    <>
      {failed ? <InlineNotice tone="error" message={message} /> : null}
      {busy ? <ActivityIndicator accessibilityLabel="Wird bearbeitet" /> : null}
    </>
  );
}
export function SignInActions({
  controller,
  run,
  busy,
}: {
  readonly controller: Pick<SharingController, "appleAvailable" | "signIn">;
  readonly run: (action: () => Promise<void>, message?: string) => Promise<boolean>;
  readonly busy: boolean;
}) {
  const palette = usePalette();
  const { fontScale } = useLunaWindowDimensions();
  const height = Math.max(48, Math.ceil(24 * fontScale) + 16);
  function signIn(provider: "apple" | "google") {
    if (!busy)
      void run(() => controller.signIn(provider), "Anmeldung fehlgeschlagen. Versuche es erneut.");
  }
  return (
    <View style={{ gap: SPACING.md }}>
      {controller.appleAvailable && (
        <AppleAuthenticationButton
          accessibilityRole="button"
          accessibilityLabel="Mit Apple fortfahren"
          accessibilityState={{ disabled: busy }}
          pointerEvents={busy ? "none" : "auto"}
          buttonType={AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            palette.dark
              ? AppleAuthenticationButtonStyle.WHITE
              : AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={height / 2}
          style={{ width: "100%", height, opacity: busy ? 0.5 : 1 }}
          onPress={() => signIn("apple")}
        />
      )}
      <GlassActionButton
        label="Mit Google fortfahren"
        icon={
          <Ionicons
            accessible={false}
            accessibilityElementsHidden
            name="logo-google"
            size={22}
            color={palette.text}
          />
        }
        disabled={busy}
        onPress={() => signIn("google")}
      />
    </View>
  );
}
export function updateLabel(value: string | null): string {
  if (!value) return "Noch nicht aktualisiert";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Letzter Stand unbekannt";
  return `${date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })} · ${date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
}
