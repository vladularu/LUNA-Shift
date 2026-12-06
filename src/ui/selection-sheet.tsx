import { Text } from "@/ui/text";
import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  findNodeHandle,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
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
import Ionicons from "@/ui/icon";

import { MOTION } from "@/theme/motion";
import { SoftScrollAnchor, SoftScrollScope, SoftScrollView } from "@/ui/soft-scroll-layout";
import { usePalette } from "@/theme/palette";
import {
  CORNER_CURVE,
  SHADOWS,
  CONTROL_HEIGHT,
  MINIMUM_TOUCH_TARGET,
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
  readonly closeInHeader?: boolean | "always";
  readonly onBack?: () => void;
  readonly backLabel?: string;
  readonly footer?: ReactNode;
  readonly contentKey?: string;
  readonly luna?: boolean;
  readonly useModalBottomInset?: boolean;
}) {
  const palette = usePalette();
  const lunaSheet = luna && Platform.OS === "ios";
  const alwaysCloseInHeader = closeInHeader === "always";
  const headerClose = alwaysCloseInHeader || (closeInHeader && !lunaSheet);
  const headerCloseSize = alwaysCloseInHeader ? MINIMUM_TOUCH_TARGET : CONTROL_HEIGHT.regular;
  const insets = useSafeAreaInsets();
  const [modalBottom, setModalBottom] = useState(initialWindowMetrics?.insets.bottom);
  const bottomInset = useModalBottomInset ? (modalBottom ?? insets.bottom) : insets.bottom;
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
  const dragAllowed = useSharedValue(false);
  const dragOrigin = useSharedValue(0);

  const requestClose = useCallback(() => {
    if (disabled || closeStarted.get()) return;
    closeStarted.set(true);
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
    backdropProgress,
    closeStarted,
    disabled,
    maxHeight,
    onClose,
    reduceMotion,
    sheetHeight,
    translateY,
  ]);

  function showSheet() {
    closeStarted.set(false);
    setClosing(false);
    scrollOffset.set(0);
    dragAllowed.set(false);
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
  function dismissGesture(fromHeader: boolean) {
    return Gesture.Pan()
      .withTestId(fromHeader ? "selection-sheet-header-drag" : "selection-sheet-list-drag")
      .enabled(!closing && !disabled)
      .activeOffsetY([-6, 6])
      .failOffsetX([-28, 28])
      .onStart((event) => {
        dragAllowed.set(fromHeader || (scrollOffset.get() <= 0 && event.translationY > 0));
        if (!dragAllowed.get()) return;
        cancelAnimation(translateY);
        cancelAnimation(backdropProgress);
        dragOrigin.set(translateY.get());
      })
      .onUpdate((event) => {
        if (!dragAllowed.get()) return;
        const offset = Math.max(0, dragOrigin.get() + event.translationY);
        translateY.set(offset);
        backdropProgress.set(
          Math.max(0, 1 - offset / Math.max((sheetHeight.get() || maxHeight) * 0.7, 1)),
        );
      })
      .onEnd((event, success) => {
        if (!success || !dragAllowed.get()) return;
        if (event.translationY >= 88 || (event.translationY >= 12 && event.velocityY >= 900)) {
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
      .onFinalize((_event, success) => {
        if (success || !dragAllowed.get()) return;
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
      });
  }
  const headerDrag = dismissGesture(true);
  const listDrag = dismissGesture(false).simultaneousWithExternalGesture(nativeScroll);
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropProgress.get() }));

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
                flexShrink: 1,
                borderTopLeftRadius: RADII.sheet,
                borderTopRightRadius: RADII.sheet,
                borderCurve: CORNER_CURVE,
                backgroundColor: lunaSheet ? palette.sheetBackground : palette.surfaceRaised,
                ...(lunaSheet ? { overflow: "hidden" } : { boxShadow: SHADOWS.overlay }),
                paddingBottom: Math.max(bottomInset, SPACING.md),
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
                        paddingHorizontal: headerClose ? SPACING.lg : 0,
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
                          paddingHorizontal: headerClose ? undefined : SPACING.lg,
                          paddingBottom: headerClose ? 0 : SPACING.sm,
                        }}
                      >
                        <Text
                          maxFontSizeMultiplier={TEXT_MAX_SCALE}
                          style={{
                            color: palette.text,
                            ...TYPOGRAPHY.sectionTitle,
                            fontWeight: titleWeight ?? TYPOGRAPHY.sectionTitle.fontWeight,
                          }}
                        >
                          {title}
                        </Text>
                      </View>
                      {headerClose ? (
                        <Pressable
                          testID="selection-sheet-header-close"
                          accessibilityLabel={cancelLabel}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: closing || disabled }}
                          onPress={requestClose}
                          disabled={closing || disabled}
                          style={({ pressed }) => ({
                            width: headerCloseSize,
                            height: headerCloseSize,
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: RADII.pill,
                            borderWidth: lunaSheet ? 0 : 1,
                            borderColor: palette.primary,
                            backgroundColor: lunaSheet ? palette.selectionTrack : "transparent",
                            opacity: pressed || disabled ? 0.65 : 1,
                          })}
                        >
                          <Ionicons
                            accessibilityElementsHidden
                            name="close"
                            size={TYPOGRAPHY.value.fontSize}
                            color={palette.text}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </GestureDetector>
              </SoftScrollAnchor>
              <GestureDetector gesture={listDrag}>
                <GestureDetector gesture={nativeScroll}>
                  <SoftScrollView
                    key={contentKey}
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
            </SoftScrollScope>
            {footer ? (
              <View
                testID="selection-sheet-footer"
                pointerEvents={closing ? "none" : "auto"}
                style={{
                  borderTopWidth: 1,
                  borderTopColor: palette.separator,
                  paddingHorizontal: SPACING.lg,
                  paddingTop: SPACING.md,
                  flexShrink: 0,
                }}
              >
                {footer}
              </View>
            ) : null}
            {headerClose ? null : lunaSheet ? (
              <View style={{ paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm }}>
                <SheetBackFooter
                  label={cancelLabel}
                  accessibilityLabel={
                    cancelLabel === "Abbrechen" ? "Auswahl abbrechen" : cancelLabel
                  }
                  icon={cancelLabel.startsWith("Zurück") ? "chevron-back" : "close"}
                  disabled={closing || disabled}
                  onPress={requestClose}
                />
              </View>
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
