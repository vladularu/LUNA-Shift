import type { ComponentProps } from "react";

import { usePalette } from "@/theme/palette";
import { ACTION_METRICS } from "@/theme/tokens";
import { GlassActionButton } from "./glass-action-button";
import Icon from "./icon";

export function GlassIconButton({
  label,
  iconName,
  onPress,
  disabled = false,
  testID,
}: {
  readonly label: string;
  readonly iconName: ComponentProps<typeof Icon>["name"];
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly testID?: string;
}) {
  const palette = usePalette();
  return (
    <GlassActionButton
      iconOnly
      label={label}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      surfaceTestID={testID ? `${testID}-surface` : undefined}
      icon={
        <Icon
          name={iconName}
          size={ACTION_METRICS.iconSize}
          color={palette.text}
          accessibilityElementsHidden
        />
      }
    />
  );
}
