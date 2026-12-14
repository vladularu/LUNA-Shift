import { ProfileSelectionProvider } from "@/features/settings/profile-selection";
import { CHECK_TITLE } from "@/features/analysis/check-copy";
import { PrivateCloudProvider } from "@/composition/private-cloud-provider";
import { CloudDataRefreshBoundary } from "@/composition/cloud-data-refresh-boundary";
import { AnalysisViewProvider } from "@/features/analysis/analysis-view-preferences";
import { SalaryPaymentPreferencesProvider } from "@/features/salary/salary-payment-preferences";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { Platform, StatusBar, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { PflegeShiftRuntimeProvider } from "@/composition/pflegeshift-runtime-provider";
import { CalendarPreferencesProvider } from "@/features/calendar/calendar-preferences";
import { CheckPreferencesProvider } from "@/features/settings/check-preferences";
import { NotificationFeedbackBridge } from "@/features/notifications/notification-feedback-bridge";
import { SecureDatabaseProvider } from "@/infrastructure/database/secure-database-provider";
import { DEV_TOOLS_AVAILABLE } from "@/infrastructure/dev-tools-policy";
import { ActiveMonthProvider } from "@/navigation/active-month";
import { horizontalBackGestureOptions } from "@/navigation/horizontal-back-gesture";
import { analysisSheetOptions } from "@/navigation/analysis-sheet-options";
import { MOTION } from "@/theme/motion";
import { usePalette } from "@/theme/palette";
import { RADII } from "@/theme/tokens";
import { PAGE_HEADER_OPTIONS, nativePageHeaderStyle } from "@/theme/page-header";
import { nativeSheetScrollEdgeOptions } from "@/ui/native-sheet-scroll-edge";
import { pageBackButtonOptions } from "@/ui/native-page-header";
import {
  pageStackHeaderOptions,
  PageStackScrollEdges,
  pageStackScrollLayout,
} from "@/ui/page-stack-header";
import { AppErrorBoundary } from "@/ui/app-error-boundary";
import { FeedbackProvider } from "@/ui/feedback";
import {
  AppearancePreferencesProvider,
  useAppearancePreferences,
} from "@/features/settings/appearance-preferences";
import { LoadingView } from "@/ui/loading-view";
import { CalendarBackgroundProvider } from "@/features/settings/calendar-background-preferences";
import { INTER_FONTS } from "@/theme/shadcn";
import { APP_FONT_FAMILY } from "@/theme/app-font";
import { TYPOGRAPHY } from "@/theme/typography";
import { DynamicTypeProvider } from "@/ui/text";
import { entryEditorScreenOptions } from "@/features/day-editor/entry-edit-presentation";
import {
  hideStartupSplash,
  STARTUP_SPLASH_FADE_MS,
  startupPresentation,
} from "@/infrastructure/startup-presentation";
import { StartupRoutePresentation } from "@/navigation/startup-route-presentation";
import { AppResumeCheckpoint } from "@/navigation/app-resume-checkpoint";
import { PerformanceDiagnostics } from "@/ui/performance-diagnostics";

SplashScreen.setOptions({ duration: STARTUP_SPLASH_FADE_MS, fade: true });
if (Platform.OS !== "web") {
  startupPresentation.begin();
  void SplashScreen.preventAutoHideAsync().catch(() => startupPresentation.complete());
  startupPresentation.after(() => {
    void hideStartupSplash(() => SplashScreen.hideAsync());
  });
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [INTER_FONTS.regular]: require("../assets/fonts/inter/Inter-Regular.ttf"),
    [INTER_FONTS.medium]: require("../assets/fonts/inter/Inter-Medium.ttf"),
    [INTER_FONTS.semibold]: require("../assets/fonts/inter/Inter-SemiBold.ttf"),
    [INTER_FONTS.bold]: require("../assets/fonts/inter/Inter-Bold.ttf"),
    [INTER_FONTS.extraBold]: require("../assets/fonts/inter/Inter-ExtraBold.ttf"),
    [INTER_FONTS.italic]: require("../assets/fonts/inter/Inter-Italic.ttf"),
  });
  if (fontError) {
    startupPresentation.complete();
    throw fontError;
  }
  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={styles.root}>
      <PerformanceDiagnostics />
      <SecureDatabaseProvider>
        <ActiveMonthProvider>
          <CloudDataRefreshBoundary>
            <AppearancePreferencesProvider>
              <CalendarBackgroundProvider>
                <SalaryPaymentPreferencesProvider>
                  <DynamicTypeProvider>
                    <ThemedApp />
                  </DynamicTypeProvider>
                </SalaryPaymentPreferencesProvider>
              </CalendarBackgroundProvider>
            </AppearancePreferencesProvider>
          </CloudDataRefreshBoundary>
        </ActiveMonthProvider>
      </SecureDatabaseProvider>
    </GestureHandlerRootView>
  );
}

function ThemedApp() {
  const palette = usePalette();
  const dark = palette.dark;
  const appearance = useAppearancePreferences();
  if (!appearance.ready) return <LoadingView />;
  const navigationTheme = dark ? DarkTheme : DefaultTheme;
  const textEditorSheetOptions = {
    headerShown: false,
    presentation: "formSheet" as const,
    contentStyle: { backgroundColor: palette.sheetBackground },
    sheetAllowedDetents: [1],
    sheetCornerRadius: RADII.sheet,
    sheetExpandsWhenScrolledToEdge: false,
    sheetGrabberVisible: false,
    sheetInitialDetentIndex: 0,
  };

  return (
    <AppErrorBoundary>
      <CalendarPreferencesProvider>
        <CheckPreferencesProvider>
          <PflegeShiftRuntimeProvider>
            <AnalysisViewProvider>
              <AppErrorBoundary title="Ansicht konnte nicht angezeigt werden">
                <ThemeProvider
                  value={{
                    ...navigationTheme,
                    fonts: {
                      regular: { fontFamily: APP_FONT_FAMILY, fontWeight: "400" },
                      medium: { fontFamily: APP_FONT_FAMILY, fontWeight: "500" },
                      bold: { fontFamily: APP_FONT_FAMILY, fontWeight: "700" },
                      heavy: { fontFamily: APP_FONT_FAMILY, fontWeight: "800" },
                    },
                    colors: {
                      ...navigationTheme.colors,
                      primary: palette.accent,
                      background: palette.background,
                      card: palette.surface,
                      text: palette.text,
                      border: palette.separator,
                      notification: palette.warning,
                    },
                  }}
                >
                  <FeedbackProvider>
                    <NotificationFeedbackBridge />
                    <PrivateCloudProvider>
                      <ProfileSelectionProvider>
                        <StartupRoutePresentation />
                        <AppResumeCheckpoint />
                        <Stack
                          layout={({ children }) => (
                            <PageStackScrollEdges>{children}</PageStackScrollEdges>
                          )}
                          screenLayout={pageStackScrollLayout}
                          screenOptions={({ route }) => ({
                            ...horizontalBackGestureOptions(route.name),
                            headerBackButtonDisplayMode: "minimal",
                            ...PAGE_HEADER_OPTIONS,
                            ...pageStackHeaderOptions(route.name),
                            ...pageBackButtonOptions(),
                            headerStyle: nativePageHeaderStyle(palette.background),
                            headerTintColor: palette.text,
                            headerTitleStyle: {
                              ...TYPOGRAPHY.sectionTitle,
                              fontFamily: APP_FONT_FAMILY,
                              color: palette.text,
                            },
                            statusBarStyle: dark ? "light" : "dark",
                          })}
                        >
                          <Stack.Screen
                            name="(tabs)"
                            options={{
                              headerShown: false,
                              statusBarStyle: dark ? "light" : "dark",
                            }}
                          />
                          <Stack.Screen
                            name="onboarding"
                            options={{
                              headerShown: false,
                              presentation: "fullScreenModal",
                            }}
                          />
                          <Stack.Screen
                            name="account"
                            options={{ title: "Konto", presentation: "card" }}
                          />
                          <Stack.Screen
                            name="account-name"
                            options={{ title: "Name ändern", presentation: "card" }}
                          />
                          <Stack.Screen
                            name="calendar-sharing"
                            options={{ headerShown: false, presentation: "card" }}
                          />
                          <Stack.Screen
                            name="calendar-access"
                            options={{ title: "Kalenderzugriff", presentation: "card" }}
                          />
                          <Stack.Screen
                            name="sharing-invite"
                            options={{ headerShown: false, presentation: "card" }}
                          />
                          <Stack.Screen
                            name="auth/callback"
                            options={{ headerShown: false, presentation: "card" }}
                          />
                          <Stack.Screen
                            name="calendar-design"
                            options={{ presentation: "card", title: "Kalender gestalten" }}
                          />
                          <Stack.Screen name="appearance" options={{ presentation: "card" }} />
                          <Stack.Screen name="work-profile" options={{ presentation: "card" }} />
                          <Stack.Screen
                            name="day-editor"
                            options={({ route }) =>
                              entryEditorScreenOptions(
                                Platform.OS,
                                palette.sheetBackground,
                                route.params,
                              )
                            }
                          />
                          <Stack.Screen
                            name="shift-editor"
                            options={({ route }) =>
                              entryEditorScreenOptions(
                                Platform.OS,
                                palette.sheetBackground,
                                route.params,
                              )
                            }
                          />
                          <Stack.Screen
                            name="appointment-editor"
                            options={({ route }) =>
                              entryEditorScreenOptions(
                                Platform.OS,
                                palette.sheetBackground,
                                route.params,
                              )
                            }
                          />
                          <Stack.Screen
                            name="day-details"
                            options={{
                              title: "Tagesdetails",
                              ...nativeSheetScrollEdgeOptions(),
                              presentation: "formSheet",
                              contentStyle: {
                                backgroundColor: dark ? palette.sheetBackground : "transparent",
                              },
                              sheetAllowedDetents: [1],
                              sheetGrabberVisible: true,
                            }}
                          />
                          <Stack.Screen
                            name="quick-add"
                            options={{
                              headerShown: false,
                              presentation: "card",
                              animation: "slide_from_bottom",
                              animationDuration: MOTION.duration.scene,
                              contentStyle: { backgroundColor: palette.background },
                            }}
                          />
                          <Stack.Screen
                            name="calendar-view"
                            options={{
                              title: "Kalender gestalten",
                              presentation: "card",
                              contentStyle: { backgroundColor: palette.background },
                            }}
                          />
                          <Stack.Screen
                            name="info-details"
                            options={{
                              title: "Information",
                              ...nativeSheetScrollEdgeOptions(),
                              presentation: "formSheet",
                              contentStyle: {
                                backgroundColor: dark ? palette.sheetBackground : "transparent",
                              },
                              sheetAllowedDetents: [1],
                              sheetGrabberVisible: true,
                            }}
                          />
                          <Stack.Screen
                            name="app-icon"
                            options={{
                              title: "App-Symbol",
                              presentation: "card",
                              contentStyle: { backgroundColor: palette.groupedBackground },
                            }}
                          />
                          <Stack.Screen
                            name="data-backup"
                            options={{
                              title: "Datensicherung",
                              presentation: "card",
                              contentStyle: { backgroundColor: palette.groupedBackground },
                            }}
                          />
                          <Stack.Screen
                            name="premium-details"
                            options={{
                              title: "Zuschläge erarbeitet",
                              headerShown: false,
                              presentation: "card",
                              contentStyle: { backgroundColor: palette.groupedBackground },
                            }}
                          />
                          <Stack.Screen
                            name="compliance-details"
                            options={{
                              title: CHECK_TITLE,
                              presentation: "card",
                              contentStyle: { backgroundColor: palette.groupedBackground },
                            }}
                          />
                          <Stack.Screen
                            name="check-issue"
                            options={{ ...analysisSheetOptions(), gestureEnabled: true }}
                          />
                          <Stack.Screen
                            name="tariff-assessment"
                            options={{
                              title: "Schichtzulage",
                              ...analysisSheetOptions(),
                              ...(dark
                                ? { contentStyle: { backgroundColor: palette.sheetBackground } }
                                : {}),
                            }}
                          />
                          <Stack.Screen
                            name="profile-selection"
                            options={{ title: "Auswahl", presentation: "card" }}
                          />
                          <Stack.Screen
                            name="settings-editor"
                            options={{
                              title: "Arbeitsprofil",
                              presentation: "card",
                            }}
                          />
                          <Stack.Screen
                            name="shift-selection"
                            options={{
                              headerShown: false,
                              presentation: "formSheet",
                              sheetAllowedDetents: [1],
                              sheetGrabberVisible: true,
                              contentStyle: { backgroundColor: palette.sheetBackground },
                            }}
                          />
                          <Stack.Screen
                            name="template-editor"
                            options={{
                              title: "Dienstvorlage",
                              presentation: "card",
                              contentStyle: { backgroundColor: palette.background },
                            }}
                          />
                          <Stack.Screen name="location-picker" options={textEditorSheetOptions} />
                          <Stack.Screen name="entry-text-editor" options={textEditorSheetOptions} />
                          <Stack.Screen
                            name="salary"
                            options={{
                              title: "Gehalt",
                              presentation: "card",
                              headerShown: false,
                            }}
                          />
                          <Stack.Screen
                            name="salary-details"
                            options={{ presentation: "card", headerShown: false }}
                          />
                          <Stack.Screen
                            name="net-pay-settings"
                            options={{ title: "Netto-Einstellungen", presentation: "card" }}
                          />
                          <Stack.Screen
                            name="salary-payment"
                            options={{ presentation: "card", headerShown: false }}
                          />
                          <Stack.Screen
                            name="net-pay"
                            options={{
                              title: "Netto-Prognose",
                              presentation: "card",
                              headerShown: false,
                            }}
                          />
                          <Stack.Screen
                            name="worktime-details"
                            options={{ title: "Stunden", presentation: "card" }}
                          />
                          <Stack.Screen
                            name="annual-details"
                            options={{ title: "Jahresdetails", presentation: "card" }}
                          />
                          {DEV_TOOLS_AVAILABLE ? (
                            <Stack.Screen
                              name="dev-tools"
                              options={{ title: "Testlabor", presentation: "fullScreenModal" }}
                            />
                          ) : null}
                        </Stack>
                      </ProfileSelectionProvider>
                    </PrivateCloudProvider>
                  </FeedbackProvider>
                  <StatusBar
                    animated
                    barStyle={dark ? "light-content" : "dark-content"}
                    key={dark ? "dark-status" : "light-status"}
                  />
                </ThemeProvider>
              </AppErrorBoundary>
            </AnalysisViewProvider>
          </PflegeShiftRuntimeProvider>
        </CheckPreferencesProvider>
      </CalendarPreferencesProvider>
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
