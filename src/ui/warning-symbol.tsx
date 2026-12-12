import { View } from "react-native";
import { usePalette } from "@/theme/palette";
import { RADII } from "@/theme/tokens";
import Ionicons from "@/ui/icon";

export const WARNING_ICON = "alert-circle-outline";

// The surrounding control announces the specific problem and its severity.
export function WarningSymbol({
  size = 24,
  testID = "warning-symbol",
}: {
  readonly size?: number;
  readonly testID?: string;
}) {
  const palette = usePalette();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: RADII.pill,
        backgroundColor: palette.warning,
      }}
    >
      <Ionicons name={WARNING_ICON} size={Math.round((size * 15) / 24)} color={palette.onDanger} />
    </View>
  );
}
