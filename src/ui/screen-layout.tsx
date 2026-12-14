import { iosTextMetrics } from "@/ui/text";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import type { ComponentProps, Key, PropsWithChildren, ReactNode, RefObject } from "react";
import { useContext } from "react";
import {
  Platform,
  type ScrollView,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import Animated from "react-native-reanimated";

import { usePalette } from "@/theme/palette";
import { pageHeaderStyle } from "@/theme/page-header";
import { APP_FONT_FAMILY } from "@/theme/app-font";
import { DYNAMIC_TYPE, TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { MINIMUM_TOUCH_TARGET, SCREEN_LAYOUT, SPACING } from "@/theme/tokens";

import { SoftScrollView, useSoftScrollEdgeEnabled } from "@/ui/soft-scroll-layout";

export type ScreenSurface =
  "background" | "groupedBackground" | "calendarBackground" | "sheetBackground";

export function ScreenScrollView({
  bottomPadding = SCREEN_LAYOUT.contentBottomPadding,
  children,
  contentContainerStyle,
  contentGap = SCREEN_LAYOUT.contentGap,
  contentInsetAdjustmentBehavior = "automatic",
  style,
  surface = "background",
  scrollRef,
  ...scrollViewProps
}: PropsWithChildren<
  Omit<ScrollViewProps, "contentContainerStyle"> & {
    readonly bottomPadding?: number;
    readonly contentContainerStyle?: StyleProp<ViewStyle>;
    readonly contentGap?: number;
    readonly surface?: ScreenSurface;
    readonly scrollRef?: RefObject<ScrollView | null>;
  }
>) {
  const palette = usePalette();

  return (
    <SoftScrollView
      {...scrollViewProps}
      ref={scrollRef}
      contentInsetAdjustmentBehavior={contentInsetAdjustmentBehavior}
      contentContainerStyle={[
        {
          gap: contentGap,
          paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
          paddingTop: SCREEN_LAYOUT.contentTopPadding,
          paddingBottom: bottomPadding,
        },
        contentContainerStyle,
      ]}
      style={[{ backgroundColor: palette[surface] }, style]}
    >
      {children}
    </SoftScrollView>
  );
}

export function TabScreenHeader({
  accessory,
  actionAlignment = "flex-end",
  rightInset,
  centerTitleVertically = false,
  backgroundColor,
  bottomPadding = SCREEN_LAYOUT.headerBottomPadding,
  surface = "background",
  testID,
  title: displayTitle,
  titleEntering,
  titleExiting,
  titleColor,
  titleKey,
  stableTitle = false,
  minimumTitleScale,
  titleHeightMode = "fixed",
  transparent = false,
  toolbar,
  toolbarSpacing = SPACING.xs,
  safeTopOverride,
  titleHidden = false,
  compactTitleArea = false,
}: {
  readonly accessory?: ReactNode;
  readonly actionAlignment?: "flex-end" | "center";
  readonly rightInset?: number;
  readonly centerTitleVertically?: boolean;
  readonly backgroundColor?: string;
  readonly bottomPadding?: number;
  readonly surface?: ScreenSurface;
  readonly testID?: string;
  readonly title: string;
  readonly titleEntering?: ComponentProps<typeof Animated.Text>["entering"];
  readonly titleExiting?: ComponentProps<typeof Animated.Text>["exiting"];
  readonly titleColor?: string;
  readonly titleKey?: Key;
  readonly stableTitle?: boolean;
  readonly minimumTitleScale?: number;
  readonly titleHeightMode?: "fixed" | "content";
  readonly transparent?: boolean;
  readonly toolbar?: ReactNode;
  readonly toolbarSpacing?: number;
  readonly safeTopOverride?: number;
  readonly titleHidden?: boolean;
  readonly compactTitleArea?: boolean;
}) {
  const palette = usePalette();
  const hasScrollEdge = useSoftScrollEdgeEnabled();
  const topInset = useContext(SafeAreaInsetsContext)?.top ?? 0;
  const { fontScale } = useLunaWindowDimensions();
  // Optional hyphenation points are visual only. Keep the spoken title intact.
  const title = displayTitle.replaceAll("\u00ad", "");
  // The iOS largeTitle ramp grows more slowly than body text. Measure the
  // actual month label and its overlay spacer identically at the largest sizes.
  const intrinsicTitle =
    (!stableTitle || titleHeightMode === "content") && fontScale > DYNAMIC_TYPE.fullWidthLabels;
  const stableTitleHeight =
    stableTitle && !intrinsicTitle ? Math.ceil(TYPOGRAPHY.hero.lineHeight * fontScale) : undefined;
  const stackAccessory =
    Boolean(accessory) && fontScale >= SCREEN_LAYOUT.headerAccessoryStackFontScale;
  const safeTop =
    safeTopOverride ?? (process.env.EXPO_OS === "web" ? SCREEN_LAYOUT.contentTopPadding : topInset);
  const preserveTitleGeometry =
    !compactTitleArea && (transparent || surface === "calendarBackground");
  const titleAreaMinHeight = preserveTitleGeometry
    ? SCREEN_LAYOUT.headerMinHeight -
      SCREEN_LAYOUT.headerTopPadding -
      SCREEN_LAYOUT.headerBottomPadding
    : MINIMUM_TOUCH_TARGET;
  const headerMinHeight = titleAreaMinHeight + SCREEN_LAYOUT.headerTopPadding + bottomPadding;

  return (
    <View
      testID={testID}
      pointerEvents={titleHidden ? "box-none" : "auto"}
      style={{
        minHeight: safeTop + headerMinHeight,
        ...pageHeaderStyle(
          backgroundColor ?? (transparent || hasScrollEdge ? "transparent" : palette[surface]),
        ),
        paddingTop: safeTop + SCREEN_LAYOUT.headerTopPadding,
        paddingHorizontal: SCREEN_LAYOUT.horizontalPadding,
        ...(rightInset !== undefined && { paddingRight: rightInset }),
        paddingBottom: bottomPadding,
      }}
    >
      <View
        pointerEvents={titleHidden ? "box-none" : "auto"}
        testID={testID ? `${testID}-title-area` : undefined}
        style={{
          minHeight: titleAreaMinHeight,
          justifyContent: "flex-end",
        }}
      >
        <View
          pointerEvents={titleHidden ? "box-none" : "auto"}
          style={{
            flexDirection: stackAccessory ? "column" : "row",
            alignItems: stackAccessory ? "stretch" : actionAlignment,
            gap: SPACING.md,
          }}
        >
          {titleHidden && !intrinsicTitle ? (
            <View
              testID={testID ? `${testID}-title-placeholder` : undefined}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{
                flex: stackAccessory ? undefined : 1,
                height: stableTitleHeight ?? Math.ceil(TYPOGRAPHY.hero.lineHeight * fontScale),
              }}
            />
          ) : (
            <Animated.Text
              key={titleKey ?? fontScale}
              testID={titleHidden && testID ? `${testID}-title-placeholder` : undefined}
              pointerEvents={titleHidden ? "none" : undefined}
              accessibilityElementsHidden={titleHidden}
              importantForAccessibility={titleHidden ? "no-hide-descendants" : "auto"}
              accessibilityRole="header"
              allowFontScaling={Platform.OS !== "ios"}
              dynamicTypeRamp="largeTitle"
              lineBreakStrategyIOS={
                fontScale >= DYNAMIC_TYPE.nativeLineMetrics ? "standard" : undefined
              }
              entering={titleEntering}
              exiting={titleExiting}
              maxFontSizeMultiplier={TEXT_MAX_SCALE}
              numberOfLines={stableTitle ? 1 : undefined}
              adjustsFontSizeToFit={stableTitle}
              minimumFontScale={stableTitle ? minimumTitleScale : undefined}
              accessibilityLabel={title}
              style={{
                flex: stackAccessory ? undefined : 1,
                ...(centerTitleVertically && !stackAccessory && { alignSelf: "center" }),
                color: titleColor ?? palette.text,
                ...TYPOGRAPHY.hero,
                ...iosTextMetrics(TYPOGRAPHY.hero, fontScale),
                ...(intrinsicTitle && { lineHeight: undefined }),
                ...(titleHidden && { opacity: 0 }),
                fontFamily: APP_FONT_FAMILY,
                height: titleHeightMode === "fixed" ? stableTitleHeight : undefined,
                minHeight: titleHeightMode === "content" ? stableTitleHeight : undefined,
              }}
            >
              {intrinsicTitle ? displayTitle : title}
            </Animated.Text>
          )}
          {accessory ? (
            <View
              style={{
                alignSelf: stackAccessory ? "stretch" : "auto",
                alignItems: stackAccessory ? "flex-end" : undefined,
              }}
            >
              {accessory}
            </View>
          ) : null}
        </View>
      </View>
      {toolbar ? (
        <View
          testID={testID ? `${testID}-toolbar-area` : undefined}
          style={{ marginTop: toolbarSpacing }}
        >
          {toolbar}
        </View>
      ) : null}
    </View>
  );
}
