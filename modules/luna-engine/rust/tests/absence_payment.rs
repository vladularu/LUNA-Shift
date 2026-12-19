use luna_engine::{
    net::{
        payment_projection::SalaryPaymentProjection,
        payment_schedule::{
            PaymentPreferences,
            SalaryPerspective::{Earned, Payout},
            validate_salary_payment_preferences,
        },
    },
    pay::pattern::WorkPatternSettings,
    report::financial::{FinancialSnapshotInput, source::FinancialContext},
    rules::RuleResolver,
    runtime::catalog::compiled_preview,
};
use serde_json::{Value, json};
use std::sync::Arc;

fn absence(date: &str, kind: &str, cents: i64) -> Value {
    json!({
        "kind":"SHIFT","id":format!("{date}-{kind}"),"date":date,"templateId":null,"title":kind,
        "type":kind,"startTime":null,"endTime":null,"allDay":true,"breakMinutes":0,
        "color":"#EA5B55","symbol":"U","note":null,"overtimeMinutes":0,
        "tariffOvertimeConfirmed":false,"holidayPremiumMode":"WITH_TIME_OFF",
        "revision":1,"createdAt":"2026-01-01T00:00:00Z",
        "updatedAt":"2026-01-01T00:00:00Z","deletedAt":null,
        "absencePay":{"day":"PAID","dailyRateCents":cents,"historyComplete":false,
            "workdaysPerWeek":null,"eventStart":null}
    })
}

fn book(shifts: Vec<Value>, resolver: &RuleResolver) -> FinancialContext<'_> {
    let profile = json!({
        "federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
        "timeZone":"Europe/Berlin","regularRotatingNightWork":false,
        "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
        "tariff":{"payGroup":"P8","payLevel":4,"sector":"BT_K",
                  "tariffRegion":"OTHER","fullTimeWeeklyMinutes":2310},
        "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"
    });
    FinancialContext::new(
        &FinancialSnapshotInput {
            profile: &Arc::new(profile),
            entries: &Arc::new(shifts),
            tariff_decisions: &[],
            work_pattern_settings: &WorkPatternSettings::default(),
            test_months: &Default::default(),
        },
        resolver,
    )
    .unwrap()
}

fn preferences(periods: &[(&str, Option<u8>)]) -> PaymentPreferences {
    let periods=periods.iter().map(|(month,lag)| json!({
        "effectiveMonth":month,
        "delays":{"PREMIUMS":lag,"MONTHLY_ALLOWANCE":0,"HOURLY_ALLOWANCE":0,"OVERTIME":0,"SPECIAL_DUTY":0}
    })).collect::<Vec<_>>();
    validate_salary_payment_preferences(
        &json!({"version":1,"periods":periods,"reviewedEmptyMonths":[]}),
    )
    .unwrap()
}

fn lines(projection: &SalaryPaymentProjection, outgoing: bool) -> Vec<(&str, &str, i64)> {
    let rows = if outgoing {
        &projection.outgoing_contributions
    } else {
        &projection.contributions
    };
    rows.iter()
        .filter(|row| row.group == "ABSENCE_PAY")
        .map(|row| {
            (
                row.claim_month.as_str(),
                row.payment_month.as_deref().unwrap(),
                row.amount_cents,
            )
        })
        .collect()
}

#[test]
fn three_independent_claim_months_can_arrive_once_in_january() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut context = book(
        vec![
            absence("2027-01-04", "SICK", 3333),
            absence("2026-12-01", "VACATION", 2222),
            absence("2026-11-02", "SICK", 1111),
        ],
        catalog.resolver(),
    );
    let prefs = preferences(&[
        ("2026-11", Some(2)),
        ("2026-12", Some(1)),
        ("2027-01", Some(0)),
    ]);
    let expected = [
        ("2026-11", "2027-01", 1111),
        ("2026-12", "2027-01", 2222),
        ("2027-01", "2027-01", 3333),
    ];
    for (claim, payment, cents) in expected {
        let earned = context.salary_projection(claim, &prefs, Earned).unwrap();
        assert_eq!(lines(&earned, false), [(claim, payment, cents)]);
        assert!(lines(&earned, true).is_empty());
        if claim != payment {
            let payout = context.salary_projection(claim, &prefs, Payout).unwrap();
            assert_eq!(lines(&payout, true), [(claim, payment, cents)]);
            assert!(lines(&payout, false).is_empty());
            assert!(payout.pay.get("absencePayAmount").is_none());
            assert!(payout.pay.get("absencePayDays").is_none());
        }
    }
    let january = context
        .salary_projection("2027-01", &prefs, Payout)
        .unwrap();
    assert_eq!(january.sources.len(), 3);
    assert_eq!(lines(&january, false), expected);
    assert!(lines(&january, true).is_empty());
    assert_eq!(january.pay["absencePayAmount"], 66.66);
    assert_eq!(january.pay["absencePayNotes"], json!([]));
    let days = january.pay["absencePayDays"].as_array().unwrap();
    assert_eq!(
        days.iter()
            .map(|d| d["date"].as_str().unwrap())
            .collect::<Vec<_>>(),
        ["2026-11-02", "2026-12-01", "2027-01-04"]
    );
    assert_eq!(
        lines(
            &context
                .salary_projection("2027-02", &prefs, Payout)
                .unwrap(),
            false
        ),
        []
    );
}

#[test]
fn archived_exact_only_projection_keeps_its_original_two_month_rhythm() {
    let catalog = compiled_preview().unwrap();
    let mut context = book(
        vec![absence("2026-09-01", "VACATION", 1175)],
        catalog.resolver(),
    );
    let prefs = preferences(&[("2026-09", Some(0))]);
    let earned = context
        .salary_projection("2026-09", &prefs, Earned)
        .unwrap();
    assert_eq!(lines(&earned, false), [("2026-09", "2026-11", 1175)]);
    let payout = context
        .salary_projection("2026-11", &prefs, Payout)
        .unwrap();
    assert_eq!(lines(&payout, false), [("2026-09", "2026-11", 1175)]);
}

#[test]
fn missing_or_unconfigured_premium_timing_keeps_two_months_for_absences() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut context = book(
        vec![absence("2026-11-02", "VACATION", 4599)],
        catalog.resolver(),
    );
    for prefs in [preferences(&[]), preferences(&[("2026-11", None)])] {
        let projection = context
            .salary_projection("2027-01", &prefs, Payout)
            .unwrap();
        assert_eq!(lines(&projection, false), [("2026-11", "2027-01", 4599)]);
        assert_eq!(projection.pay["absencePayAmount"], 45.99);
        assert_eq!(projection.sources.len(), 2);
        assert_eq!(
            projection
                .issues
                .iter()
                .any(|issue| issue["group"] == "PREMIUMS" && issue["kind"] == "UNCONFIGURED"),
            !prefs.periods.is_empty()
        );
    }
}

#[test]
fn missing_previous_month_does_not_move_current_absences_forward_or_invent_payment() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut context = book(
        vec![absence("2027-01-04", "VACATION", 1299)],
        catalog.resolver(),
    );
    let prefs = preferences(&[("2026-12", Some(1))]);
    let payout = context
        .salary_projection("2027-01", &prefs, Payout)
        .unwrap();
    assert!(!payout.available);
    assert!(payout.pay["estimatedGrossAmount"].is_null());
    assert!(
        payout
            .issues
            .iter()
            .any(|issue| issue["kind"] == "MISSING_MONTH"
                && issue["month"] == "2026-12"
                && issue["group"] == "PREMIUMS")
    );
    assert!(lines(&payout, false).is_empty());
    assert_eq!(lines(&payout, true), [("2027-01", "2027-02", 1299)]);
}

#[test]
fn unresolved_days_retain_their_original_claim_month_and_known_incoming_days() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut context = book(
        vec![
            absence("2026-12-01", "VACATION", 2222),
            absence("2026-12-01", "SICK", 1111),
            absence("2027-01-04", "SICK", 3333),
        ],
        catalog.resolver(),
    );
    let prefs = preferences(&[("2026-12", Some(1)), ("2027-01", Some(0))]);
    let payout = context
        .salary_projection("2027-01", &prefs, Payout)
        .unwrap();
    assert!(!payout.available);
    assert_eq!(payout.pay["absencePayAmount"], 33.33);
    assert_eq!(payout.pay["absencePayDays"][0]["date"], "2027-01-04");
    let note = &payout.pay["absencePayNotes"][0];
    assert!(note.as_str().unwrap().contains("2026-12-01"));
    assert!(payout.issues.iter().any(|issue| issue["month"] == "2026-12"
        && issue["group"] == "ABSENCE_PAY"
        && issue["message"] == *note));
}
