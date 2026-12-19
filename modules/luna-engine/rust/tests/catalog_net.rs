mod common_payroll;

use common_payroll::{carrier, reviewed};
use luna_engine::{
    net::{
        CalculationMode,
        payment_schedule::{SalaryPerspective, validate_salary_payment_preferences},
        sfn::{calculate_monthly_net_pay_with_sfn, classify_sfn_payroll_2026},
    },
    pay::pattern::WorkPatternSettings,
    report::financial::{
        FinancialSnapshotInput,
        net::{PaymentNetPreparation, prepare_automatic_net_pay},
        source::FinancialContext,
    },
    rules::RuleResolver,
};
use serde_json::{Value, json};
use std::sync::Arc;

fn settings() -> Value {
    json!({
        "version":2, "month":"2026-01",
        "profile":{"birthDate":"1990-01-15","taxClass":1,"factorPermille":null,
            "churchTaxRatePercent":0,"childAllowanceHalfUnits":0,"isParent":false,
            "childrenUnder25":0,"worksInSaxony":false,"healthAdditionalRateBps":290,
            "monthlyTaxAllowanceCents":0},
        "specialCases":[], "sfnBasicHourlyPayCents":null,
        "automation":{"fullMonthAndPayConfirmed":true,"plannedWorkConfirmed":true,
            "additionalRecurringGrossCents":0,"additionalNetDeductionCents":0,
            "pensionScheme":"VBL_WEST"}
    })
}

fn forecast(resolver: &RuleResolver, month: &str, settings: &Value, payout: bool) -> Value {
    let mut profile = json!({
        "federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
        "timeZone":"Europe/Berlin","regularRotatingNightWork":true,
        "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
        "tariff":null,"vkaETariff":{"payGroup":"E9a","payLevel":3,"sector":"BT_K","tariffRegion":"OTHER"},
        "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"
    });
    if settings["specialCases"] == json!(["APPRENTICE"]) {
        profile.as_object_mut().unwrap().remove("vkaETariff");
        profile["tvalPflegeTariff"] = json!({"trainingYear":2,"universityRegion":"WEST"});
    }
    // Taxable December overtime is paid in January. The ordinary January
    // forecast has no variables, so it also serves as the payout baseline.
    let shift = json!({
        "kind":"SHIFT","id":"dec","date":"2026-12-10","templateId":null,"title":"Dienst",
        "type":"DAY","startTime":"08:00","endTime":"18:00","breakMinutes":60,
        "color":"#EA5B55","symbol":"D","note":null,"overtimeMinutes":120,
        "tariffOvertimeConfirmed":true,"holidayPremiumMode":"WITH_TIME_OFF",
        "revision":1,"createdAt":"2026-01-01T00:00:00Z",
        "updatedAt":"2026-01-01T00:00:00Z","deletedAt":null
    });
    let mut context = FinancialContext::new(
        &FinancialSnapshotInput {
            profile: &Arc::new(profile),
            entries: &Arc::new(vec![shift]),
            tariff_decisions: &[],
            work_pattern_settings: &WorkPatternSettings::default(),
            test_months: &Default::default(),
        },
        resolver,
    )
    .unwrap();
    let preferences = validate_salary_payment_preferences(&json!({
        "version":1,"periods":[{"effectiveMonth":"2025-01","delays":{
            "PREMIUMS":1,"MONTHLY_ALLOWANCE":1,"HOURLY_ALLOWANCE":1,"OVERTIME":1,"SPECIAL_DUTY":1
        }}],"reviewedEmptyMonths":[],"socialInsuranceAttribution":"CASH_VARIABLE"
    }))
    .unwrap();
    let timeline = [json!({"settings":settings})];
    let payment = PaymentNetPreparation {
        preferences: &preferences,
        perspective: SalaryPerspective::Payout,
        source_settings: &timeline,
        projection: None,
    };
    prepare_automatic_net_pay(month, settings, &mut context, payout.then_some(&payment))
}

fn pay(forecast: &Value) -> &Value {
    assert_eq!(forecast["result"]["status"], "available", "{forecast}");
    let pay = &forecast["result"]["pay"];
    assert_eq!(
        pay["calculationBasis"],
        forecast["result"]["classification"]["calculationBasis"]
    );
    pay
}

#[test]
fn catalog_contributions_and_pension_are_local_to_the_resolver_and_year() {
    let original = reviewed(carrier());
    let input = settings();
    let before = forecast(&original, "2026-07", &input, false);
    let mut package = carrier();
    let year = &mut package["rules"]["payrollPolicy"]["annualNet"][0];
    year["basis"]["revision"] = json!("test-2026");
    year["socialInsurance"]["healthMonthlyLimitCents"] = json!(300000);
    year["socialInsurance"]["healthRateBps"] = json!(1600);
    year["pensions"]["VBL_WEST"]["employeeBps"] = json!(400);
    let revised = reviewed(package);
    let after = forecast(&revised, "2026-07", &input, false);
    let actual = pay(&after);
    let prior = pay(&before);
    assert_eq!(actual["calculationBasis"]["revision"], "test-2026");
    assert_eq!(actual["socialInsurance"]["healthBasisCents"], 300000);
    assert_eq!(actual["socialInsurance"]["healthStandardCents"], 24000);
    let basis = actual["pension"]["contributionBasisCents"]
        .as_i64()
        .unwrap();
    assert_eq!(
        actual["pension"]["employeeCents"],
        (basis * 400 + 5000) / 10000
    );
    assert_ne!(
        prior["pension"]["employeeCents"],
        actual["pension"]["employeeCents"]
    );
    assert_ne!(prior["socialInsurance"], actual["socialInsurance"]);
    assert_ne!(prior["netCents"], actual["netCents"]);
    assert_eq!(prior["tax"], actual["tax"]);
    assert_eq!(forecast(&original, "2026-07", &input, false), before);
    let january = forecast(&revised, "2027-01", &input, false);
    assert_eq!(
        pay(&january)["calculationBasis"]["status"],
        "PREVIOUS_YEAR_ESTIMATE"
    );
    assert_eq!(january, forecast(&original, "2027-01", &input, false));
}

#[test]
fn forecast_uses_2027_contributions_while_the_pap_stays_on_2026() {
    let input = settings();
    let mut package = carrier();
    let years = package["rules"]["payrollPolicy"]["annualNet"]
        .as_array_mut()
        .unwrap();
    let year = &mut years[1];
    year["socialInsurance"]["healthMonthlyLimitCents"] = json!(320000);
    year["pensions"]["VBL_WEST"]["employeeBps"] = json!(300);
    // Neither position nor the PAP year may determine the contribution year.
    years.reverse();
    let revised = reviewed(package);
    let original = reviewed(carrier());
    let after = forecast(&revised, "2027-01", &input, false);
    let before = forecast(&original, "2027-01", &input, false);
    let actual = pay(&after);
    assert_eq!(actual["calculationBasis"]["payrollYear"], 2027);
    assert_eq!(actual["calculationBasis"]["rulesYear"], 2026);
    assert_eq!(actual["socialInsurance"]["healthBasisCents"], 320000);
    let basis = actual["pension"]["contributionBasisCents"]
        .as_i64()
        .unwrap();
    assert_eq!(
        actual["pension"]["employeeCents"],
        (basis * 300 + 5000) / 10000
    );
    assert_eq!(actual["tax"], pay(&before)["tax"]);
    assert_ne!(actual["netCents"], pay(&before)["netCents"]);
    assert_eq!(
        forecast(&revised, "2026-12", &input, false),
        forecast(&original, "2026-12", &input, false)
    );
}

#[test]
fn changed_apprentice_limit_does_not_report_the_old_threshold() {
    let mut input = settings();
    input["specialCases"] = json!(["APPRENTICE"]);
    let original = forecast(&reviewed(carrier()), "2026-07", &input, false);
    assert_eq!(original["result"]["status"], "available", "{original}");
    let mut package = carrier();
    package["rules"]["payrollPolicy"]["annualNet"][0]["socialInsurance"]["apprenticeUpperCents"] =
        json!(190000);
    let revised = forecast(&reviewed(package), "2026-07", &input, false);
    assert_eq!(revised["result"]["status"], "unavailable", "{revised}");
    assert_eq!(
        revised["result"]["reason"],
        "Dieses Ausbildungsentgelt benötigt eine gesonderte Beitragsberechnung."
    );
}

#[test]
fn bonus_uses_the_same_limits_as_monthly_pay_and_requires_a_basis() {
    let mut package = carrier();
    let insurance = &mut package["rules"]["payrollPolicy"]["annualNet"][0]["socialInsurance"];
    insurance["healthRateBps"] = json!(1600);
    insurance["healthMonthlyLimitCents"] = json!(580000);
    let resolver = reviewed(package);
    let mut input = settings();
    input["automation"]["annualPayments"] = json!([{
        "revision":1,"payoutMonth":"2026-11","grossCents":100000,"netBasis":null
    }]);
    let missing = forecast(&resolver, "2026-11", &input, false);
    assert_eq!(missing["annualPayment"]["netIncluded"], false, "{missing}");
    input["automation"]["annualPayments"][0]["netBasis"] = json!({"kind":"CONSTANT_PAY"});
    let included = forecast(&resolver, "2026-11", &input, false);
    assert_eq!(included["annualPayment"]["netIncluded"], true, "{included}");
    let health = |v: &Value| {
        pay(v)["socialInsurance"]["healthStandardCents"]
            .as_i64()
            .unwrap()
    };
    assert_eq!(health(&included) - health(&missing), 8000);
    // Supplied figures leave only half the bonus below the prorated ceiling.
    input["automation"]["annualPayments"][0]["netBasis"] = json!({
        "kind":"PAYROLL","annualTaxableGrossCents":7000000,"socialInsuranceDays":330,
        "healthAssessedCents":11*580000-50000,"pensionAssessedCents":6500000
    });
    let partial = forecast(&resolver, "2026-11", &input, false);
    assert_eq!(partial["annualPayment"]["netIncluded"], true, "{partial}");
    assert_eq!(health(&partial) - health(&missing), 4000);
}

#[test]
fn january_arrears_use_december_rates_and_require_december_settings() {
    let original = reviewed(carrier());
    let mut package = carrier();
    let year = &mut package["rules"]["payrollPolicy"]["annualNet"][0];
    year["socialInsurance"]["unemploymentRateBps"] = json!(1000);
    year["pensions"]["VBL_WEST"]["employeeBps"] = json!(500);
    let revised = reviewed(package);
    let mut input = settings();
    let before = forecast(&original, "2027-01", &input, true);
    let after = forecast(&revised, "2027-01", &input, true);
    let current = pay(&after);
    let prior = pay(&before);
    assert_eq!(after["payrollTimingEstimate"]["sourceMonth"], "2026-12");
    assert_eq!(
        after["payrollTimingEstimate"]["crossYearTaxEstimate"]["annualBasis"],
        "CURRENT_REGULAR_PAY"
    );
    assert_eq!(current["calculationBasis"]["payrollYear"], 2027);
    assert_eq!(current["calculationBasis"]["rulesYear"], 2026);
    assert_eq!(current["tax"], prior["tax"]);
    assert_ne!(
        current["socialInsurance"]["unemploymentCents"],
        prior["socialInsurance"]["unemploymentCents"]
    );
    assert_ne!(
        current["pension"]["employeeCents"],
        prior["pension"]["employeeCents"]
    );
    assert_ne!(current["netCents"], prior["netCents"]);
    input["month"] = json!("2027-01");
    let missing = forecast(&revised, "2027-01", &input, true);
    assert_eq!(missing["result"]["status"], "unavailable");
    assert_eq!(missing["recovery"]["month"], "2026-12");
}

#[test]
fn verified_sfn_keeps_the_pap_year_gate_and_uses_catalog_limits() {
    let mut package = carrier();
    package["rules"]["payrollPolicy"]["annualNet"][0]["socialInsurance"]["healthMonthlyLimitCents"] =
        json!(300000);
    let resolver = reviewed(package);
    let mut input = json!({
        "profile": settings()["profile"], "specialCases":[],
        "payroll":{"month":"2026-07","completeGross":true,"grossCents":500000,
            "regularMonthlySocialInsuranceGrossCents":500000,"basicHourlyPayCents":2500,
            "workplace":{"federalState":"NW","holidayRegion":"NONE"},
            "workEvidence":"PLANNED","monthAttribution":"SHIFT_START","shifts":[]}
    });
    let result = calculate_monthly_net_pay_with_sfn(&input, &resolver).unwrap();
    assert_eq!(
        result["pay"]["socialInsurance"]["healthBasisCents"], 300000,
        "{result}"
    );
    for (month, mode) in [
        ("2027-01", CalculationMode::Verified),
        ("2028-01", CalculationMode::Forecast),
    ] {
        input["payroll"]["month"] = json!(month);
        let result = classify_sfn_payroll_2026(&input["payroll"], &resolver, mode).unwrap();
        assert_eq!(result["status"], "unsupported");
    }
}
