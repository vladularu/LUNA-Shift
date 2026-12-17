import { Text } from "@/ui/text";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  findNodeHandle,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  type ScrollView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  initialWindowMetrics,
  SafeAreaListener,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { MOTION } from "@/theme/motion";
import { nativeScrollEdge } from "@/ui/native-scroll-edge";
import { SoftScrollAnchor, SoftScrollScope, SoftScrollView } from "@/ui/soft-scroll-layout";
import { usePalette } from "@/theme/palette";
import { GlassIconButton } from "@/ui/glass-icon-button";
import {
  ACTION_METRICS,
  CORNER_CURVE,
  SHADOWS,
  CONTROL_HEIGHT,
  RADII,
  SPACING,
} from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { scheduleAccessibilityFocus } from "@/ui/accessibility-focus";
import { GlassBackButton } from "@/ui/glass-back-button";
import { SheetBackFooter } from "@/ui/sheet-back-footer";

// Mirror the opening curve so dismissal does not accelerate out of view immediately.
const closingEasing = Easing.bezier(0.64, 0, 0.78, 0);

export function SelectionSheet({
  children,
  onClose,
  title,
  visible,
  disabled = false,
  cancelLabel = "Abbrechen",
  titleWeight,
  keyboardAware = false,
  closeInHeader = false,
  onBack,
  backLabel = "Zurück zur Angaben-Übersicht",
  softFooter = false,
  schedule = false,
  wheelPicker = false,
  fixedHeader,
  footer,
  contentKey,
  luna = false,
  useModalBottomInset = false,
}: {
  readonly children: (dismiss: () => void) => ReactNode;
  readonly onClose: () => void;
  readonly title: string;
  readonly visible: boolean;
  readonly disabled?: boolean;
  readonly cancelLabel?: string;
  readonly titleWeight?: "500" | "600";
  readonly keyboardAware?: boolean;
  readonly closeInHeader?: boolean | "always" | "centered";
  readonly onBack?: () => void;
  readonly backLabel?: string;
  readonly softFooter?: boolean;
  readonly schedule?: boolean;
  readonly wheelPicker?: boolean;
  readonly fixedHeader?: ReactNode;
  readonly footer?: ReactNode;
  readonly contentKey?: string;
  readonly luna?: boolean;
  readonly useModalBottomInset?: boolean;
}) {
  const palette = usePalette();
  const lunaSheet = luna && Platform.OS === "ios";
  const centeredTitle = closeInHeader === "centered";
  const alwaysCloseInHeader = closeInHeader === "always" || centeredTitle;
  const headerClose = alwaysCloseInHeader || (closeInHeader && !lunaSheet);
  const insets = useSafeAreaInsets();
  const [modalBottom, setModalBottom] = useState(initialWindowMetrics?.insets.bottom);
  const bottomInset = useModalBottomInset ? (modalBottom ?? insets.bottom) : insets.bottom;
  const safeBottom = Math.max(bottomInset, SPACING.md);
  const hasFixedHeader = Boolean(fixedHeader);
  const floating = softFooter && lunaSheet && !headerClose && !footer;
  const BottomEdge = nativeScrollEdge?.ScrollEdgeEffect;
  const [footerHeight, setFooterHeight] = useState(0);
  const listRef = useRef<ScrollView>(null);
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const maxHeight = Math.min(height * 0.85, height - insets.top - SPACING.md, 740);
  const headingRef = useRef<View>(null);
  const closeStarted = useSharedValue(false);
  const [closing, setClosing] = useState(false);
  const sheetHeight = useSharedValue(0);
  const translateY = useSharedValue(height + insets.bottom);
  const backdropProgress = useSharedValue(0);
  const scrollOffset = useSharedValue(0);
  const activeDrag = useSharedValue<"header" | "list" | null>(null);
  const dragOrigin = useSharedValue(0);

  const requestClose = useCallback(() => {
    if (disabled || closeStarted.get()) return;
    closeStarted.set(true);
    activeDrag.set(null);
    setClosing(true);
    cancelAnimation(translateY);
    cancelAnimation(backdropProgress);
    backdropProgress.set(
      withTiming(0, {
        duration: reduceMotion ? 0 : MOTION.duration.normal,
        easing: closingEasing,
        reduceMotion: MOTION.reduceMotion,
      }),
    );
    translateY.set(
      withTiming(
        (sheetHeight.get() || maxHeight) + SPACING.md,
        {
          duration: reduceMotion ? 0 : MOTION.duration.normal,
          easing: closingEasing,
          reduceMotion: MOTION.reduceMotion,
        },
        (finished) => {
          if (finished) runOnJS(onClose)();
        },
      ),
    );
  }, [
    activeDrag,
    backdropProgress,
    closeStarted,
    disabled,
    maxHeight,
    onClose,
    reduceMotion,
    sheetHeight,
    translateY,
  ]);

  // Keep the search field and the native edge attached while replacing results.
  useEffect(() => {
    if (!hasFixedHeader || contentKey === undefined) return;
    listRef.current?.scrollTo({ y: 0, animated: false });
    scrollOffset.set(0);
  }, [contentKey, hasFixedHeader, scrollOffset]);

  function showSheet() {
    closeStarted.set(false);
    setClosing(false);
    scrollOffset.set(0);
    activeDrag.set(null);
    // Opening must never wait for an optional native layout event.
    translateY.set((sheetHeight.get() || maxHeight) + SPACING.md);
    translateY.set(
      withTiming(0, {
        duration: reduceMotion ? 0 : MOTION.duration.normal,
        easing: MOTION.easing.standard,
        reduceMotion: MOTION.reduceMotion,
      }),
    );
    backdropProgress.set(
      withTiming(1, {
        duration: reduceMotion ? 0 : MOTION.duration.normal,
        easing: MOTION.easing.standard,
        reduceMotion: MOTION.reduceMotion,
      }),
    );
    if (Platform.OS !== "web") scheduleAccessibilityFocus(findNodeHandle(headingRef.current));
  }

  function measureSheet(event: LayoutChangeEvent) {
    const measuredHeight = event.nativeEvent.layout.height;
    if (measuredHeight <= 0) return;
    sheetHeight.set(measuredHeight);
    // Measurement improves the exit distance; it cannot gate or restart opening.
  }

  const nativeScroll = Gesture.Native();
  function dismissGesture(source: "header" | "list") {
    return (
      Gesture.Pan()
        .withTestId(`selection-sheet-${source}-drag`)
        // Native iOS wheels own vertical drags. Keep pull-to-dismiss on the sheet header.
        .enabled(!closing && !disabled && !(source === "list" && lunaSheet && wheelPicker))
        .activeOffsetY([-6, 6])
        .failOffsetX([-28, 28])
        .onStart((event) => {
          if (closeStarted.get() || activeDrag.get() !== null) return;
          if (source === "list" && (scrollOffset.get() > 0 || event.translationY <= 0)) return;
          activeDrag.set(source);
          cancelAnimation(translateY);
          cancelAnimation(backdropProgress);
          dragOrigin.set(translateY.get());
        })
        .onUpdate((event) => {
          if (closeStarted.get() || activeDrag.get() !== source) return;
          const offset = Math.max(0, dragOrigin.get() + event.translationY);
          translateY.set(offset);
          backdropProgress.set(
            Math.max(0, 1 - offset / Math.max((sheetHeight.get() || maxHeight) * 0.7, 1)),
          );
        })
        .onFinalize((event, success) => {
          // A tap can fail a pan without ever activating it. Only the active pan may settle the sheet.
          if (activeDrag.get() !== source) return;
          activeDrag.set(null);
          if (closeStarted.get()) return;
          if (
            success &&
            (event.translationY >= 88 || (event.translationY >= 12 && event.velocityY >= 900))
          ) {
            runOnJS(requestClose)();
            return;
          }
          translateY.set(
            withSpring(0, {
              ...MOTION.spring.settle,
              reduceMotion: MOTION.reduceMotion,
            }),
          );
          backdropProgress.set(
            withTiming(1, {
              duration: MOTION.duration.fast,
              reduceMotion: MOTION.reduceMotion,
            }),
          );
        })
    );
  }
  const headerDrag = dismissGesture("header");
  const listDrag = dismissGesture("list").simultaneousWithExternalGesture(nativeScroll);
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropProgress.get() }));

  const closeButton =
    lunaSheet && !headerClose ? (
      <View style={{ paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm }}>
        <SheetBackFooter
          label={cancelLabel}
          accessibilityLabel={cancelLabel === "Abbrechen" ? "Auswahl abbrechen" : cancelLabel}
          icon={cancelLabel.startsWith("Zurück") ? "chevron-back" : "close"}
          disabled={closing || disabled}
          onPress={requestClose}
        />
      </View>
    ) : null;
  return (
    <Modal
      animationType="none"
      onRequestClose={requestClose}
      onShow={showSheet}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <GestureHandlerRootView style={{ flex: 1, justifyContent: "flex-end" }}>
        {useModalBottomInset ? (
          <SafeAreaListener
            testID="selection-sheet-modal-insets"
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            onChange={({ insets: modalInsets }) => setModalBottom(modalInsets.bottom)}
          />
        ) : null}
        <KeyboardAvoidingView
          testID="selection-sheet-keyboard-layer"
          behavior="padding"
          enabled={keyboardAware}
          style={{ flex: 1, justifyContent: "flex-end" }}
        >
          <Animated.View
            style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }, backdropStyle]}
          >
            <Pressable
              testID="selection-sheet-backdrop"
              accessible={false}
              accessibilityElementsHidden
              aria-hidden
              importantForAccessibility="no-hide-descendants"
              onPress={requestClose}
              disabled={disabled}
              style={{ flex: 1, backgroundColor: palette.overlay }}
            />
          </Animated.View>
          <Animated.View
            accessibilityViewIsModal
            onAccessibilityEscape={requestClose}
            onLayout={measureSheet}
            testID="dropdown-modal-content"
            style={[
              {
                maxHeight,
                ...(fixedHeader ? { height: maxHeight } : {}),
                flexShrink: 1,
                borderTopLeftRadius: RADII.sheet,
                borderTopRightRadius: RADII.sheet,
                borderCurve: CORNER_CURVE,
                backgroundColor: lunaSheet ? palette.sheetBackground : palette.surfaceRaised,
                ...(lunaSheet ? { overflow: "hidden" } : { boxShadow: SHADOWS.overlay }),
                paddingBottom: floating ? 0 : safeBottom,
              },
              sheetStyle,
            ]}
          >
            <SoftScrollScope>
              <SoftScrollAnchor>
                <GestureDetector gesture={headerDrag}>
                  <View collapsable={false} style={{ borderBottomWidth: 0 }}>
                    <View
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      style={{
                        alignItems: "center",
                        paddingTop: SPACING.sm,
                        paddingBottom: SPACING.sm,
                      }}
                    >
                      <View
                        testID="selection-sheet-grabber"
                        style={{
                          width: 36,
                          height: 5,
                          borderRadius: RADII.pill,
                          backgroundColor: palette.textMuted,
                        }}
                      />
                    </View>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        paddingHorizontal: headerClose || schedule ? SPACING.lg : 0,
                        paddingBottom: headerClose ? SPACING.sm : 0,
                        gap: SPACING.sm,
                      }}
                    >
                      {onBack ? (
                        <GlassBackButton
                          label={backLabel}
                          disabled={closing || disabled}
                          onPress={onBack}
                        />
                      ) : null}
                      <View
                        ref={headingRef}
                        accessible
                        accessibilityLabel={`${title}, Auswahldialog`}
                        accessibilityHint="Zum Schließen nach unten ziehen"
                        accessibilityRole="header"
                        style={{
                          flex: 1,
                          minHeight: CONTROL_HEIGHT.regular,
                          justifyContent: "center",
                          paddingHorizontal: headerClose || schedule ? undefined : SPACING.lg,
                          marginLeft: centeredTitle ? ACTION_METRICS.size + SPACING.sm : undefined,
                          marginRight:
                            schedule && onBack ? ACTION_METRICS.size + SPACING.sm : undefined,
                          paddingBottom: headerClose || schedule ? 0 : SPACING.sm,
                        }}
                      >
                        <Text
                          maxFontSizeMultiplier={TEXT_MAX_SCALE}
                          style={{
                            color: palette.text,
                            ...TYPOGRAPHY.sectionTitle,
                            textAlign: centeredTitle || schedule ? "center" : undefined,
                            fontWeight: titleWeight ?? TYPOGRAPHY.sectionTitle.fontWeight,
                          }}
                        >
                          {title}
                        </Text>
                      </View>
                      {headerClose ? (
                        <GlassIconButton
                          testID="selection-sheet-header-close"
                          label={cancelLabel}
                          iconName="close"
                          onPress={requestClose}
                          disabled={closing || disabled}
                        />
                      ) : null}
                    </View>
                  </View>
                </GestureDetector>
                {fixedHeader}
              </SoftScrollAnchor>
              <GestureDetector gesture={listDrag}>
                <GestureDetector gesture={nativeScroll}>
                  <SoftScrollView
                    key={fixedHeader ? undefined : contentKey}
                    ref={fixedHeader ? listRef : undefined}
                    contentContainerStyle={floating ? { paddingBottom: footerHeight } : undefined}
                    scrollIndicatorInsets={floating ? { bottom: footerHeight } : undefined}
                    testID="selection-sheet-list"
                    nestedScrollEnabled
                    keyboardShouldPersistTaps={keyboardAware ? "handled" : "never"}
                    keyboardDismissMode={keyboardAware ? "interactive" : "none"}
                    bounces={false}
                    showsVerticalScrollIndicator
                    scrollEventThrottle={16}
                    onScroll={(event) => {
                      scrollOffset.set(Math.max(0, event.nativeEvent.contentOffset.y));
                    }}
                    style={{ flexShrink: 1 }}
                    pointerEvents={closing ? "none" : "auto"}
                  >
                    {children(requestClose)}
                  </SoftScrollView>
                </GestureDetector>
              </GestureDetector>
              {floating ? (
                <View
                  testID="selection-sheet-floating-footer"
                  pointerEvents="box-none"
                  style={{ marginTop: -footerHeight, flexShrink: 0 }}
                  onLayout={({ nativeEvent }) => {
                    const h = nativeEvent.layout.height;
                    if (h > 0) setFooterHeight(h);
                  }}
                >
                  {BottomEdge ? (
                    <BottomEdge
                      testID="selection-sheet-bottom-edge"
                      edge="bottom"
                      effect="soft"
                      pointerEvents="box-none"
                      style={{ paddingBottom: safeBottom, position: "relative" }}
                    >
                      {closeButton}
                    </BottomEdge>
                  ) : (
                    <View pointerEvents="box-none" style={{ paddingBottom: safeBottom }}>
                      {closeButton}
                    </View>
                  )}
                </View>
              ) : null}
            </SoftScrollScope>
            {footer ? (
              <View
                testID="selection-sheet-footer"
                pointerEvents={closing ? "none" : "auto"}
                style={{
                  borderTopWidth: schedule ? 0 : 1,
                  borderTopColor: palette.separator,
                  paddingHorizontal: SPACING.lg,
                  paddingTop: schedule ? 0 : SPACING.md,
                  flexShrink: 0,
                }}
              >
                {footer}
              </View>
            ) : null}
            {headerClose || floating ? null : lunaSheet ? (
              closeButton
            ) : (
              <Pressable
                accessibilityLabel={cancelLabel === "Abbrechen" ? "Auswahl abbrechen" : cancelLabel}
                accessibilityRole="button"
                accessibilityState={{ disabled: closing || disabled }}
                onPress={requestClose}
                disabled={closing || disabled}
                style={({ pressed }) => ({
                  minHeight: CONTROL_HEIGHT.large,
                  alignItems: "center",
                  justifyContent: "center",
                  borderTopWidth: 1,
                  borderTopColor: palette.separator,
                  opacity: pressed ? 0.65 : 1,
                })}
              >
                <Text
                  maxFontSizeMultiplier={TEXT_MAX_SCALE}
                  style={{ color: palette.primary, ...TYPOGRAPHY.button }}
                >
                  {cancelLabel}
                </Text>
              </Pressable>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}
