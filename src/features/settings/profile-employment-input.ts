import type { SaveProfileInput, UserProfile } from "@/domain/types";
import { ValidationError } from "@/domain/validation";
import { parseWeeklyHours } from "@/features/onboarding/onboarding-screen";
import { weeklyHoursFieldError } from "@/ui/form-validation";

import { employmentModelInput } from "./employment-model-fields";
import { configuredManualRemuneration } from "./manual-salary-extras";
import type { ProfileWork, SettingsSection } from "./profile-editor-draft";
import { resolveSalaryUpdate } from "./profile-update";
import {
  manualMonthlyGrossFieldError,
  parseManualMonthlyGrossCents,
  type SettingsFormValues,
} from "./settings-form-values";
import { tvalWorkplaceFields } from "./tval-workplace-choice";
import type { ProfileSalary } from "./use-profile-salary";

const INVALID_LEVEL = "Bitte eine gültige Stufe für die gewählte Gruppe wählen.";

type EmploymentValidation = {
  readonly error: string | null;
  readonly fieldErrors: {
    readonly weeklyHours: string | null;
    readonly manualMonthlyGross: string | null;
  } | null;
};

export function validateEmploymentDraft({
  section,
  editWork,
  work,
  salary,
}: {
  readonly section: SettingsSection;
  readonly editWork: boolean;
  readonly work: Pick<ProfileWork, "weeklyHours">;
  readonly salary: Pick<
    ProfileSalary,
    | "activeLevel"
    | "activeLevels"
    | "confirmedGroups"
    | "isTraining"
    | "manualMonthlyGross"
    | "ownDraft"
    | "salaryMode"
    | "tariffTouched"
    | "trainingYear"
  >;
}): EmploymentValidation {
  const {
    salaryMode,
    tariffTouched,
    isTraining,
    confirmedGroups,
    activeLevel,
    activeLevels,
    ownDraft,
    manualMonthlyGross,
    trainingYear,
  } = salary;
  const needsGroupAndLevel =
    tariffTouched && !isTraining && salaryMode !== "MANUAL" && salaryMode !== "UNSET";
  if (needsGroupAndLevel && !confirmedGroups.includes(salaryMode)) {
    return {
      error:
        "Bitte eine gültige Entgeltgruppe für den gewählten Tarif wählen. Gruppe und Stufe werden nicht automatisch ersetzt.",
      fieldErrors: null,
    };
  }
  if (
    needsGroupAndLevel &&
    activeLevel !== "UNSET" &&
    !(activeLevels as readonly (string | number)[]).includes(activeLevel)
  ) {
    return { error: INVALID_LEVEL, fieldErrors: null };
  }

  const fieldErrors = {
    weeklyHours: editWork ? weeklyHoursFieldError(work.weeklyHours) : null,
    manualMonthlyGross:
      tariffTouched && salaryMode === "MANUAL"
        ? ownDraft.baseKind === "hourly"
          ? (parseManualMonthlyGrossCents(manualMonthlyGross) ?? Infinity) > 1_000_000
            ? "Bitte einen Stundenlohn zwischen 0,01 € und 10.000 € angeben."
            : null
          : manualMonthlyGrossFieldError(manualMonthlyGross)
        : null,
  };
  const error =
    fieldErrors.weeklyHours ??
    (section === "TARIFF" && salaryMode === "UNSET"
      ? "Bitte eine Gehaltsgrundlage wählen."
      : null) ??
    fieldErrors.manualMonthlyGross ??
    (needsGroupAndLevel && activeLevel === "UNSET" ? INVALID_LEVEL : null) ??
    (tariffTouched && isTraining && trainingYear === "UNSET"
      ? "Bitte das Ausbildungsjahr wählen."
      : null);
  return { error, fieldErrors };
}

export function buildProfileEmploymentInput(
  {
    profile,
    editWork,
    editModel,
    initialValues,
    work,
    salary,
  }: {
    readonly profile: UserProfile;
    readonly editWork: boolean;
    readonly editModel: boolean;
    readonly initialValues: Pick<SettingsFormValues, "payLevel" | "tvalWorkplace">;
    readonly work: Pick<ProfileWork, "weeklyHours" | "federalState" | "holidayRegion" | "model">;
    readonly salary: Pick<
      ProfileSalary,
      | "industry"
      | "salaryMode"
      | "trainingYear"
      | "manualMonthlyGross"
      | "ownDraft"
      | "tvhPayGroup"
      | "tvhPayLevel"
      | "tvhFullTimeWeeklyMinutes"
      | "tvUkPayGroup"
      | "tvUkPayLevel"
      | "krPayGroup"
      | "tvlUniversityRegion"
      | "tvalWorkplace"
      | "ePayGroup"
      | "payGroup"
      | "payLevel"
      | "sector"
      | "tariffRegion"
      | "tariffTouched"
      | "fullTimeForDate"
    >;
  },
  referenceDate: string,
  final: boolean,
): SaveProfileInput {
  const { federalState, holidayRegion, weeklyHours, model } = work;
  const {
    industry,
    salaryMode,
    trainingYear,
    manualMonthlyGross,
    ownDraft,
    tvhPayGroup,
    tvhPayLevel,
    tvhFullTimeWeeklyMinutes,
    tvUkPayGroup,
    tvUkPayLevel,
    krPayGroup,
    tvlUniversityRegion,
    tvalWorkplace,
    ePayGroup,
    payGroup,
    payLevel,
    sector,
    tariffRegion,
    tariffTouched,
    fullTimeForDate,
  } = salary;
  const fullTimeWeeklyMinutes = fullTimeForDate(referenceDate);
  const weeklyMinutes = parseWeeklyHours(weeklyHours);
  if (
    final &&
    (tariffTouched || (editWork && weeklyMinutes !== profile.weeklyMinutes)) &&
    ["TVAOED_PFLEGE", "TVAL_PFLEGE", "TVL_KR", "TVUK_NURSING", "TVH_KR"].includes(salaryMode) &&
    weeklyMinutes > fullTimeWeeklyMinutes
  )
    throw new ValidationError(
      "Deine Wochenstunden liegen über der tariflichen Vollzeit. Bitte deine Angaben prüfen.",
    );

  const salaryUpdate = resolveSalaryUpdate(
    tariffTouched ? "TARIFF" : "WORK",
    profile.tariff,
    profile.manualMonthlyGrossCents ?? null,
    salaryMode,
    {
      payGroup,
      payLevel: payLevel === "UNSET" ? initialValues.payLevel : payLevel,
      sector,
      tariffRegion,
      fullTimeWeeklyMinutes,
    },
    parseManualMonthlyGrossCents(manualMonthlyGross),
  );
  return {
    ...profile,
    federalState,
    holidayRegion,
    weeklyMinutes,
    industry: industry === "UNKNOWN" ? null : industry,
    manualMonthlyGrossCents:
      tariffTouched && salaryMode === "MANUAL" && ownDraft.baseKind === "hourly"
        ? null
        : salaryUpdate.manualMonthlyGrossCents,
    ownRemuneration:
      tariffTouched && salaryMode === "MANUAL" && salaryUpdate.manualMonthlyGrossCents !== null
        ? configuredManualRemuneration(ownDraft, salaryUpdate.manualMonthlyGrossCents)
        : tariffTouched
          ? null
          : profile.ownRemuneration,
    ...(editModel ? employmentModelInput(profile, model) : {}),
    tariff: salaryUpdate.tariff,
    vkaETariff: !tariffTouched
      ? (profile.vkaETariff ?? null)
      : salaryMode === "TVOED_E" && payLevel !== "UNSET"
        ? { payGroup: ePayGroup, payLevel, sector, tariffRegion }
        : null,
    tvhKrTariff: !tariffTouched
      ? (profile.tvhKrTariff ?? null)
      : salaryMode === "TVH_KR" && tvhPayLevel !== "UNSET"
        ? {
            payGroup: tvhPayGroup,
            payLevel: tvhPayLevel,
            fullTimeWeeklyMinutes: tvhFullTimeWeeklyMinutes,
          }
        : null,
    tvUkNursingTariff: !tariffTouched
      ? (profile.tvUkNursingTariff ?? null)
      : salaryMode === "TVUK_NURSING" && tvUkPayLevel !== "UNSET"
        ? { payGroup: tvUkPayGroup, payLevel: tvUkPayLevel }
        : null,
    tvlKrTariff: !tariffTouched
      ? (profile.tvlKrTariff ?? null)
      : salaryMode === "TVL_KR" && payLevel !== "UNSET"
        ? { payGroup: krPayGroup, payLevel, universityRegion: tvlUniversityRegion }
        : null,
    tvalPflegeTariff: !tariffTouched
      ? (profile.tvalPflegeTariff ?? null)
      : salaryMode === "TVAL_PFLEGE" && trainingYear !== "UNSET"
        ? {
            trainingYear,
            universityRegion: tvlUniversityRegion,
            ...tvalWorkplaceFields(
              tvalWorkplace,
              profile.tvalPflegeTariff,
              tvalWorkplace !== initialValues.tvalWorkplace,
            ),
          }
        : null,
    nursingTrainingTariff: !tariffTouched
      ? (profile.nursingTrainingTariff ?? null)
      : salaryMode === "TVAOED_PFLEGE" && trainingYear !== "UNSET"
        ? { trainingYear, sector, tariffRegion }
        : null,
  };
}
