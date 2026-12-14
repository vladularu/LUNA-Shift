import type { ShiftEntry, ShiftTemplate } from "@/domain/types";
import { resolveShiftTypePreset } from "@/features/day-editor/shift-type-preset";
import { accessibleChipBackgroundColor } from "@/theme/color-contrast";
import { shiftDisplayColor } from "@/theme/shift-colors";

export type SickShiftHeader = Pick<ShiftEntry, "title" | "color" | "symbol">;

export function resolveSickHeader(templates: readonly ShiftTemplate[]): SickShiftHeader {
  const { title, color, symbol } = resolveShiftTypePreset("SICK", templates);
  return { title, color, symbol };
}

export function calendarSymbolColor(color: string, pastelColors?: boolean) {
  return accessibleChipBackgroundColor(shiftDisplayColor(color, pastelColors));
}
