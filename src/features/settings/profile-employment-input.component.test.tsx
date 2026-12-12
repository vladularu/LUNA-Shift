import { describe, expect, it } from "@jest/globals";

import type { UserProfile } from "@/domain/types";

import { employmentModelDraft } from "./employment-model-fields";
import { ownRemunerationDraft } from "./own-remuneration-form";
import { buildProfileEmploymentInput, validateEmploymentDraft } from "./profile-employment-input";
import { settingsFormValues } from "./settings-form-values";

describe("profile employment input", () => {
  it("checks an unconfirmed tariff group before evaluating the fields", () => {
    const draft = {
      section: "EMPLOYMENT",
      editWork: true,
      work: { weeklyHours: "90" },
      salary: {
        salaryMode: "TVH_KR",
        tariffTouched: true,
        isTraining: false,
        confirmedGroups: [],
        activeLevel: "UNSET",
        activeLevels: [2, 3, 4, 5, 6],
        ownDraft: ownRemunerationDraft(),
        manualMonthlyGross: "",
        trainingYear: "UNSET",
      },
    } as const;

    expect(validateEmploymentDraft(draft)).toEqual({
      error:
        "Bitte eine gültige Entgeltgruppe für den gewählten Tarif wählen. Gruppe und Stufe werden nicht automatisch ersetzt.",
      fieldErrors: null,
    });

    const confirmedDraft = {
      ...draft,
      salary: { ...draft.salary, confirmedGroups: ["TVH_KR"] },
    } as const;
    const weeklyHoursError = "Die Wochenarbeitszeit muss zwischen 1 und 80 Stunden liegen.";
    expect(validateEmploymentDraft(confirmedDraft)).toEqual({
      error: weeklyHoursError,
      fieldErrors: { weeklyHours: weeklyHoursError, manualMonthlyGross: null },
    });
    expect(validateEmploymentDraft({ ...confirmedDraft, work: { weeklyHours: "39" } })).toEqual({
      error: "Bitte eine gültige Stufe für die gewählte Gruppe wählen.",
      fieldErrors: { weeklyHours: null, manualMonthlyGross: null },
    });
  });

  it("checks the full-time limit on the selected effective date when finalizing", () => {
    const profile: UserProfile = {
      federalState: "SN",
      holidayRegion: "NONE",
      weeklyMinutes: 2400,
      timeZone: "Europe/Berlin",
      tariff: null,
      tvlKrTariff: { payGroup: "KR8", payLevel: 4, universityRegion: "EAST" },
      regularRotatingNightWork: null,
      sundayHolidayWorkEligible: null,
      allEmploymentWorkRecorded: null,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    };
    const previousDate = "2026-10-01";
    const currentDate = "2027-01-05";
    const initialValues = settingsFormValues(profile, currentDate);
    const draft = {
      profile,
      editWork: false,
      editModel: false,
      initialValues,
      work: { ...initialValues, model: employmentModelDraft(profile) },
      salary: {
        ...initialValues,
        ownDraft: ownRemunerationDraft(),
        tariffTouched: true,
        fullTimeForDate: (date: string) => (date === previousDate ? 2400 : 2310),
        payLevel: 5 as const,
      },
    };
    expect(buildProfileEmploymentInput(draft, currentDate, false).tvlKrTariff).toEqual({
      payGroup: "KR8",
      payLevel: 5,
      universityRegion: "EAST",
    });
    expect(buildProfileEmploymentInput(draft, previousDate, true).weeklyMinutes).toBe(2400);
    expect(() => buildProfileEmploymentInput(draft, currentDate, true)).toThrow(
      "Deine Wochenstunden liegen über der tariflichen Vollzeit. Bitte deine Angaben prüfen.",
    );
  });

  it("preserves the hidden workplace and salary data on a work-only edit", () => {
    const profile: UserProfile = {
      federalState: "SN",
      holidayRegion: "NONE",
      weeklyMinutes: 2400,
      timeZone: "Europe/Berlin",
      tariff: null,
      tvalPflegeTariff: {
        trainingYear: 2,
        universityRegion: "EAST",
        employerScope: "SECTION_43",
      },
      regularRotatingNightWork: null,
      sundayHolidayWorkEligible: null,
      allEmploymentWorkRecorded: null,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    };
    const date = "2026-10-01";
    const initialValues = settingsFormValues(profile, date);
    const input = buildProfileEmploymentInput(
      {
        profile,
        editWork: true,
        editModel: true,
        initialValues,
        work: { ...initialValues, model: employmentModelDraft(profile), weeklyHours: "38,5" },
        salary: {
          ...initialValues,
          ownDraft: ownRemunerationDraft(),
          tariffTouched: false,
          fullTimeForDate: () => 2400,
        },
      },
      date,
      true,
    );
    expect(input.weeklyMinutes).toBe(2310);
    expect(input.tvalPflegeTariff).toBe(profile.tvalPflegeTariff);
  });
});
