import { GlassIconButton } from "./glass-icon-button";

export function GlassBackButton({
  label = "Zurück",
  onPress,
  disabled = false,
  testID,
}: {
  readonly label?: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly testID?: string;
}) {
  return (
    <GlassIconButton
      label={label}
      iconName="chevron-back"
      onPress={onPress}
      disabled={disabled}
      testID={testID}
    />
  );
}
