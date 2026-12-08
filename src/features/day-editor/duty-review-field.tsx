import { createContext, use, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { View } from "react-native";
import { RADII } from "@/theme/tokens";
import { usePalette } from "@/theme/palette";
import Ionicons from "@/ui/icon";

export type DutyReviewField =
  | "ASSESSMENT"
  | "TARIFF"
  | "LEVEL"
  | "SEQUENCE"
  | "GROUP"
  | "RATE"
  | "SETTLEMENT"
  | "TIME_OFF"
  | "CALLOUTS"
  | "PERIOD"
  | "BREAK";

export const DutyReviewScrollContext = createContext<((field: View) => void) | null>(null);

export function DutyIssueIcon() {
  const palette = usePalette();
  return (
    <Ionicons
      name="alert-circle-outline"
      size={17}
      color={palette.danger}
      accessibilityElementsHidden
    />
  );
}

export function DutyIssueField({
  children,
  attention,
  highlight,
  showIcon = false,
}: PropsWithChildren<{
  readonly attention: boolean;
  readonly highlight?: boolean;
  readonly showIcon?: boolean;
}>) {
  const palette = usePalette();
  const field = useRef<View>(null);
  const revealField = use(DutyReviewScrollContext);
  const [emphasized, setEmphasized] = useState(false);
  useEffect(() => {
    if (!attention || !highlight) return;
    setEmphasized(true);
    const reveal = setTimeout(() => {
      if (field.current) revealField?.(field.current);
    }, 350);
    const clear = setTimeout(() => setEmphasized(false), 5000);
    return () => {
      clearTimeout(reveal);
      clearTimeout(clear);
    };
  }, [attention, highlight, revealField]);
  return (
    <View
      ref={field}
      collapsable={!attention}
      testID={
        attention
          ? highlight && emphasized
            ? "duty-review-highlight"
            : "duty-review-field"
          : undefined
      }
      style={
        attention && highlight && emphasized
          ? {
              borderRadius: RADII.control,
              backgroundColor: `${palette.danger}18`,
            }
          : undefined
      }
    >
      {attention && showIcon ? (
        <View
          accessible
          accessibilityLabel="Angaben prüfen"
          style={{ alignSelf: "flex-end", margin: 4 }}
        >
          <DutyIssueIcon />
        </View>
      ) : null}
      {children}
    </View>
  );
}
