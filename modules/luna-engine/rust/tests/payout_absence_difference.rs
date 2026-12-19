//! Compare the actual P8 claim and payment projections with the TypeScript
//! calculateAutomaticPaymentNetPayForecast cents. No cash-period SV assumption.
use luna_engine::{
    net::{
        payment_projection::PaymentContribution,
        payment_schedule::{SalaryPerspective, validate_salary_payment_preferences},
        payout_forecast::{AutomaticPaymentInput, calculate_automatic_payment_net_pay_forecast},
    },
    pay::pattern::WorkPatternSettings,
    report::financial::{FinancialSnapshotInput, source::FinancialContext},
    runtime::catalog::compiled_legacy,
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
            "pensionScheme":"NONE"}
    })
}

fn forecast(
    month: &str,
    lag: i32,
    claim: &str,
    kind: &str,
    separate: bool,
    source_tax_class: Option<i64>,
) -> Value {
    let catalog = compiled_legacy().unwrap().with_payroll_continuation();
    let resolver = catalog.resolver();
    let profile = Arc::new(
        json!({"federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
        "timeZone":"Europe/Berlin","regularRotatingNightWork":false,
        "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
        "tariff":{"payGroup":"P8","payLevel":4,"sector":"BT_K","tariffRegion":"OTHER","fullTimeWeeklyMinutes":2310},
        "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}),
    );
    let entry = json!({"kind":"SHIFT","id":"vac","date":format!("{claim}-13"),"templateId":null,"title":"Dienst",
        "type":kind,"allDay":true,"startTime":null,"endTime":null,"breakMinutes":0,"color":"#EA5B55",
        "symbol":"N","note":null,"overtimeMinutes":0,"tariffOvertimeConfirmed":false,
        "holidayPremiumMode":"WITH_TIME_OFF","revision":1,"createdAt":"2026-01-01T00:00:00Z",
        "updatedAt":"2026-01-01T00:00:00Z","deletedAt":null,
        "absencePay":{"day":"PAID","dailyRateCents":12345,"workdaysPerWeek":null,"eventStart":null,"historyComplete":false}});
    let mut context = FinancialContext::new(
        &FinancialSnapshotInput {
            profile: &profile,
            entries: &Arc::new(vec![entry]),
            tariff_decisions: &[],
            work_pattern_settings: &WorkPatternSettings::default(),
            test_months: &Default::default(),
        },
        resolver,
    )
    .unwrap();
    let preferences=validate_salary_payment_preferences(&json!({
        "version":1,"periods":[{"effectiveMonth":"2025-01","delays":{
            "PREMIUMS":lag,"MONTHLY_ALLOWANCE":lag,"HOURLY_ALLOWANCE":lag,"OVERTIME":lag,"SPECIAL_DUTY":lag
        }}],"reviewedEmptyMonths":["2026-09"],"socialInsuranceAttribution":"UNKNOWN"
    })).unwrap();
    let mut projection = context
        .salary_projection(month, &preferences, SalaryPerspective::Payout)
        .unwrap();
    assert!(projection.available, "{:?}", projection.issues);
    if separate && claim == month {
        // Keep the five ordinary groups in this month and defer just the U/K line.
        let index = projection
            .contributions
            .iter()
            .position(|line| line.group == "ABSENCE_PAY")
            .unwrap();
        let mut line = projection.contributions.remove(index);
        line.payment_month = Some("2026-11".into());
        projection.outgoing_contributions.push(line);
        projection.pay["absencePayAmount"] = json!(0.0);
        projection.pay["estimatedGrossAmount"] =
            json!(projection.pay["estimatedGrossAmount"].as_f64().unwrap() - 123.45);
    } else if separate {
        // Exercise a different U/K source independently of the five regular groups.
        let source = context.salary_month(claim).unwrap();
        assert_eq!(source.pay()["absencePayAmount"], 123.45);
        projection.sources.push(source);
        projection.contributions.push(PaymentContribution {
            group: "ABSENCE_PAY".into(),
            claim_month: claim.into(),
            payment_month: Some(month.into()),
            amount_cents: 12345,
        });
        projection.pay["absencePayAmount"] = json!(123.45);
        projection.pay["estimatedGrossAmount"] =
            json!(projection.pay["estimatedGrossAmount"].as_f64().unwrap() + 123.45);
    }
    let mut settings = settings();
    let mut timeline = vec![];
    if let Some(class) = source_tax_class {
        let mut earlier = settings.clone();
        earlier["profile"]["taxClass"] = json!(class);
        timeline.push(json!({"settings":earlier}));
    }
    settings["month"] = json!(month);
    calculate_automatic_payment_net_pay_forecast(
        &AutomaticPaymentInput {
            month,
            profile,
            settings: &settings,
            projection: &projection,
            source_settings: &timeline,
            social_insurance_attribution: Some("UNKNOWN"),
        },
        resolver,
        context.payout_provider(),
    )
}

fn check(result: &Value, gross: i64, net: i64, tax: i64, sv: i64) {
    assert_eq!(result["result"]["status"], "available", "{result}");
    let pay = &result["result"]["pay"];
    for field in [
        "grossCents",
        "taxableGrossCents",
        "socialInsuranceGrossCents",
    ] {
        assert_eq!(pay["amounts"][field], gross, "{field} {result}");
    }
    assert_eq!(pay["netCents"], net, "{result}");
    assert_eq!(pay["tax"]["totalCents"], tax);
    assert_eq!(pay["socialInsurance"]["totalCents"], sv);
}

#[test]
fn unchanged_immediate_and_delayed_vacation_and_sick_leave() {
    let immediate = forecast("2026-10", 0, "2026-10", "VACATION", false, None);
    check(&immediate, 436585, 280053, 61575, 94957);
    assert!(immediate.get("payrollTimingEstimate").is_none());
    for (lag, source, kind, separate) in [
        (1, "2026-09", "VACATION", false),
        (2, "2026-08", "SICK", false),
        (0, "2026-09", "VACATION", true),
    ] {
        let paid = forecast("2026-10", lag, source, kind, separate, Some(1));
        check(&paid, 436585, 280053, 61575, 94957);
        assert_eq!(
            paid["payrollTimingEstimate"],
            json!({"method":"SOURCE_ADJUSTMENT","sourceMonth":source,"lag":lag.max(1)})
        );
    }
    let deferred = forecast("2026-10", 1, "2026-10", "VACATION", false, Some(1));
    check(&deferred, 424240, 273518, 58450, 92272);
    let separate = forecast("2026-10", 0, "2026-10", "VACATION", true, None);
    check(&separate, 424240, 273518, 58450, 92272);
    assert!(separate.get("payrollTimingEstimate").is_none());
}

#[test]
fn separate_and_bundled_claims_both_use_the_earlier_tax_class() {
    // The October base uses class I. Only the September increment uses class III.
    for (lag, separate) in [(0, true), (1, false)] {
        let paid = forecast("2026-10", lag, "2026-09", "VACATION", separate, Some(3));
        check(&paid, 436585, 280745, 60883, 94957);
    }
}

#[test]
fn january_tax_matches_the_previous_year_claim_even_with_immediate_regular_pay() {
    for (lag, separate) in [(0, true), (1, false)] {
        let paid = forecast("2027-01", lag, "2026-12", "VACATION", separate, Some(1));
        check(&paid, 436585, 278706, 61650, 96229);
        assert_eq!(
            paid["payrollTimingEstimate"],
            json!({
                "method":"SOURCE_ADJUSTMENT","sourceMonth":"2026-12","lag":1,
                "crossYearTaxEstimate":{"assumedPayment":"MONTH_END","annualTaxableGrossCents":5090880,"annualBasis":"CURRENT_REGULAR_PAY"}
            })
        );
    }
}

#[test]
fn a_separate_absence_requires_the_claim_months_net_settings() {
    let open = forecast("2027-01", 0, "2026-12", "VACATION", true, None);
    assert_eq!(open["result"]["status"], "unavailable");
    assert_eq!(
        open["recovery"],
        json!({"kind":"net-settings","month":"2026-12"})
    );
}
