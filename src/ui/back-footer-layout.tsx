import { useContext, useState, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { SCREEN_LAYOUT, SPACING } from "@/theme/tokens";
import { useEntryKeyboardVisible } from "./entry-keyboard";
import { SheetBackFooter } from "@/ui/sheet-back-footer";

export function BackFooterLayout({
  children,
  disabled = false,
  footerTestID,
  label,
  nativeSheet = false,
  onPress,
  placement = "overlay",
  showFooter = true,
  style,
  testID,
}: {
  readonly children: (bottomPadding: number) => ReactNode;
  readonly disabled?: boolean;
  readonly footerTestID?: string;
  readonly label?: string;
  /** Keep the scroll view a direct native screen child for formSheet frame correction. */
  readonly nativeSheet?: boolean;
  readonly onPress: () => void;
  readonly placement?: "overlay" | "below-content";
  readonly showFooter?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}) {
  const keyboardVisible = useEntryKeyboardVisible();
  const insets = useContext(SafeAreaInsetsContext);
  const [footerHeight, setFooterHeight] = useState(48);
  const bottom = Math.max(insets?.bottom ?? 0, SPACING.md);
  const left = Math.max(insets?.left ?? 0, SCREEN_LAYOUT.horizontalPadding);
  const right = Math.max(insets?.right ?? 0, SCREEN_LAYOUT.horizontalPadding);
  const overlaid = placement === "overlay";
  const bottomPadding = overlaid ? bottom + footerHeight + SPACING.lg : SPACING.lg;

  const content = (
    <>
      {children(showFooter ? bottomPadding : 0)}
      {showFooter && !keyboardVisible ? (
        <View
          pointerEvents="box-none"
          testID={footerTestID}
          style={
            overlaid
              ? { position: "absolute", left, right, bottom }
              : {
                  flexShrink: 0,
                  paddingTop: SPACING.sm,
                  paddingBottom: bottom,
                  paddingLeft: left,
                  paddingRight: right,
                }
          }
        >
          <SheetBackFooter
            disabled={disabled}
            label={label}
            onLayout={
              overlaid
                ? ({ nativeEvent }) => {
                    if (nativeEvent.layout.height > 0) setFooterHeight(nativeEvent.layout.height);
                  }
                : undefined
            }
            onPress={onPress}
          />
        </View>
      ) : null}
    </>
  );
  return nativeSheet ? (
    content
  ) : (
    <View style={[{ flex: 1 }, style]} testID={testID}>
      {content}
    </View>
  );
}
