import Ionicons from "@/ui/icon";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { GlassActionButton } from "@/ui/glass-action-button";

import { usePflegeShiftStatus, usePflegeShiftTemplates } from "@/application/pflegeshift-provider";
import { userFacingErrorMessage } from "@/domain/errors";
import {
  ShiftTemplateAddRow,
  ShiftTemplateListCard,
  ShiftTemplateListRow,
  ShiftTemplateListSeparator,
  shiftTemplateSubtitle,
} from "@/features/templates/shift-template-list";
import { usePalette } from "@/theme/palette";
import { templateEditorRoute } from "@/navigation/routes";
import { ACTION_METRICS, SCREEN_LAYOUT, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { ReorderableList } from "@/ui/reorderable-list";
import { useReorderScroll } from "@/ui/use-reorder-scroll";
import { EmptyState } from "@/ui/design-system";
import { FormStatus } from "@/ui/form-layout";
import { selectionFeedback } from "@/ui/haptics";
import { LoadFailureView, LoadingView } from "@/ui/loading-view";
import { ScreenScrollView } from "@/ui/screen-layout";
import { SoftScrollScope } from "@/ui/soft-scroll-layout";
import { TabRootHeader } from "@/ui/tab-root-header";
import { useThemeStatusBar } from "@/ui/use-theme-status-bar";

export function TemplatesManagerScreen() {
  const palette = usePalette();
  const { fontScale } = useLunaWindowDimensions();
  const estimatedTemplateRowHeight =
    fontScale >= SCREEN_LAYOUT.headerAccessoryStackFontScale
      ? Math.ceil(
          (TYPOGRAPHY.body.lineHeight + 2 * TYPOGRAPHY.caption.lineHeight + SPACING.xxs) *
            fontScale +
            SPACING.md,
        )
      : 68;
  useThemeStatusBar();
  const reorderScroll = useReorderScroll();
  const { error: loadError, ready, reload } = usePflegeShiftStatus();
  const { templates, moveTemplateToIndex } = usePflegeShiftTemplates();
  const [sorting, setSorting] = useState(false);
  const [busyTemplateId, setBusyTemplateId] = useState<string | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);

  if (ready && loadError) {
    return <LoadFailureView message={loadError} onRetry={() => void reload()} />;
  }
  if (!ready) return <LoadingView />;

  return (
    <View style={{ flex: 1, backgroundColor: palette.groupedBackground }}>
      <SoftScrollScope enabled={fontScale < SCREEN_LAYOUT.headerAccessoryStackFontScale}>
        <TabRootHeader
          accessory={
            <GlassActionButton
              iconOnly
              label={sorting ? "Sortieren beenden" : "Vorlagen sortieren"}
              selected={sorting}
              onPress={() => {
                selectionFeedback();
                setSorting((current) => !current);
              }}
              testID="template-manager-sort-button"
              backgroundColor={sorting ? palette.sortAction : undefined}
              icon={
                <Ionicons
                  accessibilityElementsHidden
                  name="swap-vertical"
                  size={ACTION_METRICS.iconSize}
                  color={sorting ? palette.onSortAction : palette.text}
                />
              }
            />
          }
          surface="groupedBackground"
          title={"Dienst\u00advorlagen"}
        />
        <ScreenScrollView
          scrollRef={reorderScroll.scrollRef}
          {...reorderScroll.scrollProps}
          contentContainerStyle={{ width: "100%", maxWidth: 560, alignSelf: "center" }}
          surface="groupedBackground"
          testID="templates-manager-scroll"
        >
          <FormStatus error={operationError} />
          <View style={{ gap: SPACING.md }}>
            {sorting ? (
              <ReorderableList
                testID="template-manager-sort"
                scroll={reorderScroll.controller}
                disabled={busyTemplateId !== null}
                items={templates.map((template) => ({
                  id: template.id,
                  title: template.name,
                  subtitle: shiftTemplateSubtitle(template),
                  // Large iOS text wraps the subtitle over additional lines. Seed
                  // absolute drag positions with room for those lines until the
                  // native row measurement replaces this estimate.
                  estimatedHeight: estimatedTemplateRowHeight,
                  content: (
                    <ShiftTemplateListRow
                      compact
                      showChevron
                      sorting
                      accessibilityLabel={`${template.name}, ${shiftTemplateSubtitle(template)}, Vorlage bearbeiten`}
                      color={template.color}
                      onPress={() => router.push(templateEditorRoute(template.id))}
                      subtitle={shiftTemplateSubtitle(template)}
                      symbol={template.symbol}
                      testID={`template-manager-row-${template.id}`}
                      title={template.name}
                    />
                  ),
                }))}
                onMove={async (id, index) => {
                  const template = templates.find((item) => item.id === id);
                  if (!template) return;
                  setBusyTemplateId(id);
                  setOperationError(null);
                  try {
                    await moveTemplateToIndex(template, index);
                  } catch (error) {
                    setOperationError(
                      userFacingErrorMessage(error, "Vorlage konnte nicht verschoben werden."),
                    );
                    throw error;
                  } finally {
                    setBusyTemplateId(null);
                  }
                }}
              />
            ) : (
              <ShiftTemplateListCard testID="template-manager-list">
                {templates.length === 0 ? (
                  <EmptyState
                    title="Noch keine Dienstvorlagen"
                    message="Speichere häufige Dienste als Vorlage."
                  />
                ) : (
                  templates.map((template, index) => {
                    const subtitle = shiftTemplateSubtitle(template);
                    return (
                      <View key={template.id}>
                        {index > 0 ? <ShiftTemplateListSeparator /> : null}
                        <ShiftTemplateListRow
                          compact
                          showChevron
                          accessibilityLabel={`${template.name}, ${subtitle}, Vorlage bearbeiten`}
                          color={template.color}
                          disabled={busyTemplateId !== null}
                          onPress={() => router.push(templateEditorRoute(template.id))}
                          sorting={sorting}
                          subtitle={subtitle}
                          symbol={template.symbol}
                          testID={`template-manager-row-${template.id}`}
                          title={template.name}
                        />
                      </View>
                    );
                  })
                )}
                {!sorting ? (
                  <>
                    {templates.length > 0 ? <ShiftTemplateListSeparator /> : null}
                    <ShiftTemplateAddRow
                      accessibilityLabel="Neue Dienstvorlage erstellen"
                      onPress={() => router.push("/template-editor")}
                      testID="template-manager-add-row"
                    />
                  </>
                ) : null}
              </ShiftTemplateListCard>
            )}
          </View>
        </ScreenScrollView>
      </SoftScrollScope>
    </View>
  );
}
