mod common_payroll;

use luna_engine::{
    calendar::recurrence::CollationRanks,
    compliance::dated::{PreparedDatedComplianceSource, calculate_monthly_compliance},
    rules::RuleResolver,
};
use serde_json::{Value, json};
use std::collections::BTreeMap;

fn source() -> PreparedDatedComplianceSource {
    let mut ranks = BTreeMap::new();
    let shifts = (4..=11)
        .map(|day| {
            let date = format!("2027-01-{day:02}");
            ranks.insert(date.clone(), day);
            json!({
                "kind":"SHIFT", "id":date, "date":date, "type":"DAY", "startTime":"08:00",
                "endTime":"16:00", "breakMinutes":30, "revision":1, "deletedAt":null,
                "updatedAt":"2026-01-01T00:00:00Z", "overtimeMinutes":0
            })
        })
        .collect::<Vec<_>>();
    PreparedDatedComplianceSource::new(shifts.into(), CollationRanks::from(ranks))
}

fn findings(
    source: &PreparedDatedComplianceSource,
    resolver: &RuleResolver,
    profile: Value,
) -> Vec<Value> {
    let month = calculate_monthly_compliance(
        "2027-01",
        source,
        "Europe/Berlin",
        &json!({"employmentProfile":profile}),
        "2027-02-01",
        resolver,
    )
    .unwrap();
    month.result()["issues"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|issue| issue.get("tariff").cloned())
        .collect()
}

#[test]
fn monthly_findings_follow_the_selected_review_and_its_inclusive_family_boundary() {
    let mut carrier = common_payroll::carrier();
    let before = common_payroll::reviewed(carrier.clone());
    carrier["rules"]["payrollPolicy"]["review"]["until"]["TVH_KR"] = json!("2027-01-10");
    let after = common_payroll::reviewed(carrier);
    let source = source();
    let profile =
        json!({"tvhKrTariff":{"payGroup":"KR8","payLevel":4},"sundayHolidayWorkEligible":true});
    let previous = findings(&source, &before, profile.clone());
    assert_eq!(previous.len(), 1);
    assert_eq!(previous[0]["status"], "UNAVAILABLE");
    assert_eq!(
        previous[0]["period"],
        json!({"from":"2027-01-04","until":"2027-01-11"})
    );
    let changed = findings(&source, &after, profile.clone());
    let week = changed
        .iter()
        .find(|issue| issue["ruleId"] == "TARIFF_WEEK_DAYS")
        .unwrap();
    assert_eq!(week["status"], "REVIEW");
    assert_eq!(
        week["period"],
        json!({"from":"2027-01-04","until":"2027-01-10"})
    );
    let scope = changed
        .iter()
        .find(|issue| issue["ruleId"] == "TARIFF_SCOPE")
        .unwrap();
    assert_eq!(scope["status"], "UNAVAILABLE");
    assert_eq!(scope["recordedDates"], json!(["2027-01-11"]));
    assert_eq!(findings(&source, &before, profile), previous);
    let other = json!({"tariff":{"sector":"BT_K"}});
    assert_eq!(
        findings(&source, &before, other.clone()),
        findings(&source, &after, other)
    );
    assert!(findings(&source, &after, json!({})).is_empty());
}
