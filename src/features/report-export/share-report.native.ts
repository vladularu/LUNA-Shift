import { Platform, Share } from "react-native";
import { File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { DEFAULT_REPORT_OPTIONS, type ReportDocument, type ReportOptions } from "./report-document";
import { reportChecksToCsv, reportToCsv } from "./report-formats";
import { encodeReportCsvNative } from "./report-native-format";
import { STANDARD_PDF_FINDING_LIMIT } from "./report-pdf";
import { REPORT_PRINT_PAGE, prepareIosReport } from "./report-print-layout";
import { ReportExportError } from "./report-export-error";
import type { ReportFormat } from "./share-report";

export async function shareReport(
  report: ReportDocument,
  format: ReportFormat,
  options: ReportOptions = DEFAULT_REPORT_OPTIONS,
): Promise<void> {
  if (Platform.OS !== "ios")
    throw new Error("Berichtsexport wird zunächst auf dem iPhone unterstützt.");
  let file: File | null = null;
  let printed: File | null = null;
  try {
    file = new File(
      Paths.cache,
      `LUNA-Shift-${format === "CSV" && options.csvContent === "checks" ? "Dienstplan-Check" : "Bericht"}-${report.period}-${randomUUID()}.${format.toLowerCase()}`,
    );
    if (format === "CSV") {
      const nativeCsv =
        report.nativeCsv === undefined ? encodeReportCsvNative(report, options.csvContent) : null;
      const csv = report.nativeCsv ?? (nativeCsv ? await nativeCsv : null);
      file.create();
      file.write(
        csv ?? (options.csvContent === "checks" ? reportChecksToCsv(report) : reportToCsv(report)),
      );
    } else {
      // Load on demand so an older native build can still open reports and export CSV.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { printToFileAsync } = require("expo-print") as typeof import("expo-print");
      const limit = options.layout === "compact" ? 1 : 3;
      const findingCount =
        options.layout === "standard" && report.period.length === 7
          ? (report.checkMonths?.[0]?.findings.length ?? 0)
          : 0;
      const attempts = [
        { fit: 1, findingLimit: STANDARD_PDF_FINDING_LIMIT },
        { fit: 0.94, findingLimit: STANDARD_PDF_FINDING_LIMIT },
        ...(findingCount > 3 ? [{ fit: 0.94, findingLimit: 3 }] : []),
      ];
      for (const [index, attempt] of attempts.entries()) {
        const { html, pageCount } = prepareIosReport(
          report,
          options,
          attempt.fit,
          attempt.findingLimit,
        );
        const pageLimit = findingCount ? Math.min(pageCount, limit) : limit;
        let result;
        try {
          result = await printToFileAsync({
            html,
            width: REPORT_PRINT_PAGE.width,
            height: REPORT_PRINT_PAGE.height,
            margins: {
              top: REPORT_PRINT_PAGE.margin,
              bottom: REPORT_PRINT_PAGE.margin,
              left: REPORT_PRINT_PAGE.margin,
              right: REPORT_PRINT_PAGE.margin,
            },
          });
        } catch {
          throw new ReportExportError(
            "Die PDF-Erstellung wurde von iOS abgebrochen. Bitte versuche den Export erneut.",
          );
        }
        if (typeof result.uri === "string" && result.uri.length > 0) printed = new File(result.uri);
        if (!printed || !Number.isInteger(result.numberOfPages) || result.numberOfPages < 1)
          throw new ReportExportError(
            "iOS hat keine gültige PDF-Datei erstellt. Bitte versuche den Export erneut.",
          );
        if (result.numberOfPages > pageLimit) {
          if (printed.exists) printed.delete();
          printed = null;
          if (index + 1 < attempts.length) continue;
          if (pageLimit < limit)
            throw new ReportExportError(
              "Der Dienstplan-Check passt nicht auf die vorgesehene PDF-Seite. Bitte wähle Kompakt oder CSV.",
            );
          throw new ReportExportError(
            `iOS hat ${result.numberOfPages} PDF-Seiten erstellt. Für ${options.layout === "compact" ? "Kompakt ist 1 Seite" : "Standard sind höchstens 3 Seiten"} vorgesehen. Bitte wähle ${options.layout === "compact" ? "Standard oder CSV" : "CSV"}.`,
          );
        }
        try {
          printed.move(file);
        } catch {
          throw new ReportExportError(
            "Das PDF konnte nicht zum Teilen vorbereitet werden. Bitte versuche den Export erneut.",
          );
        }
        break;
      }
    }
    try {
      await Share.share({ url: file.uri }, { subject: `LUNA Shift Bericht ${report.period}` });
    } catch {
      throw new ReportExportError(
        "Die Datei wurde erstellt, aber der Teilen-Dialog konnte nicht geöffnet werden. Bitte versuche es erneut.",
      );
    }
  } finally {
    if (file?.exists) file.delete();
    if (printed?.exists) printed.delete();
  }
}
