import { Switch } from "@/ui/switch";
import { Text } from "@/ui/text";
import Ionicons from "@/ui/icon";
import { useEffect, useState, type ComponentProps } from "react";
import { Modal, Pressable, View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { ANALYSIS_CARD_TITLES, type AnalysisCardId } from "@/domain/analysis-view";
import { moveListItem } from "@/domain/reorder";
import { ReorderableList } from "@/ui/reorderable-list";
import { useReorderScroll } from "@/ui/use-reorder-scroll";
import { usePalette } from "@/theme/palette";
import { ACTION_METRICS, SCREEN_LAYOUT, SHADCN_METRICS, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { SurfaceCard } from "@/ui/design-system";
import { SoftScrollAnchor, SoftScrollScope, SoftScrollView } from "@/ui/soft-scroll-layout";
import { BackFooterLayout } from "@/ui/back-footer-layout";
import { GlassActionButton } from "@/ui/glass-action-button";
import { GlassIconButton } from "@/ui/glass-icon-button";
import { GlassToolbarButton } from "@/ui/glass-toolbar";
import { selectionFeedback } from "@/ui/haptics";
import { useAnalysisView } from "./analysis-view-preferences";

const CARD_ICONS: Record<AnalysisCardId, ComponentProps<typeof Ionicons>["name"]> = {
  WORK: "time-outline",
  CHECK: "shield-checkmark-outline",
  PREMIUM: "time-outline",
  PAY: "wallet-outline",
  NET: "calculator-outline",
  SHIFTS: "calendar-outline",
};

export function AnalysisViewControls({ inToolbar = false }: { readonly inToolbar?: boolean }) {
  const p = usePalette();
  const state = useAnalysisView();
  const [open, setOpen] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [savingVisible, setSavingVisible] = useState(false);
  const reduced = useReducedMotion();
  const { fontScale } = useLunaWindowDimensions();
  const stacked = fontScale >= 1.3;
  const reorderScroll = useReorderScroll();
  useEffect(() => {
    if (!open || !state.saving) {
      setSavingVisible(false);
      return;
    }
    const timer = setTimeout(() => setSavingVisible(true), 600);
    return () => clearTimeout(timer);
  }, [open, state.saving]);
  const showSaving = open && state.saving && savingVisible;
  const error = state.error ? (
    <View accessibilityRole="alert" style={{ gap: SPACING.sm }}>
      <Text style={{ color: p.text, ...TYPOGRAPHY.body }}>{state.error}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={state.retry}
        style={{ minHeight: 44, justifyContent: "center" }}
      >
        <Text style={{ color: p.primary, ...TYPOGRAPHY.bodyStrong }}>Erneut versuchen</Text>
      </Pressable>
    </View>
  ) : null;
  const renderPreferenceRow = (id: AnalysisCardId) => {
    const visible = !state.preferences.hidden.includes(id);
    return (
      <View
        key={id}
        testID={`analysis-setting-${id}`}
        style={{
          minHeight: 72,
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.sm,
          gap: SPACING.md,
          flexDirection: stacked ? "column" : "row",
          alignItems: stacked ? "stretch" : "center",
        }}
      >
        <View
          style={{
            flex: stacked ? undefined : 1,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACING.md,
          }}
        >
          <Ionicons name={CARD_ICONS[id]} size={22} color={p.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: p.text, ...TYPOGRAPHY.body }}>{ANALYSIS_CARD_TITLES[id]}</Text>
          </View>
        </View>
        <View
          style={{
            minHeight: 44,
            justifyContent: "center",
            alignSelf: stacked ? "flex-end" : undefined,
          }}
        >
          {sorting ? (
            <View
              style={{
                minWidth: SHADCN_METRICS.switchWidth,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="reorder-three-outline" size={24} color={p.textMuted} />
            </View>
          ) : (
            <Switch
              accessibilityLabel={ANALYSIS_CARD_TITLES[id] + " anzeigen"}
              hitSlop={8}
              value={visible}
              trackColor={{ true: p.accent, false: p.surfaceMuted }}
              onValueChange={(enabled) => {
                selectionFeedback();
                state.update((current) => ({
                  ...current,
                  hidden: enabled
                    ? current.hidden.filter((key) => key !== id)
                    : [...current.hidden, id],
                }));
              }}
            />
          )}
        </View>
      </View>
    );
  };
  function openPreferences() {
    selectionFeedback();
    setSorting(false);
    setOpen(true);
  }

  return (
    <View style={{ gap: SPACING.sm }}>
      {inToolbar ? (
        <GlassToolbarButton
          label="Ansicht anpassen"
          name="options-outline"
          busy={!state.ready}
          onPress={openPreferences}
        />
      ) : (
        <>
          {error}
          <GlassActionButton
            label="Ansicht anpassen"
            busy={!state.ready}
            onPress={openPreferences}
            icon={
              <Ionicons
                accessibilityElementsHidden
                name="options-outline"
                color={p.text}
                size={ACTION_METRICS.iconSize}
              />
            }
          />
        </>
      )}
      <Modal
        visible={open}
        presentationStyle="fullScreen"
        animationType={reduced ? "none" : "slide"}
        onRequestClose={() => setOpen(false)}
      >
        <SafeAreaProvider>
          <BackFooterLayout
            onPress={() => setOpen(false)}
            style={{ backgroundColor: p.sheetBackground }}
          >
            {(bottomPadding) => (
              <SafeAreaView
                edges={["left", "right"]}
                testID="analysis-customization-safe-area"
                style={{ flex: 1, backgroundColor: p.sheetBackground }}
              >
                <SoftScrollScope>
                  <SoftScrollAnchor>
                    <SafeAreaView
                      edges={["top"]}
                      testID="analysis-customization-header"
                      style={{
                        paddingVertical: SPACING.lg,
                        paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACING.md,
                      }}
                    >
                      <GlassIconButton
                        label="Ansicht schließen"
                        iconName="close"
                        onPress={() => setOpen(false)}
                      />
                      <Text
                        accessibilityRole="header"
                        style={{ flex: 1, color: p.text, ...TYPOGRAPHY.screenTitle }}
                      >
                        Ansicht anpassen
                      </Text>
                      <GlassActionButton
                        iconOnly
                        label={sorting ? "Auswahl anzeigen" : "Reihenfolge ändern"}
                        selected={sorting}
                        onPress={() => {
                          selectionFeedback();
                          setSorting((value) => !value);
                        }}
                        testID="analysis-sort-button"
                        backgroundColor={sorting ? p.sortAction : undefined}
                        icon={
                          <Ionicons
                            accessibilityElementsHidden
                            name="swap-vertical"
                            size={ACTION_METRICS.iconSize}
                            color={sorting ? p.onSortAction : p.text}
                          />
                        }
                      />
                    </SafeAreaView>
                  </SoftScrollAnchor>
                  <SoftScrollView
                    testID="analysis-settings-scroll"
                    ref={reorderScroll.scrollRef}
                    {...reorderScroll.scrollProps}
                    contentContainerStyle={{
                      padding: SPACING.lg,
                      paddingBottom: bottomPadding,
                      gap: SPACING.md,
                    }}
                  >
                    {sorting ? (
                      <ReorderableList
                        testID="analysis-sort"
                        scroll={reorderScroll.controller}
                        disabled={state.saving}
                        saveFailed={state.error !== null}
                        items={state.preferences.order.map((id) => ({
                          id,
                          title: state.preferences.hidden.includes(id)
                            ? `${ANALYSIS_CARD_TITLES[id]}, ausgeblendet`
                            : ANALYSIS_CARD_TITLES[id],
                          content: renderPreferenceRow(id),
                        }))}
                        onMove={(id, to) =>
                          state.update((current) => ({
                            ...current,
                            order: moveListItem(
                              current.order,
                              current.order.indexOf(id as AnalysisCardId),
                              to,
                            ),
                          }))
                        }
                      />
                    ) : (
                      <SurfaceCard testID="analysis-settings-card">
                        {state.preferences.order.map(renderPreferenceRow)}
                      </SurfaceCard>
                    )}
                    {error}
                    <Text
                      accessibilityElementsHidden={!showSaving}
                      importantForAccessibility={showSaving ? "auto" : "no-hide-descendants"}
                      accessibilityLiveRegion="polite"
                      style={{
                        color: p.textMuted,
                        ...TYPOGRAPHY.caption,
                        opacity: showSaving ? 1 : 0,
                      }}
                    >
                      Wird gespeichert …
                    </Text>
                  </SoftScrollView>
                </SoftScrollScope>
              </SafeAreaView>
            )}
          </BackFooterLayout>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}
