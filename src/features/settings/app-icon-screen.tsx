import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Modal, Platform, Pressable, View } from "react-native";

import { usePalette } from "@/theme/palette";
import { CORNER_CURVE, MINIMUM_TOUCH_TARGET, SCREEN_LAYOUT, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { BackFooterLayout } from "@/ui/back-footer-layout";
import {
  CardSeparator,
  InlineNotice,
  RowButton,
  SectionHeader,
  SurfaceCard,
} from "@/ui/design-system";
import { GlassActionButton } from "@/ui/glass-action-button";
import { LoadFailureView, LoadingView } from "@/ui/loading-view";
import { ScreenScrollView } from "@/ui/screen-layout";
import { Text } from "@/ui/text";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { getCurrentIcon, setIcon, supportsAlternateIcons, type AppIconId } from "./app-icon";
import { AppIconPreview } from "./app-icon-preview";

const labels = { ls: "LS", moon: "Mond", calendar: "Kalender" } satisfies Record<AppIconId, string>;
const appearances = [
  ["light", "Hell"],
  ["dark", "Dunkel"],
  ["clearLight", "Transparent hell"],
  ["clearDark", "Transparent dunkel"],
  ["tinted", "Eingefärbt"],
] as const;

async function readSelection() {
  if (Platform.OS !== "ios" || !(await supportsAlternateIcons())) return "unsupported" as const;
  return getCurrentIcon();
}

function useAppIcon() {
  const [selection, select] = useState<AppIconId | "loading" | "unsupported" | "failed">("loading");
  const request = useRef(0);
  const refresh = useCallback(() => {
    const current = ++request.current;
    void readSelection().then(
      (value) => {
        if (current === request.current) select(value);
      },
      () => {
        if (current === request.current) select("failed");
      },
    );
  }, []);
  useFocusEffect(
    useCallback(() => {
      refresh();
      return () => {
        request.current += 1;
      };
    }, [refresh]),
  );
  return {
    selection,
    select,
    reload: () => {
      select("loading");
      refresh();
    },
  };
}
export function AppIconRow() {
  const palette = usePalette();
  const { selection } = useAppIcon();
  if (selection === "unsupported" || selection === "loading" || selection === "failed") return null;
  return (
    <>
      <RowButton
        title="App-Symbol"
        titleColor={palette.text}
        subtitle={labels[selection]}
        leading={
          <AppIconPreview id={selection} appearance={palette.dark ? "dark" : "light"} size={30} />
        }
        onPress={() => router.push("/app-icon")}
      />
      <CardSeparator />
    </>
  );
}

export function AppIconScreen() {
  const palette = usePalette();
  const { selection, select, reload } = useAppIcon();
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function change(id: AppIconId) {
    if (busy.current || selection === id) return;
    busy.current = true;
    setSaving(true);
    setFailed(false);
    try {
      await setIcon(id);
      select(id);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <BackFooterLayout
      disabled={saving}
      onPress={() => router.back()}
      style={{ backgroundColor: palette.groupedBackground }}
    >
      {(bottomPadding) => {
        if (selection === "loading") return <LoadingView label="App-Symbol wird geladen …" />;
        if (selection === "failed")
          return (
            <LoadFailureView
              message="Das App-Symbol konnte nicht geladen werden."
              onRetry={reload}
            />
          );
        return (
          <ScreenScrollView bottomPadding={bottomPadding} surface="groupedBackground">
            {selection === "unsupported" ? (
              <InlineNotice message="Auf diesem Gerät ist kein Symbolwechsel verfügbar." />
            ) : (
              <>
                <IconChoices selected={selection} disabled={saving} onSelect={change} />
                {failed && (
                  <InlineNotice
                    tone="error"
                    message="Das Symbol konnte nicht geändert werden. Versuche es erneut."
                  />
                )}
                <IconPreviews id={selection} />
              </>
            )}
          </ScreenScrollView>
        );
      }}
    </BackFooterLayout>
  );
}

function IconChoices({
  selected,
  disabled,
  onSelect,
}: {
  selected: AppIconId;
  disabled: boolean;
  onSelect: (id: AppIconId) => void;
}) {
  const palette = usePalette();
  const { width } = useLunaWindowDimensions();
  const size = Math.min(
    80,
    Math.floor((width - 2 * SCREEN_LAYOUT.horizontalPadding - 2 * SPACING.sm) / 3) - SPACING.lg,
  );
  return (
    <SurfaceCard
      style={{ flexDirection: "row", paddingHorizontal: SPACING.sm, paddingVertical: SPACING.lg }}
    >
      {(["ls", "moon", "calendar"] as const).map((id) => (
        <Pressable
          key={id}
          accessibilityLabel={labels[id]}
          accessibilityHint={id === "ls" ? "Standard-App-Symbol" : undefined}
          accessibilityRole="button"
          accessibilityState={{ selected: selected === id, disabled }}
          disabled={disabled}
          style={{ flex: 1, alignItems: "center", gap: SPACING.xs }}
          onPress={() => void onSelect(id)}
        >
          <View
            style={{
              borderWidth: 2,
              borderRadius: size * 0.24 + 6,
              borderCurve: CORNER_CURVE,
              padding: SPACING.xxs,
              borderColor: selected === id ? palette.primaryAction : "transparent",
            }}
          >
            <AppIconPreview id={id} size={size} appearance={palette.dark ? "dark" : "light"} />
          </View>
          <Text style={{ ...TYPOGRAPHY.small, color: palette.text }}>{labels[id]}</Text>
        </Pressable>
      ))}
    </SurfaceCard>
  );
}

function IconPreviews({ id }: { id: AppIconId }) {
  const palette = usePalette();
  const { width, height } = useLunaWindowDimensions();
  const [zoom, setZoom] = useState<(typeof appearances)[number] | null>(null);
  const size = Math.min(
    60,
    Math.floor(
      (width - 2 * SCREEN_LAYOUT.horizontalPadding - 2 * SPACING.sm) / appearances.length,
    ) - SPACING.sm,
  );
  const close = () => setZoom(null);
  return (
    <View style={{ gap: SPACING.sm }}>
      <SectionHeader title="Vorschau" />
      <SurfaceCard
        style={{ flexDirection: "row", paddingHorizontal: SPACING.sm, paddingVertical: SPACING.lg }}
      >
        {appearances.map((item) => (
          <Pressable
            key={item[0]}
            accessibilityRole="button"
            accessibilityLabel={labels[id] + " · " + item[1]}
            accessibilityHint="Vorschau vergrößern"
            onPress={() => setZoom(item)}
            style={{
              flex: 1,
              minHeight: MINIMUM_TOUCH_TARGET,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AppIconPreview id={id} appearance={item[0]} size={size} />
          </Pressable>
        ))}
      </SurfaceCard>
      <Text
        style={{ ...TYPOGRAPHY.small, color: palette.textMuted, paddingHorizontal: SPACING.md }}
      >
        Das Symbol passt sich deinem Home-Bildschirm an. Tippe auf eine Vorschau, um sie zu
        vergrößern.
      </Text>
      {zoom && (
        <Modal transparent animationType="fade" visible onRequestClose={close}>
          <View
            accessibilityViewIsModal
            style={{
              flex: 1,
              backgroundColor: palette.overlay,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SurfaceCard style={{ padding: SPACING.dialog, gap: SPACING.lg, alignItems: "center" }}>
              <AppIconPreview
                id={id}
                appearance={zoom[0]}
                size={Math.min(220, width - 96, height - 170)}
              />
              <Text style={{ ...TYPOGRAPHY.sectionTitle, color: palette.text }}>{zoom[1]}</Text>
              <GlassActionButton
                label="Schließen"
                onPress={close}
                style={{ alignSelf: "stretch" }}
              />
            </SurfaceCard>
          </View>
        </Modal>
      )}
    </View>
  );
}
