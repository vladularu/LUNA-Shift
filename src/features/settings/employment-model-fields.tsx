import type {
  SaveProfileInput,
  UserProfile,
  TvoedAssignment,
  TvoedWorkplaceCoverage,
} from "@/domain/types";
import { CardSeparator, SectionHeader, SurfaceCard } from "@/ui/design-system";
import { Fragment } from "react";
import { View } from "react-native";
import { formatMonthTitle } from "@/engine/calendar";
import type { EmploymentModelReviewField } from "@/navigation/routes";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import Ionicons from "@/ui/icon";
import { ProfileChoice } from "./profile-selection";

export function employmentModelDraft(profile: UserProfile | null) {
  return {
    night: profile?.regularRotatingNightWork ?? null,
    sunday: profile?.sundayHolidayWorkEligible ?? null,
    recorded: profile?.allEmploymentWorkRecorded ?? null,
    coverage: profile?.workPattern?.workplaceCoverage ?? "UNKNOWN",
    assignment: profile?.workPattern?.assignment ?? "UNKNOWN",
  };
}
export type EmploymentModelDraft = ReturnType<typeof employmentModelDraft>;
export function employmentModelInput(
  profile: UserProfile | null,
  draft: Partial<EmploymentModelDraft>,
): Partial<SaveProfileInput> {
  const before = employmentModelDraft(profile);
  const model = { ...before, ...draft };
  return {
    regularRotatingNightWork: model.night,
    sundayHolidayWorkEligible: model.sunday,
    allEmploymentWorkRecorded: model.recorded,
    workPattern:
      profile && model.coverage === before.coverage && model.assignment === before.assignment
        ? (profile.workPattern ?? null)
        : { workplaceCoverage: model.coverage, assignment: model.assignment },
  };
}
const evidence = (value: boolean | null | undefined) =>
  value === undefined ? null : value === null ? "UNKNOWN" : value ? "YES" : "NO";
const bool = (value: string) => (value === "UNKNOWN" ? null : value === "YES");
const answers = [
  { value: "YES", label: "Ja" },
  { value: "NO", label: "Nein" },
  { value: "UNKNOWN", label: "Weiß ich nicht" },
];

export function employmentModelQuestions(
  value: Partial<EmploymentModelDraft>,
  onChange: (changes: Partial<EmploymentModelDraft>) => void,
) {
  return [
    {
      label: "Sonn- und Feiertagsarbeit",
      onboardingLabel: "Sonn- und Feiertagsarbeit erlaubt?",
      modalTitle: "Sonn- & Feiertage",
      selectionPrompt: "Ist Sonn- und Feiertagsarbeit für deine Tätigkeit erlaubt?",
      value: evidence(value.sunday),
      options: answers,
      onChange: (next: string) => onChange({ sunday: bool(next) }),
    },
    {
      label: "Regelmäßige Nacht- oder Wechselschicht",
      onboardingLabel: "Regelmäßig nachts oder in Wechselschicht?",
      modalTitle: "Schichtarbeit",
      selectionPrompt: "Arbeitest du regelmäßig nachts oder in Wechselschicht?",
      value: evidence(value.night),
      options: answers,
      onChange: (next: string) => onChange({ night: bool(next) }),
    },
    {
      label: "Arbeitsbereich rund um die Uhr",
      reviewField: "COVERAGE" as const,
      value: value.coverage ?? null,
      options: [
        { value: "AROUND_THE_CLOCK", label: "Ja, durchgehend 24/7" },
        { value: "NOT_AROUND_THE_CLOCK", label: "Nein" },
        { value: "UNKNOWN", label: "Weiß ich nicht" },
      ],
      onChange: (next: string) => onChange({ coverage: next as TvoedWorkplaceCoverage }),
    },
    {
      label: "Zuordnung zum Schichtmodell",
      reviewField: "ASSIGNMENT" as const,
      value: value.assignment ?? null,
      options: [
        { value: "PERMANENT", label: "Dauerhaft" },
        { value: "TEMPORARY", label: "Gelegentlich" },
        { value: "UNKNOWN", label: "Weiß ich nicht" },
      ],
      onChange: (next: string) => onChange({ assignment: next as TvoedAssignment }),
    },
  ];
}

export function EmploymentModelFields({
  value,
  onChange,
  review,
}: {
  readonly value: EmploymentModelDraft;
  readonly onChange: (next: EmploymentModelDraft) => void;
  readonly review?: { readonly month: string; readonly focus: EmploymentModelReviewField };
}) {
  const palette = usePalette();
  const questions = employmentModelQuestions(value, (changes) =>
    onChange({ ...value, ...changes }),
  );
  return (
    <>
      <SectionHeader
        title="Arbeitsmodell"
        caption={
          review
            ? `Angaben zur Zulage für ${formatMonthTitle(review.month)}`
            : "Grundlage für Sollzeit, Schichtzulagen und Arbeitszeitprüfung."
        }
      />
      <SurfaceCard>
        {questions.map((question, index) => {
          const highlighted =
            review !== undefined &&
            review.focus === question.reviewField &&
            (question.value == null || question.value === "UNKNOWN");
          return (
            <Fragment key={question.label}>
              {index > 0 ? <CardSeparator /> : null}
              <View
                testID={highlighted ? `employment-model-open-${review.focus}` : undefined}
                style={
                  highlighted
                    ? { backgroundColor: palette.danger + "12", paddingLeft: SPACING.md }
                    : undefined
                }
              >
                <ProfileChoice
                  label={question.label}
                  modalTitle={question.modalTitle}
                  selectionPrompt={question.selectionPrompt}
                  value={question.value ?? "UNKNOWN"}
                  options={question.options}
                  onChange={question.onChange}
                />
                {highlighted ? (
                  <View
                    pointerEvents="none"
                    style={{ position: "absolute", left: SPACING.xxs, top: SPACING.lg }}
                  >
                    <Ionicons
                      name="alert-circle-outline"
                      color={palette.danger}
                      size={16}
                      accessibilityElementsHidden
                    />
                  </View>
                ) : null}
              </View>
            </Fragment>
          );
        })}
        <CardSeparator />
        <ProfileChoice
          label="Alle Arbeitszeiten einschließlich Nebenjob erfasst"
          modalTitle="Arbeitszeiten"
          selectionPrompt="Hast du alle Arbeitszeiten einschließlich Nebenjob erfasst?"
          value={evidence(value.recorded) ?? "UNKNOWN"}
          options={answers}
          onChange={(next) => onChange({ ...value, recorded: bool(next) })}
        />
      </SurfaceCard>
    </>
  );
}
