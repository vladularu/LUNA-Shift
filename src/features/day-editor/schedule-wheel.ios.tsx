import { Host, Picker, Text } from "@expo/ui/swift-ui";
import { clipped, labelsHidden, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";
import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { usePalette } from "@/theme/palette";
import { ScheduleCard, type WheelColumnProps } from "./schedule-controls";

export function WheelCard({ children }: { readonly children: ReactNode }) {
  return (
    <ScheduleCard>
      <View style={styles.row}>{children}</View>
    </ScheduleCard>
  );
}

const modifiers = [pickerStyle("wheel"), labelsHidden(), clipped()];

export function WheelColumn<T extends string | number>({
  accessibilityLabel,
  options,
  value,
  onChange,
}: WheelColumnProps<T>) {
  const palette = usePalette();
  // Keep the 366 reminder rows stable while either picker settles.
  const rows = useMemo(
    () =>
      options.map((option) => (
        <Text key={option.value} modifiers={[tag(option.value)]}>
          {option.label}
        </Text>
      )),
    [options],
  );
  return (
    <Host style={styles.column} colorScheme={palette.dark ? "dark" : "light"}>
      <Picker<T>
        testID={`schedule-wheel:${accessibilityLabel}`}
        label={accessibilityLabel}
        selection={value}
        modifiers={modifiers}
        onSelectionChange={(next) => {
          // The system picker already provides selection haptics.
          if (next !== value && options.some((option) => option.value === next)) onChange(next);
        }}
      >
        {rows}
      </Picker>
    </Host>
  );
}

const styles = StyleSheet.create({
  row: { height: 220, flexDirection: "row" },
  column: { flex: 1, minWidth: 0, overflow: "hidden" },
});
