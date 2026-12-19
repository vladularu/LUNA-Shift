//! An editor supplies only original calendar rows and a transient draft.
//! Neither may be reflected by the public job receipt.
use super::{CalculationRequest, ContractError, ReportPeriod, SalaryPerspective};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Kind {
    Metrics,
    Absence,
    Salary,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DayPreview {
    pub kind: Kind,
    pub date: String,
    pub entries: Vec<Value>,
    pub draft: Option<Value>,
}

pub(super) fn optional<'de, D: serde::Deserializer<'de>>(
    d: D,
) -> Result<Option<Arc<DayPreview>>, D::Error> {
    DayPreview::deserialize(d).map(Arc::new).map(Some)
}
pub(super) fn serialize<S: serde::Serializer>(
    v: &Option<Arc<DayPreview>>,
    s: S,
) -> Result<S::Ok, S::Error> {
    v.as_deref().serialize(s)
}

impl DayPreview {
    pub(super) fn validate(&self, request: &CalculationRequest) -> Result<(), ContractError> {
        super::date(&self.date)?;
        if !matches!(request.periods.as_slice(),[ReportPeriod::Month{month}] if self.date.get(..7)==Some(month.as_str()))
            || !request.sections.gross
            || request.sections.net
            || request.sections.time
            || request.sections.checks
            || request.annual_net_summary
            || request.annual_gross_summary
            || request.financial_details.is_some()
            || request.payroll_page.is_some()
            || request.payroll_panel.is_some()
            || request.export_report.is_some()
            || request.checks_details.is_some()
            || request.perspective != SalaryPerspective::Earned
            || self.entries.len() > 50_000
            || self.entries.iter().any(|entry| {
                !matches!(entry["kind"].as_str(), Some("SHIFT" | "APPOINTMENT"))
                    || !entry["date"].is_string()
                    || !entry["id"].is_string()
            })
            || match self.kind {
                Kind::Metrics => self.draft.is_some(),
                Kind::Salary | Kind::Absence => !self.draft.as_ref().is_some_and(Value::is_object),
            }
        {
            return Err(ContractError::InvalidRequest);
        }
        Ok(())
    }
}
pub(super) fn receipt<S: serde::Serializer>(
    request: &CalculationRequest,
    preview: &DayPreview,
    s: S,
) -> Result<S::Ok, S::Error> {
    use serde::ser::SerializeMap;
    let mut map = s.serialize_map(Some(6))?;
    map.serialize_entry("guard", &request.guard)?;
    map.serialize_entry("periods", &request.periods)?;
    map.serialize_entry("sections", &request.sections)?;
    map.serialize_entry("perspective", &request.perspective)?;
    map.serialize_entry("priority", &request.priority)?;
    map.serialize_entry(
        "dayPreview",
        &serde_json::json!({"kind":preview.kind,"date":preview.date}),
    )?;
    map.end()
}
