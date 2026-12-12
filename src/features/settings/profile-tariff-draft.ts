import { tariffFullTimeWeeklyMinutes } from "@/domain/employment-profile";
import { TVH_KR_GROUPS, tvhKrLevelsForGroup, type TvhKrGroup } from "@/domain/tvh-kr-tariff";
import { TVL_KR_GROUPS, tvlKrLevelsForGroup, type TvlKrGroup } from "@/domain/tvl-kr-tariff";
import {
  TVUK_NURSING_GROUPS,
  tvUkLevelsForGroup,
  type TvUkNursingGroup,
} from "@/domain/tvuk-nursing-tariff";
import { PAY_GROUPS, payLevelsForGroup, type PayGroup, type UserProfile } from "@/domain/types";
import { VKA_E_GROUPS, ePayLevels } from "@/domain/vka-e-tariff";
import { getTvalPflegeFullTimeMinutes } from "@/engine/simple-tval-pflege-pay";
import { getTvlKrUniversityFullTimeMinutes } from "@/engine/simple-tvl-kr-pay";

import {
  settingsFormValuesForSalaryMode,
  type SalaryMode,
  type SettingsFormValues,
} from "./settings-form-values";

type DraftLevel<Field extends "payLevel" | "tvhPayLevel" | "tvUkPayLevel"> =
  SettingsFormValues[Field] | "UNSET";

export function profileTariffDraft(values: SettingsFormValues, pFullTimeOverride: number | null) {
  return {
    salaryMode: values.salaryMode,
    trainingYear: values.trainingYear,
    manualMonthlyGross: values.manualMonthlyGross,
    payGroup: values.payGroup,
    payLevel: values.payLevel as DraftLevel<"payLevel">,
    sector: values.sector,
    tariffRegion: values.tariffRegion,
    ePayGroup: values.ePayGroup,
    krPayGroup: values.krPayGroup,
    tvlUniversityRegion: values.tvlUniversityRegion,
    tvalWorkplace: values.tvalWorkplace,
    tvhPayGroup: values.tvhPayGroup,
    tvhPayLevel: values.tvhPayLevel as DraftLevel<"tvhPayLevel">,
    tvhFullTimeWeeklyMinutes: values.tvhFullTimeWeeklyMinutes,
    tvUkPayGroup: values.tvUkPayGroup,
    tvUkPayLevel: values.tvUkPayLevel as DraftLevel<"tvUkPayLevel">,
    pFullTimeOverride,
  };
}

export type ProfileTariffDraft = ReturnType<typeof profileTariffDraft>;

export function confirmedProfileTariffGroups(profile: UserProfile): readonly SalaryMode[] {
  const bases = profile.salaryBasisConflict ?? profile;
  return (
    [
      ["TVOED_P", bases.tariff],
      ["TVOED_E", bases.vkaETariff],
      ["TVL_KR", bases.tvlKrTariff],
      ["TVH_KR", bases.tvhKrTariff],
      ["TVUK_NURSING", bases.tvUkNursingTariff],
    ] as const
  )
    .filter((entry) => entry[1] != null)
    .map((entry) => entry[0]);
}

export function initialDraftForSalaryMode({
  profile,
  salaryMode,
  current,
  confirmedGroups,
  referenceDate,
}: {
  profile: UserProfile;
  salaryMode: SalaryMode;
  current: ProfileTariffDraft;
  confirmedGroups: readonly SalaryMode[];
  referenceDate: string;
}): ProfileTariffDraft {
  const bases = profile.salaryBasisConflict ?? profile;
  const values = settingsFormValuesForSalaryMode(profile, salaryMode, referenceDate);
  const draft = profileTariffDraft(values, bases.tariff?.fullTimeWeeklyMinutes ?? null);
  if (!profile.salaryBasisConflict) {
    draft.sector = current.sector;
    draft.tariffRegion = current.tariffRegion;
    draft.tvlUniversityRegion = current.tvlUniversityRegion;
  }
  if (!confirmedGroups.includes(salaryMode) && salaryMode !== "MANUAL") {
    if (salaryMode === "TVH_KR") draft.tvhPayLevel = "UNSET";
    else if (salaryMode === "TVUK_NURSING") draft.tvUkPayLevel = "UNSET";
    else draft.payLevel = "UNSET";
  }
  if (
    (salaryMode === "TVAOED_PFLEGE" && !bases.nursingTrainingTariff) ||
    (salaryMode === "TVAL_PFLEGE" && !bases.tvalPflegeTariff)
  )
    draft.trainingYear = "UNSET";
  return draft;
}

export function profileTariffFullTime(draft: ProfileTariffDraft, referenceDate: string): number {
  switch (draft.salaryMode) {
    case "TVAL_PFLEGE":
      return getTvalPflegeFullTimeMinutes(referenceDate, draft.tvlUniversityRegion) ?? 0;
    case "TVH_KR":
      return draft.tvhFullTimeWeeklyMinutes;
    case "TVUK_NURSING":
      return 2310;
    case "TVL_KR":
      return getTvlKrUniversityFullTimeMinutes(referenceDate, draft.tvlUniversityRegion) ?? 0;
    case "TVAOED_PFLEGE":
      return draft.sector === "BT_K" ? 2310 : 2340;
    case "TVOED_P":
      return (
        draft.pFullTimeOverride ?? tariffFullTimeWeeklyMinutes(draft.sector, draft.tariffRegion)
      );
    default:
      return tariffFullTimeWeeklyMinutes(draft.sector, draft.tariffRegion);
  }
}

export function profileTariffGrade(draft: ProfileTariffDraft) {
  switch (draft.salaryMode) {
    case "TVH_KR":
      return {
        activeGroup: draft.tvhPayGroup,
        groupValues: TVH_KR_GROUPS,
        activeLevels: tvhKrLevelsForGroup(draft.tvhPayGroup),
        activeLevel: draft.tvhPayLevel,
      };
    case "TVUK_NURSING":
      return {
        activeGroup: draft.tvUkPayGroup,
        groupValues: TVUK_NURSING_GROUPS,
        activeLevels: tvUkLevelsForGroup(draft.tvUkPayGroup),
        activeLevel: draft.tvUkPayLevel,
      };
    case "TVL_KR":
      return {
        activeGroup: draft.krPayGroup,
        groupValues: TVL_KR_GROUPS,
        activeLevels: tvlKrLevelsForGroup(draft.krPayGroup),
        activeLevel: draft.payLevel,
      };
    case "TVOED_E":
      return {
        activeGroup: draft.ePayGroup,
        groupValues: VKA_E_GROUPS,
        activeLevels: ePayLevels(draft.ePayGroup),
        activeLevel: draft.payLevel,
      };
    default:
      return {
        activeGroup: draft.payGroup,
        groupValues: PAY_GROUPS,
        activeLevels: payLevelsForGroup(draft.payGroup),
        activeLevel: draft.payLevel,
      };
  }
}

function retainedLevel<Level extends string | number>(
  current: Level | "UNSET",
  levels: readonly Level[],
): Level | "UNSET" {
  return levels.some((level) => level === current) ? current : "UNSET";
}

export function profileTariffGroupPatch(
  draft: ProfileTariffDraft,
  group: string,
): Partial<ProfileTariffDraft> | null {
  if (!profileTariffGrade(draft).groupValues.some((value) => value === group)) return null;
  switch (draft.salaryMode) {
    case "TVH_KR": {
      const tvhPayGroup = group as TvhKrGroup;
      return {
        tvhPayGroup,
        tvhPayLevel: retainedLevel(draft.tvhPayLevel, tvhKrLevelsForGroup(tvhPayGroup)),
      };
    }
    case "TVUK_NURSING": {
      const tvUkPayGroup = group as TvUkNursingGroup;
      return {
        tvUkPayGroup,
        tvUkPayLevel: retainedLevel(draft.tvUkPayLevel, tvUkLevelsForGroup(tvUkPayGroup)),
      };
    }
    case "TVL_KR": {
      const krPayGroup = group as TvlKrGroup;
      return {
        krPayGroup,
        payLevel: retainedLevel(draft.payLevel, tvlKrLevelsForGroup(krPayGroup)),
      };
    }
    case "TVOED_E": {
      const ePayGroup = group as SettingsFormValues["ePayGroup"];
      return { ePayGroup, payLevel: retainedLevel(draft.payLevel, ePayLevels(ePayGroup)) };
    }
    default: {
      const payGroup = group as PayGroup;
      return { payGroup, payLevel: retainedLevel(draft.payLevel, payLevelsForGroup(payGroup)) };
    }
  }
}
