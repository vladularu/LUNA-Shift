import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassSurfaceVisibilityContext } from "@/ui/glass-appearance";
import { GlassActionButton } from "@/ui/glass-action-button";
import { GlassIconButton } from "@/ui/glass-icon-button";
import { Text } from "@/ui/text";
import { s } from "./onboarding-screen.styles";

export function OnboardingHeader({
  children,
  onBack,
  onClose,
  atStart = false,
  busy = false,
}: {
  readonly children?: ReactNode;
  readonly onBack: () => void;
  readonly onClose?: () => void;
  readonly atStart?: boolean;
  readonly busy?: boolean;
}) {
  const { top } = useSafeAreaInsets();
  return (
    <View testID="onboarding-header" style={{ paddingTop: top }}>
      <View style={s.progressHeader}>
        <View style={{ opacity: atStart ? 0 : 1 }}>
          <GlassSurfaceVisibilityContext.Provider value={!atStart}>
            <GlassIconButton
              label="Zurück"
              iconName="chevron-back"
              disabled={atStart || busy}
              onPress={onBack}
            />
          </GlassSurfaceVisibilityContext.Provider>
        </View>
        <View style={s.progressRight}>
          {children}
          {onClose && (
            <GlassActionButton label="Testmodus schließen" disabled={busy} onPress={onClose}>
              <Text testID="onboarding-preview-hint">Schließen</Text>
            </GlassActionButton>
          )}
        </View>
      </View>
    </View>
  );
}
