//! Share native checks while retaining the exact entry selection and clock of the export.
use crate::{
    compliance::checks::{select_annual_check_display, select_visible_compliance},
    contract::{
        SourceKind,
        export_report::{ExportIntent, ExportProfileRole},
    },
    runtime::{checks_source::ChecksSnapshotSource, facts::SnapshotFacts, report::ReportIssue},
};
use serde_json::{Value, json};
use std::sync::Arc;
fn invalid() -> ReportIssue {
    ReportIssue::new("EXPORT_CHECKS_UNAVAILABLE")
}
fn row(month: &str, raw: &Value, annual: Option<&Value>) -> Result<Value, ReportIssue> {
    if raw["month"] != month {
        return Err(invalid());
    }
    let mut output = json!({"month":month,"visible":null});
    let adult = &raw["compliance"];
    if let Some(summary) = annual {
        if summary["month"] != month {
            return Err(invalid());
        }
        output["annual"] = summary.clone();
    }
    if adult["ok"] == false {
        return Ok(output);
    }
    if adult["ok"] != true {
        return Err(invalid());
    }
    let assessed = if annual.is_some() && raw["trainingState"]["state"] != "NOT_REQUESTED" {
        if raw["trainingState"]["state"] != "READY" {
            return Err(invalid());
        }
        &raw["training"]
    } else {
        &adult["value"]
    };
    output["visible"] = select_visible_compliance(assessed, false).map_err(|_| invalid())?;
    Ok(output)
}

pub(super) fn months(
    facts: &SnapshotFacts,
    period: &str,
    intent: &ExportIntent,
    reference: &str,
) -> Result<Value, ReportIssue> {
    let profile = if intent.profile_role == ExportProfileRole::Calculation {
        super::calculation_profile_from_facts(facts).map_err(|_| invalid())?
    } else {
        facts
            .profile_clock_environment()?
            .ok_or_else(invalid)?
            .editor_profile(super::state(facts, SourceKind::WorkPatternSettings))?
            .ok_or_else(invalid)?
    };
    let shifts = intent
        .entries()
        .iter()
        .filter(|v| v["kind"] == "SHIFT" && v["deletedAt"].is_null())
        .cloned()
        .collect::<Vec<_>>()
        .into();
    let checks = ChecksSnapshotSource::from_records(
        facts,
        profile,
        shifts,
        Arc::clone(intent.ranks()),
        reference,
        facts.youth_preference()?,
    )?;
    if period.len() != 4 {
        return Ok(Value::Array(vec![row(
            period,
            &checks.month(period)?,
            None,
        )?]));
    }
    let year = period.parse().map_err(|_| invalid())?;
    let annual = select_annual_check_display(&checks.year(year)?, false).map_err(|_| invalid())?;
    let mut rows = Vec::with_capacity(12);
    for idx in 0..12 {
        let month = format!("{period}-{:02}", idx + 1);
        rows.push(row(
            &month,
            &checks.month(&month)?,
            Some(&annual["months"][idx]),
        )?);
    }
    Ok(Value::Array(rows))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unavailable_checks_are_never_empty_successes() {
        let month = "2027-01";
        let raw = json!({"month":month,"compliance":{"ok":false}});
        assert!(row(month, &raw, None).unwrap()["visible"].is_null());
        assert!(row("2027-02", &raw, None).is_err());
        assert!(row(month, &raw, Some(&json!({"month":"2026-01"}))).is_err());
    }
    #[test]
    fn year_uses_training_and_keeps_scope_distinct_from_planning() {
        let month = "2027-01";
        let mut raw = json!({"month":month,"compliance":{"ok":true,"value":{"month":month,"issues":[]}},"trainingState":{"state":"READY"},"training":{"month":month,"trainingComplete":false,"issues":[{"kind":"PLANNING","id":"a","rule":"PLANNING_7_DAYS","severity":"warning"}]}});
        let summary = json!({"month":month,"complianceComplete":false});
        let annual = row(month, &raw, Some(&summary)).unwrap();
        assert_eq!(annual["annual"], summary);
        assert_eq!(annual["visible"]["trainingComplete"], false);
        assert_eq!(annual["visible"]["issues"], json!([]));
        assert!(row(month, &raw, None).unwrap()["visible"]["trainingComplete"].is_null());
        raw["trainingState"]["state"] = json!("UNAVAILABLE");
        assert!(row(month, &raw, Some(&summary)).is_err());
    }
}
