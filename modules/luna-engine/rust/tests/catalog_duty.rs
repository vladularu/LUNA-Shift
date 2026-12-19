mod common_payroll;
use common_payroll::{carrier, reviewed};
use luna_engine::{
    pay::special::{self, rates, time_account},
    rules::RuleResolver,
};
use serde_json::{Value, json};

fn input(id: &str) -> Value {
    let data: Value =
        serde_json::from_str(include_str!("../../reference/special-duty-pay-golden.json")).unwrap();
    data["cases"]
        .as_array()
        .unwrap()
        .iter()
        .find(|case| case["id"] == id)
        .unwrap()["input"]
        .clone()
}

fn line(shift: &Value, profile: &Value, resolver: &RuleResolver) -> Value {
    special::calculate_special_duty_pay(
        &shift["date"].as_str().unwrap()[..7],
        std::slice::from_ref(shift),
        profile,
        resolver,
    )
    .unwrap()
    .remove(0)
}

#[test]
fn new_parameters_and_source_labels_do_not_leak_into_older_resolvers() {
    let old = reviewed(carrier());
    let mut update = carrier();
    let snapshot = &mut update["rules"]["payrollPolicy"];
    snapshot["standby"]["vka"]["TVOED_K"]["P8"][1] = json!(2525);
    snapshot["duty"]["sources"]["TVOED_K"]["standby"] = json!("Test Bereitschaft");
    snapshot["duty"]["sources"]["TVOED_K"]["onCall"] = json!("Test Rufbereitschaft");
    snapshot["duty"]["vka"][1]["source"] = json!("Test {part}");
    let new = reviewed(update);
    let duty = input("standby-pPAY");
    let before = line(&duty["shift"], &duty["profile"], &old);
    let after = line(&duty["shift"], &duty["profile"], &new);
    assert_eq!(before["hourlyCents"], 2329);
    assert_eq!(after["hourlyCents"], 2525);
    assert_eq!(after["complete"], true);
    assert_eq!(after["source"], "Test Bereitschaft");
    assert!(after["baseAmountCents"].as_i64() > before["baseAmountCents"].as_i64());
    assert_eq!(line(&duty["shift"], &duty["profile"], &old), before);
    let rate = rates::standby_hourly_rate(
        "2026-07-07",
        &duty["profile"],
        &duty["shift"]["specialDuty"]["standbyAgreement"],
        &new,
    )
    .unwrap()
    .unwrap();
    assert_eq!(rate.source, "Test BT-K");
    let call = input("pay-flat-p");
    let result = line(&call["entries"][0], &call["profile"], &new);
    assert_eq!(result["source"], "Test Rufbereitschaft");
    assert_eq!(result["complete"], true);
}

#[test]
fn new_periods_preserve_prior_rates_and_select_the_eastern_column() {
    let mut update = carrier();
    let snapshot = &mut update["rules"]["payrollPolicy"];
    snapshot["duty"]["tvl"].as_array_mut().unwrap().push(json!({
        "from": "2027-07-01", "column": 6, "eastColumn": 7, "source": "Test TV-L"
    }));
    for row in snapshot["standby"]["tvl"]
        .as_object_mut()
        .unwrap()
        .values_mut()
    {
        row.as_array_mut()
            .unwrap()
            .extend([json!(3165), json!(3065)]);
    }
    let new = reviewed(update);
    for (family, prior, next) in [("l", 2862, 3165), ("l_east", 2756, 3065)] {
        let duty = input(&format!("standby-rate-{family}2026-07-01"));
        let rate = |date| {
            rates::standby_hourly_rate(date, &duty["profile"], &duty["agreement"], &new)
                .unwrap()
                .unwrap()
        };
        assert_eq!(rate("2027-06-30").cents, prior);
        assert_eq!(rate("2027-07-01").cents, next);
        assert_eq!(rate("2027-07-01").source, "Test TV-L");
    }
}

// Extend only the synthetic test tariff. The reviewed fixture normally ends in March 2027.
fn future_tariff(package: Value) -> RuleResolver {
    let mut data: Value =
        serde_json::from_str(include_str!("../src/rules/embedded-preview.json")).unwrap();
    data["catalog"]["legal"] = json!([package]);
    data["catalog"]["tariff"][0]["validTo"] = json!("2028-12-31");
    RuleResolver::from_catalog_json(
        data["catalog"].take(),
        serde_json::from_value(data["packageIds"].take()).unwrap(),
        None,
    )
    .unwrap()
}

#[test]
fn table_end_does_not_override_an_agreement_or_replace_a_missing_base_tariff() {
    let mut package = carrier();
    let snapshot = &mut package["rules"]["payrollPolicy"];
    snapshot["duty"]["tvoedTableEnd"] = json!("2027-09-30");
    snapshot["duty"]["vka"].as_array_mut().unwrap().push(json!({
        "from": "2027-04-01", "column": 2, "source": "Test {part}"
    }));
    for table in snapshot["standby"]["vka"]
        .as_object_mut()
        .unwrap()
        .values_mut()
    {
        for row in table.as_object_mut().unwrap().values_mut() {
            row.as_array_mut().unwrap().push(json!(2850));
        }
    }
    let exact = reviewed(package.clone());
    let extended = future_tariff(package);
    let mut duty = input("standby-pPAY");
    let profile = duty["profile"].clone();
    let shift = &mut duty["shift"];
    shift["date"] = json!("2027-03-31");
    assert_eq!(line(shift, &profile, &extended)["hourlyCents"], 2329);
    shift["date"] = json!("2027-04-01");
    assert_eq!(line(shift, &profile, &exact)["complete"], false);
    assert_eq!(line(shift, &profile, &extended)["hourlyCents"], 2850);
    shift["date"] = json!("2027-10-01");
    let missing = line(shift, &profile, &extended);
    assert_eq!(missing["complete"], false);
    assert!(missing["baseAmountCents"].is_null());
    let message = missing["notes"][0].as_str().unwrap();
    assert!(message.contains("TVöD-Tabelle") && !message.contains("April 2027"));
    shift["specialDuty"]["standbyAgreement"]["rateMode"] = json!("AGREED");
    shift["specialDuty"]["standbyAgreement"]["hourlyCents"] = json!(2910);
    let agreed = line(shift, &profile, &extended);
    assert_eq!(agreed["complete"], true);
    assert_eq!(agreed["hourlyCents"], 2910);
    assert_eq!(line(shift, &profile, &exact)["complete"], false);
}

#[test]
fn time_account_and_remuneration_use_the_same_reviewed_year_boundary() {
    let mut package = carrier();
    let duty = &mut package["rules"]["payrollPolicy"]["duty"];
    duty["reviewedUntil"] = json!("2028-01-31");
    duty["tvoedTableEnd"] = json!("2028-01-31");
    let new = future_tariff(package);
    let old = future_tariff(carrier());
    let mut case = input("pay-variant-future-rule-boundary");
    case["entries"][0]["date"] = json!("2027-12-31");
    let entries = case["entries"].as_array().unwrap();
    let profile = &case["profile"];
    let account =
        time_account::special_duty_time_account("2028-01", entries, profile, &new).unwrap();
    let pay = special::calculate_special_duty_pay("2028-01", entries, profile, &new).unwrap();
    assert_eq!(account.lines[0]["date"], "2028-01-01");
    assert_eq!(account.lines[0]["recordedMinutes"].as_f64(), Some(420.0));
    assert_eq!(pay[0]["date"], account.lines[0]["date"]);
    assert_eq!(
        pay[0]["durationMinutes"],
        account.lines[0]["recordedMinutes"]
    );
    let agreement = &entries[0]["specialDuty"]["standbyAgreement"];
    let rate =
        |date, resolver| rates::standby_hourly_rate(date, profile, agreement, resolver).unwrap();
    assert!(rate("2028-01-01", &old).is_none());
    assert!(rate("2028-01-31", &new).is_some());
    assert!(rate("2028-02-01", &new).is_none());
}
