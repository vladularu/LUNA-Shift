import { GlassPillPressable } from "@/ui/glass-surface";
import { SelectionRow } from "@/ui/selection-option";
import { Text } from "@/ui/text";
import { CORNER_CURVE, RADII, SPACING } from "@/theme/tokens";
import Ionicons from "@/ui/icon";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from "react-native-reanimated";

import type {
  EntryNotification,
  NotificationDirection,
  NotificationReference,
  NotificationUnit,
} from "@/domain/types";
import { notificationLabel } from "@/features/day-editor/entry-options";
import {
  getNotificationPermissionState,
  requestNotificationPermission,
  type NotificationPermissionState,
} from "@/infrastructure/notifications/notification-permissions";
import { MOTION } from "@/theme/motion";
import { SoftScrollAnchor, SoftScrollScope, SoftScrollView } from "@/ui/soft-scroll-layout";
import { usePalette } from "@/theme/palette";
import { TEXT_MAX_SCALE, TYPOGRAPHY as FONT } from "@/theme/typography";
import { SurfaceCard } from "@/ui/design-system";
import { PrimaryButton } from "@/ui/form-controls";
import { SelectionSheet } from "@/ui/selection-sheet";

const DEFAULT_NOTIFICATION: EntryNotification = {
  amount: 0,
  unit: "MINUTE",
  direction: "BEFORE",
  reference: "START",
};

const PRESETS = [
  { label: "Keine", value: null },
  { label: "Zum Beginn", value: DEFAULT_NOTIFICATION },
  {
    label: "5 Minuten vor Beginn",
    value: { ...DEFAULT_NOTIFICATION, amount: 5 },
  },
  {
    label: "1 Stunde vor Beginn",
    value: { ...DEFAULT_NOTIFICATION, amount: 1, unit: "HOUR" as const },
  },
  {
    label: "1 Tag vor Beginn",
    value: { ...DEFAULT_NOTIFICATION, amount: 1, unit: "DAY" as const },
  },
] as const satisfies readonly {
  readonly label: string;
  readonly value: EntryNotification | null;
}[];

const AMOUNTS = Array.from({ length: 366 }, (_, amount) => ({
  label: String(amount),
  value: amount,
}));
const UNITS: readonly { readonly label: string; readonly value: NotificationUnit }[] = [
  { label: "Minuten", value: "MINUTE" },
  { label: "Stunden", value: "HOUR" },
  { label: "Tage", value: "DAY" },
  { label: "Wochen", value: "WEEK" },
];
const DIRECTIONS: readonly {
  readonly label: string;
  readonly value: NotificationDirection;
}[] = [
  { label: "vor", value: "BEFORE" },
  { label: "nach", value: "AFTER" },
];
const REFERENCES: readonly {
  readonly label: string;
  readonly value: NotificationReference;
}[] = [
  { label: "Beginn", value: "START" },
  { label: "Ende", value: "END" },
];

const WHEEL_ITEM_HEIGHT = 44;
const WHEEL_PADDING = WHEEL_ITEM_HEIGHT * 2;

function notificationsEqual(
  first: EntryNotification | null,
  second: EntryNotification | null,
): boolean {
  if (first === null || second === null) return first === second;
  return (
    first.amount === second.amount &&
    first.unit === second.unit &&
    first.direction === second.direction &&
    first.reference === second.reference
  );
}

function isPreset(value: EntryNotification | null): boolean {
  return PRESETS.some((preset) => notificationsEqual(preset.value, value));
}

function WheelColumn<T extends string | number>({
  accessibilityLabel,
  onChange,
  options,
  value,
}: {
  readonly accessibilityLabel: string;
  readonly onChange: (value: T) => void;
  readonly options: readonly { readonly label: string; readonly value: T }[];
  readonly value: T;
}) {
  const palette = usePalette();
  const scrollRef = useRef<ScrollView>(null);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const selectIndex = useCallback(
    (index: number) => {
      const nextIndex = Math.max(0, Math.min(options.length - 1, index));
      const option = options[nextIndex];
      if (option) onChange(option.value);
    },
    [onChange, options],
  );

  const handleMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      selectIndex(Math.round(event.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT));
    },
    [selectIndex],
  );

  return (
    <View accessibilityLabel={accessibilityLabel} style={styles.wheelColumn}>
      <View
        pointerEvents="none"
        style={[styles.wheelSelection, { backgroundColor: palette.surfaceMuted }]}
      />
      <ScrollView
        contentContainerStyle={styles.wheelContent}
        contentOffset={{ x: 0, y: selectedIndex * WHEEL_ITEM_HEIGHT }}
        decelerationRate="fast"
        nestedScrollEnabled
        onMomentumScrollEnd={handleMomentumEnd}
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToAlignment="start"
        snapToInterval={WHEEL_ITEM_HEIGHT}
      >
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={`${option.value}`}
              accessibilityLabel={`${accessibilityLabel}: ${option.label}`}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                selectIndex(index);
                scrollRef.current?.scrollTo?.({
                  animated: true,
                  y: index * WHEEL_ITEM_HEIGHT,
                });
              }}
              style={styles.wheelItem}
            >
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={[
                  styles.wheelItemText,
                  {
                    color: selected ? palette.text : palette.textMuted,
                    fontWeight: selected ? "600" : "400",
                    opacity: selected ? 1 : 0.5,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function CustomNotificationFields({
  draft,
  onChange,
}: {
  readonly draft: EntryNotification;
  readonly onChange: (value: EntryNotification) => void;
}) {
  const palette = usePalette();
  return (
    <>
      <View style={[styles.wheelCard, { backgroundColor: palette.surface }]}>
        <WheelColumn
          accessibilityLabel="Abstand"
          onChange={(amount) => onChange({ ...draft, amount })}
          options={AMOUNTS}
          value={draft.amount}
        />
        <WheelColumn
          accessibilityLabel="Einheit"
          onChange={(unit) => onChange({ ...draft, unit })}
          options={UNITS}
          value={draft.unit}
        />
      </View>
      <View style={[styles.wheelCard, { backgroundColor: palette.surface }]}>
        <WheelColumn
          accessibilityLabel="Richtung"
          onChange={(direction) => onChange({ ...draft, direction })}
          options={DIRECTIONS}
          value={draft.direction}
        />
        <WheelColumn
          accessibilityLabel="Bezug"
          onChange={(reference) => onChange({ ...draft, reference })}
          options={REFERENCES}
          value={draft.reference}
        />
      </View>
      <Text
        accessibilityLiveRegion="polite"
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={[styles.summary, { color: palette.textSecondary }]}
      >
        {notificationLabel(draft)}
      </Text>
    </>
  );
}

function CustomNotificationView({
  draft,
  onCancel,
  onChange,
  onDone,
}: {
  readonly draft: EntryNotification;
  readonly onCancel: () => void;
  readonly onChange: (value: EntryNotification) => void;
  readonly onDone: () => void;
}) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      entering={FadeIn.duration(MOTION.duration.fast).reduceMotion(MOTION.reduceMotion)}
      exiting={FadeOut.duration(MOTION.duration.fast).reduceMotion(MOTION.reduceMotion)}
      style={[
        styles.customScreen,
        {
          backgroundColor: palette.background,
          paddingTop: Math.max(insets.top, 18),
          paddingBottom: Math.max(insets.bottom, 18),
        },
      ]}
      testID="shift-notification-custom"
    >
      <View style={styles.customHeader}>
        <Pressable
          accessibilityLabel="Eigene Erinnerung schließen"
          accessibilityRole="button"
          onPress={onCancel}
          style={({ pressed }) => [
            styles.customClose,
            {
              borderColor: palette.border,
              backgroundColor: palette.surface,
              opacity: pressed ? 0.68 : 1,
            },
          ]}
        >
          <Ionicons color={palette.text} name="close" size={27} />
        </Pressable>
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={[styles.customTitle, { color: palette.text }]}
        >
          Erinnerung
        </Text>
        <View style={styles.headerBalance} />
      </View>

      <CustomNotificationFields draft={draft} onChange={onChange} />

      <View style={styles.customFooter}>
        <GlassPillPressable
          accessibilityRole="button"
          onPress={onCancel}
          style={({ pressed }) => [
            styles.footerButton,
            {
              borderColor: palette.border,
              backgroundColor: palette.surface,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text style={[styles.footerLabel, { color: palette.text }]}>Abbrechen</Text>
        </GlassPillPressable>
        <GlassPillPressable
          accessibilityRole="button"
          onPress={onDone}
          style={({ pressed }) => [
            styles.footerButton,
            { backgroundColor: palette.primaryAction, opacity: pressed ? 0.76 : 1 },
          ]}
        >
          <Text style={[styles.footerLabel, { color: palette.onPrimaryAction }]}>Fertig</Text>
        </GlassPillPressable>
      </View>
    </Animated.View>
  );
}

export function ShiftNotificationOverlay({
  luna = false,
  onChange,
  onClose,
  value,
}: {
  readonly luna?: boolean;
  readonly onChange: (value: EntryNotification | null) => void;
  readonly onClose: () => void;
  readonly value: EntryNotification | null;
}) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<"PRESETS" | "CUSTOM">("PRESETS");
  const [draft, setDraft] = useState<EntryNotification>(value ?? DEFAULT_NOTIFICATION);
  const [selectedValue, setSelectedValue] = useState<EntryNotification | null>(value);
  const [permission, setPermission] = useState<NotificationPermissionState>("UNKNOWN");

  useEffect(() => {
    let active = true;
    void getNotificationPermissionState()
      .then((state) => {
        if (active) setPermission(state);
      })
      .catch(() => {
        if (active) setPermission("UNKNOWN");
      });
    return () => {
      active = false;
    };
  }, []);

  const ensurePermission = useCallback(async (): Promise<NotificationPermissionState> => {
    try {
      let state = permission;
      if (state === "UNKNOWN") state = await getNotificationPermissionState();
      if (state === "NOT_DETERMINED") state = await requestNotificationPermission();
      setPermission(state);
      return state;
    } catch {
      setPermission("UNKNOWN");
      return "UNKNOWN";
    }
  }, [permission]);

  const applyValue = useCallback(
    async (
      nextValue: EntryNotification | null,
      finish = onClose,
    ): Promise<NotificationPermissionState | "NONE"> => {
      setSelectedValue(nextValue);
      onChange(nextValue);
      if (nextValue === null) {
        finish();
        return "NONE";
      }
      const state = await ensurePermission();
      if (state === "DENIED") return state;
      finish();
      return state;
    },
    [ensurePermission, onChange, onClose],
  );

  const returnToPresets = () => setView("PRESETS");
  const saveCustom = () => {
    void applyValue(draft).then((state) => {
      if (state === "DENIED") returnToPresets();
    });
  };
  const customRow = (
    <SelectionRow
      label="Benutzerdefiniert"
      selected={selectedValue !== null && !isPreset(selectedValue)}
      navigation
      onPress={() => {
        setDraft(selectedValue ?? DEFAULT_NOTIFICATION);
        setView("CUSTOM");
      }}
    />
  );
  const presetRows = (finish?: () => void) =>
    PRESETS.map((preset) => (
      <SelectionRow
        key={preset.label}
        label={preset.label}
        onPress={() => void applyValue(preset.value, finish)}
        selected={notificationsEqual(selectedValue, preset.value)}
        separator
      />
    ));
  const permissionNotice =
    permission === "DENIED" ? (
      <View
        accessibilityRole="alert"
        style={[styles.permissionCard, { backgroundColor: palette.surface }]}
      >
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={[styles.permissionText, { color: palette.textSecondary }]}
        >
          Aktiviere Mitteilungen für LUNA in den iOS-Einstellungen.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void Linking.openSettings().catch(() => undefined);
          }}
          style={({ pressed }) => [
            styles.settingsButton,
            { backgroundColor: palette.primaryAction, opacity: pressed ? 0.76 : 1 },
          ]}
        >
          <Text style={[styles.settingsLabel, { color: palette.onPrimaryAction }]}>
            iOS-Einstellungen
          </Text>
        </Pressable>
      </View>
    ) : null;

  if (luna) {
    const custom = view === "CUSTOM";
    return (
      <SelectionSheet
        luna
        visible
        title={custom ? "Eigene Erinnerung" : "Erinnerung"}
        cancelLabel="Schließen"
        onClose={onClose}
        onBack={custom ? returnToPresets : undefined}
        backLabel="Zurück zu Erinnerungen"
        contentKey={view}
        footer={custom ? <PrimaryButton onPress={saveCustom}>Fertig</PrimaryButton> : undefined}
      >
        {(dismiss) => (
          <View
            style={{ padding: SPACING.lg, gap: SPACING.md }}
            testID={custom ? "shift-notification-custom" : "shift-notification-presets"}
          >
            {custom ? (
              <CustomNotificationFields draft={draft} onChange={setDraft} />
            ) : (
              <>
                {permissionNotice}
                <SurfaceCard>
                  <View accessibilityRole="radiogroup">{presetRows(dismiss)}</View>
                  {customRow}
                </SurfaceCard>
              </>
            )}
          </View>
        )}
      </SelectionSheet>
    );
  }

  if (view === "CUSTOM") {
    return (
      <CustomNotificationView
        draft={draft}
        onCancel={returnToPresets}
        onChange={setDraft}
        onDone={saveCustom}
      />
    );
  }

  return (
    <View style={styles.overlay} testID="shift-notification-presets">
      <Animated.View
        entering={FadeIn.duration(MOTION.duration.fast).reduceMotion(MOTION.reduceMotion)}
        exiting={FadeOut.duration(MOTION.duration.fast).reduceMotion(MOTION.reduceMotion)}
        style={[StyleSheet.absoluteFill, { backgroundColor: palette.overlay }]}
      >
        <Pressable
          accessibilityLabel="Erinnerung schließen"
          accessibilityRole="button"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View
        entering={SlideInDown.duration(MOTION.duration.normal)
          .easing(MOTION.easing.emphasized)
          .reduceMotion(MOTION.reduceMotion)}
        exiting={SlideOutDown.duration(MOTION.duration.fast)
          .easing(MOTION.easing.standard)
          .reduceMotion(MOTION.reduceMotion)}
        style={[
          styles.presetSheet,
          {
            backgroundColor: palette.sheetBackground,
            borderColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 18),
          },
        ]}
      >
        {permissionNotice}

        <SoftScrollScope edge="bottom">
          <SoftScrollView
            keyboardShouldPersistTaps="handled"
            accessibilityRole="radiogroup"
            style={[styles.presetCard, { backgroundColor: palette.surface }]}
          >
            {presetRows()}
          </SoftScrollView>

          <SoftScrollAnchor>
            <View
              style={{
                borderRadius: RADII.control,
                borderCurve: CORNER_CURVE,
                overflow: "hidden",
                backgroundColor: palette.surface,
              }}
            >
              {customRow}
            </View>
          </SoftScrollAnchor>
        </SoftScrollScope>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    justifyContent: "flex-end",
  },
  presetSheet: {
    width: "100%",
    maxWidth: 540,
    maxHeight: "88%",
    alignSelf: "center",
    gap: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    borderCurve: CORNER_CURVE,
    paddingHorizontal: SPACING.dialog,
    paddingTop: 22,
  },
  permissionCard: {
    gap: 12,
    borderRadius: RADII.control,
    borderCurve: CORNER_CURVE,
    padding: 16,
  },
  permissionText: { ...FONT.compactCaption, textAlign: "center" },
  settingsButton: {
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: RADII.control,
    borderCurve: CORNER_CURVE,
    paddingHorizontal: SPACING.dialog,
  },
  settingsLabel: { fontSize: FONT.body.fontSize, fontWeight: "700" },
  presetCard: {
    flexShrink: 1,
    overflow: "hidden",
    borderRadius: RADII.card,
    borderCurve: CORNER_CURVE,
  },
  customScreen: {
    ...StyleSheet.absoluteFill,
    zIndex: 30,
    gap: 22,
    paddingHorizontal: SPACING.dialog,
  },
  customHeader: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
  },
  customClose: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.pill,
  },
  customTitle: { ...FONT.editorHeading, flex: 1, textAlign: "center" },
  headerBalance: { width: 48 },
  wheelCard: {
    height: 220,
    flexDirection: "row",
    gap: 16,
    borderRadius: RADII.control,
    borderCurve: CORNER_CURVE,
    paddingHorizontal: SPACING.md,
  },
  wheelColumn: { flex: 1, overflow: "hidden" },
  wheelSelection: {
    position: "absolute",
    top: WHEEL_PADDING,
    right: 0,
    left: 0,
    height: WHEEL_ITEM_HEIGHT,
    borderRadius: RADII.control,
    borderCurve: CORNER_CURVE,
  },
  wheelContent: { paddingVertical: WHEEL_PADDING },
  wheelItem: {
    height: WHEEL_ITEM_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.xs,
  },
  wheelItemText: { ...FONT.wheelValue, fontVariant: ["tabular-nums"], textAlign: "center" },
  summary: { ...FONT.bodyTight, textAlign: "center" },
  customFooter: { marginTop: "auto", flexDirection: "row", gap: 18 },
  footerButton: {
    minHeight: 54,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.control,
    borderCurve: CORNER_CURVE,
  },
  footerLabel: { fontSize: FONT.sectionTitle.fontSize, fontWeight: "600" },
});
