import type { MonthlyPayEstimate } from "./types";

export const TVOED_STANDBY_TABLE_MISSING =
  "Für Bereitschaftsdienste ab April 2027 liegt LUNA noch keine TVöD-Tabelle vor. Die Vergütung bleibt offen.";
export const TVOED_STANDBY_PERIOD_MISSING =
  "Für diesen Zeitraum liegt LUNA keine TVöD-Tabelle für Bereitschaftsdienste vor. Die Vergütung bleibt offen.";
export const TVOED_STANDBY_BASIS_MISSING =
  "Dein Stundensatz ist hinterlegt. Für die Berechnung fehlt LUNA noch die TVöD-Tarifgrundlage für diesen Zeitraum.";

export interface SpecialDutyReview {
  readonly shiftId: string;
  readonly date: string;
  readonly title: string;
  readonly message: string;
}

export function incompleteSpecialDuties(pay: MonthlyPayEstimate): readonly SpecialDutyReview[] {
  const seen = new Set<string>();
  return (pay.specialDutyBreakdowns ?? [])
    .filter((line) => {
      if (line.complete || seen.has(line.shiftId)) return false;
      seen.add(line.shiftId);
      return true;
    })
    .map((line) => ({
      shiftId: line.shiftId,
      date: line.date,
      title: line.title,
      message: line.notes[0] ?? "Prüfe die Abrechnungsangaben dieses Dienstes.",
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}
