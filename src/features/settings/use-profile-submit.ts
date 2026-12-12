import { useRef, useState } from "react";

import { usePflegeShiftProfile } from "@/application/pflegeshift-provider";
import { userFacingErrorMessage } from "@/domain/errors";
import type { UserProfile } from "@/domain/types";
import { requireProfileText } from "@/domain/validation";
import { focusInvalidField } from "@/ui/form-validation";

import type { ProfileIdentity, ProfileWork, SettingsSection } from "./profile-editor-draft";
import { buildProfileEmploymentInput, validateEmploymentDraft } from "./profile-employment-input";
import type { EmploymentSaveFlow } from "./profile-validity";
import type { SettingsFormValues } from "./settings-form-values";
import { useProfileLeaveGuard } from "./use-profile-leave-guard";
import type { ProfileSalary } from "./use-profile-salary";

export function useProfileSubmit({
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
}: {
  readonly profile: UserProfile;
  readonly section: SettingsSection;
  readonly editWork: boolean;
  readonly editModel: boolean;
  readonly initialValues: SettingsFormValues;
  readonly flow: EmploymentSaveFlow;
  readonly identity: ProfileIdentity;
  readonly work: ProfileWork;
  readonly salary: ProfileSalary;
  readonly dirty: boolean;
}) {
  const { updateProfile } = usePflegeShiftProfile();
  const [identitySaving, setIdentitySaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const saving = identitySaving || flow.saving;
  const leave = useProfileLeaveGuard(dirty, saving);

  async function submit(onSaved?: () => void) {
    if (busyRef.current) return;
    if (section === "PERSONAL" || section === "EMPLOYER") {
      try {
        const name =
          section === "PERSONAL"
            ? requireProfileText(identity.displayName, "Name", 80)
            : profile.displayName;
        const employer = requireProfileText(identity.employerName, "Arbeitgeber", 160);
        busyRef.current = true;
        setIdentitySaving(true);
        setError(null);
        await updateProfile({ ...profile, displayName: name, employerName: employer });
        leave.saved(onSaved);
      } catch (submitError) {
        busyRef.current = false;
        setError(userFacingErrorMessage(submitError, "Profil konnte nicht gespeichert werden."));
      } finally {
        setIdentitySaving(false);
      }
      return;
    }

    const validation = validateEmploymentDraft({ section, editWork, work, salary });
    const { error: validationError, fieldErrors } = validation;
    if (fieldErrors) {
      work.setWeeklyHoursError(fieldErrors.weeklyHours);
      salary.setManualMonthlyGrossError(fieldErrors.manualMonthlyGross);
    }
    if (validationError) {
      // The field renders and announces its own error. Do not retain a second
      // copy in the form footer after the user edits the field.
      setError(
        fieldErrors?.weeklyHours || fieldErrors?.manualMonthlyGross ? null : validationError,
      );
      if (fieldErrors?.weeklyHours) focusInvalidField(work.weeklyHoursRef, fieldErrors.weeklyHours);
      else if (fieldErrors?.manualMonthlyGross)
        focusInvalidField(salary.manualMonthlyGrossRef, fieldErrors.manualMonthlyGross);
      return;
    }

    try {
      setError(null);
      flow.request((referenceDate, final) =>
        buildProfileEmploymentInput(
          { profile, editWork, editModel, initialValues, work, salary },
          referenceDate,
          final,
        ),
      );
    } catch (submitError) {
      setError(userFacingErrorMessage(submitError, "Speichern fehlgeschlagen."));
    }
  }

  return { submit, saving, busyRef, error };
}
