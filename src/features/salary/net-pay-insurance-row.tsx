import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { LunaChoiceMenu } from "@/ui/luna-choice-menu";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";

export function InsuranceTypeRow<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly disabled: boolean;
  readonly onChange: (value: T) => void;
}) {
  const { width, fontScale } = useLunaWindowDimensions();
  const available = width / fontScale;
  const small = available < 356;
  const narrow = available < 391;
  // Use one native menu label for drawing, hit testing and the iOS highlight.
  return (
    <LunaChoiceMenu
      compact
      label={label}
      value={value}
      options={options}
      disabled={disabled}
      insuranceRow={{
        size:
          (small
            ? TYPOGRAPHY.label.fontSize
            : narrow
              ? TYPOGRAPHY.compact.fontSize
              : TYPOGRAPHY.body.fontSize) * fontScale,
        inset: small ? SPACING.sm : narrow ? SPACING.md : SPACING.inset,
        spacing: small ? SPACING.xxs : narrow ? SPACING.xs : SPACING.sm,
      }}
      onChange={(next) => {
        if (next !== value) onChange(next);
      }}
    />
  );
}
