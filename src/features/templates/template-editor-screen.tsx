import { SpecialDutyFields } from "@/features/day-editor/special-duty-fields";
import {
  EditorPreviewContext,
  useEditorRustPreview,
} from "@/features/day-editor/use-editor-rust-preview";
import { plannedSpecialDuty, type SpecialDuty } from "@/domain/special-duty";
import { SelectionChip } from "@/ui/selection-option";
import { Text, TextInput } from "@/ui/text";
import Ionicons from "@/ui/icon";
import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Keyboard, Platform, Pressable, View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";

import {
  usePflegeShiftEntries,
  usePflegeShiftProfile,
  usePflegeShiftStatus,
  usePflegeShiftTemplates,
} from "@/application/pflegeshift-provider";
import {
  SHIFT_TYPE_LABELS,
  type EntryLocation,
  type EntryNotification,
  type ShiftTemplate,
  type ShiftType,
} from "@/domain/types";
import { userFacingErrorMessage } from "@/domain/errors";
import { completeShiftSelectionNavigation } from "@/features/calendar/quick-entry-navigation";
import { CompactInputRow } from "@/features/templates/compact-input-row";
import {
  resolveEditorSession,
  resolveEditorTarget,
  useStableEditorSession,
} from "@/features/editor-session";
import {
  saveTemplateWithOptionalCalendarEntry,
  type TemplateEditorSaveProgress,
} from "@/features/templates/template-editor-save";
import {
  parseIdentifierRouteParam,
  parseLocalDateRouteParam,
  type RouteParam,
} from "@/navigation/route-params";
import { chipTextColor } from "@/theme/color-contrast";
import { MOTION } from "@/theme/motion";
import { DEFAULT_TEMPLATE_COLOR, SHIFT_TYPE_COLORS, usePalette } from "@/theme/palette";
import { DEFAULT_SHIFT_SYMBOLS } from "@/theme/shift-symbols";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { CONTROL_HEIGHT, RADII, SPACING } from "@/theme/tokens";
import { confirmDestructiveAction } from "@/ui/confirm-action";
import { CardSeparator, SectionHeader, SurfaceCard } from "@/ui/design-system";
import { ColorPicker, PrimaryButton, SecondaryButton, TimePickerField } from "@/ui/form-controls";
import { FormScreen, FormStatus, HeaderSaveAction } from "@/ui/form-layout";
import { BackFooterLayout } from "@/ui/back-footer-layout";
import { LoadFailureView, LoadingView } from "@/ui/loading-view";
import { deletionFeedback, successFeedback, warningFeedback } from "@/ui/haptics";
import { LabeledSwitch } from "@/ui/labeled-switch";
import { PausePicker } from "@/ui/pause-picker";
import { LunaChoiceMenu } from "@/ui/luna-choice-menu";
import { today } from "@/engine/calendar";
import { editorDutyTariff } from "@/features/day-editor/special-duty-editor-state";
import { ShiftSymbol } from "@/ui/shift-symbol";
import { ShiftSymbolPicker } from "@/ui/shift-symbol-picker";
import { NotificationSheet, notificationLabel } from "@/features/day-editor/entry-options";
import { ShiftNotificationOverlay } from "@/features/day-editor/shift-notification-overlay";
import { AlarmSheet } from "@/features/day-editor/alarm-sheet";
import { LocationPreview } from "@/features/location/location-preview";
import {
  consumeLocationSelection,
  prepareLocationPicker,
} from "@/features/location/location-selection";
import { locationPickerRoute } from "@/navigation/routes";
import { focusInvalidField, requiredFieldError } from "@/ui/form-validation";

const TEMPLATE_TYPES: readonly ShiftType[] = ["CUSTOM", "TRAINING", "VACATION", "SICK", "FREE"];

function isAbsenceType(type: ShiftType): boolean {
  return type === "VACATION" || type === "SICK" || type === "FREE";
}

function CompactActionRow({
  compact = false,
  disabled = false,
  expanded,
  icon,
  label,
  onPress,
  showArrow = true,
  testID,
  trailing,
  value,
}: {
  readonly compact?: boolean;
  readonly disabled?: boolean;
  readonly expanded?: boolean;
  readonly icon?: keyof typeof Ionicons.glyphMap;
  readonly label: string;
  readonly onPress: () => void;
  readonly showArrow?: boolean;
  readonly testID?: string;
  readonly trailing?: ReactNode;
  readonly value?: string;
}) {
  const palette = usePalette();
  const { fontScale } = useLunaWindowDimensions();
  const stacked = fontScale >= 1.6;

  return (
    <Pressable
      accessibilityHint="Öffnet die Auswahl"
      accessibilityLabel={value ? `${label}: ${value}` : label}
      accessibilityRole="button"
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: compact ? CONTROL_HEIGHT.compact : 56,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACING.md,
        backgroundColor: pressed ? palette.surfaceMuted : "transparent",
        opacity: disabled ? 0.42 : 1,
        paddingHorizontal: SPACING.lg,
        paddingVertical: compact ? SPACING.xs : SPACING.sm,
      })}
    >
      {icon ? (
        <Ionicons accessibilityElementsHidden color={palette.textMuted} name={icon} size={21} />
      ) : null}
      <View
        style={{
          minWidth: 0,
          flex: 1,
          flexDirection: stacked ? "column" : "row",
          alignItems: stacked ? "flex-start" : "center",
          justifyContent: "space-between",
          gap: stacked ? SPACING.xxs : SPACING.md,
        }}
      >
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{ color: palette.textMuted, ...TYPOGRAPHY.body }}
        >
          {label}
        </Text>
        {value ? (
          <Text
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{
              color: palette.text,
              textAlign: stacked ? "left" : "right",
              ...TYPOGRAPHY.body,
            }}
          >
            {value}
          </Text>
        ) : null}
      </View>
      {trailing}
      {showArrow ? (
        <Ionicons
          accessibilityElementsHidden
          color={palette.textMuted}
          name={expanded ? "chevron-up" : "chevron-forward"}
          size={17}
        />
      ) : null}
    </Pressable>
  );
}

function CompactSwitchRow({
  label,
  onValueChange,
  testID,
  value,
}: {
  readonly label: string;
  readonly onValueChange: (value: boolean) => void;
  readonly testID?: string;
  readonly value: boolean;
}) {
  const palette = usePalette();
  return (
    <View
      testID={testID}
      style={{
        minHeight: 56,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: SPACING.md,
        paddingHorizontal: SPACING.lg,
        paddingVertical: SPACING.xs,
      }}
    >
      <Text
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={{ flex: 1, color: palette.textMuted, ...TYPOGRAPHY.body }}
      >
        {label}
      </Text>
      <LabeledSwitch
        label={`Dienstvorlage ${label.toLocaleLowerCase("de-DE")}`}
        onValueChange={onValueChange}
        value={value}
      />
    </View>
  );
}

function CompactPausePicker({
  onChange,
  value,
}: {
  readonly onChange: (value: string) => void;
  readonly value: string;
}) {
  return <PausePicker onChange={onChange} value={value} testID="template-pause" />;
}

export function TemplateEditorScreen() {
  const params = useLocalSearchParams<{
    id?: RouteParam;
    quickEntryDate?: RouteParam;
  }>();
  const { error, ready, reload } = usePflegeShiftStatus();
  const { templates } = usePflegeShiftTemplates();
  const parsedId = parseIdentifierRouteParam(params.id);
  const parsedQuickEntryDate = parseLocalDateRouteParam(params.quickEntryDate);
  const id = parsedId.status === "valid" ? parsedId.value : undefined;
  const quickEntryDate =
    parsedQuickEntryDate.status === "valid" ? parsedQuickEntryDate.value : undefined;
  const existing = useMemo(() => templates.find((item) => item.id === id), [id, templates]);
  if (parsedId.status === "invalid" || parsedQuickEntryDate.status === "invalid") {
    return (
      <LoadFailureView
        actionLabel="Schließen"
        message="Der Link zur Dienstvorlage enthält ungültige Angaben."
        onRetry={() => router.back()}
        title="Vorlage kann nicht geöffnet werden"
      />
    );
  }
  if (ready && error) {
    return <LoadFailureView message={error} onRetry={() => void reload()} />;
  }
  const target = resolveEditorTarget(id, existing);
  if (ready && target.kind === "MISSING") {
    return (
      <LoadFailureView
        actionLabel="Schließen"
        message="Die angeforderte Dienstvorlage existiert nicht mehr."
        onRetry={() => router.back()}
        title="Vorlage nicht verfügbar"
      />
    );
  }
  const session = resolveEditorSession(ready, id ?? "new", () =>
    target.kind === "EDIT" ? target.value : null,
  );
  if (session === null) return <LoadingView />;
  return (
    <TemplateEditorForm
      key={session.key}
      existing={session.initialValue}
      quickEntryDate={quickEntryDate}
      sessionKey={session.key}
    />
  );
}

function TemplateEditorForm({
  existing: loadedExisting,
  quickEntryDate,
  sessionKey,
}: {
  readonly existing: ShiftTemplate | null;
  readonly quickEntryDate?: string;
  readonly sessionKey: string;
}) {
  const palette = usePalette();
  const { profile } = usePflegeShiftProfile();
  const tariffFamily = profile?.salaryBasisConflict
    ? null
    : editorDutyTariff(profile, quickEntryDate ?? today(profile?.timeZone ?? "Europe/Berlin"));
  const { templates, upsertTemplate, removeTemplate } = usePflegeShiftTemplates();
  const { entries, upsertShift } = usePflegeShiftEntries();
  const { initialValue: existing } = useStableEditorSession(sessionKey, () => loadedExisting);
  const [name, setName] = useState(existing?.name ?? "Neuer Dienst");
  const [type, setType] = useState<ShiftType>(existing?.type ?? "CUSTOM");
  const [allDay, setAllDay] = useState(existing?.allDay ?? false);
  const [specialDuty, setSpecialDuty] = useState<SpecialDuty | null>(existing?.specialDuty ?? null);
  const [startTime, setStartTime] = useState(existing?.startTime ?? "08:00");
  const [endTime, setEndTime] = useState(existing?.endTime ?? "16:00");
  const [breakMinutes, setBreakMinutes] = useState(String(existing?.breakMinutes ?? 30));
  const [color, setColor] = useState(existing?.color ?? DEFAULT_TEMPLATE_COLOR);
  const [symbol, setSymbol] = useState(existing?.symbol ?? DEFAULT_SHIFT_SYMBOLS.CUSTOM);
  const [notification, setNotification] = useState<EntryNotification | null>(
    existing?.notification ?? null,
  );
  const [location, setLocation] = useState<EntryLocation | null>(existing?.location ?? null);
  const [appearanceExpanded, setAppearanceExpanded] = useState(false);
  const [typePickerExpanded, setTypePickerExpanded] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [alarm, setAlarm] = useState(existing?.alarm ?? null);
  const [alarmOpen, setAlarmOpen] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [symbolError, setSymbolError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const saveState = useRef<"IDLE" | "SAVING" | "DONE">("IDLE");
  const saveProgress = useRef<TemplateEditorSaveProgress | null>(null);
  const nameRef = useRef<TextInput>(null);
  const symbolRef = useRef<TextInput>(null);
  const absence = isAbsenceType(type);
  const templateDraft = useMemo(
    () =>
      specialDuty && !absence && !allDay && type !== "TRAINING"
        ? { mode: "TEMPLATE" as const, startTime, endTime, breakMinutes, specialDuty }
        : null,
    [specialDuty, absence, allDay, type, startTime, endTime, breakMinutes],
  );
  const preview = useEditorRustPreview(templateDraft);
  const showStandardTimes = !absence && !allDay && (!specialDuty || type === "TRAINING");
  const entryType = TEMPLATE_TYPES.includes(type) ? type : "CUSTOM";
  const typeLocked = existing !== null && isAbsenceType(existing.type);
  const createsCalendarEntry = existing === null && quickEntryDate !== undefined;

  function changeType(candidate: ShiftType) {
    if (candidate === entryType) {
      setTypePickerExpanded(false);
      return;
    }
    const useCandidateColor =
      existing === null && (color === SHIFT_TYPE_COLORS[type] || color === DEFAULT_TEMPLATE_COLOR);
    const useCandidateSymbol = existing === null && symbol === DEFAULT_SHIFT_SYMBOLS[type];
    setType(candidate);
    setTypePickerExpanded(false);
    if (useCandidateColor) setColor(SHIFT_TYPE_COLORS[candidate]);
    if (useCandidateSymbol) setSymbol(DEFAULT_SHIFT_SYMBOLS[candidate]);
  }

  useFocusEffect(
    useCallback(() => {
      const selected = consumeLocationSelection();
      if (selected !== undefined) setLocation(selected);
    }, []),
  );

  function openLocationPicker() {
    prepareLocationPicker(location);
    router.push(locationPickerRoute() as never);
  }

  async function submit() {
    if (saveState.current !== "IDLE") return;
    const nextNameError = requiredFieldError(name, "Titel");
    const nextSymbolError = requiredFieldError(symbol, "Symbol");
    setNameError(nextNameError);
    setSymbolError(nextSymbolError);
    if (nextSymbolError) setAppearanceExpanded(true);
    const firstError = nextNameError ?? nextSymbolError;
    if (firstError) {
      setError(firstError);
      focusInvalidField(nextNameError ? nameRef : symbolRef, firstError);
      return;
    }
    let templateSaved = false;
    try {
      saveState.current = "SAVING";
      setSaving(true);
      setError(null);
      await saveTemplateWithOptionalCalendarEntry({
        entries,
        quickEntryDate,
        upsertShift,
        upsertTemplate,
        previousSave: saveProgress.current,
        onTemplateSaved: (progress) => {
          saveProgress.current = progress;
          templateSaved = true;
        },
        input: {
          ...(existing ? { id: existing.id, expectedRevision: existing.revision } : {}),
          name,
          type,
          allDay: absence || allDay,
          specialDuty:
            absence || allDay || type === "TRAINING" ? null : plannedSpecialDuty(specialDuty),
          startTime: absence ? null : startTime,
          endTime: absence ? null : endTime,
          breakMinutes: absence ? 0 : Number(breakMinutes),
          color,
          symbol,
          notification,
          alarm: absence || allDay ? null : alarm,
          location,
          sortOrder:
            existing?.sortOrder ??
            Math.max(0, ...templates.map((template) => template.sortOrder)) + 10,
        },
      });
      if (quickEntryDate) {
        completeShiftSelectionNavigation();
      }
      successFeedback();
      saveState.current = "DONE";
      // The calendar picker is replaced by this editor, not left underneath it.
      router.back();
    } catch (submitError) {
      warningFeedback();
      setError(
        createsCalendarEntry && templateSaved
          ? "Vorlage gespeichert, Dienst nicht eingetragen. Versuche es erneut."
          : userFacingErrorMessage(submitError, "Vorlage konnte nicht gespeichert werden."),
      );
    } finally {
      if (saveState.current !== "DONE") saveState.current = "IDLE";
      setSaving(false);
    }
  }

  function confirmArchive() {
    if (!existing) return;
    confirmDestructiveAction({
      title: "Vorlage löschen?",
      message: `„${existing.name}“ wird aus der Schnellauswahl entfernt. Eingetragene Dienste bleiben bestehen.`,
      onConfirm: () =>
        void removeTemplate(existing)
          .then(() => {
            deletionFeedback();
            router.back();
          })
          .catch((reason: unknown) =>
            setError(userFacingErrorMessage(reason, "Löschen fehlgeschlagen.")),
          ),
    });
  }

  const form = (
    <>
      <Stack.Screen
        options={{
          title: existing ? "Dienstvorlage" : "Neue Dienstvorlage",
        }}
      />
      {!createsCalendarEntry ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.View hidesSharedBackground>
            <HeaderSaveAction
              busy={saving}
              compact={!existing}
              label="Speichern"
              onPress={() => void submit()}
            />
          </Stack.Toolbar.View>
        </Stack.Toolbar>
      ) : null}

      <SurfaceCard>
        <CompactInputRow
          error={nameError}
          inputRef={nameRef}
          label="Titel"
          maxLength={40}
          onChangeText={(value) => {
            setName(value);
            if (nameError) setNameError(null);
          }}
          testID="template-title-row"
          value={name}
        />
        <CardSeparator />
        {appearanceExpanded ? (
          <Animated.View
            entering={FadeInDown.duration(MOTION.duration.fast).reduceMotion(MOTION.reduceMotion)}
            exiting={FadeOut.duration(MOTION.duration.instant).reduceMotion(MOTION.reduceMotion)}
            style={{ gap: SPACING.md, padding: SPACING.lg }}
            testID="template-appearance-options"
          >
            <ShiftSymbolPicker
              color={color}
              error={symbolError}
              inputRef={symbolRef}
              onChange={(value) => {
                setSymbol(value);
                if (symbolError) setSymbolError(null);
              }}
              onHeaderPress={() => setAppearanceExpanded(false)}
              value={symbol}
            />
            <ColorPicker onChange={setColor} symbol={symbol} value={color} />
          </Animated.View>
        ) : (
          <CompactActionRow
            compact
            expanded={false}
            label="Symbol und Farbe"
            onPress={() => setAppearanceExpanded(true)}
            testID="template-appearance-toggle"
            trailing={
              <View
                testID="template-symbol-preview"
                style={{
                  width: 26,
                  height: 26,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: RADII.pill,
                  backgroundColor: color,
                }}
              >
                <ShiftSymbol color={chipTextColor} size={16} value={symbol} />
              </View>
            }
          />
        )}
      </SurfaceCard>

      <View style={{ gap: SPACING.sm }}>
        <SectionHeader title="Standardwerte" />
        <SurfaceCard testID="template-defaults-card">
          {Platform.OS === "ios" ? (
            <LunaChoiceMenu
              disabled={typeLocked || saving}
              label="Eintragsart"
              layout="row"
              onChange={changeType}
              options={TEMPLATE_TYPES.map((value) => ({ value, label: SHIFT_TYPE_LABELS[value] }))}
              testPrefix="template-type"
              value={entryType}
            />
          ) : (
            <CompactActionRow
              disabled={typeLocked}
              expanded={typePickerExpanded}
              label="Eintragsart"
              onPress={() => setTypePickerExpanded((current) => !current)}
              testID="template-type-row"
              value={SHIFT_TYPE_LABELS[entryType]}
            />
          )}
          {typePickerExpanded ? (
            <>
              <CardSeparator />
              <Animated.View
                entering={FadeInDown.duration(MOTION.duration.fast).reduceMotion(
                  MOTION.reduceMotion,
                )}
                exiting={FadeOut.duration(MOTION.duration.instant).reduceMotion(
                  MOTION.reduceMotion,
                )}
                style={{ gap: SPACING.md, padding: SPACING.lg }}
              >
                <View
                  accessibilityLabel="Eintragsart auswählen"
                  accessibilityRole="radiogroup"
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm }}
                >
                  {TEMPLATE_TYPES.map((candidate) => {
                    const selected = candidate === entryType;
                    return (
                      <SelectionChip
                        key={candidate}
                        label={SHIFT_TYPE_LABELS[candidate]}
                        selected={selected}
                        onPress={() => changeType(candidate)}
                      />
                    );
                  })}
                </View>
                <SecondaryButton onPress={() => setTypePickerExpanded(false)}>
                  Fertig
                </SecondaryButton>
              </Animated.View>
            </>
          ) : null}
          <CardSeparator />
          {absence ? (
            <View
              style={{
                minHeight: 56,
                justifyContent: "center",
                paddingHorizontal: SPACING.lg,
                paddingVertical: SPACING.sm,
              }}
            >
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={{ color: palette.textSecondary, ...TYPOGRAPHY.body }}
              >
                {type === "FREE"
                  ? "Frei wird mit 0 Stunden geführt."
                  : "Die Abwesenheit ergänzt Arbeitszeit bis zum Tages-Soll."}
              </Text>
            </View>
          ) : (
            <CompactSwitchRow
              label="Ganztägig"
              onValueChange={setAllDay}
              testID="template-all-day-row"
              value={allDay}
            />
          )}
          {showStandardTimes ? (
            <>
              <CardSeparator />
              <View testID="template-start-row" style={{ paddingHorizontal: SPACING.lg }}>
                <TimePickerField label="Start" onChange={setStartTime} value={startTime} />
              </View>
              <CardSeparator />
              <View testID="template-end-row" style={{ paddingHorizontal: SPACING.lg }}>
                <TimePickerField label="Ende" onChange={setEndTime} value={endTime} />
              </View>
            </>
          ) : null}
        </SurfaceCard>
      </View>

      <View style={{ gap: SPACING.md }}>
        {!absence && !allDay && type !== "TRAINING" ? (
          <EditorPreviewContext.Provider value={preview ? preview.value : undefined}>
            <SpecialDutyFields
              tariffFamily={tariffFamily}
              template
              value={specialDuty}
              startTime={startTime}
              endTime={endTime}
              breakMinutes={breakMinutes}
              onStartChange={setStartTime}
              onEndChange={setEndTime}
              onBreakMinutesChange={setBreakMinutes}
              timeZone="Europe/Berlin"
              onChange={(next) => {
                setSpecialDuty(next);
                if (next?.kind === "ON_CALL") setBreakMinutes("0");
              }}
            />
          </EditorPreviewContext.Provider>
        ) : null}
        {showStandardTimes ? (
          <CompactPausePicker onChange={setBreakMinutes} value={breakMinutes} />
        ) : null}
        <SurfaceCard>
          <CompactActionRow
            icon={notification ? "notifications-outline" : "add"}
            label="Erinnerung"
            onPress={() => setNotificationOpen(true)}
            testID="template-notification-row"
            value={notificationLabel(notification)}
          />
          {!absence && !allDay ? (
            <>
              <CardSeparator />
              <CompactActionRow
                icon="time-outline"
                label="Wecker"
                onPress={() => setAlarmOpen(true)}
                testID="template-alarm-row"
                value={alarm?.time ?? "Aus"}
              />
            </>
          ) : null}
        </SurfaceCard>
        <SurfaceCard>
          <CompactActionRow
            icon="location-outline"
            label="Ort"
            onPress={openLocationPicker}
            showArrow={false}
            testID="template-location-row"
            value={location?.name ?? "Kein Ort"}
          />
          {location ? (
            <>
              <CardSeparator />
              <View style={{ padding: SPACING.lg }}>
                <LocationPreview location={location} />
              </View>
            </>
          ) : null}
        </SurfaceCard>
      </View>

      <FormStatus
        error={
          error ??
          (preview?.failed ? "Die geplante Arbeitszeit konnte nicht geprüft werden." : null)
        }
      />
      {createsCalendarEntry ? (
        <PrimaryButton disabled={saving} onPress={() => void submit()}>
          {saving ? "Wird gespeichert …" : "Vorlage erstellen und eintragen"}
        </PrimaryButton>
      ) : null}
      {existing && !keyboardVisible ? (
        <PrimaryButton danger shape="pill" disabled={saving} onPress={confirmArchive}>
          Vorlage löschen
        </PrimaryButton>
      ) : null}
      {alarmOpen ? (
        <AlarmSheet
          onChange={(value) => setAlarm(value === "START" ? null : value)}
          onClose={() => setAlarmOpen(false)}
          startTime={startTime}
          value={alarm}
        />
      ) : null}
      {notificationOpen ? (
        Platform.OS === "ios" ? (
          <ShiftNotificationOverlay
            luna
            onChange={setNotification}
            onClose={() => setNotificationOpen(false)}
            value={notification}
          />
        ) : (
          <NotificationSheet
            onChange={setNotification}
            onClose={() => setNotificationOpen(false)}
            value={notification}
          />
        )
      ) : null}
    </>
  );

  return (
    <BackFooterLayout
      disabled={saving}
      footerTestID="template-editor-back-footer"
      onPress={() => {
        Keyboard.dismiss();
        router.back();
      }}
    >
      {(bottomPadding) => (
        <FormScreen bottomPadding={bottomPadding} testID="template-editor-form">
          {form}
        </FormScreen>
      )}
    </BackFooterLayout>
  );
}
