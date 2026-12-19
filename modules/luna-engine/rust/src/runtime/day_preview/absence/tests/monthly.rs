//! Same roster as the day preview, priced through the real monthly provider.
//! The expected amounts come from salaryMonthInput with bundledRuleResolver.
use super::*;
use crate::report::financial::{FinancialSnapshotInput, source::FinancialContext};
use std::sync::Arc;

fn pay(profile: Value, entries: Vec<Value>, tests: &[&str], current: bool) -> Value {
    let catalog = compiled_legacy().unwrap();
    let catalog = if current {
        catalog.with_payroll_continuation()
    } else {
        catalog
    };
    let input = FinancialSnapshotInput {
        profile: &Arc::new(profile),
        entries: &Arc::new(entries),
        tariff_decisions: &[],
        work_pattern_settings: &WorkPatternSettings::default(),
        test_months: &tests.iter().map(|m| m.to_string()).collect(),
    };
    let mut context = FinancialContext::new(&input, catalog.resolver()).unwrap();
    let first = context.salary_month("2026-10").unwrap().pay;
    assert_eq!(context.salary_month("2026-10").unwrap().pay, first);
    first
}

fn vacation() -> Value {
    let mut shift = leave(DAY, 0);
    shift["type"] = json!("VACATION");
    shift["breakMinutes"] = json!(0);
    shift["absencePay"] = draft()["value"].take();
    shift
}

#[test]
fn actual_gross_matches_preview_and_includes_the_supplement_once() {
    let mut entries = nights();
    entries.push(vacation());
    for (name, cents, gross) in [
        ("vka", 247, 4244.87),
        ("e", 249, 4019.89),
        ("tvl", 249, 4218.74),
        ("tvh", 252, 4253.55),
    ] {
        let value = pay(profile(name), entries.clone(), &[], true);
        assert_eq!(value["estimatedGrossAmount"], gross, "{name}: {value}");
        assert_eq!(value["available"], true);
        assert_eq!(value["absencePayAmount"], cents as f64 / 100.0);
        assert_eq!(value["absencePayNotes"], json!([]));
        assert_eq!(
            value["absencePayDays"],
            json!([{
                "date":DAY, "type":"VACATION", "eventStart":DAY, "dailyRateCents":cents, "manual":false
            }])
        );
    }
    for (name, gross) in [("tvaoed", 1552.07), ("tval", 1506.70)] {
        let value = pay(profile(name), entries.clone(), &[], true);
        assert_eq!(value["estimatedGrossAmount"], gross, "{name}: {value}");
        assert!(value.get("absencePayDays").is_none());
    }
    let unchanged = pay(profile("tvl"), entries, &[], false);
    assert!(unchanged.get("absencePayDays").is_none());
}

#[test]
fn sick_pay_beyond_day_42_withholds_the_base_even_if_paid_was_confirmed() {
    let mut sick = leave(DAY, 1234);
    sick["breakMinutes"] = json!(0);
    sick["absencePay"]["eventStart"] = json!("2026-09-04");
    let last = pay(vka(), vec![sick.clone()], &[], true);
    assert_eq!(last["estimatedGrossAmount"], 4254.74);
    sick["absencePay"]["eventStart"] = json!("2026-09-03");
    for name in ["vka", "e", "tvl", "tvh", "tvaoed", "tval"] {
        let uncertain = pay(profile(name), vec![sick.clone()], &[], true);
        assert_eq!(uncertain["available"], false, "{name}: {uncertain}");
        assert_eq!(
            uncertain["absencePayNotes"],
            json!([
                "2026-10-15 · Nach sechs Wochen Krankheit ist der Anspruch auf Entgeltfortzahlung zu klären."
            ])
        );
        assert!(uncertain["personalBaseAmount"].is_null());
        assert!(uncertain["estimatedGrossAmount"].is_null());
        assert!(uncertain.get("knownGrossAmount").is_none());
    }
}

#[test]
fn open_claim_keeps_resolved_supplements_and_known_gross() {
    let mut sick = leave("2026-10-12", 1234);
    sick["breakMinutes"] = json!(0);
    let partial = pay(vka(), vec![sick, vacation()], &[], true);
    assert_eq!(partial["available"], false);
    assert_eq!(partial["knownGrossAmount"], 4254.74);
    assert_eq!(partial["personalBaseAmount"], 4075.58);
    assert_eq!(partial["absencePayAmount"], 12.34);
    assert!(partial["estimatedGrossAmount"].is_null());
    assert_eq!(
        partial["absencePayNotes"],
        json!([
            "2026-10-15 · Für die Schätzung fehlen erfasste Dienste für Juli 2026, August 2026, September 2026."
        ])
    );
}

#[test]
fn references_respect_test_months_and_rostered_overtime() {
    let mut entries = nights();
    entries.push(vacation());
    let blocked = pay(vka(), entries.clone(), &["2026-08"], true);
    assert_eq!(blocked["knownGrossAmount"], 4242.40);
    assert_eq!(
        blocked["absencePayNotes"],
        json!(["2026-10-15 · Die anrechenbaren Bezüge für August 2026 sind noch unvollständig."])
    );
    entries[1]["tariffOvertimeConfirmed"] = json!(true);
    entries[1]["overtimeMinutes"] = json!(90);
    let missing = pay(vka(), entries.clone(), &[], true);
    assert_eq!(
        missing["absencePayNotes"],
        json!([
            "2026-10-15 · Für August 2026 ist offen, welche Mehrarbeit laut Dienstplan vorgesehen war."
        ])
    );
    for (answer, gross) in [(true, 4245.58), (false, 4244.87)] {
        entries[1]["absencePay"] = json!({"day":"AUTO","eventStart":null,"dailyRateCents":null,
            "workdaysPerWeek":null,"historyComplete":false,"rosteredOvertime":answer});
        assert_eq!(
            pay(vka(), entries.clone(), &[], true)["estimatedGrossAmount"],
            gross
        );
    }
}

#[test]
fn roster_override_reprices_an_event_only_when_inputs_change() {
    let mut profile = vka();
    profile["workingTimeTarget"] = json!({"status":"ready","context":{"periods":[
        {"validFrom":"2026-01-01","model":{"kind":"FIXED_WEEK","weekdayMinutes":[480,480,480,480,0,0,0]}}
    ], "days":[{"date":"2026-10-17","rosterStatus":"FINAL","disposition":"WORK_REQUIRED"}]}});
    let mut entries = Vec::new();
    for (date, daily_basis) in [
        ("2026-10-14", 65000),
        ("2026-10-15", 65000),
        ("2026-10-16", 65000),
        ("2026-10-17", 52000),
    ] {
        let mut row = vacation();
        row["id"] = json!(date);
        row["date"] = json!(date);
        row["absencePay"]["day"] = json!("AUTO");
        row["absencePay"]["referenceCents"] = json!(daily_basis);
        entries.push(row);
    }
    let value = pay(profile, entries, &[], true);
    assert_eq!(value["absencePayAmount"], 35.0);
    assert_eq!(value["absencePayDays"][2]["date"], "2026-10-17");
    assert_eq!(value["absencePayDays"][2]["dailyRateCents"], 1000);
    assert_eq!(value["absencePayDays"][2]["eventStart"], "2026-10-14");
}

#[test]
fn prior_supplements_and_event_rates_cross_month_boundaries() {
    let mut entries = nights();
    let mut previous = leave("2026-09-12", 1234);
    previous["breakMinutes"] = json!(0);
    entries.extend([vacation(), previous.clone()]);
    assert_eq!(
        pay(vka(), entries, &[], true)["estimatedGrossAmount"],
        4245.06
    );
    previous["date"] = json!("2026-09-30");
    let mut continuation = leave("2026-10-01", 0);
    continuation["breakMinutes"] = json!(0);
    continuation["absencePay"]["dailyRateCents"] = Value::Null;
    let value = pay(vka(), vec![previous, continuation], &[], true);
    assert_eq!(value["estimatedGrossAmount"], 4254.74);
    assert_eq!(value["absencePayDays"][0]["eventStart"], "2026-09-30");
}
