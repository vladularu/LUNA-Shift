import { createContext, useMemo, type ReactNode } from "react";
import type { ShiftTemplate } from "@/domain/types";
import { resolveShiftTypePreset } from "@/features/day-editor/shift-type-preset";

// Match the editor's first active regular template and built-in fallback. The
// underlying shift keeps its own template, times and color for the second row.
export const SickOutageTemplate = createContext(resolveShiftTypePreset("SICK", []));

export function SickOutageTemplateProvider({
  templates,
  children,
}: {
  templates: readonly ShiftTemplate[];
  children: ReactNode;
}) {
  const preset = useMemo(() => resolveShiftTypePreset("SICK", templates), [templates]);
  return <SickOutageTemplate value={preset}>{children}</SickOutageTemplate>;
}
