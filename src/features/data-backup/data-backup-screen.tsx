import { Text } from "@/ui/text";
import { Stack, router } from "expo-router";
import { Alert, View } from "react-native";
import { BackupTempCleanupError } from "@/features/data-backup/backup-temp-file";

import {
  LocalBackupReloadRequiredError,
  LocalBackupRestoreRecoveryError,
  LocalBackupSelectionError,
} from "@/features/data-backup/local-backup-restore-errors";
import { useLocalBackupExport } from "@/features/data-backup/use-local-backup-export";
import { useLocalBackupRestore } from "@/features/data-backup/use-local-backup-restore";
import { DEV_TOOLS_AVAILABLE } from "@/infrastructure/dev-tools-policy";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { confirmDestructiveAction } from "@/ui/confirm-action";
import { InlineNotice, SectionHeader, SurfaceCard } from "@/ui/design-system";
import { useFeedback } from "@/ui/feedback";
import { GlassActionButton } from "@/ui/glass-action-button";
import { ScreenScrollView } from "@/ui/screen-layout";
import { BackFooterLayout } from "@/ui/back-footer-layout";

const BACKUP_DATE_FORMATTER = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function countLabel(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString("de-DE")} ${count === 1 ? singular : plural}`;
}

function backupDate(value: string): string {
  return BACKUP_DATE_FORMATTER.format(new Date(value));
}

function dateRange(first: string | null, last: string | null): string {
  if (first === null || last === null) return "Keine Dienste oder Termine";
  if (first === last) return first.split("-").reverse().join(".");
  return `${first.split("-").reverse().join(".")} – ${last.split("-").reverse().join(".")}`;
}

function showBackupBlockedAlert() {
  if (DEV_TOOLS_AVAILABLE) {
    Alert.alert(
      "Testlauf zuerst abschließen",
      "Im Testlabor ist noch ein Testlauf offen. Stelle zuerst das Original wieder her oder übernimm die Testdaten.",
    );
    return;
  }
  Alert.alert(
    "Datensicherung nicht möglich",
    "Deine Daten wurden nicht verändert. Wende dich an den Support, wenn das Problem weiterhin besteht.",
  );
}

export function DataBackupScreen() {
  const palette = usePalette();
  const { busy: exportBusy, createAndShare } = useLocalBackupExport();
  const { busy: restoreBusy, candidate, restoreSelected, selectBackup } = useLocalBackupRestore();
  const { showFeedback } = useFeedback();
  const busy = exportBusy || restoreBusy;

  async function createBackup() {
    try {
      const result = await createAndShare();
      if (result === "shared") {
        showFeedback({ message: "Prüfe am gewählten Ort, ob dein Backup gespeichert ist." });
      }
    } catch (error) {
      if (error instanceof BackupTempCleanupError) {
        Alert.alert(
          "Temporäre Datei verblieben",
          `${error.message} ${error.operationFailed ? "Der Export wurde nicht erfolgreich abgeschlossen." : "Der Teilen-Dialog ist beendet. Prüfe am gewählten Speicherort, ob deine Sicherung gespeichert wurde."} Deine App-Daten sind unverändert.`,
        );
        return;
      }
      if (error instanceof Error && error.name === "LocalBackupBlockedError") {
        showBackupBlockedAlert();
        return;
      }
      Alert.alert(
        "Backup fehlgeschlagen",
        "Die Backup-Datei konnte nicht erstellt oder geteilt werden. Deine Daten wurden nicht verändert.",
      );
    }
  }

  async function chooseBackup() {
    try {
      const result = await selectBackup();
      if (result === "selected") showFeedback({ message: "Backup wurde geprüft." });
    } catch (error) {
      if (error instanceof BackupTempCleanupError) {
        Alert.alert(
          "Temporäre Datei verblieben",
          `${error.message} Die Wiederherstellung wurde nicht gestartet. Deine App-Daten und die ausgewählte Originaldatei sind unverändert.`,
        );
        return;
      }
      Alert.alert(
        "Backup nicht verwendbar",
        error instanceof LocalBackupSelectionError
          ? error.message
          : "Die Datei konnte nicht gelesen oder geprüft werden. Deine Daten wurden nicht verändert.",
      );
    }
  }

  async function restoreBackup() {
    try {
      await restoreSelected();
    } catch (error) {
      if (error instanceof Error && error.name === "LocalBackupBlockedError") {
        showBackupBlockedAlert();
        return;
      }
      if (error instanceof LocalBackupReloadRequiredError) {
        Alert.alert("Daten wiederhergestellt", error.message);
        return;
      }
      if (error instanceof LocalBackupRestoreRecoveryError) {
        Alert.alert("Neustart erforderlich", error.message);
        return;
      }
      Alert.alert(
        "Wiederherstellung fehlgeschlagen",
        "Deine Daten wurden nicht ersetzt. Prüfe die Datei und versuche es erneut.",
      );
    }
  }

  function confirmRestore() {
    if (candidate === null) return;
    confirmDestructiveAction({
      title: "Aktuelle Daten ersetzen?",
      message: `Das Backup vom ${backupDate(candidate.preview.createdAt)} ersetzt deine aktuellen Daten. Das lässt sich nicht rückgängig machen.`,
      confirmLabel: "Daten ersetzen",
      onConfirm: () => void restoreBackup(),
    });
  }

  return (
    <BackFooterLayout
      disabled={busy}
      label="Zurück zu Mehr"
      onPress={() => router.back()}
      style={{ backgroundColor: palette.groupedBackground }}
    >
      {(bottomPadding) => (
        <ScreenScrollView
          bottomPadding={bottomPadding}
          contentGap={SPACING.xxl}
          surface="groupedBackground"
        >
          <Stack.Screen
            options={{
              title: "Datensicherung",
              headerStyle: { backgroundColor: palette.background },
              headerTintColor: palette.text,
              headerTitleStyle: { color: palette.text },
              statusBarStyle: palette.dark ? "light" : "dark",
            }}
          />

          <View style={{ gap: SPACING.lg }}>
            <SectionHeader title="Backup erstellen" />
            <SurfaceCard style={{ padding: SPACING.lg, gap: SPACING.sm }}>
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                selectable
                style={{ color: palette.text, ...TYPOGRAPHY.bodyStrong }}
              >
                Enthalten
              </Text>
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                selectable
                style={{ color: palette.textMuted, ...TYPOGRAPHY.body }}
              >
                Profil, Vorlagen, Dienste, Termine, Tarifangaben und sichtbare Einstellungen.
              </Text>
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                selectable
                style={{ color: palette.text, ...TYPOGRAPHY.bodyStrong }}
              >
                Nicht enthalten
              </Text>
              <Text
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                selectable
                style={{ color: palette.textMuted, ...TYPOGRAPHY.body }}
              >
                Geplante Mitteilungen und zwischengespeicherte Regeln.
              </Text>
            </SurfaceCard>
            <InlineNotice
              message="Die Datei enthält persönliche Daten und ist nicht verschlüsselt. Bewahre sie geschützt auf."
              tone="info"
            />
            <GlassActionButton
              backgroundColor={palette.primaryAction}
              foregroundColor={palette.onPrimaryAction}
              busy={exportBusy}
              label={exportBusy ? "Backup wird erstellt" : "Backup erstellen und teilen"}
              disabled={restoreBusy}
              onPress={() => void createBackup()}
            />
          </View>

          <View style={{ gap: SPACING.lg }}>
            <SectionHeader title="Backup wiederherstellen" />

            <InlineNotice
              message="Beim Wiederherstellen werden deine aktuellen Daten ersetzt. Sichere sie vorher."
              tone="info"
            />

            {candidate === null ? (
              <GlassActionButton
                backgroundColor={palette.surfaceRaised}
                foregroundColor={palette.primary}
                disabled={busy}
                label="Backup-Datei auswählen"
                onPress={() => void chooseBackup()}
              />
            ) : (
              <>
                <SurfaceCard style={{ padding: SPACING.lg, gap: SPACING.sm }}>
                  <Text
                    maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    numberOfLines={2}
                    selectable
                    style={{ color: palette.text, ...TYPOGRAPHY.bodyStrong }}
                  >
                    {candidate.fileName}
                  </Text>
                  <Text
                    maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    selectable
                    style={{ color: palette.textMuted, ...TYPOGRAPHY.body }}
                  >
                    Erstellt am {backupDate(candidate.preview.createdAt)}
                  </Text>
                  <Text
                    maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    selectable
                    style={{ color: palette.text, ...TYPOGRAPHY.body }}
                  >
                    {countLabel(candidate.preview.shiftCount, "Dienst", "Dienste")} ·{" "}
                    {countLabel(candidate.preview.appointmentCount, "Termin", "Termine")}
                  </Text>
                  <Text
                    maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    selectable
                    style={{ color: palette.text, ...TYPOGRAPHY.body }}
                  >
                    {countLabel(candidate.preview.templateCount, "Vorlage", "Vorlagen")} ·{" "}
                    {countLabel(
                      candidate.preview.monthlyTariffDecisionCount,
                      "Tarifmonat",
                      "Tarifmonate",
                    )}
                  </Text>
                  <Text
                    maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    selectable
                    style={{ color: palette.textMuted, ...TYPOGRAPHY.body }}
                  >
                    Zeitraum:{" "}
                    {dateRange(candidate.preview.firstEntryDate, candidate.preview.lastEntryDate)}
                  </Text>
                  <Text
                    maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    selectable
                    style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}
                  >
                    Profil {candidate.preview.profileIncluded ? "enthalten" : "nicht enthalten"} ·{" "}
                    {countLabel(
                      candidate.preview.preferenceCount,
                      "sichtbare Einstellung",
                      "sichtbare Einstellungen",
                    )}
                    {candidate.preview.deletedRecordCount > 0
                      ? ` · ${countLabel(candidate.preview.deletedRecordCount, "gelöschter Datensatz", "gelöschte Datensätze")}`
                      : ""}
                  </Text>
                </SurfaceCard>

                <GlassActionButton
                  backgroundColor={palette.surfaceRaised}
                  foregroundColor={palette.primary}
                  disabled={busy}
                  label="Andere Datei wählen"
                  onPress={() => void chooseBackup()}
                />
                <GlassActionButton
                  busy={restoreBusy}
                  label={restoreBusy ? "Daten werden wiederhergestellt" : "Aktuelle Daten ersetzen"}
                  backgroundColor={palette.dangerAction}
                  foregroundColor={palette.onDanger}
                  disabled={exportBusy}
                  onPress={confirmRestore}
                />
              </>
            )}
          </View>
        </ScreenScrollView>
      )}
    </BackFooterLayout>
  );
}
