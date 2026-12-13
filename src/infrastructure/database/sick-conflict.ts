import type { SQLiteDatabase } from "expo-sqlite";
import { canMarkSickOutage, SickConflictError } from "@/domain/sick-outage";

import type { SaveShiftInput } from "@/domain/types";
import type { AbsencePayFacts } from "@/domain/absence-pay";
import type { ShiftRow } from "./calendar-entry-row";

type Plan = { startTime: string; endTime: string };
function overlaps(a: Plan, b: Plan) {
  // Both intervals start on the same calendar date. Overnight shifts end on the following day.
  return (
    (a.endTime < a.startTime || a.endTime > b.startTime) &&
    (b.endTime < b.startTime || b.endTime > a.startTime)
  );
}

export async function checkSickConflict(db: SQLiteDatabase, input: SaveShiftInput) {
  const sick = input.type === "SICK";
  if (!sick && (input.specialDuty || !canMarkSickOutage(input.type))) return;
  const plan = input.absencePay?.sickRestore ? input.absencePay.plannedShift : null;
  const rows = await db.getAllAsync<
    Pick<
      ShiftRow,
      "id" | "type" | "all_day" | "template_id" | "start_time" | "end_time" | "absence_pay_json"
    >
  >(
    `SELECT id,type,all_day,template_id,start_time,end_time,absence_pay_json FROM shift_entries
     WHERE date=? AND deleted_at IS NULL AND (type='SICK' OR
       (?=1 AND special_duty_json IS NULL))`,
    input.date,
    sick ? 1 : 0,
  );
  const preservingSick = sick && !plan && rows.some((r) => r.id === input.id && r.type === "SICK");
  for (const row of rows) {
    if (row.id === input.id) continue;
    const facts = row.absence_pay_json
      ? (JSON.parse(row.absence_pay_json) as AbsencePayFacts)
      : null;
    const other = facts?.sickRestore ? facts.plannedShift : null;
    if (
      (!sick && input.allDay) ||
      (row.type !== "SICK" && row.all_day) ||
      facts?.sickRestore?.allDayPlan ||
      input.absencePay?.sickRestore?.allDayPlan
    ) {
      throw new SickConflictError(
        "Bitte prüfe den ganztägigen Eintrag, bevor du einen weiteren Dienst oder Krankheitsausfall einträgst.",
      );
    }
    if (sick && row.type === "SICK" && (!plan || !other)) {
      if (preservingSick && !other) continue;
      throw new SickConflictError(
        "Für diesen Tag ist bereits ein Krankheitsausfall oder Krank-Eintrag vorhanden.",
      );
    }
    if (!plan && !other) {
      if (!preservingSick)
        throw new SickConflictError(
          sick
            ? "Öffne den geplanten Dienst und aktiviere „Krankheitsausfall“."
            : "An diesem Tag steht bereits „Krank“. Prüfe den Eintrag, bevor du einen Dienst hinzufügst.",
        );
      continue;
    }
    const a = plan ?? { startTime: input.startTime!, endTime: input.endTime! };
    const b = other ?? { startTime: row.start_time!, endTime: row.end_time! };
    if ((input.templateId && input.templateId === row.template_id) || overlaps(a, b)) {
      throw new SickConflictError(
        "Dieser Dienst überschneidet sich mit einem Krankheitsausfall. Bitte bearbeite den vorhandenen Eintrag.",
      );
    }
  }
}
