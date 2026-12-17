import { View } from "react-native";

import { holidayRegionsForState } from "@/domain/employment-profile";
import { FEDERAL_STATES, FEDERAL_STATE_LABELS, HOLIDAY_REGION_LABELS } from "@/domain/types";
import { SPACING } from "@/theme/tokens";
import { SectionHeader } from "@/ui/design-system";
import { Field } from "@/ui/form-controls";
import type { ProfileIdentity, ProfileWork } from "./profile-editor-draft";
import { InputInset, ProfileGroup } from "./profile-editor-layout";
import { ProfileChoice } from "./profile-selection";
import { ProfileValueField } from "./profile-value-field";

export function ProfileIdentityFields({
  identity,
  employerOnly,
  saving,
}: {
  readonly identity: ProfileIdentity;
  readonly employerOnly: boolean;
  readonly saving: boolean;
}) {
  const { displayName, employerName, setDisplayName, setEmployerName } = identity;
  return employerOnly ? (
    <ProfileValueField
      label="Name"
      accessibilityLabel="Name des Arbeitgebers"
      value={employerName}
      onChangeText={setEmployerName}
      placeholder="Name eingeben"
      maxLength={160}
      editable={!saving}
      autoCapitalize="words"
    />
  ) : (
    <ProfileGroup title="Persönliche Angaben">
      <InputInset>
        <Field
          label="Name"
          textEditorTitle="Name"
          value={displayName}
          onChangeText={setDisplayName}
          maxLength={80}
          editable={!saving}
          autoCapitalize="words"
          textContentType="name"
        />
      </InputInset>
      <InputInset>
        <Field
          label="Arbeitgeber"
          textEditorTitle="Arbeitgeber"
          value={employerName}
          onChangeText={setEmployerName}
          maxLength={160}
          editable={!saving}
          autoCapitalize="words"
        />
      </InputInset>
    </ProfileGroup>
  );
}

export function ProfileWorkFields({
  work,
  saving,
}: {
  readonly work: ProfileWork;
  readonly saving: boolean;
}) {
  const {
    weeklyHours,
    weeklyHoursRef,
    weeklyHoursError,
    changeWeeklyHours,
    federalState,
    changeFederalState,
    holidayRegion,
    setHolidayRegion,
  } = work;
  const regions = holidayRegionsForState(federalState);
  return (
    <>
      <View style={{ gap: SPACING.sm }}>
        <SectionHeader title="Vertrag" />
        <ProfileValueField
          label="Wochenarbeitszeit"
          accessibilityLabel="Wochenarbeitszeit in Stunden"
          unit="Std."
          inputRef={weeklyHoursRef}
          error={weeklyHoursError}
          keyboardType="decimal-pad"
          editable={!saving}
          value={weeklyHours}
          onChangeText={changeWeeklyHours}
        />
      </View>
      <ProfileGroup title="Arbeitsort" caption="Feiertage richten sich nach deinem Arbeitsort.">
        <ProfileChoice
          label="Bundesland"
          value={federalState}
          options={FEDERAL_STATES.map((value) => ({
            value,
            label: FEDERAL_STATE_LABELS[value],
          }))}
          onChange={changeFederalState}
        />
        {regions.length > 1 || holidayRegion === "UNKNOWN" ? (
          <ProfileChoice
            label="Regionale Feiertage"
            value={holidayRegion}
            options={regions.map((value) => ({
              value,
              label: HOLIDAY_REGION_LABELS[value],
            }))}
            onChange={setHolidayRegion}
          />
        ) : null}
      </ProfileGroup>
    </>
  );
}
