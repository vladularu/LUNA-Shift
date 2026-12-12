import { View } from "react-native";

import {
  INDUSTRIES,
  INDUSTRY_LABELS,
  TARIFF_REGION_LABELS,
  type UserProfile,
} from "@/domain/types";
import { SPACING } from "@/theme/tokens";
import { RowButton, SegmentedControl, SurfaceCard } from "@/ui/design-system";
import { LunaChoiceMenu } from "@/ui/luna-choice-menu";
import { SelectionGroup } from "@/ui/selection-group";

import { Hint, InputInset, ProfileGroup } from "./profile-editor-layout";
import { ProfileManualSalaryFields } from "./profile-manual-salary-fields";
import { ProfileChoice } from "./profile-selection";
import { SALARY_BASIS_OPTIONS } from "./salary-basis-options";
import { TVAL_WORKPLACE_OPTIONS } from "./tval-workplace-choice";
import type { ProfileSalary } from "./use-profile-salary";

const basisOptions = [
  { value: "TARIFF", label: "Nach Tarif" },
  { value: "MANUAL", label: "Eigenes Brutto" },
] as const;

export function ProfileSalaryFields({
  salary,
  profile,
  weeklyHours,
  fromMore,
  saving,
}: {
  readonly salary: ProfileSalary;
  readonly profile: UserProfile;
  readonly weeklyHours: string;
  readonly fromMore: boolean;
  readonly saving: boolean;
}) {
  const basisValue = salary.salaryMode === "MANUAL" ? "MANUAL" : "TARIFF";
  const changeBasis = (value: string) => {
    if (!saving) salary.changeSalaryMode(value === "MANUAL" ? "MANUAL" : salary.lastTariffMode);
  };
  const basisControl = (
    <SegmentedControl
      accessibilityLabel="Gehaltsgrundlage"
      testID="salary-basis-selection"
      disabled={saving}
      value={basisValue}
      items={basisOptions}
      onChange={changeBasis}
    />
  );
  return (
    <>
      <View style={{ gap: SPACING.sm }}>
        {fromMore ? (
          <SurfaceCard>
            <LunaChoiceMenu
              compact
              label="Gehaltsgrundlage"
              value={basisValue}
              options={basisOptions}
              disabled={saving}
              onChange={changeBasis}
              testPrefix="profile-native"
              fallback={<SelectionGroup title="Gehaltsgrundlage">{basisControl}</SelectionGroup>}
            />
          </SurfaceCard>
        ) : (
          <SelectionGroup title="Gehaltsgrundlage">{basisControl}</SelectionGroup>
        )}

        {profile.salaryBasisConflict ? (
          <Hint>
            Mehrere Gehaltsgrundlagen sind gespeichert. Bitte eine wählen; die übrigen werden erst
            beim Speichern abgelöst.
          </Hint>
        ) : null}
      </View>
      {salary.salaryMode === "MANUAL" ? (
        <ProfileManualSalaryFields salary={salary} saving={saving} />
      ) : (
        <ProfileTariffFields salary={salary} weeklyHours={weeklyHours} fromMore={fromMore} />
      )}
    </>
  );
}

function ProfileTariffFields({
  salary,
  weeklyHours,
  fromMore,
}: {
  readonly salary: ProfileSalary;
  readonly weeklyHours: string;
  readonly fromMore: boolean;
}) {
  const {
    industry,
    setIndustry,
    salaryMode,
    changeSalaryMode,
    tvlUniversityRegion,
    tvalWorkplace,
    sector,
    tariffRegion,
    updateTariffDraft,
    isTraining,
    trainingYear,
    confirmedGroups,
    activeGroup,
    groupValues,
    selectGroup,
    activeLevel,
    activeLevels,
    selectLevel,
    tvhFullTimeWeeklyMinutes,
    fullTimeHours,
  } = salary;
  const tariffIndustry = (
    <ProfileChoice
      label="Berufsbereich"
      value={industry}
      options={[
        { value: "UNKNOWN", label: "Noch nicht angegeben" },
        ...INDUSTRIES.map((value) => ({ value, label: INDUSTRY_LABELS[value] })),
      ]}
      onChange={setIndustry}
    />
  );
  const tariffChoice = (
    <ProfileChoice
      label={fromMore ? "Tarif" : "Tarifvertrag"}
      value={salaryMode}
      options={SALARY_BASIS_OPTIONS.filter((option) => option.value !== "MANUAL")}
      onChange={changeSalaryMode}
    />
  );
  const tariffContext = (
    <>
      {salaryMode === "TVH_KR" || salaryMode === "TVUK_NURSING" ? (
        <InputInset>
          <Hint>
            {salaryMode === "TVH_KR" ? "TV-H Pflege · Hessen" : "TV-UK Pflege · Baden-Württemberg"}
          </Hint>
        </InputInset>
      ) : null}
      {salaryMode === "TVL_KR" || salaryMode === "TVAL_PFLEGE" ? (
        <ProfileChoice
          label="Tarifregion"
          value={tvlUniversityRegion}
          options={[
            { value: "WEST", label: "West" },
            { value: "EAST", label: "Ost" },
          ]}
          onChange={(tvlUniversityRegion) => updateTariffDraft({ tvlUniversityRegion })}
        />
      ) : null}
      {salaryMode === "TVAL_PFLEGE" ? (
        <ProfileChoice
          label="Arbeitsbereich"
          value={tvalWorkplace}
          options={TVAL_WORKPLACE_OPTIONS}
          onChange={(tvalWorkplace) => updateTariffDraft({ tvalWorkplace })}
        />
      ) : null}
      {salaryMode === "TVOED_P" || salaryMode === "TVOED_E" || salaryMode === "TVAOED_PFLEGE" ? (
        <>
          <ProfileChoice
            label="Einrichtung"
            value={sector}
            options={[
              { value: "BT_K", label: "Krankenhaus (BT-K)" },
              { value: "BT_B", label: "Pflegeeinrichtung (BT-B)" },
            ]}
            onChange={(sector) => updateTariffDraft({ sector, pFullTimeOverride: null })}
          />
          {salaryMode === "TVOED_P" || sector === "BT_K" ? (
            <ProfileChoice
              label="Tarifregion"
              value={tariffRegion}
              options={[
                { value: "KAV_BW", label: TARIFF_REGION_LABELS.KAV_BW },
                { value: "OTHER", label: TARIFF_REGION_LABELS.OTHER },
              ]}
              onChange={(tariffRegion) =>
                updateTariffDraft({ tariffRegion, pFullTimeOverride: null })
              }
            />
          ) : null}
        </>
      ) : null}
    </>
  );
  const tariffGrade = (
    <>
      {isTraining ? (
        <ProfileChoice
          label="Ausbildungsjahr"
          value={trainingYear}
          options={[1, 2, 3].map((value) => ({
            value: value as 1 | 2 | 3,
            label: `${value}. Ausbildungsjahr`,
          }))}
          onChange={(trainingYear) => updateTariffDraft({ trainingYear })}
        />
      ) : (
        <>
          <ProfileChoice
            label="Entgeltgruppe"
            value={confirmedGroups.includes(salaryMode) ? activeGroup : "UNSET"}
            options={groupValues.map((value) => ({
              value,
              label: value.replace("PUK", "P-UK"),
            }))}
            onChange={selectGroup}
          />
          <ProfileChoice
            label="Stufe"
            disabled={!confirmedGroups.includes(salaryMode)}
            value={activeLevel}
            options={activeLevels.map((value) => ({
              value,
              label: `Stufe ${value}`,
            }))}
            onChange={selectLevel}
          />
          {!confirmedGroups.includes(salaryMode) || activeLevel === "UNSET" ? (
            <InputInset>
              <Hint>
                Bitte wähle eine gültige Gruppe und Stufe für diesen Tarif. Es werden keine
                Ersatzwerte gespeichert.
              </Hint>
            </InputInset>
          ) : null}
        </>
      )}
    </>
  );
  const tariffTime = (
    <ProfileGroup title="Arbeitszeitbasis">
      <RowButton
        title="Deine Wochenstunden"
        subtitle={weeklyHours.trim() ? `${weeklyHours.trim()} Std.` : "–"}
      />
      {salaryMode === "TVH_KR" ? (
        <ProfileChoice
          label="Vollzeit laut Tarif"
          value={tvhFullTimeWeeklyMinutes}
          options={[
            { value: 2310, label: "38,5 Std." },
            { value: 2400, label: "40 Std." },
          ]}
          onChange={(tvhFullTimeWeeklyMinutes) => updateTariffDraft({ tvhFullTimeWeeklyMinutes })}
        />
      ) : (
        <RowButton title="Vollzeit laut Tarif" subtitle={`${fullTimeHours} Std.`} />
      )}
    </ProfileGroup>
  );
  return fromMore ? (
    <>
      <ProfileGroup title="Dein Tarif">
        {tariffChoice}
        {salaryMode !== "UNSET" ? tariffGrade : null}
      </ProfileGroup>
      <ProfileGroup title="Arbeitsbereich">
        {tariffIndustry}
        {tariffContext}
      </ProfileGroup>
      {salaryMode === "TVH_KR" ? tariffTime : null}
    </>
  ) : (
    <>
      <ProfileGroup title="Tarif">
        {tariffIndustry}
        {tariffChoice}
        {tariffContext}
      </ProfileGroup>
      {salaryMode !== "UNSET" ? (
        <ProfileGroup title={isTraining ? "Ausbildung" : "Eingruppierung"}>
          {tariffGrade}
        </ProfileGroup>
      ) : null}
      {salaryMode !== "UNSET" ? tariffTime : null}
    </>
  );
}
