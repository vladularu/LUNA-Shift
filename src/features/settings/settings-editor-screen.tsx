import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";

import { usePflegeShiftProfile, usePflegeShiftStatus } from "@/application/pflegeshift-provider";
import type { UserProfile } from "@/domain/types";
import {
  parseEnumRouteParam,
  parseMonthRouteParam,
  type RouteParam,
} from "@/navigation/route-params";
import {
  EMPLOYMENT_MODEL_REVIEW_FIELDS,
  type EmploymentModelReviewField,
} from "@/navigation/routes";
import { nativePageHeaderStyle } from "@/theme/page-header";
import { usePalette } from "@/theme/palette";
import { SectionHeader } from "@/ui/design-system";
import { PrimaryButton, SecondaryButton } from "@/ui/form-controls";
import { FormStatus, HeaderSaveAction } from "@/ui/form-layout";
import { LoadFailureView, LoadingView } from "@/ui/loading-view";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { EmploymentModelFields } from "./employment-model-fields";
import { useProfileIdentity, useProfileWork, type SettingsSection } from "./profile-editor-draft";
import { ProfilePage } from "./profile-page";
import { ProfileSalaryFields } from "./profile-salary-fields";
import { ProfileEditorControlContext, useProfileSelection } from "./profile-selection";
import {
  useEmploymentSaveFlow,
  EmploymentSaveDialog,
  EmploymentSaveFeedback,
  type EmploymentSaveFlow,
} from "./profile-validity";
import { ProfileIdentityFields, ProfileWorkFields } from "./profile-work-fields";
import { settingsFormValues } from "./settings-form-values";
import { useProfileSalary } from "./use-profile-salary";
import { useProfileSubmit } from "./use-profile-submit";

type ModelReview = { readonly month: string; readonly focus: EmploymentModelReviewField };

export function SettingsEditorScreen({
  sectionOverride,
}: { readonly sectionOverride?: SettingsSection } = {}) {
  const params = useLocalSearchParams<{
    section?: RouteParam;
    origin?: RouteParam;
    reviewMonth?: RouteParam;
    focus?: RouteParam;
  }>();
  const parsedSection = sectionOverride
    ? { status: "valid" as const, value: sectionOverride }
    : parseEnumRouteParam(params.section, [
        "WORK",
        "TARIFF",
        "PERSONAL",
        "EMPLOYER",
        "EMPLOYMENT",
        "MODEL",
      ] as const);
  const section: SettingsSection = parsedSection.status === "valid" ? parsedSection.value : "WORK";
  const origin = parseEnumRouteParam(params.origin, ["settings"] as const);
  const reviewMonth = parseMonthRouteParam(params.reviewMonth);
  const focus = parseEnumRouteParam(params.focus, EMPLOYMENT_MODEL_REVIEW_FIELDS);
  const review =
    section === "MODEL" && reviewMonth.status === "valid" && focus.status === "valid"
      ? { month: reviewMonth.value, focus: focus.value }
      : undefined;
  const { ready, error: dataError, reload } = usePflegeShiftStatus();
  const { profile } = usePflegeShiftProfile();

  if (parsedSection.status !== "valid" || origin.status === "invalid") {
    return (
      <LoadFailureView
        actionLabel="Schließen"
        message="Der Link zu den Einstellungen enthält einen unbekannten Bereich."
        onRetry={() => router.back()}
        title="Einstellungen können nicht geöffnet werden"
      />
    );
  }
  if (ready && dataError) {
    return <LoadFailureView message={dataError} onRetry={() => void reload()} />;
  }
  if (!ready || profile === null) return <LoadingView />;

  return (
    <SettingsEditorSession
      key={`${section}-${profile.createdAt}-${review?.month ?? ""}-${review?.focus ?? ""}`}
      profile={profile}
      section={section}
      fromMore={origin.status === "valid"}
      review={review}
    />
  );
}

function SettingsEditorSession({
  profile,
  section,
  fromMore,
  review,
}: {
  readonly profile: UserProfile;
  readonly section: SettingsSection;
  readonly fromMore: boolean;
  readonly review?: ModelReview;
}) {
  const flow = useEmploymentSaveFlow(profile, review ? review.month + "-01" : undefined);
  return (
    <>
      <SettingsEditorForm
        key={flow.revision}
        profile={flow.base}
        section={section}
        fromMore={fromMore}
        review={review}
        flow={flow}
      />
      <EmploymentSaveDialog flow={flow} />
    </>
  );
}

function SettingsEditorForm({
  profile,
  section,
  fromMore,
  review,
  flow,
}: {
  readonly profile: UserProfile;
  readonly section: SettingsSection;
  readonly fromMore: boolean;
  readonly flow: EmploymentSaveFlow;
  readonly review?: ModelReview;
}) {
  const palette = usePalette();
  const { width, fontScale } = useLunaWindowDimensions();
  const compactHeader = width < 390 || fontScale > 1.15;
  const editWork = section === "WORK" || section === "EMPLOYMENT";
  const editTariff = section === "TARIFF" || section === "EMPLOYMENT";
  const editModel = section === "MODEL" || section === "WORK" || section === "EMPLOYMENT";
  const employment = section !== "PERSONAL" && section !== "EMPLOYER";
  const usesToolbarSave = employment || section === "EMPLOYER";
  const pageTitle =
    section === "EMPLOYMENT"
      ? "Arbeit & Gehalt"
      : section === "MODEL"
        ? "Arbeitsmodell"
        : section === "WORK"
          ? fromMore
            ? "Arbeitszeit & Ort"
            : "Arbeitszeit"
          : section === "EMPLOYER"
            ? "Arbeitgeber"
            : section === "PERSONAL"
              ? "Persönliche Angaben"
              : "Tarif & Gehalt";
  const { clear: clearSelection } = useProfileSelection();
  useEffect(() => () => clearSelection(), [clearSelection]);
  const [initialValues] = useState(() => settingsFormValues(profile, flow.referenceDate));
  const identity = useProfileIdentity(profile);
  const work = useProfileWork(profile, initialValues);
  const salary = useProfileSalary(profile, initialValues, flow.referenceDate, editTariff);

  // Only edits belonging to this route should trigger the leave guard.
  const draft =
    section === "EMPLOYER"
      ? [identity.employerName]
      : section === "PERSONAL"
        ? [identity.displayName, identity.employerName]
        : [
            ...(editWork ? [work.federalState, work.holidayRegion, work.weeklyHours] : []),
            ...(editTariff ? salary.tariffDraft : []),
            ...(editModel ? [work.model] : []),
          ];
  const [snapshot] = useState(() => JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== snapshot;
  const { saving, busyRef, submit, error } = useProfileSubmit({
    profile,
    section,
    editWork,
    editModel,
    initialValues,
    flow,
    identity,
    work,
    salary,
    dirty,
  });

  return (
    <ProfileEditorControlContext.Provider
      value={{ busy: saving, nativeChoices: fromMore || section === "MODEL" }}
    >
      <ProfilePage
        title={pageTitle}
        backLabel={fromMore ? "Zurück zu Mehr" : employment ? "Zurück" : "Zurück zum Arbeitsprofil"}
        onBack={() => {
          if (!busyRef.current) router.back();
        }}
        backDisabled={saving}
        testID="profile-editor-content"
      >
        <Stack.Screen
          options={{
            title: pageTitle,
            headerTitle: compactHeader ? "" : pageTitle,
            presentation: "card",
            headerRight:
              fromMore || usesToolbarSave
                ? undefined
                : () => (
                    <HeaderSaveAction
                      closes={!employment}
                      busy={saving}
                      disabled={employment && !dirty}
                      label="Speichern"
                      onPress={() => void submit()}
                    />
                  ),
            headerStyle: nativePageHeaderStyle(palette.background),
            headerTintColor: palette.text,
            headerTitleStyle: { color: palette.text },
            statusBarStyle: palette.dark ? "light" : "dark",
          }}
        />
        {usesToolbarSave ? (
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.View hidesSharedBackground>
              <HeaderSaveAction
                closes={!employment}
                busy={saving}
                disabled={!dirty}
                label="Speichern"
                onPress={() => void submit()}
              />
            </Stack.Toolbar.View>
          </Stack.Toolbar>
        ) : null}
        {compactHeader ? <SectionHeader title={pageTitle} /> : null}
        {flow.editingFrom ? (
          <SectionHeader
            title={`Angaben ab ${flow.editingFrom.split("-").reverse().join(".")} berichtigen`}
          />
        ) : null}
        {!employment ? (
          <ProfileIdentityFields
            identity={identity}
            employerOnly={section === "EMPLOYER"}
            saving={saving}
          />
        ) : null}
        {editWork ? <ProfileWorkFields work={work} saving={saving} /> : null}
        {editTariff ? (
          <ProfileSalaryFields
            salary={salary}
            profile={profile}
            weeklyHours={work.weeklyHours}
            fromMore={fromMore}
            saving={saving}
          />
        ) : null}
        {editModel ? (
          <EmploymentModelFields value={work.model} onChange={work.setModel} review={review} />
        ) : null}
        {fromMore && !usesToolbarSave ? (
          <PrimaryButton busy={saving} disabled={saving || !dirty} onPress={() => void submit()}>
            Speichern
          </PrimaryButton>
        ) : null}
        {employment && dirty ? (
          <SecondaryButton disabled={saving} onPress={flow.discard}>
            Änderungen verwerfen
          </SecondaryButton>
        ) : null}
        <FormStatus error={error} />
        {employment ? <EmploymentSaveFeedback flow={flow} dirty={dirty} /> : null}
      </ProfilePage>
    </ProfileEditorControlContext.Provider>
  );
}
