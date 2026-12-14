import Ionicons from "@/ui/icon";
import { router } from "expo-router";
import { CHECK_TITLE } from "@/features/analysis/check-copy";
import { useSQLiteContext } from "expo-sqlite";
import { useEffect, useState, type ComponentProps } from "react";
import { Alert, Platform, View } from "react-native";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";

import { AccountSummaryCard } from "@/features/account/account-summary-card";
import { PRODUCT_NAME } from "@/brand";
import { usePflegeShiftProfile, usePflegeShiftStatus } from "@/application/pflegeshift-provider";
import { currentMonth } from "@/engine/calendar";
import {
  isDeveloperModeEnabled,
  setDeveloperMode,
} from "@/infrastructure/database/dev-tools-repository";
import { DEV_TOOLS_AVAILABLE } from "@/infrastructure/dev-tools-policy";
import { APP_RUNTIME_LABEL } from "@/infrastructure/app-version";
import { CalendarPerformanceControls } from "@/features/calendar/calendar-performance-controls";
import {
  localBackupRoute,
  netPaySettingsRoute,
  settingsInfoRoute,
  settingsEditorRoute,
} from "@/navigation/routes";
import { usePalette } from "@/theme/palette";
import { calendarDesignRoute } from "@/navigation/calendar-design-route";
import { profileSalaryLabel, profileWorkLabel } from "./work-profile-summary";
import { AppIconRow } from "./app-icon-screen";
import { CORNER_CURVE, RADII, SPACING } from "@/theme/tokens";
import { CardSeparator, RowButton, SectionHeader, SurfaceCard } from "@/ui/design-system";
import { LoadFailureView, LoadingView } from "@/ui/loading-view";
import { successFeedback } from "@/ui/haptics";
import { ScreenScrollView } from "@/ui/screen-layout";
import { SoftScrollScope } from "@/ui/soft-scroll-layout";
import { TabRootHeader } from "@/ui/tab-root-header";
import { useThemeStatusBar } from "@/ui/use-theme-status-bar";

export function SettingsScreen() {
  const palette = usePalette();
  const { fontScale } = useLunaWindowDimensions();
  const subtitleBelow = fontScale >= 1.3;
  useThemeStatusBar();
  const db = useSQLiteContext();
  const { error, ready, reload } = usePflegeShiftStatus();
  const { profile } = usePflegeShiftProfile();
  const [developerMode, setDeveloperModeState] = useState(false);

  useEffect(() => {
    if (!DEV_TOOLS_AVAILABLE) return;
    let active = true;
    void isDeveloperModeEnabled(db).then(
      (enabled) => {
        if (active) setDeveloperModeState(enabled);
      },
      () => {
        if (active) setDeveloperModeState(false);
      },
    );
    return () => {
      active = false;
    };
  }, [db]);

  if (ready && error) return <LoadFailureView message={error} onRetry={() => void reload()} />;
  if (!ready || profile === null) return <LoadingView />;

  async function activateDeveloperMode() {
    if (developerMode) return;
    try {
      await setDeveloperMode(db, true);
      setDeveloperModeState(true);
      successFeedback();
      Alert.alert("Testlabor aktiviert", "Das interne Testlabor ist jetzt unter Mehr verfügbar.");
    } catch {
      Alert.alert("Aktivierung fehlgeschlagen", "Das Testlabor konnte nicht aktiviert werden.");
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.groupedBackground }}>
      <SoftScrollScope>
        <TabRootHeader surface="groupedBackground" title="Mehr" />
        <ScreenScrollView surface="groupedBackground">
          {Platform.OS === "ios" ? (
            <View style={{ gap: SPACING.sm }}>
              <SectionHeader title="LUNA Cloud" />
              <AccountSummaryCard />
            </View>
          ) : null}
          <View style={{ gap: SPACING.sm }}>
            <SectionHeader title="Arbeit" />
            <SurfaceCard>
              <RowButton
                titleColor={palette.text}
                title="Arbeitgeber"
                subtitle={profile.employerName || "Ergänzen"}
                subtitleBelow={subtitleBelow}
                leading={<SettingsIcon name="briefcase-outline" />}
                onPress={() => router.push(settingsEditorRoute("EMPLOYER", "settings"))}
              />
              <CardSeparator />
              <RowButton
                titleColor={palette.text}
                title="Arbeit & Gehalt"
                subtitle={`${profileWorkLabel(profile)} · ${profileSalaryLabel(profile).split(" · ").slice(0, 2).join(" · ")}`}
                subtitleBelow={subtitleBelow}
                leading={<SettingsIcon name="time-outline" />}
                onPress={() => router.push(settingsEditorRoute("EMPLOYMENT", "settings"))}
              />
            </SurfaceCard>
          </View>
          <View style={{ gap: SPACING.sm }}>
            <SectionHeader title="Deine App" />
            <SurfaceCard>
              {Platform.OS === "ios" ? <AppIconRow /> : null}
              <RowButton
                titleColor={palette.text}
                subtitleBelow={subtitleBelow}
                leading={<SettingsIcon name="color-palette-outline" />}
                title="Kalender gestalten"
                onPress={() => router.push(calendarDesignRoute("settings"))}
              />
              <CardSeparator />
              <RowButton
                titleColor={palette.text}
                subtitleBelow={subtitleBelow}
                leading={<SettingsIcon name="shield-checkmark-outline" />}
                title={CHECK_TITLE}
                onPress={() => router.push("/check-settings")}
              />
            </SurfaceCard>
          </View>

          <CalendarPerformanceControls subtitleBelow={subtitleBelow} />
          {DEV_TOOLS_AVAILABLE ? (
            <View style={{ gap: SPACING.sm }}>
              <SectionHeader title="Intern" />
              <SurfaceCard>
                <RowButton
                  titleColor={palette.text}
                  subtitleBelow={subtitleBelow}
                  leading={<SettingsIcon name="sparkles-outline" />}
                  onPress={() => router.push({ pathname: "/onboarding", params: { preview: "1" } })}
                  subtitle="Ausprobieren, ohne deine Daten zu ändern"
                  title="Onboarding testen"
                />
                <CardSeparator />
                <RowButton
                  titleColor={palette.text}
                  subtitleBelow={subtitleBelow}
                  leading={<SettingsIcon name="calculator-outline" />}
                  onPress={() => {
                    const { pathname, params } = netPaySettingsRoute(
                      currentMonth(profile.timeZone),
                    );
                    router.push({ pathname, params: { ...params, preview: "1" } });
                  }}
                  subtitle="Mit Testangaben ausprobieren"
                  title="Netto-Fragen testen"
                />
                {developerMode ? (
                  <>
                    <CardSeparator />
                    <RowButton
                      titleColor={palette.text}
                      subtitleBelow={subtitleBelow}
                      leading={<SettingsIcon name="flask-outline" />}
                      onPress={() => router.push("/dev-tools")}
                      subtitle="Testdaten sicher erzeugen und zurücksetzen"
                      title="Testlabor"
                    />
                  </>
                ) : null}
              </SurfaceCard>
            </View>
          ) : null}

          <View style={{ gap: SPACING.sm }}>
            <SectionHeader title="Daten & App" />
            <SurfaceCard>
              {Platform.OS === "ios" ? (
                <>
                  <RowButton
                    titleColor={palette.text}
                    subtitleBelow={subtitleBelow}
                    leading={<SettingsIcon name="archive-outline" />}
                    onPress={() => router.push(localBackupRoute())}
                    subtitle="Backup-Datei erstellen und sicher ablegen"
                    title="Datensicherung"
                  />
                  <CardSeparator />
                </>
              ) : null}
              <RowButton
                titleColor={palette.text}
                subtitleBelow={subtitleBelow}
                leading={<SettingsIcon name="phone-portrait-outline" />}
                onPress={() => router.push(settingsInfoRoute("STORAGE"))}
                subtitle="Deine Daten auf diesem Gerät"
                title="Lokale Datenspeicherung"
              />
              <CardSeparator />
              <RowButton
                titleColor={palette.text}
                subtitleBelow={subtitleBelow}
                leading={<SettingsIcon name="calculator-outline" />}
                onPress={() => router.push(settingsInfoRoute("CALCULATION"))}
                subtitle="Feiertage, Zuschläge und Arbeitszeit"
                title="Berechnungshinweise"
              />
              <CardSeparator />
              <RowButton
                titleColor={palette.text}
                subtitleBelow={subtitleBelow}
                accessibilityHint={
                  DEV_TOOLS_AVAILABLE
                    ? "Fünf Sekunden gedrückt halten, um das interne Testlabor zu aktivieren."
                    : undefined
                }
                delayLongPress={DEV_TOOLS_AVAILABLE ? 5000 : undefined}
                leading={<SettingsIcon name="information-circle-outline" />}
                onLongPress={DEV_TOOLS_AVAILABLE ? () => void activateDeveloperMode() : undefined}
                onPress={() => router.push(settingsInfoRoute("ABOUT"))}
                subtitle={APP_RUNTIME_LABEL}
                title={`Über ${PRODUCT_NAME}`}
              />
            </SurfaceCard>
          </View>
        </ScreenScrollView>
      </SoftScrollScope>
    </View>
  );
}

function SettingsIcon({ name }: { readonly name: ComponentProps<typeof Ionicons>["name"] }) {
  const palette = usePalette();
  return (
    <View
      accessibilityElementsHidden
      style={{
        borderCurve: CORNER_CURVE,
        width: 34,
        height: 34,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: RADII.small,
        backgroundColor: palette.primarySoft,
      }}
    >
      <Ionicons color={palette.primary} name={name} size={18} />
    </View>
  );
}
