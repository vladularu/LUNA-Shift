import { createContext, useMemo, type ReactNode } from "react";
import type { ShiftTemplate } from "@/domain/types";
import { resolveSickHeader } from "./calendar-shift-header";

// Match the editor's first active regular template and built-in fallback. The
// underlying shift keeps its own template, times and color for the second row.
export const SickOutageTemplate = createContext(resolveSickHeader([]));

export function SickOutageTemplateProvider({
  templates,
  children,
}: {
  templates: readonly ShiftTemplate[];
  children: ReactNode;
}) {
  const header = useMemo(() => resolveSickHeader(templates), [templates]);
  return <SickOutageTemplate value={header}>{children}</SickOutageTemplate>;
}
