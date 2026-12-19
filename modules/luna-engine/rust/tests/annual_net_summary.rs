use luna_engine::{
    net::payment_schedule::{
        PaymentPreferences, SalaryPerspective, validate_salary_payment_preferences,
    },
    pay::pattern::WorkPatternSettings,
    report::financial::{
        FinancialSnapshotInput,
        net::{annual_net_pay, annual_net_summary},
        source::FinancialContext,
    },
    rules::RuleResolver,
    runtime::catalog::compiled_preview,
};
use serde_json::{Value, json};
use std::sync::Arc;

fn profile() -> Value {
    json!({
        "federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
        "timeZone":"Europe/Berlin","regularRotatingNightWork":true,
        "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
        "tariff":null,"tvlKrTariff":{"payGroup":"KR12","payLevel":4,"universityRegion":"WEST"},
        "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"
    })
}

fn shifts() -> Vec<Value> {
    (0..14)
        .map(|i| {
            let date = format!("{}-{:02}-10", 2026 + (i + 10) / 12, 1 + (i + 10) % 12);
            json!({
                "kind":"SHIFT","id":date,"date":date,"templateId":null,"title":"Dienst",
                "type":"NIGHT","startTime":"20:00","endTime":"06:00","breakMinutes":60,
                "color":"#EA5B55","symbol":"N","note":null,"overtimeMinutes":(i+1)*15,
                "tariffOvertimeConfirmed":true,"holidayPremiumMode":"WITH_TIME_OFF",
                "revision":1,"createdAt":"2026-01-01T00:00:00Z",
                "updatedAt":"2026-01-01T00:00:00Z","deletedAt":null
            })
        })
        .collect()
}

fn timeline() -> Vec<Value> {
    vec![json!({"settings":{
        "version":2, "month":"2026-01",
        "profile":{"birthDate":"1990-01-15","taxClass":1,"factorPermille":null,
            "churchTaxRatePercent":0,"childAllowanceHalfUnits":0,"isParent":false,
            "childrenUnder25":0,"worksInSaxony":false,"healthAdditionalRateBps":290,
            "monthlyTaxAllowanceCents":0},
        "specialCases":[], "sfnBasicHourlyPayCents":null,
        "automation":{"fullMonthAndPayConfirmed":true,"plannedWorkConfirmed":true,
            "additionalRecurringGrossCents":0,"additionalNetDeductionCents":0,
            "pensionScheme":"NONE"}
    }})]
}

fn cents(amount: &Value) -> i64 {
    (amount.as_f64().unwrap() * 100.).round() as i64
}

fn preferences(lag: u8) -> PaymentPreferences {
    validate_salary_payment_preferences(&json!({
        "version":1,"periods":[{"effectiveMonth":"2025-01","delays":{
            "PREMIUMS":lag,"MONTHLY_ALLOWANCE":lag,"HOURLY_ALLOWANCE":lag,
            "OVERTIME":lag,"SPECIAL_DUTY":lag
        }}],"reviewedEmptyMonths":[],"socialInsuranceAttribution":"CASH_VARIABLE"
    }))
    .unwrap()
}

fn context<'a>(
    resolver: &'a RuleResolver,
    profile: Value,
    entries: Vec<Value>,
    blocked: &[&str],
) -> FinancialContext<'a> {
    FinancialContext::new(
        &FinancialSnapshotInput {
            profile: &Arc::new(profile),
            entries: &Arc::new(entries),
            tariff_decisions: &[],
            work_pattern_settings: &WorkPatternSettings::default(),
            test_months: &blocked.iter().map(|s| s.to_string()).collect(),
        },
        resolver,
    )
    .unwrap()
}

#[test]
fn all_lags_use_the_claim_month_and_only_the_compact_call_adds_cash_rows() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut book = context(catalog.resolver(), profile(), shifts(), &[]);
    let timeline = timeline();
    for (lag, source) in [(0, "2027-01"), (1, "2026-12"), (2, "2026-11")] {
        let preferences = preferences(lag);
        let legacy = json!(
            annual_net_pay(
                2027,
                &timeline,
                &preferences,
                &mut book,
                SalaryPerspective::Payout
            )
            .unwrap()
        );
        let mut report = annual_net_summary(2027, &timeline, &preferences, &mut book).unwrap();
        let rows = report["months"].as_array().unwrap();
        assert_eq!(rows.len(), 12);
        assert!(rows[0]["netCents"].is_number(), "lag {lag}: {}", rows[0]);
        assert_eq!(
            rows[0]["notes"].as_array().unwrap().iter().any(|note| note
                .as_str()
                .unwrap()
                .starts_with("Jahreswechsel geschätzt")),
            lag != 0
        );
        let expected = book.salary_month(source).unwrap();
        for (field, key) in [
            ("overtimeCents", "overtimeAmount"),
            ("premiumCents", "timePremiumAmount"),
        ] {
            let cents = (expected.pay()[key].as_f64().unwrap() * 100.).round() as i64;
            assert!(cents > 0);
            assert_eq!(rows[0]["payout"][field], cents, "lag {lag}");
        }
        assert_eq!(report["preliminary"], true);
        assert_eq!(report["salaryForecast"]["automatic"], true);
        assert_eq!(
            report["salaryForecast"]["payments"][0]["payoutMonth"],
            "2027-11"
        );
        let totals = &report["payoutTotals"];
        assert_eq!(totals["paymentBasis"], "PAYOUT");
        assert_eq!(totals["availablePayMonthCount"], 12);
        assert_eq!(totals["months"].as_array().unwrap().len(), 12);
        let bonus = report["salaryForecast"]["payments"][0]["grossCents"]
            .as_i64()
            .unwrap();
        assert_eq!(cents(&totals["annualPaymentAmount"]), bonus);
        for (total, key) in [
            ("estimatedGrossAmount", "grossCents"),
            ("premiumAmount", "premiumCents"),
            ("overtimeAmount", "overtimeCents"),
            ("allowanceAmount", "allowanceCents"),
            ("specialDutyAmount", "specialDutyCents"),
        ] {
            let expected: i64 = rows
                .iter()
                .map(|row| row["payout"][key].as_i64().unwrap())
                .sum();
            assert_eq!(
                cents(&totals[total]),
                expected + if key == "grossCents" { bonus } else { 0 }
            );
        }
        for (index, row) in rows.iter().enumerate() {
            let payout = &row["payout"];
            assert_eq!(payout.as_object().unwrap().len(), 7);
            let parts: i64 = [
                "baseCents",
                "premiumCents",
                "overtimeCents",
                "allowanceCents",
                "specialDutyCents",
            ]
            .iter()
            .map(|key| payout[*key].as_i64().unwrap())
            .sum();
            assert_eq!(payout["grossCents"], parts);
            let month = &totals["months"][index];
            assert_eq!(month["month"], row["month"]);
            assert_eq!(month["provisionalTariffMonths"], payout["tariffMonths"]);
            assert_eq!(
                cents(&month["premiumAmount"]),
                parts - payout["baseCents"].as_i64().unwrap()
            );
            assert_eq!(
                cents(&month["timePremiumAmount"]),
                payout["premiumCents"].as_i64().unwrap()
            );
            assert_eq!(
                cents(&month["estimatedGrossAmount"]),
                parts + if index == 10 { bonus } else { 0 }
            );
        }
        assert!(serde_json::to_vec(&report).unwrap().len() < 16384);
        report.as_object_mut().unwrap().remove("salaryForecast");
        report.as_object_mut().unwrap().remove("payoutTotals");
        for row in report["months"].as_array_mut().unwrap() {
            row.as_object_mut().unwrap().remove("payout");
        }
        assert_eq!(report, legacy);
    }
}

#[test]
fn annual_payment_is_separate_from_cash_and_the_newest_revision_wins() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut book = context(catalog.resolver(), profile(), shifts(), &[]);
    let mut saved = timeline();
    let preferences = preferences(0);
    let automatic = annual_net_summary(2027, &saved, &preferences, &mut book).unwrap();
    saved[0]["settings"]["automation"]["annualPayments"] =
        json!([{"revision":1,"payoutMonth":"2027-11","grossCents":12345,"netBasis":null}]);
    let missing = annual_net_summary(2027, &saved, &preferences, &mut book).unwrap();
    assert_eq!(
        cents(&missing["payoutTotals"]["annualPaymentAmount"]),
        12345
    );
    assert_eq!(missing["salaryForecast"]["automatic"], false);
    assert!(
        missing["months"][10]["notes"]
            .as_array()
            .unwrap()
            .contains(&json!("Sonderzahlung nur im Brutto"))
    );
    let mut later = saved[0].clone();
    later["settings"]["month"] = json!("2027-12");
    later["settings"]["automation"]["annualPayments"] = json!([{"revision":2,"payoutMonth":"2027-11","grossCents":80000,"netBasis":{"kind":"CONSTANT_PAY"}}]);
    saved.push(later);
    let included = annual_net_summary(2027, &saved, &preferences, &mut book).unwrap();
    assert_eq!(
        cents(&included["payoutTotals"]["annualPaymentAmount"]),
        80000
    );
    assert_eq!(
        cents(&included["payoutTotals"]["estimatedGrossAmount"])
            - cents(&missing["payoutTotals"]["estimatedGrossAmount"]),
        80000 - 12345
    );
    assert_eq!(
        included["salaryForecast"]["payments"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        included["salaryForecast"]["payments"][0]["grossCents"],
        80000
    );
    assert!(
        included["months"][10]["notes"]
            .as_array()
            .unwrap()
            .contains(&json!("Jahressonderzahlung enthalten"))
    );
    assert_eq!(
        included["months"][10]["payout"],
        automatic["months"][10]["payout"]
    );
    assert_eq!(
        included["months"][10]["payout"],
        missing["months"][10]["payout"]
    );
    assert!(
        included["months"][10]["netCents"].as_i64().unwrap()
            > missing["months"][10]["netCents"].as_i64().unwrap()
    );
}

#[test]
fn missing_sources_settings_and_test_months_have_distinct_results() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut entries = shifts();
    entries.remove(1);
    let mut book = context(catalog.resolver(), profile(), entries, &["2027-06"]);
    let no_settings = annual_net_summary(2027, &[], &preferences(1), &mut book).unwrap();
    assert_eq!(no_settings["months"][0]["payout"], Value::Null);
    assert!(no_settings["months"][1]["payout"]["grossCents"].is_number());
    assert_eq!(
        no_settings["months"][1]["status"],
        "Noch nicht eingerichtet"
    );
    assert_eq!(no_settings["netCents"], Value::Null);
    let report = annual_net_summary(2027, &timeline(), &preferences(1), &mut book).unwrap();
    assert_eq!(report["months"][0]["netCents"], Value::Null);
    assert!(
        report["months"][0]["status"]
            .as_str()
            .unwrap()
            .contains("2026-12")
    );
    assert_eq!(report["months"][5]["status"], "Im Testmonat gesperrt");
    assert_eq!(report["months"][5].get("payout"), Some(&Value::Null));
    assert_eq!(report["months"][6]["payout"], Value::Null);
    assert!(report["months"][7]["netCents"].is_number());
    assert!(report.get("salaryForecast").is_none());
    assert!(report.get("payoutTotals").is_none());
    assert_eq!(report["availableMonthCount"], 9);
}

#[test]
fn tariff_continuation_is_explicit_and_uncovered_months_do_not_drop_the_year() {
    let mut work = profile();
    work.as_object_mut().unwrap().remove("tvlKrTariff");
    work["tariff"] = json!({"payGroup":"P8","payLevel":4,"sector":"BT_K","tariffRegion":"OTHER","fullTimeWeeklyMinutes":2310});
    let catalog = compiled_preview().unwrap();
    let mut exact = context(catalog.resolver(), work.clone(), shifts(), &[]);
    assert!(annual_net_summary(2026, &[], &preferences(0), &mut exact).is_err());
    let mut saved = timeline();
    saved[0]["settings"]["automation"]["annualPayments"] =
        json!([{"revision":1,"payoutMonth":"2027-11","grossCents":12345,"netBasis":null}]);
    let report = annual_net_summary(2027, &saved, &preferences(0), &mut exact).unwrap();
    assert!(report["months"][2]["payout"].is_object());
    assert_eq!(report["months"][3]["payout"], Value::Null);
    assert_eq!(report["months"][3]["netCents"], Value::Null);
    assert!(report["months"][3]["status"].is_string());
    assert_eq!(report["availableMonthCount"], 3);
    assert_eq!(report["salaryForecast"]["payments"][0]["grossCents"], 12345);
    assert_eq!(report["payoutTotals"]["availablePayMonthCount"], 3);
    assert_eq!(cents(&report["payoutTotals"]["annualPaymentAmount"]), 0);
    assert_eq!(
        report["payoutTotals"]["months"][10],
        json!({
            "month":"2027-11","estimatedGrossAmount":null,"timePremiumAmount":null,
            "premiumAmount":0,"annualPaymentAmount":0
        })
    );
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let mut estimated = context(catalog.resolver(), work, shifts(), &[]);
    let report = annual_net_summary(2027, &[], &preferences(0), &mut estimated).unwrap();
    assert_eq!(
        report["payoutTotals"]["months"][3]["provisionalTariffMonths"],
        json!(["2027-03"])
    );
    assert_eq!(report["months"][2]["payout"]["tariffMonths"], json!([]));
    assert_eq!(
        report["months"][3]["payout"]["tariffMonths"],
        json!(["2027-03"])
    );
}
