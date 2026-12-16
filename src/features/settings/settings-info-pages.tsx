import { Stack } from "expo-router";
import {
  Archive,
  CalendarCheck,
  ChartColumn,
  Clock,
  ClockPlus,
  Cloud,
  Coffee,
  Info,
  LockKeyhole,
  MapPin,
  ShieldCheck,
  Smartphone,
  Sparkle,
  Sun,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react-native";
import { type ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";

import { PRODUCT_NAME } from "@/brand";
import { APP_VERSION } from "@/infrastructure/app-version";
import { usePalette } from "@/theme/palette";
import { CONTROL_CORNERS, INFO_COLORS, INFO_ICON_SHADOW, SPACING } from "@/theme/tokens";
import { TYPOGRAPHY } from "@/theme/typography";
import { SurfaceCard } from "@/ui/design-system";
import { pageBackButtonOptions } from "@/ui/native-page-header";
import { nativeSheetScrollEdgeOptions } from "@/ui/native-sheet-scroll-edge";
import { Text, useTextScale } from "@/ui/text";
import { useLunaWindowDimensions } from "@/ui/use-luna-window-dimensions";

import { InfoDisclosure, InfoScrollView } from "./info-disclosure";

const iconSize = 22;
const indent = iconSize + SPACING.md;

function Group({ children }: { children: ReactNode }) {
  const palette = usePalette();
  const backgroundColor = palette.dark ? INFO_COLORS.cardDark : palette.surface;
  return (
    <SurfaceCard style={{ backgroundColor, borderColor: backgroundColor }}>{children}</SurfaceCard>
  );
}

function Topic({
  icon: Icon,
  title,
  summary,
  children,
  initialOpen = false,
  first = false,
}: {
  icon: LucideIcon;
  title: string;
  summary?: string;
  children?: ReactNode;
  initialOpen?: boolean;
  first?: boolean;
}) {
  const palette = usePalette();
  const row = (
    <View style={styles.row}>
      <Icon
        style={palette.dark ? undefined : INFO_ICON_SHADOW}
        color={INFO_COLORS.moon}
        size={iconSize}
        strokeWidth={1.8}
        accessible={false}
      />
      <View style={styles.copy}>
        <Text
          accessibilityRole={children ? undefined : "header"}
          style={[TYPOGRAPHY.highlightTitle, { color: palette.text }]}
        >
          {title}
        </Text>
        {summary && (
          <Text style={[TYPOGRAPHY.compact, { color: palette.textSecondary }]}>{summary}</Text>
        )}
      </View>
    </View>
  );
  return (
    <View style={styles.topic}>
      {!first && (
        <View
          style={{
            marginLeft: indent,
            height: StyleSheet.hairlineWidth,
            backgroundColor: palette.border,
          }}
        />
      )}
      {children ? (
        <InfoDisclosure title={title} summary={summary} initialOpen={initialOpen} label={row}>
          {children}
        </InfoDisclosure>
      ) : (
        row
      )}
    </View>
  );
}

function Paragraph({ children }: { children: string }) {
  const palette = usePalette();
  return (
    <Text selectable style={[TYPOGRAPHY.compact, { color: palette.textSecondary }]}>
      {children}
    </Text>
  );
}

function About() {
  const palette = usePalette();
  const star = INFO_COLORS.moon;
  return (
    <>
      <View style={styles.brand}>
        <View style={styles.logoRow}>
          <Sparkle
            size={11}
            color={star}
            fill={star}
            accessible={false}
            style={[{ marginBottom: SPACING.xxl }, !palette.dark && INFO_ICON_SHADOW]}
          />
          <Image
            accessibilityLabel={PRODUCT_NAME}
            accessible
            style={styles.logo}
            resizeMode="contain"
            source={
              palette.dark
                ? require("../../../assets/brand/lunashift/logo-stacked-dark.png")
                : require("../../../assets/brand/lunashift/logo-stacked-light.png")
            }
          />
          <Sparkle
            size={11}
            color={star}
            fill={star}
            accessible={false}
            style={[{ marginTop: SPACING.xxl }, !palette.dark && INFO_ICON_SHADOW]}
          />
        </View>
        <Text style={[styles.intro, { color: palette.textSecondary, textAlign: "center" }]}>
          Dein Dienstplan. Dein Überblick.
        </Text>
      </View>
      <Group>
        <Topic
          first
          icon={CalendarCheck}
          title="Dienstplanung"
          summary="Plane deine Dienste, Termine und Abwesenheiten in einem Kalender."
        />
        <Topic
          icon={ChartColumn}
          title="Arbeitszeit & Gehalt"
          summary="Behalte deine Arbeitsstunden, Zuschläge und dein voraussichtliches Gehalt im Blick."
        />
        <Topic
          icon={ShieldCheck}
          title="Dienstplan-Check"
          summary="Erhalte Hinweise zu Ruhezeiten und möglichen Konflikten im Dienstplan."
        />
        <Topic
          icon={LockKeyhole}
          title="Deine Daten"
          summary="LUNA läuft offline und ohne Konto. Du entscheidest, ob du die Cloud nutzt oder deinen Kalender teilst."
        />
      </Group>
      <Text
        selectable
        style={[TYPOGRAPHY.highlightSummary, { color: palette.textMuted, textAlign: "center" }]}
      >
        Version {APP_VERSION}
      </Text>
    </>
  );
}

function TimeExample() {
  const palette = usePalette();
  const { width } = useLunaWindowDimensions();
  const scale = useTextScale();
  const stacked = width < 350 || scale > 1.15;

  return (
    <View
      accessible
      accessibilityLabel="8 Stunden 30 Minuten Dienstzeit minus 30 Minuten Pause ergeben 8 Stunden Ist-Zeit."
      style={[
        styles.example,
        {
          flexDirection: stacked ? "column" : "row",
          backgroundColor: palette.dark ? palette.sheetBackground : palette.surfaceMuted,
        },
      ]}
    >
      {["Dienstzeit", "Pause", "Ist-Zeit"].map((label, i) => (
        <View
          key={label}
          style={{ flexDirection: "row", alignItems: "center", flex: stacked ? undefined : 1 }}
        >
          {i > 0 && (
            <Text style={[TYPOGRAPHY.bodyStrong, { color: palette.textSecondary }]}>
              {i === 1 ? "−" : "="}
            </Text>
          )}
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text
              style={[TYPOGRAPHY.highlightTitle, { color: palette.text }, i === 2 && styles.result]}
            >
              {["8:30 h", "0:30 h", "8:00 h"][i]}
            </Text>
            <Text style={[TYPOGRAPHY.highlightSummary, { color: palette.textSecondary }]}>
              {label}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Calculation() {
  const palette = usePalette();
  return (
    <>
      <Text selectable style={[styles.intro, { color: palette.textSecondary }]}>
        LUNA berechnet deine Arbeitszeit und dein voraussichtliches Gehalt auf deinem Gerät.
        Grundlage sind deine Dienste, dein Arbeitszeitmodell und dein Tarifprofil.
      </Text>
      <Group>
        <Topic first icon={Clock} title="Arbeitszeit" initialOpen>
          <View style={{ marginLeft: indent }}>
            <Paragraph>LUNA zieht die Pausen von der Dienstzeit ab. Hier ein Beispiel.</Paragraph>
          </View>
          <TimeExample />
        </Topic>
        <Topic icon={Coffee} title="Pausen">
          <Paragraph>
            Für die reguläre Arbeitszeitberechnung genügt die gesamte Pausendauer. Für einzelne
            Prüfungen und Zuschläge kann auch der Zeitpunkt der Pause wichtig sein.
          </Paragraph>
        </Topic>
        <Topic icon={Sun} title="Feiertage & Zuschläge">
          <Paragraph>
            LUNA berücksichtigt die Feiertage an deinem Arbeitsort, die Uhrzeit und die Regeln
            deines Tarifprofils. Überschneidungen teilt LUNA minutengenau auf.
          </Paragraph>
        </Topic>
        <Topic icon={ClockPlus} title="Tarifliche Überstunden">
          <Paragraph>
            Für die Berechnung tariflicher Überstunden reicht der Eintrag zusätzlicher Arbeitszeit
            allein nicht aus. Gib im Dienst unter „Tariflich bestätigt“ an, ob die Überstunden
            bestätigt sind. Wie LUNA sie berücksichtigt, hängt von deinem Tarifprofil ab.
          </Paragraph>
        </Topic>
        <Topic icon={ShieldCheck} title="Dienstplan-Check">
          <Paragraph>
            LUNA kann nur die Arbeitszeiten prüfen, die du erfasst hast. Wenn du mehrere Jobs hast,
            trage die Zeiten aus allen Beschäftigungen ein.
          </Paragraph>
          <Paragraph>
            Welche Angaben für eine Prüfung fehlen, erfährst du im Dienstplan-Check.
          </Paragraph>
        </Topic>
      </Group>
      <View style={styles.note}>
        <Info color={palette.textMuted} size={20} accessible={false} />
        <View style={styles.copy}>
          <Text
            accessibilityRole="header"
            style={[TYPOGRAPHY.compact, { fontWeight: "600", color: palette.text }]}
          >
            Hinweis zur Gehaltsschätzung
          </Text>
          <Text selectable style={[TYPOGRAPHY.small, { color: palette.textSecondary }]}>
            Die Beträge dienen der Orientierung. Sie ersetzen weder deine Gehaltsabrechnung noch
            eine Rechtsberatung. Maßgeblich sind dein Tarifvertrag und die betrieblichen
            Vereinbarungen.
          </Text>
        </View>
      </View>
    </>
  );
}

function Privacy() {
  const palette = usePalette();
  return (
    <>
      <Text selectable style={[styles.intro, { color: palette.textSecondary }]}>
        LUNA funktioniert offline und ohne Konto. Deine Daten werden auf diesem Gerät gespeichert.
      </Text>
      <Group>
        <Topic
          first
          icon={Smartphone}
          title="Auf deinem Gerät"
          summary="Dienste, Termine und Einstellungen sind auch offline verfügbar."
        >
          <Paragraph>
            Auch dein Tarifprofil und deine persönlichen Angaben kannst du ohne Anmeldung nutzen.
            Für die private Cloud und Kalenderfreigaben brauchst du ein Konto.
          </Paragraph>
        </Topic>
        <Topic
          icon={Cloud}
          title="LUNA Cloud"
          summary="Du entscheidest, ob du deine Daten sicherst und synchronisierst."
        >
          <Paragraph>
            Erst wenn du die private Cloud aktivierst, sichert und synchronisiert LUNA deine Daten.
            Dazu gehören auch Notizen, Ortsangaben, Gehalts- und Steuerdaten sowie dein
            Kalenderfoto.
          </Paragraph>
          <Paragraph>
            Andere LUNA-Nutzer haben keinen Zugriff auf deine private Sicherung. Die Daten sind bei
            der Übertragung und beim Anbieter verschlüsselt.
          </Paragraph>
          <Paragraph>
            Die aktuelle Sicherung bleibt erhalten. Für die letzten 30 Kalendertage speichert LUNA
            zusätzlich höchstens eine ältere Sicherung pro Tag.
          </Paragraph>
        </Topic>
        <Topic
          icon={Users}
          title="Kalender teilen"
          summary="Andere können freigegebene Inhalte ansehen, aber nicht bearbeiten."
        >
          <Paragraph>
            Für das Teilen und das Annehmen einer Einladung brauchst du ein Konto. Beim Erstellen
            der Einladung speichert LUNA die ausgewählten Dienste, Termine und Notizen online. Du
            kannst dein Profilbild separat freigeben.
          </Paragraph>
          <Paragraph>
            Orte sowie Gehalts- und Steuerdaten sind von der Kalenderfreigabe ausgeschlossen.
          </Paragraph>
          <Paragraph>
            Du kannst eine Freigabe jederzeit beenden. Empfangene Kalender sind offline höchstens 24
            Stunden sichtbar. Sobald LUNA den Widerruf erkennt, entfernt die App den Kalender.
          </Paragraph>
        </Topic>
      </Group>
      <Group>
        <Topic
          first
          icon={Archive}
          title="Datensicherung"
          summary="Speichere eine Sicherungsdatei außerhalb der App."
        >
          <Paragraph>
            Unter „Mehr → Datensicherung“ kannst du die Datei erstellen und vor dem Wiederherstellen
            prüfen. Wenn du die App löschst, können lokale Daten verloren gehen.
          </Paragraph>
        </Topic>
        <Topic
          icon={MapPin}
          title="Ortssuche & Karten"
          summary="Für die Suche und die Kartenvorschau nutzt LUNA externe Dienste."
        >
          <Paragraph>
            Ab drei Zeichen geht deine Suche auf dem iPhone an Apple, auf Android an den Suchdienst
            des Systems. Sie geht nicht an einen LUNA-Server. LUNA fragt dafür keine GPS-Position
            ab. Android kann trotzdem eine Standortberechtigung verlangen.
          </Paragraph>
          <Paragraph>
            Die Vorschau lädt Karten von Apple oder Google. Beim Öffnen in Apple Karten oder Google
            Maps erhält der jeweilige Anbieter die Koordinaten. Es gelten auch dessen
            Datenschutzbedingungen.
          </Paragraph>
          <Paragraph>
            Ortsname, Adresse und Koordinaten bleiben verschlüsselt auf deinem Gerät gespeichert.
          </Paragraph>
        </Topic>
        <Topic
          icon={Trash2}
          title="Daten löschen"
          summary="Einträge bleiben nach dem Löschen mindestens 90 Tage gespeichert."
        >
          <Paragraph>
            Gelöschte Dienste und Termine verschwinden sofort aus dem Kalender. Die Daten bleiben
            mindestens 90 Tage verschlüsselt auf deinem Gerät. Falls eine Änderung an einem
            geteilten Kalender noch aussteht, wartet LUNA zusätzlich auf die Bestätigung des
            Servers.
          </Paragraph>
          <Paragraph>
            Vorlagen bleiben gespeichert, solange Dienste oder eine noch benötigte Sicherung im
            internen Testlabor darauf zugreifen.
          </Paragraph>
        </Topic>
      </Group>
    </>
  );
}

const pages = {
  ABOUT: { title: `Über ${PRODUCT_NAME}`, Content: About },
  STORAGE: { title: "Daten & Datenschutz", Content: Privacy },
  CALCULATION: { title: "So rechnet LUNA", Content: Calculation },
};

export function SettingsInfoPage({ section }: { section: keyof typeof pages }) {
  const palette = usePalette();
  const { title, Content } = pages[section];
  const backgroundColor = palette.sheetBackground;
  // Keep the scroll view directly under the native form sheet during resizing.
  return (
    <InfoScrollView
      key={section}
      testID="info-details-scroll"
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor }}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen
        options={{
          title,
          contentStyle: { backgroundColor },
          headerStyle: { backgroundColor },
          ...nativeSheetScrollEdgeOptions(),
          ...pageBackButtonOptions(undefined, "Zurück", true),
          headerTintColor: palette.text,
          headerTitleStyle: { color: palette.text },
          statusBarStyle: palette.dark ? "light" : "dark",
        }}
      />
      <Content />
    </InfoScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.lg },
  brand: { alignItems: "center", gap: SPACING.md },
  logoRow: { flexDirection: "row", alignItems: "center", gap: SPACING.xl },
  logo: { width: 150, aspectRatio: 2048 / 1733 },
  intro: { ...TYPOGRAPHY.body, marginHorizontal: SPACING.xxs },
  topic: { paddingHorizontal: SPACING.lg },
  row: {
    flexShrink: 1,
    flexGrow: 1,
    flexDirection: "row",
    gap: SPACING.md,
    paddingVertical: SPACING.inset,
  },
  copy: { flex: 1, gap: SPACING.xxs },
  result: { fontWeight: "700" },
  example: { ...CONTROL_CORNERS, padding: SPACING.md, gap: SPACING.xxs },
  note: { flexDirection: "row", gap: SPACING.md, paddingHorizontal: SPACING.xxs },
});
