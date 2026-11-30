use super::{EngineBuffer, input, output, output_bytes};
use crate::{
    report::{export_csv, export_document::rows, export_rows::ReportEntry},
    target::MonthlyTarget,
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::panic::{AssertUnwindSafe, catch_unwind};

const INPUT_LIMIT: usize = 2 * 1024 * 1024;
const OUTPUT_LIMIT: usize = 4 * 1024 * 1024;

#[derive(Deserialize)]
struct Section {
    section: String,
    period: String,
    record: String,
    data: Value,
}

#[derive(Deserialize)]
struct CheckMonth {
    month: String,
    status: String,
    findings: Vec<Finding>,
}

#[derive(Deserialize)]
struct Finding {
    from: String,
    until: String,
    category: String,
    title: String,
    description: String,
}

#[derive(Deserialize)]
#[serde(tag = "format", rename_all = "camelCase")]
enum Request {
    PdfRows {
        sections: Vec<Section>,
    },
    CalendarCsv {
        entries: Vec<ReportEntry>,
        targets: Vec<MonthlyTarget>,
    },
    CheckCsv {
        months: Vec<CheckMonth>,
    },
}

fn check_lines(months: Vec<CheckMonth>) -> Vec<Vec<String>> {
    let mut lines = vec![
        ["Monat", "Von", "Bis", "Kategorie", "Befund", "Beschreibung"]
            .into_iter()
            .map(String::from)
            .collect(),
    ];
    for month in months {
        let empty = month.findings.is_empty();
        for finding in month.findings {
            lines.push(vec![
                month.month.clone(),
                finding.from,
                finding.until,
                finding.category,
                finding.title,
                finding.description,
            ]);
        }
        if empty || !month.status.is_empty() {
            let status = if month.status.is_empty() {
                "Keine Auffälligkeiten in den unterstützten Prüfungen.".into()
            } else {
                month.status
            };
            lines.push(vec![
                month.month,
                String::new(),
                String::new(),
                "Prüfstatus".into(),
                status,
                String::new(),
            ]);
        }
    }
    lines
}

fn format(bytes: &[u8]) -> Option<Vec<u8>> {
    let response = match serde_json::from_slice(bytes).ok()? {
        Request::PdfRows { sections } => {
            let mut rows = rows::DocumentRows::with_limits(65_536, OUTPUT_LIMIT);
            for entry in sections {
                rows::append_report_data(
                    &mut rows,
                    &entry.section,
                    &entry.period,
                    &entry.record,
                    &entry.data,
                )
                .ok()?;
            }
            serde_json::to_vec(&json!({"ok": true, "rows": rows.as_slice()})).ok()?
        }
        Request::CalendarCsv { entries, targets } => {
            let text = export_csv::report_to_csv(&entries, &targets, OUTPUT_LIMIT / 2).ok()?;
            serde_json::to_vec(&json!({"ok": true, "text": text})).ok()?
        }
        Request::CheckCsv { months } => {
            let text = export_csv::encode_cells(&check_lines(months), OUTPUT_LIMIT / 2).ok()?;
            serde_json::to_vec(&json!({"ok": true, "text": text})).ok()?
        }
    };
    (response.len() <= OUTPUT_LIMIT).then_some(response)
}

/// Formats transient export data without mutating calculation snapshots or files.
/// # Safety
/// Nonempty input points to `length` initialized bytes retained until return.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn luna_engine_export_format(
    bytes: *const u8,
    length: usize,
) -> EngineBuffer {
    let result = catch_unwind(AssertUnwindSafe(|| {
        if length > INPUT_LIMIT {
            return None;
        }
        format(unsafe { input(bytes, length) }.ok()?)
    }));
    match result {
        Ok(Some(bytes)) => output_bytes(bytes),
        _ => output(&json!({"ok": false, "code": "EXPORT_FORMAT_UNAVAILABLE"})),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_preserves_spreadsheet_formula_protection_and_quoted_cells() {
        let output = format(
            br#"{"format":"checkCsv","months":[{"month":"2026-11","status":"","findings":[{"from":"","until":"","category":"Note","title":"=2+2","description":"\""}]}]}"#,
        )
        .expect("CSV result");
        let value: Value = serde_json::from_slice(&output).expect("response");
        assert_eq!(
            value["text"],
            "\u{feff}\"Monat\";\"Von\";\"Bis\";\"Kategorie\";\"Befund\";\"Beschreibung\"\r\n\"2026-11\";\"\";\"\";\"Note\";\"'=2+2\";\"\"\"\"\r\n"
        );
    }

    #[test]
    fn calendar_csv_uses_the_native_exporter() {
        let output = format(
            br##"{"format":"calendarCsv","targets":[],"entries":[{"date":"2026-11-30","title":"Termin","kind":"APPOINTMENT","typeLabel":"Termin","color":"#000000","allDay":false,"startTime":"09:00","endTime":"10:00","nextDay":false,"breakMinutes":null,"durationMinutes":60,"creditMinutes":null}]}"##,
        )
        .expect("calendar CSV");
        let response: Value = serde_json::from_slice(&output).expect("response");
        let text = response["text"].as_str().expect("text");
        assert!(text.contains("\"30.11.2026\";\"Mo\";\"Termin\";\"Termin\";\"09:00\";\"10:00\";\"Nein\";\"\";\"1,00\";\"\"\r\n"));
    }

    #[test]
    fn pdf_keeps_section_order_and_formats_report_fields() {
        let output = format(
            br#"{"format":"pdfRows","sections":[{"section":"Arbeitszeit","period":"2026-11","record":"Test","data":{"balanceMinutes":-60,"hours":null}}]}"#,
        )
        .expect("PDF rows");
        let value: Value = serde_json::from_slice(&output).expect("response");
        assert_eq!(value["rows"][0]["field"], "balanceMinutes");
        assert_eq!(value["rows"][0]["unit"], "Minuten");
        assert_eq!(value["rows"][1]["value"], "Nicht verfügbar");
    }
}
