import { isSickOutage } from "@/domain/sick-outage";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

import type { CalendarEntry } from "@/domain/types";
import { userFacingErrorMessage } from "@/domain/errors";
import { confirmDestructiveAction } from "@/ui/confirm-action";
import { deletionFeedback } from "@/ui/haptics";

function containsRevision(entries: readonly CalendarEntry[], target: CalendarEntry): boolean {
  return entries.some(
    ({ kind, id, revision }) =>
      kind === target.kind && id === target.id && revision === target.revision,
  );
}

export function usePopupEntryDeletion({
  entries,
  active,
  date,
  removeEntry,
}: {
  readonly entries: readonly CalendarEntry[];
  readonly active: boolean;
  readonly date: string;
  readonly removeEntry?: (entry: CalendarEntry) => Promise<void>;
}) {
  const [error, setError] = useState<{
    readonly entry: CalendarEntry;
    readonly message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ confirmed: boolean } | null>(null);
  const view = useMemo(() => ({ active, date }), [active, date]);
  const latest = useRef<{ view: typeof view; entries: readonly CalendarEntry[] } | null>(null);

  useLayoutEffect(() => {
    latest.current = { view, entries };
    return () => {
      latest.current = null;
    };
  }, [view, entries]);
  useEffect(() => setError(null), [view]);

  return {
    error: active ? error : null,
    busy,
    request(entry: CalendarEntry) {
      if (
        !active ||
        !removeEntry ||
        pending.current ||
        latest.current?.view !== view ||
        !containsRevision(latest.current.entries, entry)
      ) {
        return;
      }

      const request = { confirmed: false };
      pending.current = request;
      setBusy(true);
      setError(null);

      const finish = () => {
        if (pending.current !== request) return;
        pending.current = null;
        if (latest.current) setBusy(false);
      };

      const outage = isSickOutage(entry);
      confirmDestructiveAction({
        ...(outage && {
          confirmLabel: "Dienst wiederherstellen",
          message: "Der ursprünglich geplante Dienst wird wiederhergestellt.",
        }),
        title: outage
          ? "Krankheitsausfall entfernen?"
          : entry.kind === "APPOINTMENT"
            ? "Termin löschen?"
            : "Dienst löschen?",
        onCancel: () => {
          if (!request.confirmed) finish();
        },
        onConfirm: async () => {
          if (pending.current !== request || request.confirmed) return;
          const current = latest.current;
          if (current?.view !== view || !containsRevision(current.entries, entry)) {
            finish();
            return;
          }
          request.confirmed = true;
          try {
            await removeEntry(entry);
            deletionFeedback();
            if (latest.current?.view === view) {
              AccessibilityInfo.announceForAccessibility(
                outage ? "Dienst wiederhergestellt." : `${entry.title} gelöscht.`,
              );
            }
          } catch (reason) {
            if (latest.current?.view === view) {
              const message = userFacingErrorMessage(reason, "Löschen fehlgeschlagen.");
              setError({ entry, message });
              AccessibilityInfo.announceForAccessibility(message);
            }
          } finally {
            finish();
          }
        },
      });
    },
  };
}
