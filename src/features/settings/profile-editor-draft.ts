import { useRef, useState } from "react";

import { defaultHolidayRegion } from "@/domain/employment-profile";
import type { FederalState, HolidayRegion, UserProfile } from "@/domain/types";
import type { TextInput } from "@/ui/text";
import { employmentModelDraft } from "./employment-model-fields";
import type { SettingsFormValues } from "./settings-form-values";

export type SettingsSection = "WORK" | "TARIFF" | "PERSONAL" | "EMPLOYER" | "EMPLOYMENT" | "MODEL";

export function useProfileIdentity(profile: UserProfile) {
  const [displayName, setDisplayName] = useState(profile.displayName ?? "");
  const [employerName, setEmployerName] = useState(profile.employerName ?? "");
  return { displayName, setDisplayName, employerName, setEmployerName };
}

export type ProfileIdentity = ReturnType<typeof useProfileIdentity>;

export function useProfileWork(profile: UserProfile, initialValues: SettingsFormValues) {
  const [federalState, setFederalState] = useState<FederalState>(initialValues.federalState);
  const [holidayRegion, setHolidayRegion] = useState<HolidayRegion>(initialValues.holidayRegion);
  const [weeklyHours, setWeeklyHours] = useState(initialValues.weeklyHours);
  const [weeklyHoursError, setWeeklyHoursError] = useState<string | null>(null);
  const [model, setModel] = useState(() => employmentModelDraft(profile));
  const weeklyHoursRef = useRef<TextInput>(null);

  function changeWeeklyHours(value: string) {
    setWeeklyHours(value);
    setWeeklyHoursError(null);
  }

  function changeFederalState(value: FederalState) {
    if (value === federalState) return;
    setFederalState(value);
    setHolidayRegion(defaultHolidayRegion(value));
  }

  return {
    federalState,
    changeFederalState,
    holidayRegion,
    setHolidayRegion,
    weeklyHours,
    changeWeeklyHours,
    weeklyHoursRef,
    weeklyHoursError,
    setWeeklyHoursError,
    model,
    setModel,
  };
}

export type ProfileWork = ReturnType<typeof useProfileWork>;
