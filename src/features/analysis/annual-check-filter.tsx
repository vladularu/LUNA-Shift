import { StyleSheet } from "react-native";
import { LiquidTrack } from "@/ui/liquid-track";
import { GlassSurface } from "@/ui/glass-surface";
import { Text } from "@/ui/text";
import { selectionFeedback } from "@/ui/haptics";
import { usePalette } from "@/theme/palette";
import { SELECTION_METRICS, CORNER_CURVE, RADII } from "@/theme/tokens";
import { TYPOGRAPHY, TEXT_MAX_SCALE } from "@/theme/typography";
import type { YearFilter } from "./annual-check-split";
const filters = [
  ["all", "Alle"],
  ["statutory", "Gesetz"],
  ["tariff", "Tarif"],
  ["workplace", "Betrieb"],
] as const;
export function AnnualCheckFilter({
  area,
  onChange,
}: {
  readonly area: YearFilter;
  readonly onChange: (v: YearFilter) => void;
}) {
  const p = usePalette();
  const index = filters.findIndex(([id]) => area === id);
  const inset = SELECTION_METRICS.trackInset;
  return (
    <LiquidTrack
      track={{
        accessibilityRole: "tablist",
        accessibilityLabel: "Monatsprüfungen filtern",
        style: { paddingVertical: inset, borderCurve: CORNER_CURVE, borderRadius: RADII.pill },
      }}
      background={
        <GlassSurface
          style={StyleSheet.absoluteFill}
          fill={p.selectionTrack}
          pointerEvents="none"
        />
      }
      insetX={inset}
      insetY={inset}
      color={p.selectionContrastSurface}
      live
      index={index}
      choices={filters.map(([id, label], i) => ({
        id,
        accessibilityRole: "tab",
        accessibilityState: { selected: i === index },
        accessibilityLabel: id === "workplace" ? "Betriebshinweise" : label,
      }))}
      optionStyle={{ flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center" }}
      label={(i, active) => (
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{
            ...TYPOGRAPHY.caption,
            textAlign: "center",
            fontWeight: "600",
            color: active ? p.selectionContrastText : p.text,
          }}
        >
          {filters[i][1]}
        </Text>
      )}
      onSelect={(i) => {
        selectionFeedback();
        onChange(filters[i][0]);
      }}
    />
  );
}
