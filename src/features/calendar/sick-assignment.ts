import {
  asSickOutage,
  canMarkSickOutage,
  isSickOutage,
  restoreSickOutage,
  SickConflictError,
} from "@/domain/sick-outage";
import type { CalendarEntry, SaveShiftInput, ShiftEntry } from "@/domain/types";

import { getSickAssignmentAlert } from "./sick-assignment-native-alert";
function isPlan(entry: SaveShiftInput) {
  return (
    canMarkSickOutage(entry.type) &&
    !entry.specialDuty &&
    !entry.allDay &&
    !!entry.startTime &&
    !!entry.endTime
  );
}

function planLabel(plan: SaveShiftInput) {
  return `${plan.title} · ${plan.startTime}–${plan.endTime}`;
}

async function confirmOutage(
  plans: readonly SaveShiftInput[],
  absence: SaveShiftInput,
  existingSick?: ShiftEntry,
  restore: readonly SaveShiftInput[] = [],
): Promise<SaveShiftInput | null> {
  const optionsForDay = [...plans, ...restore];
  const { Alert, Platform } = getSickAssignmentAlert();
  const date = absence.date.split("-").reverse().join(".");
  const details = [
    existingSick?.absencePay?.day === "FREE"
      ? "Der Tag ist als dienstfrei markiert. Mit der Zuordnung wird er zum geplanten Arbeitstag."
      : "",
    restore.length
      ? "Wähle den Dienst aus, für den du „Krank“ entfernen oder eintragen möchtest."
      : "Nur vollständig ausgefallene Dienste auswählen. Die geplante Zeit wird gutgeschrieben, Dienstzuschläge entfallen.",
    !restore.length && plans.length > 1 ? "Für einen weiteren Dienst „Krank“ erneut wählen." : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const selected = await new Promise<SaveShiftInput | null>((resolve) => {
    function present(index: number) {
      // Android supports at most three buttons including cancellation.
      const step = Platform.OS === "android" && optionsForDay.length > 2;
      const options = step ? [optionsForDay[index]] : optionsForDay;
      Alert.alert(
        `Krankheitsausfall am ${date}`,
        options.length === 1
          ? `${planLabel(options[0])}\n\n${details}`
          : restore.length
            ? details
            : `Welcher Dienst fällt aus?\n\n${details}`,
        [
          ...options.map((plan) => ({
            text: restore.length
              ? (restore.includes(plan) ? "Wiederherstellen · " : "Krank · ") + planLabel(plan)
              : options.length === 1
                ? "Als ausgefallen markieren"
                : planLabel(plan),
            onPress: () => resolve(plan),
          })),
          ...(step
            ? [
                {
                  text: "Nächster Dienst",
                  onPress: () => present((index + 1) % optionsForDay.length),
                },
              ]
            : []),
          { text: "Abbrechen", style: "cancel", onPress: () => resolve(null) },
        ],
        { cancelable: true, onDismiss: () => resolve(null) },
      );
    }
    present(0);
  });
  if (!selected || restore.includes(selected)) return selected;
  const outage = asSickOutage(selected);
  if (
    (absence.note && selected.note && absence.note !== selected.note) ||
    (absence.location &&
      selected.location &&
      JSON.stringify(absence.location) !== JSON.stringify(selected.location))
  ) {
    throw new SickConflictError(
      "Die Einträge haben unterschiedliche Notizen oder Orte. Prüfe sie bitte vor der Zuordnung.",
    );
  }
  return {
    ...outage,
    ...(existingSick && { id: existingSick.id, expectedRevision: existingSick.revision }),
    note: selected.note || absence.note || null,
    location: selected.location ?? absence.location ?? null,
    absencePay: {
      ...outage.absencePay!,
      ...absence.absencePay,
      day: "PAID",
      plannedShift: outage.absencePay!.plannedShift,
      sickRestore: outage.absencePay!.sickRestore,
    },
  };
}

/** Reuse one revision-checked record in either insertion order. */
export function resolveSickAssignment(
  input: SaveShiftInput,
  entries: readonly CalendarEntry[],
  mode: "insert" | "stamp" = "insert",
): SaveShiftInput | Promise<SaveShiftInput | null> {
  if (input.id || input.absencePay?.plannedShift) return input;
  const day = entries.filter(
    (entry): entry is ShiftEntry =>
      entry.kind === "SHIFT" && entry.date === input.date && entry.deletedAt === null,
  );
  const sick = day.filter((entry) => entry.type === "SICK");
  const standalone = sick.find((entry) => !isSickOutage(entry));
  if (input.type !== "SICK" && !sick.length) return input;
  // Only the stamp tool toggles. A linked absence always retains the planned shift.
  if (mode === "stamp" && input.type === "SICK" && sick.length && !standalone) {
    const restore = sick.map((entry) => ({
      ...restoreSickOutage(entry),
      expectedRevision: entry.revision,
    }));
    const plans = day
      .filter(isPlan)
      .map((entry) => ({ ...entry, expectedRevision: entry.revision }));
    return restore.length === 1 && !plans.length
      ? restore[0]
      : confirmOutage(plans, input, undefined, restore);
  }
  if (input.type === "VACATION" || day.some((entry) => entry.type === "VACATION"))
    throw new SickConflictError(
      "Urlaub und Krankheit überschneiden sich. Bitte prüfe zuerst den Urlaubseintrag.",
    );
  if (input.type !== "SICK" && !standalone && isPlan(input)) return input;
  if (
    day.some((entry) => entry.type !== "SICK" && !isPlan(entry)) ||
    (input.type !== "SICK" && !isPlan(input))
  )
    throw new SickConflictError(
      "Bitte prüfe den vorhandenen Eintrag. Nur reguläre Dienste mit Uhrzeiten können als ausgefallen markiert werden.",
    );
  if (input.type === "SICK") {
    if (standalone) throw new SickConflictError("Für diesen Tag ist bereits „Krank“ eingetragen.");
    const plans = day.filter(isPlan).map((plan) => ({ ...plan, expectedRevision: plan.revision }));
    if (!plans.length) {
      if (sick.length)
        throw new SickConflictError("Der Krankheitsausfall ist bereits eingetragen.");
      return input;
    }
    if (input.absencePay?.day === "FREE")
      throw new SickConflictError(
        "An diesem Tag ist ein Dienst eingetragen. Prüfe bitte, ob du dienstfrei hattest.",
      );
    return confirmOutage(plans, input);
  }
  if (
    !standalone ||
    day.length !== 1 ||
    standalone.absencePay?.plannedShift ||
    standalone.absencePay?.day === "UNPAID" ||
    standalone.absencePay?.day === "EXCUSED_UNPAID"
  )
    throw new SickConflictError("Bitte prüfe zuerst den vorhandenen Krank-Eintrag.");
  return confirmOutage([input], standalone, standalone);
}
