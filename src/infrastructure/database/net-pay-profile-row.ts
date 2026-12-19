import { Temporal } from "@js-temporal/polyfill";
import {
  validateMonthlyNetPaySettings,
  type SavedMonthlyNetPaySettings,
} from "@/domain/net-pay-profile";

export const NET_PAY_PROFILE_COLUMNS = [
  "month",
  "settings_json",
  "revision",
  "created_at",
  "updated_at",
] as const;

export function mapNetPayProfileRow(value: unknown): SavedMonthlyNetPaySettings {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Ungültiges gespeichertes Netto-Profil.");
  const row = value as Record<string, unknown>;
  if (
    Object.keys(row).length !== NET_PAY_PROFILE_COLUMNS.length ||
    !NET_PAY_PROFILE_COLUMNS.every((key) => Object.hasOwn(row, key)) ||
    typeof row.settings_json !== "string" ||
    !Number.isSafeInteger(row.revision) ||
    (row.revision as number) < 1 ||
    typeof row.created_at !== "string" ||
    typeof row.updated_at !== "string"
  )
    throw new Error("Ungültiges gespeichertes Netto-Profil.");
  const settings = validateMonthlyNetPaySettings(JSON.parse(row.settings_json));
  if (settings.month !== row.month)
    throw new Error("Monatsbindung des Netto-Profils ist ungültig.");
  const createdAt = Temporal.Instant.from(row.created_at);
  const updatedAt = Temporal.Instant.from(row.updated_at);
  if (Temporal.Instant.compare(createdAt, updatedAt) > 0)
    throw new Error("Zeitfolge des Netto-Profils ist ungültig.");
  return Object.freeze({
    settings,
    revision: row.revision as number,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}
