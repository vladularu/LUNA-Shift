use luna_engine::{
    compliance::tariff::{check_tariff_working_time, context::tariff_context_at},
    pay::pattern::WorkPatternSettings,
    report::financial::{
        FinancialSnapshotInput, gross::annual_legacy_financial_report, source::FinancialContext,
    },
    rules::RuleResolver,
    runtime::catalog::{compiled_legacy, compiled_preview},
};
use serde_json::{Value, json};
use std::sync::Arc;

fn profile() -> Value {
    json!({
        "federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
        "timeZone":"Europe/Berlin","regularRotatingNightWork":false,
        "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
        "tariff":{"payGroup":"P8","payLevel":4,"sector":"BT_K",
                  "tariffRegion":"OTHER","fullTimeWeeklyMinutes":2310},
        "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"
    })
}

fn night(date: &str) -> Value {
    json!({
        "kind":"SHIFT","id":date,"date":date,"templateId":null,"title":"Nachtdienst",
        "type":"NIGHT","startTime":"21:00","endTime":"07:00","breakMinutes":60,
        "color":"#EA5B55","symbol":"N","note":null,"overtimeMinutes":0,
        "tariffOvertimeConfirmed":false,"holidayPremiumMode":"WITH_TIME_OFF",
        "revision":1,"createdAt":"2026-01-01T00:00:00Z",
        "updatedAt":"2026-01-01T00:00:00Z","deletedAt":null
    })
}

fn context(profile: Value, shifts: Vec<Value>, resolver: &RuleResolver) -> FinancialContext<'_> {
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

#[test]
fn reviewed_and_bundled_keep_their_own_night_rates_and_annual_references() {
    for (catalog, premium) in [
        (
            compiled_preview().unwrap().with_payroll_continuation(),
            36.93,
        ),
        (
            compiled_legacy().unwrap().with_payroll_continuation(),
            36.45,
        ),
    ] {
        let resolver = catalog.resolver();
        let mut book = context(profile(), vec![night("2027-04-06")], resolver);
        let april = book.salary_month("2027-04").unwrap();
        assert_eq!(april.pay()["timePremiumAmount"], premium);
        assert_eq!(april.pay()["provisionalTariffMonths"], json!(["2027-03"]));
        assert_eq!(april.pay()["available"], true);
        let march = book.salary_month("2027-03").unwrap();
        assert!(march.pay().get("provisionalTariffMonths").is_none());
        assert_eq!(
            march.pay()["personalBaseAmount"],
            april.pay()["personalBaseAmount"]
        );
        let report = json!(annual_legacy_financial_report(2027, &mut book).unwrap());
        assert_eq!(report["availablePayMonthCount"], 12);
        assert_eq!(
            report["months"][3]["estimatedGrossAmount"],
            april.pay()["estimatedGrossAmount"]
        );
        for (index, row) in report["months"].as_array().unwrap().iter().enumerate() {
            if index < 3 {
                assert!(row.get("provisionalTariffMonths").is_none());
            } else {
                assert_eq!(row["provisionalTariffMonths"], json!(["2027-03"]));
            }
        }
        assert!(resolver.resolve_tariff("2027-04-06", None).is_err());
    }
}

#[test]
fn individual_standby_rate_does_not_replace_missing_standby_tables() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let data: Value =
        serde_json::from_str(include_str!("../../reference/special-duty-pay-golden.json")).unwrap();
    let input = &data["cases"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["id"] == "standby-pPAY")
        .unwrap()["input"];
    let mut shift = input["shift"].clone();
    shift["date"] = json!("2027-04-06");
    shift["breakMinutes"] = json!(0);
    let mut book = context(profile(), vec![shift.clone()], catalog.resolver());
    let open = book.salary_month("2027-04").unwrap();
    assert_eq!(open.pay()["available"], false);
    assert!(open.pay()["estimatedGrossAmount"].is_null());
    assert!(open.pay()["knownGrossAmount"].as_f64().unwrap() > 0.0);
    assert!(
        open.pay()["specialDutyNotes"][0]
            .as_str()
            .unwrap()
            .contains("keine TVöD-Tabelle")
    );
    shift["specialDuty"]["standbyAgreement"]["rateMode"] = json!("AGREED");
    shift["specialDuty"]["standbyAgreement"]["hourlyCents"] = json!(2500);
    let mut book = context(profile(), vec![shift], catalog.resolver());
    let priced = book.salary_month("2027-04").unwrap();
    assert_eq!(priced.pay()["specialDutyAmount"].as_f64(), Some(150.0));
    assert_eq!(priced.pay()["provisionalTariffMonths"], json!(["2027-03"]));
}

#[test]
fn checks_use_their_own_family_review_dates() {
    let mut p = profile();
    let at = |p: &Value, date: &str| tariff_context_at(p, date).unwrap().unwrap().to_json();
    assert_eq!(at(&p, "2027-12-31")["unavailable"], false);
    assert_eq!(at(&p, "2028-01-01")["unavailableReason"], "COVERAGE");
    let shifts = (4..=10)
        .map(|d| night(&format!("2027-01-{d:02}")))
        .collect::<Vec<_>>();
    let findings = check_tariff_working_time(
        "2027-01",
        &shifts,
        "Europe/Berlin",
        &json!({"employmentProfile":p}),
        "2027-02-01",
    )
    .unwrap();
    assert!(
        findings
            .iter()
            .any(|issue| issue["rule"] == "TARIFF_WEEK_DAYS")
    );
    assert!(!findings.iter().any(|issue| issue["rule"] == "TARIFF_SCOPE"));
    p["tariff"] = Value::Null;
    p["tvhKrTariff"] = json!({});
    assert_eq!(at(&p, "2027-01-01")["unavailableReason"], "COVERAGE");
}

#[test]
fn overnight_shift_uses_both_dates_for_rates_and_references() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut shift = night("2026-04-30");
    shift["startTime"] = json!("22:00");
    shift["endTime"] = json!("02:00");
    shift["breakMinutes"] = json!(0);
    let mut book = context(
        profile(),
        vec![shift, night("2027-03-31")],
        catalog.resolver(),
    );
    let april = book.salary_month("2026-04").unwrap();
    let lines = april.pay()["shiftBreakdowns"][0]["premiumLines"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|line| line["key"] == "night")
        .collect::<Vec<_>>();
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0]["minutes"], 120);
    assert_eq!(lines[1]["minutes"], 120);
    assert!(lines[1]["hourlyRate"].as_f64().unwrap() > lines[0]["hourlyRate"].as_f64().unwrap());
    assert!(april.pay().get("provisionalTariffMonths").is_none());
    let march = book.salary_month("2027-03").unwrap();
    assert_eq!(march.pay()["timePremiumAmount"], 36.93);
    assert_eq!(march.pay()["provisionalTariffMonths"], json!(["2027-03"]));
}

#[test]
fn an_independently_ended_allowance_is_not_carried_forward() {
    use luna_engine::runtime::catalog::{HistoricalPolicy, external};
    let data: Value = serde_json::from_str(include_str!(
        "../../reference/catalog-validation-golden.json"
    ))
    .unwrap();
    let input = &data["cases"][0]["input"];
    let mut packages = input["packages"].as_array().unwrap().clone();
    let rules = packages[0]["rules"]["allowanceRules"]
        .as_array_mut()
        .unwrap();
    let care = rules
        .iter_mut()
        .find(|rule| rule["allowanceType"] == "care")
        .unwrap();
    care["validTo"] = json!("2027-03-15");
    let catalog = external(
        &input["manifest"],
        &packages,
        HistoricalPolicy::None,
        Default::default(),
    )
    .unwrap()
    .with_payroll_continuation();
    // This small validation fixture supplies only P7, step 2 and a care allowance.
    let mut p = profile();
    p["tariff"]["payGroup"] = json!("P7");
    p["tariff"]["payLevel"] = json!(2);
    let mut book = context(p, vec![], catalog.resolver());
    let april = book.salary_month("2027-04").unwrap();
    assert_eq!(april.pay()["available"], true);
    assert_eq!(april.pay()["careAllowanceAmount"].as_f64(), Some(0.0));
    assert_eq!(april.pay()["personalBaseAmount"].as_f64(), Some(3675.0));
    assert_eq!(april.pay()["provisionalTariffMonths"], json!(["2027-03"]));
}
