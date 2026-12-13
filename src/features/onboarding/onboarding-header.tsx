import { MONDGLAS as M, ONBOARDING_INSET, useOnboardingPalette } from "@/theme/onboarding";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronLeft, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/ui/text";

export function OnboardingHeader({
  children,
  title,
  onBack,
  onClose,
  onTopics,
  atStart = false,
  busy = false,
}: {
  readonly children?: ReactNode;
  readonly title?: string;
  readonly onBack: () => void;
  readonly onClose?: () => void;
  readonly onTopics?: () => void;
  readonly atStart?: boolean;
  readonly busy?: boolean;
}) {
  const { top } = useSafeAreaInsets();
  const p = useOnboardingPalette();
  return (
    <View testID="onboarding-header" style={{ paddingTop: top }}>
      <View style={styles.bar}>
        {atStart && !title ? (
          children
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Zurück"
              disabled={atStart || busy}
              onPress={onBack}
              style={[styles.button, styles.circle, atStart && styles.hidden]}
            >
              <ChevronLeft color={p.text} size={21} />
            </Pressable>
            <View style={styles.center}>
              {title && <Text style={styles.title}>{title}</Text>}
              {children}
            </View>
          </>
        )}
        {onTopics ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={onTopics}
            style={styles.button}
          >
            <Text style={styles.label}>Themen</Text>
          </Pressable>
        ) : null}
        {onClose && !onTopics ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Testmodus schließen"
            disabled={busy}
            onPress={onClose}
            style={[styles.button, styles.circle]}
          >
            <View testID="onboarding-preview-hint">
              <X size={19} color={p.text} />
            </View>
          </Pressable>
        ) : !onTopics && title ? (
          <View style={styles.space} />
        ) : null}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  bar: {
    minHeight: 60,
    paddingHorizontal: ONBOARDING_INSET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  button: {
    minHeight: 46,
    minWidth: 46,
    paddingHorizontal: M.inset.button,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: M.radius.pill,
    backgroundColor: M.color.glass,
    borderColor: M.color.glassLine,
    borderWidth: 1,
  },
  circle: { width: 48, height: 48, paddingHorizontal: M.inset.flush },
  space: { width: 48 },
  hidden: { opacity: 0 },
  center: { flex: 1, alignItems: "center" },
  title: { fontSize: M.font.body, fontWeight: "600", color: M.color.ink, letterSpacing: -0.5 },
  label: { fontSize: M.font.caption, fontWeight: "500", color: M.color.ink },
});
