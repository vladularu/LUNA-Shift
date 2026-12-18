import { memo, type ReactNode } from "react";

/** Keep the actual previous screen visible underneath the native interactive pop. */
function ReportScene({ children }: { readonly focused: boolean; readonly children: ReactNode }) {
  return children;
}

export const AnalysisScene = memo(
  ReportScene,
  (previous, next) => !next.focused || previous.children === next.children,
);
