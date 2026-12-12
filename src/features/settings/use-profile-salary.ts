import { useRef, useState } from "react";

import type { UserProfile } from "@/domain/types";
import type { TextInput } from "@/ui/text";

import { ownRemunerationDraft } from "./own-remuneration-form";
import {
  confirmedProfileTariffGroups,
  initialDraftForSalaryMode,
  profileTariffDraft,
  profileTariffFullTime,
  profileTariffGrade,
  profileTariffGroupPatch,
  type ProfileTariffDraft,
} from "./profile-tariff-draft";
import type { SalaryMode, SettingsFormValues } from "./settings-form-values";

export function useProfileSalary(
  profile: UserProfile,
  initialValues: SettingsFormValues,
  referenceDate: string,
  editTariff: boolean,
) {
  const [industry, setIndustry] = useState(initialValues.industry);
  const [confirmedGroups, setConfirmedGroups] = useState(() =>
    confirmedProfileTariffGroups(profile),
  );
  const [lastTariffMode, setLastTariffMode] = useState<SalaryMode>(
    initialValues.salaryMode === "MANUAL" ? "UNSET" : initialValues.salaryMode,
  );
  const [draft, setDraft] = useState(() =>
    profileTariffDraft(initialValues, profile.tariff?.fullTimeWeeklyMinutes ?? null),
  );
  const salaryDrafts = useRef(new Map<SalaryMode, ProfileTariffDraft>());
  const [ownDraft, setOwnDraft] = useState(() =>
    ownRemunerationDraft(profile.ownRemuneration ?? undefined),
  );
  const ownSalaryInputs = useRef<Partial<Record<typeof ownDraft.baseKind, string>>>({});
  const [manualMonthlyGrossError, setManualMonthlyGrossError] = useState<string | null>(null);
  const manualMonthlyGrossRef = useRef<TextInput>(null);

  const { salaryMode, manualMonthlyGross } = draft;
  const tariffDraft = [industry, draft, salaryMode === "MANUAL" ? ownDraft : null, confirmedGroups];
  const [tariffSnapshot] = useState(() => JSON.stringify(tariffDraft));
  const tariffTouched = editTariff && JSON.stringify(tariffDraft) !== tariffSnapshot;
  const grade = profileTariffGrade(draft);
  const isTraining = salaryMode === "TVAOED_PFLEGE" || salaryMode === "TVAL_PFLEGE";
  const fullTimeForDate = (date: string) => profileTariffFullTime(draft, date);
  const fullTimeHours = String(fullTimeForDate(referenceDate) / 60).replace(".", ",");

  function updateTariffDraft(patch: Partial<ProfileTariffDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function changeSalaryMode(value: SalaryMode) {
    if (value === salaryMode) return;
    salaryDrafts.current.set(salaryMode, draft);
    const restored =
      salaryDrafts.current.get(value) ??
      initialDraftForSalaryMode({
        profile,
        salaryMode: value,
        current: draft,
        confirmedGroups,
        referenceDate,
      });
    setDraft(restored);
    if (value !== "MANUAL") setLastTariffMode(value);
  }

  function selectGroup(group: string) {
    const patch = profileTariffGroupPatch(draft, group);
    if (!patch) return;
    setConfirmedGroups((current) =>
      current.includes(salaryMode) ? current : [...current, salaryMode],
    );
    updateTariffDraft(patch);
  }

  function selectLevel(value: typeof grade.activeLevel) {
    if (salaryMode === "TVH_KR")
      updateTariffDraft({ tvhPayLevel: value as ProfileTariffDraft["tvhPayLevel"] });
    else if (salaryMode === "TVUK_NURSING")
      updateTariffDraft({ tvUkPayLevel: value as ProfileTariffDraft["tvUkPayLevel"] });
    else updateTariffDraft({ payLevel: value as ProfileTariffDraft["payLevel"] });
  }

  function changeManualBaseKind(baseKind: typeof ownDraft.baseKind) {
    if (baseKind === ownDraft.baseKind) return;
    ownSalaryInputs.current[ownDraft.baseKind] = manualMonthlyGross;
    setOwnDraft({ ...ownDraft, baseKind });
    updateTariffDraft({ manualMonthlyGross: ownSalaryInputs.current[baseKind] ?? "" });
    setManualMonthlyGrossError(null);
  }

  function changeManualMonthlyGross(value: string) {
    updateTariffDraft({ manualMonthlyGross: value });
    setManualMonthlyGrossError(null);
  }

  return {
    ...draft,
    ...grade,
    industry,
    setIndustry,
    confirmedGroups,
    lastTariffMode,
    fullTimeForDate,
    fullTimeHours,
    isTraining,
    tariffDraft,
    tariffTouched,
    selectGroup,
    selectLevel,
    updateTariffDraft,
    changeSalaryMode,
    ownDraft,
    setOwnDraft,
    manualMonthlyGrossError,
    setManualMonthlyGrossError,
    manualMonthlyGrossRef,
    changeManualBaseKind,
    changeManualMonthlyGross,
  };
}

export type ProfileSalary = ReturnType<typeof useProfileSalary>;
