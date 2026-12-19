use bigdecimal::BigDecimal;
use luna_engine::{
    pay::special::{self, SpecialDutyError, callout, rates, standby, time_account, trace},
    rules::RuleResolver,
};
use serde_json::{Value, json};
use std::str::FromStr;

fn same_value(left: &Value, right: &Value) -> bool {
    match (left, right) {
        (Value::Number(left), Value::Number(right)) => {
            BigDecimal::from_str(&left.to_string()).expect("number")
                == BigDecimal::from_str(&right.to_string()).expect("number")
        }
        (Value::Array(left), Value::Array(right)) => {
            left.len() == right.len()
                && left
                    .iter()
                    .zip(right)
                    .all(|(left, right)| same_value(left, right))
        }
        (Value::Object(left), Value::Object(right)) => {
            left.len() == right.len()
                && left.iter().all(|(key, value)| {
                    right.get(key).is_some_and(|other| same_value(value, other))
                })
        }
        _ => left == right,
    }
}
fn run(case: &Value, resolver: &RuleResolver) -> Result<Value, SpecialDutyError> {
    let input = &case["input"];
    let profile = &input["profile"];
    let text = |key| input[key].as_str().expect("fixture string");
    match case["operation"].as_str().expect("operation") {
        "special.hourlyCents" => Ok(json!(rates::hourly_cents(text("date"), profile, resolver)?)),
        "special.overtimeRates" => Ok(json!(rates::overtime_rates(
            text("date"),
            profile,
            &input["shift"],
            resolver
        )?)),
        "special.standbyHourlyRate" => Ok(json!(rates::standby_hourly_rate(
            text("date"),
            profile,
            &input["agreement"],
            resolver
        )?)),
        "special.calculateStandbyPay" => {
            standby::calculate_standby_pay(&input["shift"], profile, resolver)
        }
        "special.calculateDutyCalloutPay" => callout::calculate_duty_callout_pay(
            &input["shift"],
            profile,
            serde_json::from_value(input["family"].clone()).expect("family"),
            resolver,
        ),
        "special.calculateSpecialDutyPay" => special::calculate_special_duty_pay(
            text("month"),
            input["entries"].as_array().expect("entries"),
            profile,
            resolver,
        )
        .map(Value::Array),
        "special.specialDutyTimeAccount" => time_account::special_duty_time_account(
            text("month"),
            input["entries"].as_array().expect("entries"),
            profile,
            resolver,
        )
        .map(|value| value.to_json()),
        "special.payrollTraces" => Ok(Value::Array(trace::payroll_traces_from_lines(
            &special::calculate_special_duty_pay(
                text("month"),
                input["entries"].as_array().expect("entries"),
                profile,
                resolver,
            )?,
        ))),
        op => panic!("Unknown fixture operation {op}"),
    }
}
#[test]
fn all_raw_special_duty_amounts_statuses_credits_and_traces_match() {
    let fixtures: Value =
        serde_json::from_str(include_str!("../../reference/special-duty-pay-golden.json"))
            .expect("frozen special duty reference");
    assert_eq!(
        fixtures["sourceDigest"],
        "92f8505f38e00e19c45c4e7957ac1d559e2712fa9a59e769bab83467e6cbb0d9"
    );
    let cases = fixtures["cases"].as_array().expect("cases");
    assert_eq!(cases.len(), 766, "coverage must not silently shrink");
    let resolver = RuleResolver::bundled().expect("bundled rules");
    for case in cases {
        let actual = run(case, &resolver).unwrap_or_else(|error| panic!("{}: {error}", case["id"]));
        assert!(
            same_value(&actual, &case["expected"]),
            "{}\nactual {actual}\nexpected {}",
            case["id"],
            case["expected"]
        );
    }
}

#[test]
fn source_ieee_numbers_survive_the_json_boundary_bit_exactly() {
    for value in [
        0.49874999999999997_f64,
        29.924999999999997_f64,
        0.285_f64,
        1.005_f64,
    ] {
        let encoded = serde_json::to_string(&value).expect("JSON serialization");
        let decoded: f64 = serde_json::from_str(&encoded).expect("JSON deserialization");
        assert_eq!(
            decoded.to_bits(),
            value.to_bits(),
            "JSON must preserve source IEEE value {encoded}"
        );
    }
}

fn scenario(id: &str) -> Value {
    use std::sync::OnceLock;
    static FIXTURES: OnceLock<Value> = OnceLock::new();
    let data = FIXTURES.get_or_init(|| {
        serde_json::from_str(include_str!("../../reference/special-duty-pay-golden.json")).unwrap()
    });
    data["cases"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["id"] == id)
        .unwrap()
        .clone()
}

#[test]
fn tariff_cutovers_keep_agreements_separate_from_table_amounts() {
    let resolver = RuleResolver::bundled().unwrap();
    for (family, date, cents) in [
        ("p", "2027-01-01", 2329),
        ("p_b", "2027-03-31", 2682),
        ("l", "2027-02-28", 2806),
        ("l", "2027-03-01", 2862),
        ("l_east", "2027-02-28", 2702),
        ("l_east", "2027-03-01", 2756),
        ("h", "2027-09-30", 2862),
        ("h", "2027-10-01", 2942),
        ("uk", "2027-11-30", 2600),
        ("uk", "2027-12-01", 2634),
        ("training", "2027-01-01", 1250),
        ("tval", "2027-12-31", 1250),
    ] {
        let mut c = scenario(&format!("standby-rate-{family}2026-07-01"));
        c["input"]["date"] = json!(date);
        assert_eq!(
            run(&c, &resolver).unwrap()["cents"],
            cents,
            "{family} {date}"
        );
    }
    for (family, date) in [
        ("p", "2027-04-01"),
        ("p_b", "2027-04-01"),
        ("l", "2028-01-01"),
        ("h", "2028-01-01"),
        ("uk", "2028-01-01"),
    ] {
        let mut c = scenario(&format!("standby-rate-{family}2026-07-01"));
        c["input"]["date"] = json!(date);
        assert!(run(&c, &resolver).unwrap().is_null(), "{family} {date}");
    }
}

#[test]
fn missing_tvoed_table_is_not_a_missing_user_entry() {
    let resolver = RuleResolver::bundled().unwrap();
    let generic = "Die Bereitschaftsgruppe oder das vereinbarte Stundenentgelt fehlt.";
    for family in ["p", "p_b", "e", "e_b"] {
        let mut c = scenario(&format!("standby-{family}PAY"));
        c["input"]["shift"]["date"] = json!("2027-03-31");
        assert!(run(&c, &resolver).unwrap()["cashAmountCents"].is_number());
        for date in ["2027-04-01", "2027-12-31"] {
            c["input"]["shift"]["date"] = json!(date);
            let result = run(&c, &resolver).unwrap();
            assert!(result["cashAmountCents"].is_null());
            assert_eq!(
                result["notes"],
                json!([
                    "Für Bereitschaftsdienste ab April 2027 liegt LUNA noch keine TVöD-Tabelle vor. Die Vergütung bleibt offen."
                ])
            );
        }
    }
    let mut c = scenario("standby-e_bPAY");
    c["input"]["shift"]["date"] = json!("2027-04-01");
    for key in [Value::Null, json!("E8")] {
        c["input"]["shift"]["specialDuty"]["standbyAgreement"]["payGroup"] = key;
        assert_eq!(run(&c, &resolver).unwrap()["notes"], json!([generic]));
    }
    let mut c = scenario("standby-pPAY");
    c["input"]["shift"]["date"] = json!("2027-04-01");
    c["input"]["shift"]["specialDuty"]["standbyAgreement"]["rateMode"] = json!("AGREED");
    assert_eq!(run(&c, &resolver).unwrap()["notes"], json!([generic]));
    c["input"]["shift"]["specialDuty"]["standbyAgreement"]["hourlyCents"] = json!(2500);
    let result = run(&c, &resolver).unwrap();
    assert!(result["cashAmountCents"].is_null());
    assert_eq!(
        result["notes"],
        json!([
            "Dein Stundensatz ist hinterlegt. Für die Berechnung fehlt LUNA noch die TVöD-Tarifgrundlage für diesen Zeitraum."
        ])
    );
    let mut training = scenario("standby-trainingPAY");
    training["input"]["shift"]["date"] = json!("2027-04-01");
    assert!(
        run(&training, &resolver).unwrap()["notes"][0]
            .as_str()
            .unwrap()
            .starts_with("Für deine Ausbildung")
    );
}

#[test]
fn midnight_standby_keeps_actual_time_premiums_and_credits_in_their_month() {
    let resolver = RuleResolver::bundled().unwrap();
    for (month, minutes, night, holiday, cash) in [
        ("2026-12", 180, 1048, 0, 6288),
        ("2027-01", 420, 2096, 3057, 17380),
    ] {
        let mut c = scenario("pay-variant-future-rule-boundary");
        c["input"]["month"] = json!(month);
        let line = &run(&c, &resolver).unwrap()[0];
        assert_eq!(line["complete"], true);
        let s = &line["standbyPay"];
        assert_eq!(s["actualMinutes"].as_f64(), Some(minutes as f64));
        assert_eq!(s["nightPremiumCents"], night);
        assert_eq!(s["holidayPremiumCents"], holiday);
        assert_eq!(s["cashAmountCents"], cash);
        let entry = &mut c["input"]["entries"][0];
        entry["breakMinutes"] = json!(30);
        assert_eq!(run(&c, &resolver).unwrap()[0]["complete"], false);
        c["input"]["entries"][0]["specialDuty"]["breakStart"] = json!(1425);
        c["input"]["entries"][0]["specialDuty"]["settlement"] = json!("TIME_OFF");
        c["operation"] = json!("special.specialDutyTimeAccount");
        let account = run(&c, &resolver).unwrap();
        assert_eq!(
            account["lines"][0]["recordedMinutes"].as_f64(),
            Some((minutes - 15) as f64)
        );
        assert_eq!(
            account["creditedMinutes"].as_f64(),
            Some(if month == "2026-12" {
                165.0 * 0.75 + 165.0 * 0.15
            } else {
                405.0 * 0.75 * 1.25 + 345.0 * 0.15
            })
        );
    }
}

#[test]
fn on_call_flat_rate_uses_the_start_day_once_and_preserves_january_calls() {
    let resolver = RuleResolver::bundled().unwrap();
    for (family, dec, jan) in [
        ("p", 4806, 0),
        ("l", 4842, 0),
        ("h", 4908, 0),
        ("uk", 2438, 2438),
    ] {
        let mut c = scenario(&format!("pay-flat-{family}"));
        let entry = &mut c["input"]["entries"][0];
        entry["date"] = json!("2026-12-31");
        entry["startTime"] = json!("18:00");
        entry["endTime"] = json!("06:00");
        entry["specialDuty"]["endDay"] = json!(1);
        entry["specialDuty"]["callouts"] = json!([{"kind":"ON_SITE","departure":1500,"start":1515,"end":1545,"returned":1560,"breakMinutes":0}]);
        for (month, cents) in [("2026-12", dec), ("2027-01", jan)] {
            c["input"]["month"] = json!(month);
            let line = &run(&c, &resolver).unwrap()[0];
            assert_eq!(line["baseAmountCents"], cents, "{line}");
            assert_eq!(line["complete"], true, "{line}");
            assert_eq!(line["calloutPay"].is_object(), month == "2027-01");
        }
    }
}
