//! Read-only editor calculations on the same captured catalog and profile as the month.
mod absence;
mod metrics;
mod salary;
use super::{facts::SnapshotFacts, report::ReportIssue};
use crate::contract::day_preview::{DayPreview, Kind};
use serde_json::Value;

pub(super) fn calculate(facts: &SnapshotFacts, preview: &DayPreview) -> Result<Value, ReportIssue> {
    let invalid = || ReportIssue::new("INVALID_DAY_PREVIEW");
    let mut ids = std::collections::BTreeSet::new();
    for row in &preview.entries {
        if !ids.insert((row["kind"].as_str(), row["id"].as_str())) {
            return Err(invalid());
        }
    }
    let draft = || preview.draft.as_ref().ok_or_else(invalid);
    match preview.kind {
        Kind::Metrics => metrics::calculate(facts, &preview.date, &preview.entries),
        Kind::Absence => absence::calculate(facts, &preview.date, &preview.entries, draft()?),
        Kind::Salary => salary::calculate(facts, &preview.date, draft()?),
    }
}
