import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { router } from "expo-router";

import { DataBackupScreen } from "@/features/data-backup/data-backup-screen";
import { BackupTempCleanupError } from "@/features/data-backup/backup-temp-file";
import { LocalBackupSelectionError } from "@/features/data-backup/local-backup-restore-errors";
import type { LocalBackupRestoreCandidate } from "@/features/data-backup/local-backup-restore-flow";
import { DARK_PALETTE, LIGHT_PALETTE } from "@/theme/palette-values";

const mockCreateAndShare = jest.fn<() => Promise<"dismissed" | "shared">>();
const mockSelectBackup = jest.fn<() => Promise<"canceled" | "selected">>();
const mockRestoreSelected = jest.fn<() => Promise<void>>();
const mockShowFeedback = jest.fn();
let mockCandidate: LocalBackupRestoreCandidate | null = null;
let mockExportBusy = false;
let mockRestoreBusy = false;
let mockDevToolsAvailable = false;

jest.mock("@/infrastructure/dev-tools-policy", () => ({
  get DEV_TOOLS_AVAILABLE() {
    return mockDevToolsAvailable;
  },
}));

jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: { Screen: () => null },
}));

jest.mock("@/features/data-backup/use-local-backup-export", () => ({
  useLocalBackupExport: () => ({ busy: mockExportBusy, createAndShare: mockCreateAndShare }),
}));

jest.mock("@/features/data-backup/use-local-backup-restore", () => ({
  useLocalBackupRestore: () => ({
    busy: mockRestoreBusy,
    candidate: mockCandidate,
    selectBackup: mockSelectBackup,
    restoreSelected: mockRestoreSelected,
  }),
}));

jest.mock("@/ui/feedback", () => ({
  useFeedback: () => ({ showFeedback: mockShowFeedback }),
}));

describe("DataBackupScreen", () => {
  beforeEach(() => {
    jest.mocked(router.back).mockClear();
    mockExportBusy = false;
    mockRestoreBusy = false;
    mockDevToolsAvailable = false;
    mockCreateAndShare.mockReset();
    mockSelectBackup.mockReset();
    mockRestoreSelected.mockReset();
    mockShowFeedback.mockReset();
    mockCandidate = null;
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  });

  it("shows included and excluded data alongside export and replacement risks", async () => {
    const screen = await render(<DataBackupScreen />);
    expect(screen.getByText("Enthalten")).toBeVisible();
    expect(screen.getByText(/Profil, Vorlagen, Dienste, Termine, Tarifangaben/)).toBeVisible();
    expect(screen.getByText("Nicht enthalten")).toBeVisible();
    expect(
      screen.getByText("Geplante Mitteilungen und zwischengespeicherte Regeln."),
    ).toBeVisible();
    expect(screen.queryByText(/Testlabor/i)).toBeNull();
    expect(screen.getByText(/nicht verschlüsselt/)).toBeVisible();
    expect(screen.getByText(/aktuellen Daten ersetzt/)).toBeVisible();
    expect(mockCreateAndShare).not.toHaveBeenCalled();
    expect(mockRestoreSelected).not.toHaveBeenCalled();
  });

  it.each(["dark", "light"] as const)(
    "uses neutral info colors for both notices in %s mode",
    async (mode) => {
      const scheme = jest
        .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
        .mockReturnValue(mode);
      try {
        const screen = await render(<DataBackupScreen />);
        const color = mode === "dark" ? DARK_PALETTE.info : LIGHT_PALETTE.info;
        expect(screen.getByText(/nicht verschlüsselt/)).toHaveStyle({ color });
        expect(screen.getByText(/aktuellen Daten ersetzt/)).toHaveStyle({ color });
      } finally {
        scheme.mockRestore();
      }
    },
  );

  it.each([false, true])(
    "limits blocked backup instructions to internal builds (dev tools %s)",
    async (available) => {
      mockDevToolsAvailable = available;
      mockCreateAndShare.mockRejectedValue(
        Object.assign(new Error("Im Testlabor ist noch ein Testlauf offen."), {
          name: "LocalBackupBlockedError",
        }),
      );
      const screen = await render(<DataBackupScreen />);
      await fireEvent.press(screen.getByRole("button", { name: "Backup erstellen und teilen" }));
      await waitFor(() =>
        expect(Alert.alert).toHaveBeenLastCalledWith(
          available ? "Testlauf zuerst abschließen" : "Datensicherung nicht möglich",
          available
            ? expect.stringContaining("Testlabor")
            : expect.not.stringMatching(/Testlabor|Testlauf/),
        ),
      );
    },
  );

  it("distinguishes an export cleanup warning from a failed export", async () => {
    mockCreateAndShare.mockRejectedValue(
      new BackupTempCleanupError(false, new Error("private path")),
    );
    const screen = await render(<DataBackupScreen />);
    fireEvent.press(screen.getByRole("button", { name: "Backup erstellen und teilen" }));
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        "Temporäre Datei verblieben",
        expect.stringContaining("Prüfe am gewählten Speicherort"),
      ),
    );
    expect(JSON.stringify(jest.mocked(Alert.alert).mock.calls)).not.toContain("private path");
  });

  it("explains that an import cleanup failure has not replaced any data", async () => {
    mockSelectBackup.mockRejectedValue(
      new BackupTempCleanupError(false, new Error("private path")),
    );
    const screen = await render(<DataBackupScreen />);
    fireEvent.press(screen.getByRole("button", { name: "Backup-Datei auswählen" }));
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        "Temporäre Datei verblieben",
        expect.stringContaining("Wiederherstellung wurde nicht gestartet"),
      ),
    );
    expect(mockRestoreSelected).not.toHaveBeenCalled();
  });

  it("explains the plaintext export before opening the share sheet", async () => {
    const screen = await render(<DataBackupScreen />);

    expect(screen.getByText("Enthalten")).toBeTruthy();
    expect(screen.getByText(/nicht verschlüsselt/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Backup erstellen und teilen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Backup-Datei auswählen" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Zurück zu Mehr" }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(mockCreateAndShare).not.toHaveBeenCalled();
    expect(mockSelectBackup).not.toHaveBeenCalled();
    expect(mockRestoreSelected).not.toHaveBeenCalled();
  });

  it.each(["export", "restore"])(
    "blocks the footer during %s and enables it after completion",
    async (operation) => {
      mockExportBusy = operation === "export";
      mockRestoreBusy = operation === "restore";
      const screen = await render(<DataBackupScreen />);
      const back = screen.getByRole("button", { name: "Zurück zu Mehr" });
      expect(back.props.accessibilityState.disabled).toBe(true);
      await fireEvent.press(back);
      expect(router.back).not.toHaveBeenCalled();
      mockExportBusy = false;
      mockRestoreBusy = false;
      await screen.rerender(<DataBackupScreen />);
      await fireEvent.press(screen.getByRole("button", { name: "Zurück zu Mehr" }));
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(mockRestoreSelected).not.toHaveBeenCalled();
    },
  );

  it("shows a validated backup preview before enabling replacement", async () => {
    mockCandidate = {
      fileName: "LUNA-Shift-Backup-2026-09-02.json",
      backup: {} as LocalBackupRestoreCandidate["backup"],
      preview: {
        createdAt: "2026-09-02T12:00:00.000Z",
        appVersion: "0.1.0",
        databaseSchemaVersion: 12,
        profileIncluded: true,
        templateCount: 7,
        shiftCount: 1,
        appointmentCount: 2,
        monthlyTariffDecisionCount: 1,
        preferenceCount: 4,
        deletedRecordCount: 1,
        firstEntryDate: "2026-09-02",
        lastEntryDate: "2026-10-03",
      },
    };
    const screen = await render(<DataBackupScreen />);

    expect(screen.getByText(mockCandidate.fileName)).toBeTruthy();
    expect(screen.getByText("1 Dienst · 2 Termine")).toBeTruthy();
    expect(screen.getByText("Zeitraum: 02.09.2026 – 03.10.2026")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aktuelle Daten ersetzen" })).toBeTruthy();
  });

  it("opens the destructive confirmation before restoring a validated backup", async () => {
    mockCandidate = {
      fileName: "backup.json",
      backup: {} as LocalBackupRestoreCandidate["backup"],
      preview: {
        createdAt: "2026-09-02T12:00:00.000Z",
        appVersion: null,
        databaseSchemaVersion: 12,
        profileIncluded: true,
        templateCount: 7,
        shiftCount: 1,
        appointmentCount: 0,
        monthlyTariffDecisionCount: 0,
        preferenceCount: 0,
        deletedRecordCount: 0,
        firstEntryDate: "2026-09-02",
        lastEntryDate: "2026-09-02",
      },
    };
    mockRestoreSelected.mockResolvedValue(undefined);
    const screen = await render(<DataBackupScreen />);

    fireEvent.press(screen.getByRole("button", { name: "Aktuelle Daten ersetzen" }));

    expect(mockRestoreSelected).not.toHaveBeenCalled();
    const alertCall = jest.mocked(Alert.alert).mock.calls.at(-1);
    expect(alertCall?.[0]).toBe("Aktuelle Daten ersetzen?");
    expect(alertCall?.[1]).toContain("lässt sich nicht rückgängig machen");
    const buttons = alertCall?.[2];
    expect(buttons?.[1]).toMatchObject({ text: "Daten ersetzen", style: "destructive" });
    buttons?.[1]?.onPress?.();
    await waitFor(() => expect(mockRestoreSelected).toHaveBeenCalledTimes(1));
  });

  it("rejects an invalid selected file without exposing technical details", async () => {
    mockSelectBackup.mockRejectedValue(
      new LocalBackupSelectionError("Der Prüfwert des Backups stimmt nicht."),
    );
    const screen = await render(<DataBackupScreen />);

    fireEvent.press(screen.getByRole("button", { name: "Backup-Datei auswählen" }));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        "Backup nicht verwendbar",
        "Der Prüfwert des Backups stimmt nicht.",
      ),
    );
    expect(mockRestoreSelected).not.toHaveBeenCalled();
  });

  it("reports a handed-off backup but not a dismissed share sheet", async () => {
    mockCreateAndShare.mockResolvedValueOnce("shared");
    const screen = await render(<DataBackupScreen />);

    fireEvent.press(screen.getByRole("button", { name: "Backup erstellen und teilen" }));
    await waitFor(() =>
      expect(mockShowFeedback).toHaveBeenCalledWith({
        message: "Prüfe am gewählten Ort, ob dein Backup gespeichert ist.",
      }),
    );

    mockCreateAndShare.mockResolvedValueOnce("dismissed");
    fireEvent.press(screen.getByRole("button", { name: "Backup erstellen und teilen" }));
    await waitFor(() => expect(mockCreateAndShare).toHaveBeenCalledTimes(2));
    expect(mockShowFeedback).toHaveBeenCalledTimes(1);
  });

  it("keeps failures explicit without claiming that data changed", async () => {
    mockCreateAndShare.mockRejectedValueOnce(new Error("native failure"));
    const screen = await render(<DataBackupScreen />);

    fireEvent.press(screen.getByRole("button", { name: "Backup erstellen und teilen" }));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        "Backup fehlgeschlagen",
        expect.stringContaining("Deine Daten wurden nicht verändert"),
      ),
    );
  });
});
