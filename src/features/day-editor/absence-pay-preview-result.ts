import type { UserProfile } from "@/domain/types";
import { netPayEuro } from "@/features/salary/net-pay-format";

export interface DayPreview {
  readonly comparison?: { readonly services: readonly string[]; readonly amount?: string };
  readonly value: string;
  readonly label?: string;
  readonly reason?: string;
  readonly detail?: string;
}

// A reference month may still be governed by an earlier agreement.
export function supportsAbsencePreview(profile: UserProfile): boolean {
  return !(
    profile.salaryBasisConflict ||
    profile.tvUkNursingTariff ||
    profile.ownRemuneration ||
    profile.employmentTimeline?.some(
      ({ employment, data: { selection } }) =>
        employment?.tvUkNursingTariff ||
        employment?.ownRemuneration ||
        selection.kind === "own-configured" ||
        (selection.kind === "tariff" && selection.packageId === "tv-uk-nursing"),
    )
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function cents(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

const statuses = new Set([
  "Eingabe prüfen",
  "Kein Aufschlag",
  "Testmonat",
  "Offen",
  "Unbezahlt",
  "Im Monatsgehalt",
]);

export function absencePreviewResult(raw: unknown, expanded: boolean): DayPreview | null {
  if (!record(raw)) return null;
  const { value, dailyRateCents, manual, label, reason, detail, comparison } = raw;
  if (
    (label !== undefined && label !== "Ausbildungsentgelt") ||
    (detail !== undefined && !text(detail)) ||
    (reason !== undefined && !text(reason))
  )
    return null;
  if (value === undefined) {
    if (
      !cents(dailyRateCents) ||
      typeof manual !== "boolean" ||
      comparison !== undefined ||
      label !== undefined ||
      reason !== undefined
    )
      return null;
    return { value: (manual ? "" : "ca. ") + netPayEuro(dailyRateCents), detail };
  }
  if (
    !text(value) ||
    !statuses.has(value) ||
    (value !== "Offen" &&
      (label !== undefined) !== (value === "Unbezahlt" || value === "Im Monatsgehalt")) ||
    dailyRateCents !== undefined ||
    manual !== undefined ||
    (value === "Offen") !== (reason !== undefined)
  )
    return null;
  if (comparison === undefined) return { value, label, reason, detail };
  if (!expanded || !detail || label || value !== "Offen" || !record(comparison)) return null;
  const { services, amountCents } = comparison;
  if (
    !Array.isArray(services) ||
    !services.length ||
    !services.every(text) ||
    (amountCents !== undefined && !cents(amountCents))
  )
    return null;
  return {
    value,
    reason,
    detail,
    comparison: {
      services,
      amount: amountCents === undefined ? undefined : netPayEuro(amountCents),
    },
  };
}
