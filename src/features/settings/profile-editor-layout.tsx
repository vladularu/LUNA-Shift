import { Children, Fragment, isValidElement, type PropsWithChildren } from "react";
import { View } from "react-native";

import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TYPOGRAPHY, TEXT_MAX_SCALE } from "@/theme/typography";
import { CardSeparator, SectionHeader, SurfaceCard } from "@/ui/design-system";
import { Text } from "@/ui/text";

export function ProfileGroup({
  title,
  caption,
  children,
}: PropsWithChildren<{ readonly title: string; readonly caption?: string }>) {
  const rows = flattenRows(children);
  return (
    <View style={{ gap: SPACING.sm }}>
      <SectionHeader title={title} caption={caption} />
      <SurfaceCard>
        {rows.map((child, index) => (
          <Fragment key={index}>
            {index ? <CardSeparator /> : null}
            {child}
          </Fragment>
        ))}
      </SurfaceCard>
    </View>
  );
}
export function InputInset({ children }: PropsWithChildren) {
  return <View style={{ padding: SPACING.md }}>{children}</View>;
}
export function Hint({ children }: PropsWithChildren) {
  const palette = usePalette();
  return (
    <Text
      maxFontSizeMultiplier={TEXT_MAX_SCALE}
      style={{ color: palette.textMuted, ...TYPOGRAPHY.footnote }}
    >
      {children}
    </Text>
  );
}

function flattenRows(children: import("react").ReactNode): import("react").ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement<PropsWithChildren>(child) && child.type === Fragment
      ? flattenRows(child.props.children)
      : [child],
  );
}
