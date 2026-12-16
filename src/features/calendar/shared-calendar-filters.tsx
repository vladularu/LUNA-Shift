import { Pressable, ScrollView, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { plannerProfileOpacity } from "./quick-planner-control-motion";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { PrivateCloudContext } from "@/features/private-cloud/private-cloud-context";
import { useSharingUiController } from "@/features/sharing/sharing-ui-provider";
import { usePalette } from "@/theme/palette";
import { Text } from "@/ui/text";
import { CALENDAR_AVATAR_SIZE, PersonAvatar } from "@/ui/person-avatar";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";
import { OWN_CALENDAR_LABEL, calendarPersonLabels } from "./calendar-person-labels";
import { MINIMUM_TOUCH_TARGET, SPACING } from "@/theme/tokens";
import { SharingStatus } from "@/features/sharing/sharing-ui-elements";
import { TYPOGRAPHY } from "@/theme/typography";
import type { SharingController } from "@/domain/sharing-ui-contract";

const PERSON_FILTER_LIFT = SPACING.md;
const OWN_AVATAR_STYLE = { transform: [{ translateX: -SPACING.xxs / 2 }] };

type FilterProps = {
  readonly ownVisible: boolean;
  readonly onOwnVisible: (visible: boolean) => void;
  readonly plannerProgress?: SharedValue<number>;
  readonly plannerOffset?: Readonly<SharedValue<number>>;
  readonly profileSpace?: SharedValue<number>;
  readonly plannerActive?: boolean;
};

export function SharedCalendarFilters(props: FilterProps) {
  const controller = useSharingUiController();
  if (!controller) return null;
  return <Filters {...props} controller={controller} />;
}
function Filters({
  controller,
  ownVisible,
  onOwnVisible,
  plannerProgress,
  plannerOffset,
  profileSpace,
  plannerActive = false,
}: FilterProps & { readonly controller: SharingController }) {
  const profiles = useAnimatedStyle(() => ({
    opacity: plannerProfileOpacity(plannerProgress?.get() ?? 0),
  }));
  const status = useAnimatedStyle(() => ({
    transform: [{ translateY: plannerOffset?.get() ?? 0 }],
  }));
  useEffect(() => () => profileSpace?.set(0), [profileSpace]);
  const palette = usePalette();
  const { fontScale } = useLunaWindowDimensions();
  const cloud = useContext(PrivateCloudContext);
  const ownUser = cloud?.ready ? cloud.user : null;
  const ownPhotoUri = ownUser ? cloud?.photo?.uri : null;
  const [failed, setFailed] = useState(false);
  const requests = useRef(new Map<string, number>());
  const photoViewId = useId();
  const [viewport, setViewport] = useState({ width: 390, offset: 0 });
  const setVisible = (id: string, visible: boolean) => {
    const revision = (requests.current.get(id) ?? 0) + 1;
    requests.current.set(id, revision);
    setFailed(false);
    void controller.setVisible(id, visible).catch((error: unknown) => {
      if (
        error instanceof Error &&
        ["SHARE_ACCOUNT_CHANGED", "SHARE_NOT_FOUND"].includes(error.message)
      )
        return;
      if (revision === requests.current.get(id)) setFailed(true);
    });
  };
  const rows = [
    {
      id: "own",
      name: OWN_CALENDAR_LABEL,
      color: palette.text,
      visible: ownVisible,
      profilePhotoUri: ownPhotoUri,
    },
    ...controller.calendars.filter((item) => !item.isOwner),
  ];
  const labels = calendarPersonLabels(rows);
  // Anchor the entire first touch target to the leading edge, even for a single plan.
  const inset = SPACING.xs / 2;
  const personWidth = Math.ceil(74 * fontScale);
  const gap = Math.max(
    SPACING.xs,
    Math.min(MINIMUM_TOUCH_TARGET, (viewport.width - inset * 2 - 4 * personWidth) / 3),
  );
  const personStride = personWidth + gap;
  const first = Math.max(0, Math.floor((viewport.offset - inset) / personStride));
  const count = Math.ceil(viewport.width / personStride) + 1;
  const photoIds = rows
    .slice(first, first + Math.min(count, 8))
    .filter((row) => row.id !== "own")
    .map((row) => row.id)
    .join(",");
  const loadPhotos = controller.loadProfilePhotos;
  useEffect(() => {
    void loadPhotos?.(photoIds ? photoIds.split(",") : [], photoViewId).catch(() => {});
  }, [photoIds, photoViewId, loadPhotos, controller.profilePhotosAvailable]);
  useEffect(
    () => () => {
      void loadPhotos?.([], photoViewId).catch(() => {});
    },
    [loadPhotos, photoViewId],
  );
  return (
    <View pointerEvents="box-none" style={{ marginTop: -PERSON_FILTER_LIFT }}>
      <Animated.View
        testID="calendar-planner-profiles"
        style={profiles}
        pointerEvents={plannerActive ? "none" : "box-none"}
        accessibilityElementsHidden={plannerActive}
        importantForAccessibility={plannerActive ? "no-hide-descendants" : "auto"}
        onLayout={({ nativeEvent }) =>
          profileSpace?.set(Math.max(0, nativeEvent.layout.height - PERSON_FILTER_LIFT))
        }
      >
        <ScrollView
          testID="calendar-person-filter-viewport"
          horizontal
          onLayout={(event) => {
            // Native events are released before queued state updaters may run.
            const width = event.nativeEvent.layout.width;
            setViewport((old) => (old.width === width ? old : { ...old, width }));
          }}
          onScroll={(event) => {
            const offset = event.nativeEvent.contentOffset.x;
            setViewport((old) => (old.offset === offset ? old : { ...old, offset }));
          }}
          scrollEventThrottle={100}
          style={{
            minHeight:
              CALENDAR_AVATAR_SIZE +
              SPACING.xxs / 2 +
              Math.ceil(TYPOGRAPHY.caption.lineHeight * fontScale),
            flexGrow: 0,
            marginBottom: SPACING.xxs,
          }}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: inset, gap }}
        >
          {rows.map((row) => (
            <Pressable
              key={row.id}
              accessibilityRole="button"
              accessibilityLabel={
                row.id === "own" ? "Meinen Kalender anzeigen" : `${row.name} anzeigen`
              }
              accessibilityHint="Tippen blendet die Dienste ein oder aus."
              accessibilityState={{ selected: row.visible }}
              onPress={() => {
                if (row.id === "own") onOwnVisible(!ownVisible);
                else setVisible(row.id, !row.visible);
              }}
              style={{
                width: personWidth,
                minWidth: MINIMUM_TOUCH_TARGET,
                minHeight: CALENDAR_AVATAR_SIZE,
                flexDirection: "column",
                gap: SPACING.xxs / 2,
                alignItems: "center",
                justifyContent: "flex-start",
              }}
            >
              <View
                testID={row.id === "own" ? "calendar-own-avatar" : undefined}
                style={row.id === "own" ? OWN_AVATAR_STYLE : undefined}
              >
                <PersonAvatar
                  size={CALENDAR_AVATAR_SIZE}
                  key={row.id === "own" ? (ownUser?.id ?? "guest") : row.id}
                  name={row.id === "own" ? ownUser?.displayName || "Ich" : row.name}
                  color={row.color}
                  selected={row.visible}
                  photoUri={row.id === "own" ? ownPhotoUri : row.profilePhotoUri}
                />
              </View>
              <Text
                accessible={false}
                numberOfLines={2}
                style={{
                  ...TYPOGRAPHY.caption,
                  color: palette.text,
                  width: "100%",
                  textAlign: "center",
                  fontWeight: row.visible ? "600" : TYPOGRAPHY.caption.fontWeight,
                  opacity: row.visible ? 1 : 0.6,
                }}
              >
                {labels.get(row.id)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </Animated.View>
      <Animated.View pointerEvents="box-none" style={status}>
        <SharingStatus busy={false} failed={failed || controller.error} />
        {controller.offline && !failed && !controller.error ? (
          <Text
            style={{
              ...TYPOGRAPHY.caption,
              color: palette.textMuted,
              paddingHorizontal: SPACING.lg,
            }}
          >
            {controller.calendars.some(
              (calendar) => calendar.visible && calendar.syncState === "offline",
            )
              ? "Offline · Gespeicherter Stand"
              : "Offline · Freigaben werden später aktualisiert"}
          </Text>
        ) : null}
      </Animated.View>
    </View>
  );
}
