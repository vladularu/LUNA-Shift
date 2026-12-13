import { Alert } from "react-native";
import { isSickOutage, restoreSickOutage } from "@/domain/sick-outage";
import type { CalendarEntry, SaveShiftInput } from "@/domain/types";

export function removeOrRestore(
  removeEntry: (entry: CalendarEntry) => Promise<void>,
  upsertShift: (input: SaveShiftInput) => Promise<unknown>,
) {
  return async (entry: CalendarEntry) => {
    if (entry.kind === "SHIFT" && isSickOutage(entry)) {
      await upsertShift({ ...restoreSickOutage(entry), expectedRevision: entry.revision });
    } else await removeEntry(entry);
  };
}

export function confirmEntryRemoval(entry: CalendarEntry, isSeries: boolean, onPress: () => void) {
  const shift = entry.kind === "SHIFT";
  const restore = isSickOutage(entry);
  const title = restore
    ? "Krankheitsausfall entfernen?"
    : shift
      ? "Dienst löschen?"
      : isSeries
        ? "Terminserie löschen?"
        : "Termin löschen?";
  const message = restore
    ? "Der ursprünglich geplante Dienst wird wiederhergestellt."
    : shift
      ? "Dieser Dienst wird aus dem Kalender entfernt."
      : isSeries
        ? "Alle Termine dieser Serie werden gelöscht."
        : "Dieser Termin wird aus dem Kalender entfernt.";
  Alert.alert(title, message, [
    { text: "Abbrechen", style: "cancel" },
    restore
      ? { text: "Dienst wiederherstellen", onPress }
      : { text: "Löschen", style: "destructive", onPress },
  ]);
}
