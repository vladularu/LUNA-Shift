import { TYPOGRAPHY } from "@/theme/typography";
import { Text } from "@/ui/text";
import { INTER_FONTS } from "@/theme/shadcn";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Platform, ScrollView, View } from "react-native";

import { PRODUCT_NAME } from "@/brand";
import type { SettingsInfoSection } from "@/navigation/routes";
import { SettingsInfoPage } from "./settings-info-pages";
import { parseEnumRouteParam, type RouteParam } from "@/navigation/route-params";
import { usePalette } from "@/theme/palette";
import { SurfaceCard } from "@/ui/design-system";
import { LoadFailureView } from "@/ui/loading-view";
import { nativeSheetScrollEdgeOptions } from "@/ui/native-sheet-scroll-edge";
import { BackFooterLayout } from "@/ui/back-footer-layout";
import { SPACING } from "@/theme/tokens";

interface InfoContent {
  readonly title: string;
  readonly intro: string;
  readonly items: readonly {
    readonly title: string;
    readonly text: string;
  }[];
}

const INFO_CONTENT: Readonly<Record<"TVOED_ALLOWANCE" | "CARE_ALLOWANCE", InfoContent>> = {
  TVOED_ALLOWANCE: {
    title: "TVöD-Zulage",
    intro:
      "Die allgemeine TVöD-Zulage wird automatisch aus deinem Tarifprofil und Beschäftigungsumfang abgeleitet.",
    items: [
      {
        title: "Vollzeitbetrag",
        text: `${PRODUCT_NAME} berücksichtigt 25 Euro pro Monat bei Vollzeit, für Beschäftigte von Mitgliedern des KAV Baden-Württemberg 35 Euro. Bei Teilzeit wird der Betrag entsprechend der hinterlegten Wochenarbeitszeit anteilig berechnet.`,
      },
      {
        title: "Geltungsbereich",
        text: "Die Zulage wird nur für unterstützte TVöD-P-Tarifprofile und den jeweils gültigen Tarifzeitraum berücksichtigt.",
      },
      {
        title: "Hinweis",
        text: "Dienstvereinbarungen oder abweichende Arbeitgeberregelungen können die tatsächliche Abrechnung verändern.",
      },
    ],
  },
  CARE_ALLOWANCE: {
    title: "Pflegezulage TVöD-P",
    intro:
      "Die Pflegezulage wird aus dem gültigen Tarifstand und deinem Beschäftigungsumfang berechnet.",
    items: [
      {
        title: "Automatische Höhe",
        text: `${PRODUCT_NAME} verwendet den im gewählten Monat gültigen Vollzeitbetrag und rechnet ihn bei Teilzeit proportional zur Wochenarbeitszeit um.`,
      },
      {
        title: "Tarifprofil",
        text: "Die Berechnung setzt ein unterstütztes TVöD-P-Profil mit Gruppe, Stufe und Bereich voraus.",
      },
      {
        title: "Schätzung",
        text: "Der angezeigte Wert dient der Orientierung und ersetzt nicht die individuelle Entgeltabrechnung.",
      },
    ],
  },
};

const TVL_CARE_INFO: InfoContent = {
  title: "Pflegezulage TV-L",
  intro: "Die allgemeine Pflegezulage für Pflegepersonen und Pflegehelfer an Universitätskliniken.",
  items: [
    {
      title: "Automatische Höhe",
      text: "Der im gewählten Monat gültige Vollzeitbetrag wird bei Teilzeit proportional zu deinen Wochenstunden und der tariflichen Vollzeit gerechnet.",
    },
    {
      title: "Grundlage",
      text: "TV-L Entgeltordnung Anlage A, Teil IV, Vorbemerkung Nr. 8 und Anlage F, Abschnitt IV Nr. 8. Besondere Funktions- oder Tätigkeitszulagen werden nicht automatisch angenommen.",
    },
    { title: "Quelle", text: "TdL: https://www.tdl-online.de/tarifvertraege/tv-l" },
    {
      title: "Schätzung",
      text: "Der angezeigte Wert dient der Orientierung und ersetzt nicht die individuelle Entgeltabrechnung.",
    },
  ],
};

const TVUK_CARE_INFO: InfoContent = {
  title: "Pflegezulage TV-UK",
  intro: "200 € bei Vollzeit für Pflege- und Funktionsdienst nach TV-UK.",
  items: [
    {
      title: "Teilzeit",
      text: "Die Zulage wird entsprechend deinen Wochenstunden anteilig berechnet.",
    },
    {
      title: "Berechtigte Gruppen",
      text: "P-UK6 bis P-UK15 einschließlich P-UK9L. Für P-UK5 wird diese Zulage nicht angenommen.",
    },
    {
      title: "Grundlage",
      text: "TV-UK-Entgelt, Anlage D Teil B, Protokollerklärung 1. Besondere Stations- und Tätigkeitszulagen werden nicht automatisch angenommen.",
    },
    { title: "Quelle", text: "AGU: https://agu-uniklinika.de/tarifvertraege/" },
  ],
};

const TVH_CARE_INFO: InfoContent = {
  title: "Pflegezulage TV-H",
  intro: "TV-H: Pflegezulage für KR5 bis KR12, bei Teilzeit anteilig.",
  items: [
    {
      title: "Tarifstand",
      text: "138,04 € ab August 2025, 142,22 € ab Juli 2026 und 146,20 € ab Oktober 2027 bei Vollzeit. Die Auswertung verwendet den zum Monat passenden Betrag.",
    },
    {
      title: "Berechtigte Gruppen",
      text: "KR5 bis KR12. Für KR13 bis KR16 wird diese Pflegezulage nicht angenommen.",
    },
    {
      title: "Grundlage",
      text: "TV-H §43 Nr. 5a und Tarifeinigung vom 27.03.2026. Besondere Stations- und Tätigkeitszulagen werden nicht automatisch angenommen.",
    },
    {
      title: "Quelle",
      text: "Land Hessen: https://innen.hessen.de/buerger-staat/arbeits-und-dienstrecht/oeffentliches-dienst-und-arbeitsrecht/entgelt",
    },
  ],
};

export function SettingsInfoDetailsScreen() {
  const palette = usePalette();
  const params = useLocalSearchParams<{ section?: RouteParam; tariff?: RouteParam }>();
  const parsedSection = parseEnumRouteParam(params.section, [
    "STORAGE",
    "CALCULATION",
    "ABOUT",
    "TVOED_ALLOWANCE",
    "CARE_ALLOWANCE",
  ] as const);
  const parsedTariff = parseEnumRouteParam(params.tariff, ["TVL", "TVUK", "TVH"] as const);
  if (parsedSection.status !== "valid" || parsedTariff.status === "invalid") {
    return (
      <LoadFailureView
        actionLabel="Schließen"
        message="Der Link zur Information enthält einen unbekannten Bereich."
        onRetry={() => router.back()}
        title="Information kann nicht geöffnet werden"
      />
    );
  }
  const section: SettingsInfoSection = parsedSection.value;
  if (section === "STORAGE" || section === "CALCULATION" || section === "ABOUT") {
    return <SettingsInfoPage section={section} />;
  }
  const content =
    section === "CARE_ALLOWANCE" && parsedTariff.status === "valid"
      ? parsedTariff.value === "TVH"
        ? TVH_CARE_INFO
        : parsedTariff.value === "TVUK"
          ? TVUK_CARE_INFO
          : TVL_CARE_INFO
      : INFO_CONTENT[section];

  return (
    <BackFooterLayout
      nativeSheet={Platform.OS === "ios"}
      onPress={() => router.back()}
      footerTestID="info-details-footer"
      style={{ backgroundColor: palette.sheetBackground }}
    >
      {(bottomPadding) => (
        <ScrollView
          testID="info-details-scroll"
          contentInsetAdjustmentBehavior="automatic"
          style={{ flex: 1, backgroundColor: palette.sheetBackground }}
          contentContainerStyle={{
            flexGrow: 1,
            gap: 14,
            padding: 16,
            paddingBottom: bottomPadding,
          }}
        >
          <Stack.Screen
            options={{
              title: content.title,
              contentStyle: { backgroundColor: palette.sheetBackground },
              headerStyle: { backgroundColor: palette.sheetBackground },
              ...nativeSheetScrollEdgeOptions(),
              headerTintColor: palette.text,
              headerTitleStyle: { color: palette.text },
              statusBarStyle: palette.dark ? "light" : "dark",
            }}
          />
          <Text
            selectable
            style={{
              color: palette.textSecondary,
              fontFamily: INTER_FONTS.regular,
              fontSize: TYPOGRAPHY.small.fontSize,
              lineHeight: TYPOGRAPHY.compact.lineHeight,
            }}
          >
            {content.intro}
          </Text>
          <SurfaceCard>
            {content.items.map((item) => (
              <View
                key={item.title}
                style={{
                  gap: 4,
                  paddingHorizontal: SPACING.lg,
                  paddingVertical: 14,
                }}
              >
                <Text
                  selectable
                  style={{
                    color: palette.text,
                    fontFamily: INTER_FONTS.semibold,
                    fontSize: TYPOGRAPHY.compact.fontSize,
                    fontWeight: "600",
                  }}
                >
                  {item.title}
                </Text>
                <Text
                  selectable
                  style={{
                    color: palette.textMuted,
                    fontFamily: INTER_FONTS.regular,
                    fontSize: TYPOGRAPHY.caption.fontSize,
                    lineHeight: TYPOGRAPHY.label.lineHeight,
                  }}
                >
                  {item.text}
                </Text>
              </View>
            ))}
          </SurfaceCard>
          <View style={{ flex: 1 }} />
        </ScrollView>
      )}
    </BackFooterLayout>
  );
}
