import { AnalysisCardWarning } from "@/features/analysis/analysis-card-warning";
import { CardSeparator } from "@/ui/design-system";
import { Fragment, useRef, useState } from "react";
import { router } from "expo-router";
import type { SpecialDutyReview } from "@/domain/special-duty-review";
import { formatDateTitle } from "@/engine/calendar";
import { dayEditorRoute } from "@/navigation/routes";
import { SelectionSheet } from "@/ui/selection-sheet";
import { SalaryNavigationRow } from "./salary-ui";
import { AnalysisValueRow } from "@/features/analysis/analysis-list-card";
import { usePalette } from "@/theme/palette";

/** The same compact recovery action in the overview, statement and annual reference. */
export function SpecialDutyReviewRow({
  duties,
  disabled = false,
  analysis = false,
  inline = false,
  footer = false,
}: {
  readonly duties: readonly SpecialDutyReview[];
  readonly disabled?: boolean;
  readonly analysis?: boolean;
  readonly inline?: boolean;
  readonly footer?: boolean;
}) {
  const palette = usePalette();
  const [open, setOpen] = useState(false);
  const pending = useRef<SpecialDutyReview | null>(null);
  const visit = (duty: SpecialDutyReview) =>
    router.push(dayEditorRoute(duty.date, "SHIFT", duty.shiftId, "BILLING"));
  if (!duties.length) return null;
  const countLabel = duties.length === 1 ? "1 Dienst prüfen" : `${duties.length} Dienste prüfen`;
  const review = () => (duties.length === 1 ? visit(duties[0]) : setOpen(true));
  const message = duties.length === 1 ? duties[0].message : countLabel;
  return (
    <>
      {footer ? (
        <AnalysisCardWarning
          testID="duty-review-footer"
          label={message}
          hint="Öffnet die betroffene Einstellung"
          onPress={review}
          disabled={disabled}
        />
      ) : inline ? (
        <AnalysisValueRow
          label={message}
          value=""
          icon="alert-circle-outline"
          iconColor={palette.danger}
          onPress={disabled ? undefined : review}
        />
      ) : analysis ? (
        <AnalysisValueRow
          label="Bereitschaft"
          value={countLabel}
          onPress={disabled ? undefined : review}
        />
      ) : (
        <SalaryNavigationRow
          title={`Bereitschaft · ${countLabel}`}
          disabled={disabled}
          onPress={review}
        />
      )}
      {open ? (
        <SelectionSheet
          luna
          useModalBottomInset
          cancelLabel="Schließen"
          title="Bereitschaft prüfen"
          visible
          onClose={() => {
            const duty = pending.current;
            pending.current = null;
            setOpen(false);
            if (duty) visit(duty);
          }}
        >
          {(dismiss) =>
            duties.map((duty, index) => (
              <Fragment key={duty.shiftId}>
                {index > 0 ? <CardSeparator visible /> : null}
                <SalaryNavigationRow
                  title={formatDateTitle(duty.date)}
                  subtitle={
                    duty.message.startsWith(duty.title + ":")
                      ? duty.message
                      : `${duty.title} · ${duty.message}`
                  }
                  onPress={() => {
                    if (pending.current) return;
                    pending.current = duty;
                    dismiss();
                  }}
                />
              </Fragment>
            ))
          }
        </SelectionSheet>
      ) : null}
    </>
  );
}
