import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Share, Platform } from "react-native";
import { shareReport } from "./share-report.native";
import type { ReportDocument } from "./report-document";

const mockFiles = new Map<string, string>();
const mockNativeFormat =
  jest.fn<(operation: string, payload: string, lane: null) => Promise<string>>();
const mockNativeEngine = jest.fn<
  () => {
    exportFormatVersion: number;
    invoke: typeof mockNativeFormat;
  } | null
>();
const mockPrint =
  jest.fn<
    (options: {
      html: string;
      width: number;
      height: number;
      margins: Record<string, number>;
    }) => Promise<{ uri: string; numberOfPages: number }>
  >();
let mockWriteFailure = false;
let mockMoveFailure = false;
jest.mock("expo", () => ({ requireOptionalNativeModule: () => mockNativeEngine() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("expo-print", () => ({
  printToFileAsync: (options: Parameters<typeof mockPrint>[0]) => mockPrint(options),
}));
jest.mock("expo-file-system", () => ({
  Paths: { cache: { uri: "file:///cache/" } },
  File: class {
    uri: string;
    constructor(parent: string | { uri: string }, name?: string) {
      this.uri = (typeof parent === "string" ? parent : parent.uri) + (name ?? "");
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    create() {
      mockFiles.set(this.uri, "");
    }
    write(text: string) {
      if (mockWriteFailure) throw new Error("write");
      mockFiles.set(this.uri, text);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
    move(target: { uri: string }) {
      if (mockMoveFailure) throw new Error("move");
      mockFiles.set(target.uri, mockFiles.get(this.uri) ?? "");
      mockFiles.delete(this.uri);
      this.uri = target.uri;
    }
  },
}));
const report: ReportDocument = {
  period: "2026-08",
  createdAt: "2026-08-15",
  rows: [
    {
      section: "Notizen",
      period: "2026-08",
      record: "Dienst",
      field: "note",
      label: "Notiz",
      value: "Übergabe",
      unit: "",
    },
  ],
  entries: [
    {
      date: "2026-08-03",
      title: "Früh",
      kind: "SHIFT",
      typeLabel: "Früh",
      color: "#338544",
      allDay: false,
      startTime: "06:00",
      endTime: "14:00",
      nextDay: false,
      breakMinutes: 30,
      durationMinutes: 450,
      creditMinutes: 0,
    },
  ],
};
describe("lokaler Berichtsexport", () => {
  beforeEach(() => {
    mockFiles.clear();
    mockWriteFailure = false;
    mockMoveFailure = false;
    mockNativeEngine.mockReturnValue(null);
    jest.replaceProperty(Platform, "OS", "ios");
    mockPrint.mockImplementation(async () => {
      mockFiles.set("file:///cache/printed.pdf", "PDF");
      return { uri: "file:///cache/printed.pdf", numberOfPages: 1 };
    });
    jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
  });
  it("hält die CSV bis zum Ende des Teilen-Dialogs und entfernt sie danach", async () => {
    let finish: (() => void) | undefined;
    jest.spyOn(Share, "share").mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return { action: Share.sharedAction };
    });
    const exportPromise = shareReport(report, "CSV");
    expect(mockFiles.get("file:///cache/LUNA-Shift-Bericht-2026-08-uuid.csv")).toContain("Früh");
    expect(Share.share).toHaveBeenCalledWith(
      { url: "file:///cache/LUNA-Shift-Bericht-2026-08-uuid.csv" },
      { subject: "LUNA Shift Bericht 2026-08" },
    );
    finish?.();
    await exportPromise;
    expect(mockFiles.size).toBe(0);
  });
  it("räumt auch bei abgebrochenem Teilen auf", async () => {
    jest.spyOn(Share, "share").mockResolvedValue({ action: Share.dismissedAction });
    await shareReport(report, "CSV");
    expect(mockFiles.size).toBe(0);
  });
  it("übergibt Kalendereinträge an Rust und teilt das native CSV", async () => {
    const csv = '\uFEFF"Kalenderdaten aus Rust"\r\n';
    mockNativeEngine.mockReturnValue({ exportFormatVersion: 1, invoke: mockNativeFormat });
    mockNativeFormat.mockResolvedValue(JSON.stringify({ ok: true, text: csv }));
    jest.spyOn(Share, "share").mockImplementation(async () => {
      expect(mockFiles.get("file:///cache/LUNA-Shift-Bericht-2026-08-uuid.csv")).toBe(csv);
      return { action: Share.sharedAction };
    });

    await shareReport(report, "CSV");

    expect(mockNativeFormat).toHaveBeenCalledWith(
      "exportFormat",
      JSON.stringify({ format: "calendarCsv", entries: report.entries, targets: [] }),
      null,
    );
    expect(mockFiles.size).toBe(0);
  });
  it("teilt ein fertiges CSV direkt und formatiert es kein zweites Mal", async () => {
    const nativeCsv = '\uFEFF"Monat";"Von";"Bis"\r\n';
    mockNativeEngine.mockReturnValue({ exportFormatVersion: 1, invoke: mockNativeFormat });
    jest.spyOn(Share, "share").mockImplementation(async () => {
      expect(mockFiles.get("file:///cache/LUNA-Shift-Dienstplan-Check-2026-08-uuid.csv")).toBe(
        nativeCsv,
      );
      return { action: Share.sharedAction };
    });
    await shareReport({ ...report, nativeCsv }, "CSV", {
      csvContent: "checks",
      layout: "standard",
      includeSalary: true,
    });
    expect(mockNativeFormat).not.toHaveBeenCalled();
    expect(mockFiles.size).toBe(0);
  });
  it("räumt bei Schreibfehlern auf", async () => {
    mockWriteFailure = true;
    await expect(shareReport(report, "CSV")).rejects.toThrow("write");
    expect(Share.share).not.toHaveBeenCalled();
    expect(mockFiles.size).toBe(0);
  });
  it("teilt ein benanntes PDF und räumt sämtliche temporären Dateien auf", async () => {
    await shareReport(report, "PDF");
    expect(mockPrint).toHaveBeenCalledTimes(1);
    expect(mockPrint.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        width: 595,
        height: 842,
        margins: { top: 36, bottom: 36, left: 36, right: 36 },
      }),
    );
    const html = mockPrint.mock.calls[0][0].html;
    expect(html).toContain("height:768px");
    expect(html).not.toContain("height:768pt");
    expect(html).toContain("@page{size:A4;margin:0}");
    expect(Share.share).toHaveBeenCalledWith(
      { url: "file:///cache/LUNA-Shift-Bericht-2026-08-uuid.pdf" },
      { subject: "LUNA Shift Bericht 2026-08" },
    );
    expect(mockFiles.size).toBe(0);
  });
  it("entfernt das gerenderte PDF, wenn die Umbenennung fehlschlägt", async () => {
    mockMoveFailure = true;
    await expect(shareReport(report, "PDF")).rejects.toThrow("zum Teilen vorbereitet");
    expect(mockFiles.size).toBe(0);
    expect(Share.share).not.toHaveBeenCalled();
  });
  it("entfernt das PDF, wenn Teilen fehlschlägt", async () => {
    jest.spyOn(Share, "share").mockRejectedValue(new Error("share"));
    await expect(shareReport(report, "PDF")).rejects.toThrow("Teilen-Dialog");
    expect(mockFiles.size).toBe(0);
  });
  it("teilt kein PDF außerhalb des bestätigten Seitenlimits und räumt es auf", async () => {
    mockPrint.mockImplementation(async () => {
      mockFiles.set("file:///cache/printed.pdf", "PDF");
      return { uri: "file:///cache/printed.pdf", numberOfPages: 4 };
    });
    await expect(shareReport(report, "PDF")).rejects.toThrow("4 PDF-Seiten");
    expect(mockPrint).toHaveBeenCalledTimes(2);
    expect(Share.share).not.toHaveBeenCalled();
    expect(mockFiles.size).toBe(0);
  });
  it("beendet Fehler des PDF-Moduls ohne leere Dateien zu teilen", async () => {
    mockPrint.mockRejectedValue(new Error("native module"));
    await expect(shareReport(report, "PDF")).rejects.toThrow("von iOS abgebrochen");
    expect(mockFiles.size).toBe(0);
    expect(Share.share).not.toHaveBeenCalled();
  });
  it("entfernt eine native PDF-Datei mit ungültiger Seitenzahl", async () => {
    mockPrint.mockImplementation(async () => {
      mockFiles.set("file:///cache/invalid.pdf", "PDF");
      return { uri: "file:///cache/invalid.pdf", numberOfPages: 0 };
    });
    await expect(shareReport(report, "PDF")).rejects.toThrow("keine gültige PDF-Datei");
    expect(mockPrint).toHaveBeenCalledTimes(1);
    expect(mockFiles.size).toBe(0);
    expect(Share.share).not.toHaveBeenCalled();
  });
  it("passt einen iOS-Seitenüberlauf einmal an, erhält den Inhalt und teilt danach", async () => {
    mockPrint.mockImplementationOnce(async () => {
      mockFiles.set("file:///cache/oversized.pdf", "PDF");
      return { uri: "file:///cache/oversized.pdf", numberOfPages: 4 };
    });
    await shareReport(report, "PDF");
    expect(mockPrint).toHaveBeenCalledTimes(2);
    expect(mockPrint.mock.calls[0][0].html).toContain("height:768px");
    expect(mockPrint.mock.calls[1][0].html).toContain("height:721.92px");
    expect(mockPrint.mock.calls[1][0].html).toContain("Früh");
    expect(Share.share).toHaveBeenCalledTimes(1);
    expect(mockFiles.size).toBe(0);
  });
  const reportWithChecks: ReportDocument = {
    ...report,
    checkMonths: [
      {
        month: report.period,
        status: "",
        counts: { legal: 2, workplace: 3 },
        findings: ["Tarif A", "Tarif B", "Betrieb A", "Betrieb B", "Betrieb C"].map(
          (title, index) => ({
            area: index < 2 ? "legal" : "workplace",
            category: index < 2 ? "Tarifliche Prüfung" : "Betriebsregeln",
            from: "2026-08-03",
            until: "2026-08-03",
            title,
            description: "",
          }),
        ),
      },
    ],
  };

  it("druckt alle fünf Befunde einschließlich der Betriebsregeln auf der vorgesehenen Seite", async () => {
    await shareReport(reportWithChecks, "PDF");
    expect(mockPrint).toHaveBeenCalledTimes(1);
    const html = mockPrint.mock.calls[0][0].html;
    expect(html.match(/class="check-finding"/g)).toHaveLength(5);
    expect(html).toContain("Betriebsregeln · Betrieb C");
    expect(html).not.toContain("von 5 Hinweisen angezeigt");
  });

  it("kürzt die Liste bei einer unbeabsichtigten Extraseite und zeigt weiterhin Betriebsregeln", async () => {
    mockPrint.mockImplementation(async () => {
      mockFiles.set("file:///cache/printed.pdf", "PDF");
      return { uri: "file:///cache/printed.pdf", numberOfPages: 2 };
    });
    mockPrint
      .mockImplementationOnce(async () => {
        mockFiles.set("file:///cache/oversized.pdf", "PDF");
        return { uri: "file:///cache/oversized.pdf", numberOfPages: 3 };
      })
      .mockImplementationOnce(async () => {
        mockFiles.set("file:///cache/oversized.pdf", "PDF");
        return { uri: "file:///cache/oversized.pdf", numberOfPages: 3 };
      });
    await shareReport(reportWithChecks, "PDF");
    expect(mockPrint).toHaveBeenCalledTimes(3);
    const html = mockPrint.mock.calls[2][0].html;
    expect(html.match(/class="check-finding"/g)).toHaveLength(3);
    expect(html).toContain("Betriebsregeln · Betrieb A");
    expect(html).toContain("3 von 5 Hinweisen angezeigt");
    expect(Share.share).toHaveBeenCalledTimes(1);
    expect(mockFiles.size).toBe(0);
  });

  it("blockiert Plattformen außerhalb des freigegebenen iPhone-Scopes", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    await expect(shareReport(report, "CSV")).rejects.toThrow("iPhone");
    expect(mockFiles.size).toBe(0);
  });
});
