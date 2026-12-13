import { removeOrRestore, confirmEntryRemoval } from "./entry-removal";
import { resolveSickAssignment } from "@/features/calendar/sick-assignment";
import { standaloneSickMinutes } from "@/engine/daily-summary";
import { StandaloneSickFields } from "./standalone-sick-fields";
import { supportsRosteredOvertime } from "@/domain/absence-pay";
import { absencePayEditor } from "./absence-pay-fields";
import { editorDutyDuration } from "./special-duty-editor-state";
import { useStandbyBillingReview } from "./use-standby-billing-review";
import { calculateTimedShiftMinutes } from "@/engine/working-time";
import { TextInput } from "@/ui/text";
import { router, Stack, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePreventRemove, type NavigationAction } from "expo-router/react-navigation";
import { Alert, Keyboard } from "react-native";
import {
  usePflegeShiftEntries,
  usePflegeShiftProfile,
  usePflegeShiftTemplates,
} from "@/application/pflegeshift-provider";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { type CalendarEntry, type EntryLocation } from "@/domain/types";
import { useShiftSaveDraft } from "./use-shift-save-draft";
import { isSickOutage, restoreSickOutage, SickConflictError } from "@/domain/sick-outage";
import { userFacingErrorMessage } from "@/domain/errors";
import { AppointmentEditOverlay } from "@/features/day-editor/appointment-edit-overlay";
import { ShiftEditOverlay, shiftOverviewEntry } from "./shift-edit-overlay";
import { useEntryEditorDraft } from "@/features/day-editor/use-entry-editor-draft";
import { criticalIssueForSavedShift } from "@/features/day-editor/saved-shift-compliance";
import { NotificationSheet, PauseSheet } from "@/features/day-editor/entry-options";
import { AlarmSheet } from "./alarm-sheet";
import {
  consumeLocationSelection,
  prepareLocationPicker,
} from "@/features/location/location-selection";
import { useStableEditorSession } from "@/features/editor-session";
import { APPOINTMENT_COLOR } from "@/theme/palette";
import { deletionFeedback, warningFeedback } from "@/ui/haptics";
import {
  focusInvalidField,
  integerRangeFieldError,
  requiredFieldError,
} from "@/ui/form-validation";
import { locationPickerRoute } from "@/navigation/routes";

type EditorMode = "SHIFT" | "APPOINTMENT";
export function DayEditorForm({
  date,
  billingFocus = false,
  existing: loadedExisting,
  onDeletionChange,
  requestedMode,
  sessionKey,
}: {
  readonly date: string;
  readonly billingFocus?: boolean;
  readonly existing: CalendarEntry | null;
  readonly onDeletionChange: (entry: CalendarEntry | null) => void;
  readonly requestedMode: EditorMode;
  readonly sessionKey: string;
}) {
  const navigation = useNavigation();
  const { profile, calculationProfile } = usePflegeShiftProfile();
  const { templates } = usePflegeShiftTemplates();
  const { entries, removeEntry, upsertShift, upsertShifts, upsertAppointment } =
    usePflegeShiftEntries();
  const { resolver: ruleResolver } = useRuleCatalogRuntime();
  const { initialValue: existing } = useStableEditorSession(sessionKey, () => loadedExisting);
  const mode: EditorMode = existing?.kind ?? requestedMode;
  const savedShift = existing?.kind === "SHIFT" ? existing : null;
  const initialShift = useMemo(() => savedShift && restoreSickOutage(savedShift), [savedShift]);
  const initialAppointment = existing?.kind === "APPOINTMENT" ? existing : null;
  const draftState = useEntryEditorDraft(initialShift, initialAppointment, mode);
  const [absencePay] = draftState.absencePay;
  const [specialDuty] = draftState.specialDuty;
  const [openedBilling, setOpenedBilling] = useState(false);
  const billingReview = useStandbyBillingReview({
    original: initialShift,
    draft: draftState,
    date,
    save: { upsertShift, upsertShifts },
    entries,
    profile: calculationProfile ?? profile,
    resolver: ruleResolver,
    focused: billingFocus || openedBilling,
  });
  const [shiftType] = draftState.shiftType;
  const [shiftTitle] = draftState.shiftTitle;
  const [startTime, setStartTime] = draftState.startTime;
  const [endTime, setEndTime] = draftState.endTime;
  const [breakMinutes, setBreakMinutes] = draftState.breakMinutes;
  const [shiftColor] = draftState.shiftColor;
  const [shiftSymbol] = draftState.shiftSymbol;
  const [shiftNote, setShiftNote] = draftState.shiftNote;
  const [shiftNotification, setShiftNotification] = draftState.shiftNotification;
  const [alarm, setAlarm] = draftState.alarm;
  const [shiftLocation, setShiftLocation] = draftState.shiftLocation;
  const [overtimeMinutes, setOvertimeMinutes] = draftState.overtimeMinutes;
  const [tariffOvertimeConfirmed, setTariffOvertimeConfirmed] = draftState.tariffOvertimeConfirmed;
  const [appointmentTitle, setAppointmentTitle] = draftState.appointmentTitle;
  const [allDay, setAllDay] = draftState.allDay;
  const [appointmentStart, setAppointmentStart] = draftState.appointmentStart;
  const [appointmentEnd, setAppointmentEnd] = draftState.appointmentEnd;
  const appointmentColor = initialAppointment?.color ?? APPOINTMENT_COLOR;
  const [appointmentNote, setAppointmentNote] = draftState.appointmentNote;
  const [appointmentRecurrence, setAppointmentRecurrence] = draftState.appointmentRecurrence;
  const [appointmentNotification, setAppointmentNotification] = draftState.appointmentNotification;
  const [appointmentLocation, setAppointmentLocation] = draftState.appointmentLocation;
  const [optionSheet, setOptionSheet] = useState<
    "ALARM" | "PAUSE" | "RECURRENCE" | "NOTIFICATION" | null
  >(null);
  const [breakError, setBreakError] = useState<string | null>(null);
  const [appointmentTitleError, setAppointmentTitleError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const shiftDraft = useShiftSaveDraft(savedShift, draftState, date, setError);
  const { hasChanges, shiftIsTimed, shiftIsAbsence, outagePay } = shiftDraft;
  const shiftTitleRef = useRef<TextInput>(null);
  const breakRef = useRef<TextInput>(null);
  const overtimeRef = useRef<TextInput>(null);
  const appointmentTitleRef = useRef<TextInput>(null);
  const savingRef = useRef(false);
  const [exit, setExit] = useState<{ action?: NavigationAction } | null>(null);
  const exitHandled = useRef(false);
  useFocusEffect(
    useCallback(() => {
      const selected = consumeLocationSelection();
      if (selected === undefined) return;
      if (mode === "SHIFT") setShiftLocation(selected);
      else setAppointmentLocation(selected);
    }, [mode, setAppointmentLocation, setShiftLocation]),
  );
  function openLocationPicker(current: EntryLocation | null) {
    prepareLocationPicker(current);
    router.push(locationPickerRoute() as never);
  }
  async function save(closeAfterSave = true): Promise<boolean> {
    if (savingRef.current) return false;
    if (!hasChanges) {
      if (closeAfterSave) setExit({});
      return true;
    }
    const nextShiftTitleError =
      mode === "SHIFT" ? requiredFieldError(shiftTitle, "Bezeichnung") : null;
    const nextBreakError =
      mode === "SHIFT" && shiftIsTimed
        ? integerRangeFieldError(breakMinutes, "Pause", 0, 1_440)
        : null;
    let nextOvertimeError =
      mode === "SHIFT" && shiftIsTimed
        ? integerRangeFieldError(overtimeMinutes, "Überstunden", 0, 1_440)
        : null;
    const nextAppointmentTitleError =
      mode === "APPOINTMENT" ? requiredFieldError(appointmentTitle, "Titel") : null;
    if (
      nextOvertimeError === null &&
      mode === "SHIFT" &&
      shiftIsTimed &&
      profile &&
      nextBreakError === null
    ) {
      const netMinutes = calculateTimedShiftMinutes(
        { date, startTime, endTime, breakMinutes: Number(breakMinutes) },
        profile.timeZone,
      );
      if (Number(overtimeMinutes) > netMinutes) {
        nextOvertimeError = "Überstunden dürfen die Nettoarbeitszeit nicht überschreiten.";
      }
    }
    setBreakError(nextBreakError);
    setAppointmentTitleError(nextAppointmentTitleError);
    const firstError =
      nextShiftTitleError ?? nextBreakError ?? nextOvertimeError ?? nextAppointmentTitleError;
    if (firstError) {
      setError(firstError);
      focusInvalidField(
        nextShiftTitleError
          ? shiftTitleRef
          : nextBreakError
            ? breakRef
            : nextOvertimeError
              ? overtimeRef
              : appointmentTitleRef,
        firstError,
      );
      return false;
    }
    try {
      savingRef.current = true;
      setSaving(true);
      setError(null);
      if (mode === "SHIFT") {
        const draft = shiftDraft.read();
        const input = savedShift ? draft : await resolveSickAssignment(draft, entries);
        if (!input) throw new SickConflictError("Die Zuordnung wurde abgebrochen.");
        const saved = await billingReview.saveShift(input);
        if (profile && shiftIsTimed && !outagePay && input.type !== "SICK") {
          const critical = criticalIssueForSavedShift(saved, entries, profile, ruleResolver);
          if (critical) Alert.alert("ArbZG-Hinweis", critical.title);
        }
      } else {
        await upsertAppointment({
          ...(initialAppointment
            ? { id: initialAppointment.id, expectedRevision: initialAppointment.revision }
            : {}),
          date: initialAppointment?.date ?? date,
          title: appointmentTitle,
          allDay,
          startTime: allDay ? null : appointmentStart,
          endTime: allDay ? null : appointmentEnd,
          color: appointmentColor,
          note: appointmentNote,
          recurrence: appointmentRecurrence,
          notification: appointmentNotification,
          alarmEnabled: !allDay && alarm !== null,
          alarm: !allDay && alarm !== "START" ? alarm : null,
          location: appointmentLocation,
        });
      }
      if (closeAfterSave) {
        setExit({});
      }
      return true;
    } catch (saveError) {
      warningFeedback();
      setError(userFacingErrorMessage(saveError, "Eintrag konnte nicht gespeichert werden."));
      if (saveError instanceof SickConflictError) {
        // Closing this sheet normally saves the draft, which would retry the same conflict.
        Alert.alert("Dienst nicht gespeichert", saveError.message, [
          { text: "Weiter bearbeiten", style: "cancel" },
          { text: "Änderungen verwerfen", style: "destructive", onPress: () => setExit({}) },
        ]);
      }
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function deleteEntry() {
    if (!existing || savingRef.current) return;
    try {
      savingRef.current = true;
      setSaving(true);
      setError(null);
      if (!isSickOutage(existing)) onDeletionChange(existing);
      await removeOrRestore(removeEntry, upsertShift)(existing);
      deletionFeedback();
      setExit({});
    } catch (deleteError) {
      onDeletionChange(null);
      warningFeedback();
      setError(userFacingErrorMessage(deleteError, "Eintrag konnte nicht gelöscht werden."));
      savingRef.current = false;
      setSaving(false);
    }
  }

  // Let iOS track the finger freely when an existing entry has no edits.
  // Unsaved drafts and in-flight operations still require validation and persistence.
  usePreventRemove(exit === null && (hasChanges || saving), ({ data }) => {
    if (savingRef.current) return;
    Keyboard.dismiss();
    void save(false).then((saved) => {
      if (saved) setExit({ action: data.action });
    });
  });
  useEffect(() => {
    if (!exit || exitHandled.current) return;
    exitHandled.current = true;
    if (exit.action) navigation.dispatch(exit.action);
    else router.back();
  }, [exit, navigation]);
  const reminderSheet =
    optionSheet === "ALARM" ? (
      <AlarmSheet
        startTime={mode === "APPOINTMENT" ? appointmentStart : startTime}
        onChange={setAlarm}
        onClose={() => setOptionSheet(null)}
        value={alarm}
      />
    ) : optionSheet === "NOTIFICATION" ? (
      <NotificationSheet
        deferredSelection={mode === "SHIFT"}
        onChange={mode === "SHIFT" ? setShiftNotification : setAppointmentNotification}
        onClose={() => setOptionSheet(null)}
        value={mode === "SHIFT" ? shiftNotification : appointmentNotification}
      />
    ) : null;
  if (mode === "SHIFT") {
    const effectiveProfile = calculationProfile ?? profile;
    const shiftDate = initialShift?.date ?? date;
    const standalone = shiftType === "SICK" && !absencePay?.plannedShift;
    const durationMinutes =
      (standalone || outagePay?.sickRestore?.allDayPlan) && effectiveProfile
        ? standaloneSickMinutes(
            shiftDate,
            effectiveProfile,
            ruleResolver,
            outagePay?.day ?? absencePay?.day ?? "AUTO",
          )
        : editorDutyDuration(
            shiftIsTimed,
            {
              date: initialShift?.date ?? date,
              startTime,
              endTime,
              breakMinutes: Number(breakMinutes) || 0,
              allDay: false,
              specialDuty,
            },
            profile?.timeZone ?? "Europe/Berlin",
          );
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <ShiftEditOverlay
          overview={shiftOverviewEntry(initialShift, billingFocus)}
          onOpenBilling={() => setOpenedBilling(true)}
          specialDuty={specialDuty}
          specialDutyKind={specialDuty?.kind}
          substitutionBonus={shiftIsAbsence ? undefined : draftState.substitutionBonus}
          sickOutage={shiftDraft.sickOutage}
          specialDutyFields={
            outagePay ? (
              absencePayEditor(
                calculationProfile ?? profile,
                initialShift?.date ?? date,
                "SICK",
                outagePay,
                savedShift,
              )
            ) : shiftIsTimed && shiftType !== "TRAINING" ? (
              billingReview.fields
            ) : (
              <>
                {standalone && (
                  <StandaloneSickFields
                    busy={saving}
                    minutes={durationMinutes}
                    value={absencePay}
                    onChange={draftState.absencePay[1]}
                  />
                )}
                {absencePayEditor(effectiveProfile, shiftDate, shiftType, absencePay, initialShift)}
              </>
            )
          }
          {...draftState.alarmProps}
          breakMinutes={breakMinutes}
          busy={saving}
          date={initialShift?.date ?? date}
          durationMinutes={durationMinutes}
          endTime={endTime}
          error={error}
          location={shiftLocation}
          note={shiftNote}
          notification={shiftNotification}
          onAlarmPress={() => setOptionSheet("ALARM")}
          onBreakMinutesChange={(value) => {
            setBreakMinutes(String(value));
            if (breakError) setBreakError(null);
          }}
          onBreakPress={() => setOptionSheet("PAUSE")}
          onDismiss={() => setExit({})}
          onDelete={
            savedShift ? () => confirmEntryRemoval(savedShift, false, deleteEntry) : undefined
          }
          onEndTimeChange={setEndTime}
          onLocationPress={() => openLocationPicker(shiftLocation)}
          onNoteChange={setShiftNote}
          onNotificationChange={setShiftNotification}
          onNotificationPress={() => setOptionSheet("NOTIFICATION")}
          rosteredOvertime={
            supportsRosteredOvertime(calculationProfile ?? profile, initialShift?.date ?? date)
              ? draftState.rosteredOvertime
              : undefined
          }
          onOvertimeMinutesChange={(value) => {
            if (Number(value) !== Number(overtimeMinutes))
              draftState.rosteredOvertime[1](undefined);
            setOvertimeMinutes(value);
          }}
          onRequestClose={() => save(false)}
          onShiftTypeChange={(type) => shiftDraft.chooseType(type, templates)}
          onStartTimeChange={setStartTime}
          onTariffOvertimeConfirmedChange={(confirmed) => {
            if (!confirmed) draftState.rosteredOvertime[1](undefined);
            setTariffOvertimeConfirmed(confirmed);
          }}
          overtimeInputRef={overtimeRef}
          overtimeMinutes={overtimeMinutes}
          shiftColor={shiftColor}
          shiftIsTimed={shiftIsTimed}
          shiftSymbol={shiftSymbol}
          shiftTitle={shiftTitle}
          shiftType={shiftType}
          startTime={startTime}
          tariffOvertimeConfirmed={tariffOvertimeConfirmed}
        >
          {reminderSheet}
          {optionSheet === "PAUSE" ? (
            <PauseSheet
              onChange={(value) => {
                setBreakMinutes(String(value));
                if (breakError) setBreakError(null);
              }}
              onClose={() => setOptionSheet(null)}
              value={Number(breakMinutes) || 0}
            />
          ) : null}
        </ShiftEditOverlay>
      </>
    );
  }
  const durationMinutes = allDay
    ? null
    : calculateTimedShiftMinutes(
        {
          date,
          startTime: appointmentStart,
          endTime: appointmentEnd,
          breakMinutes: 0,
          allDay: false,
        },
        profile?.timeZone ?? "Europe/Berlin",
      );
  const isSeries = Boolean(initialAppointment?.recurrence);
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <AppointmentEditOverlay
        existing={initialAppointment !== null}
        allDay={allDay}
        {...draftState.alarmProps}
        onAlarmPress={() => setOptionSheet("ALARM")}
        appointmentColor={appointmentColor}
        busy={saving}
        date={date}
        durationMinutes={durationMinutes}
        endTime={appointmentEnd}
        error={error}
        location={appointmentLocation}
        note={appointmentNote}
        notification={appointmentNotification}
        onAllDayChange={setAllDay}
        onDelete={
          initialAppointment
            ? () => confirmEntryRemoval(initialAppointment, isSeries, deleteEntry)
            : undefined
        }
        onDismiss={() => setExit({})}
        onEndTimeChange={setAppointmentEnd}
        onLocationPress={() => openLocationPicker(appointmentLocation)}
        onNoteChange={setAppointmentNote}
        onNotificationChange={setAppointmentNotification}
        onNotificationPress={() => setOptionSheet("NOTIFICATION")}
        onRecurrenceChange={setAppointmentRecurrence}
        onRequestClose={() => save(false)}
        onStartTimeChange={setAppointmentStart}
        onTitleChange={(value) => {
          setAppointmentTitle(value);
          if (appointmentTitleError) setAppointmentTitleError(null);
        }}
        recurrence={appointmentRecurrence}
        startTime={appointmentStart}
        title={appointmentTitle}
      />
      {reminderSheet}
    </>
  );
}
