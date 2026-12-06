import type { SaveProfileInput, UserProfile } from "@/domain/types";
import {
  captureEmploymentProfile,
  employmentTimelineKey,
  type EmploymentProfileData,
} from "@/domain/employment-history";

const ordered = (value: unknown) =>
  JSON.stringify(value, (_key, child: unknown) =>
    child !== null && typeof child === "object" && !Array.isArray(child)
      ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a.localeCompare(b)))
      : child,
  );
export function employmentChangedFields(before: SaveProfileInput, after: SaveProfileInput) {
  const a = captureEmploymentProfile(before),
    b = captureEmploymentProfile(after);
  return (Object.keys(a) as (keyof EmploymentProfileData)[]).filter(
    (key) => ordered(a[key]) !== ordered(b[key]),
  );
}

export function employmentUndoInput(before: UserProfile, saved: UserProfile): SaveProfileInput {
  return {
    ...before,
    validity: {
      effectiveFrom: null,
      baseline: captureEmploymentProfile(saved),
      expectedProfileUpdatedAt: saved.updatedAt,
      expectedTimeline: employmentTimelineKey(saved.employmentTimeline ?? []),
      restoreTimeline: before.employmentTimeline ?? [],
    },
  };
}
