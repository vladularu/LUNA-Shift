import { Field } from "@/ui/form-controls";
import { SelectionControl } from "@/ui/selection-control";

import { ManualSalaryExtras } from "./manual-salary-extras";
import { InputInset, ProfileGroup } from "./profile-editor-layout";
import type { ProfileSalary } from "./use-profile-salary";

export function ProfileManualSalaryFields({
  salary,
  saving,
}: {
  readonly salary: ProfileSalary;
  readonly saving: boolean;
}) {
  const {
    ownDraft,
    setOwnDraft,
    manualMonthlyGross,
    manualMonthlyGrossRef,
    manualMonthlyGrossError,
    changeManualBaseKind,
    changeManualMonthlyGross,
  } = salary;
  return (
    <>
      <ProfileGroup title="Eigenes Brutto">
        <InputInset>
          <SelectionControl
            highContrast
            centered
            density="compact"
            accessibilityLabel="Bezahlung"
            disabled={saving}
            value={ownDraft.baseKind}
            items={[
              { value: "hourly", label: "Stündlich" },
              { value: "monthly", label: "Monatlich" },
            ]}
            onChange={changeManualBaseKind}
          />
        </InputInset>
        <InputInset>
          <Field
            inputRef={manualMonthlyGrossRef}
            error={manualMonthlyGrossError}
            editable={!saving}
            numberEditor={{
              unit: "€",
              period: ownDraft.baseKind === "hourly" ? "pro Stunde" : "pro Monat",
            }}
            keyboardType="decimal-pad"
            label={
              ownDraft.baseKind === "hourly"
                ? "Bruttostundenlohn in Euro"
                : ownDraft.premiums.length || ownDraft.allowances.length
                  ? "Monatsbrutto ohne diese Zuschläge und Zulagen"
                  : "Monatliches Brutto in Euro"
            }
            value={manualMonthlyGross}
            onChangeText={changeManualMonthlyGross}
          />
        </InputInset>
      </ProfileGroup>
      <ManualSalaryExtras draft={ownDraft} disabled={saving} onChange={setOwnDraft} />
    </>
  );
}
