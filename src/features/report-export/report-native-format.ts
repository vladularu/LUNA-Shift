import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import {
  appendReportData,
  type ReportDocument,
  type ReportOptions,
  type ReportRow,
} from "./report-document";

export interface ReportSection {
  readonly section: string;
  readonly period: string;
  readonly record: string;
  readonly data: unknown;
}

interface NativeReportEngine {
  readonly exportFormatVersion?: number;
  invoke(operation: "exportFormat", payload: string, lane: null): Promise<string>;
}

function getEngine() {
  if (Platform.OS !== "ios") return null;
  const engine = requireOptionalNativeModule<NativeReportEngine>("LunaEngine");
  return engine?.exportFormatVersion === 1 ? engine : null;
}

function serializeReportValue(_key: string, value: unknown): unknown {
  if (value instanceof Map) return Object.fromEntries(value);
  if (typeof value === "number" && !Number.isFinite(value)) {
    // Keep TypeScript's field-specific units for non-finite calculation inputs.
    throw new Error("Non-finite report value");
  }
  return value === undefined ? null : value;
}

function isReportRow(value: unknown): value is ReportRow {
  if (value === null || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return ["section", "period", "record", "field", "label", "value", "unit"].every(
    (key) => typeof row[key] === "string",
  );
}

export function getReportSectionFormatter() {
  const engine = getEngine();
  if (!engine) return null;
  return async (sections: readonly ReportSection[]): Promise<ReportRow[]> => {
    const rows: ReportRow[] = [];
    for (let index = 0; index < sections.length; index += 24) {
      const batch = sections.slice(index, index + 24);
      try {
        const payload = JSON.stringify(
          { format: "pdfRows", sections: batch },
          serializeReportValue,
        );
        const result = JSON.parse(await engine.invoke("exportFormat", payload, null)) as {
          ok?: boolean;
          rows?: unknown;
        };
        if (result.ok === true && Array.isArray(result.rows) && result.rows.every(isReportRow)) {
          for (const row of result.rows) rows.push(row);
          continue;
        }
      } catch {
        // Large sections or unsupported values still use the established export path.
      }
      for (const { section, period, record, data } of batch)
        appendReportData(rows, section, period, record, data);
    }
    return rows;
  };
}

export function encodeReportCsvNative(
  report: ReportDocument,
  content: ReportOptions["csvContent"],
): Promise<string | null> | null {
  const engine = getEngine();
  if (!engine) return null;
  try {
    const payload = JSON.stringify(
      content === "checks"
        ? { format: "checkCsv", months: report.checkMonths ?? [] }
        : {
            format: "calendarCsv",
            entries: report.entries ?? [],
            targets: report.workingTimeTargets ?? [],
          },
      serializeReportValue,
    );
    return engine
      .invoke("exportFormat", payload, null)
      .then((response) => {
        const result = JSON.parse(response) as { ok?: boolean; text?: unknown };
        return result.ok === true &&
          typeof result.text === "string" &&
          result.text.startsWith("\uFEFF")
          ? result.text
          : null;
      })
      .catch(() => null);
  } catch {
    // Compatibility with older builds and oversized exports.
  }
  return null;
}
