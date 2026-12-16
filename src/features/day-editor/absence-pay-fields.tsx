import { quantityText } from "@/ui/quantity-text";
import type { ShiftEntry, UserProfile } from "@/domain/types";
import { useAbsencePayPreview } from "./use-absence-pay-preview";
import { useState } from "react";
import { absencePayTariffAt, type AbsencePayFacts } from "@/domain/absence-pay";
import { SPACING } from "@/theme/tokens";
import { usePalette } from "@/theme/palette";
import { Text } from "@/ui/text";
import { EntryEditGroup, EntryEditValueRow } from "./entry-edit-fields";

export function absencePayEditor(
  profile: UserProfile | null,
  date: string,
  type: string,
  value: AbsencePayFacts | null,
  original: ShiftEntry | null,
) {
  if (!profile || (type !== "VACATION" && type !== "SICK")) return undefined;
  if (!absencePayTariffAt(profile, date)) return undefined;
  return (
    <CalendarAbsencePay
      profile={profile}
      date={date}
      type={type}
      original={original}
      value={value}
    />
  );
}
function CalendarAbsencePay(props: Parameters<typeof useAbsencePayPreview>[0]) {
  const [open, setOpen] = useState(false);
  const preview = useAbsencePayPreview({ ...props, expanded: open });
  const palette = usePalette();
  const body = {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.sm,
    color: palette.textSecondary,
  };
  const emphasis = { ...body, color: palette.text, fontWeight: "600" as const };
  return (
    <EntryEditGroup>
      <EntryEditValueRow
        label={preview.label ?? "U/K-Aufschlag"}
        value={preview.value}
        expanded={preview.detail ? open : undefined}
        onPress={preview.detail ? () => setOpen((current) => !current) : undefined}
      />
      {preview.reason && <Text style={body}>{quantityText(preview.reason)}</Text>}
      {open && preview.detail && (
        <>
          {preview.comparison?.amount && (
            <>
              <Text style={emphasis}>
                Bei ungeplanten Überstunden ca. {preview.comparison.amount} brutto pro Tag
              </Text>
              <Text style={body}>
                Nur zum Vergleich. Der Betrag fließt nicht in die Gehaltsprognose ein.
              </Text>
            </>
          )}
          <Text style={body}>{preview.detail}</Text>
          {preview.comparison && (
            <>
              <Text style={emphasis}>Überstunden mit offener Dienstplanangabe</Text>
              <Text style={body}>{preview.comparison.services.join("\n")}</Text>
              <Text style={body}>
                Öffne den jeweiligen Dienst im Kalender und beantworte unter „Tariflich bestätigt“
                die Frage „Im Dienstplan vorgesehen?“.
              </Text>
            </>
          )}
        </>
      )}
    </EntryEditGroup>
  );
}
