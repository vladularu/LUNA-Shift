use luna_engine::net::{CalculationMode, calculate_monthly_net_pay};
use serde_json::{Value, json};

fn input(month: &str, gross: i64, scheme: &str) -> Value {
    let input = json!({
        "month":month,
        "profile":{"birthDate":"1990-01-15","taxClass":1,"factorPermille":null,"churchTaxRatePercent":0,
        "childAllowanceHalfUnits":0,"isParent":false,"childrenUnder25":0,"worksInSaxony":false,
        "healthAdditionalRateBps":290,"monthlyTaxAllowanceCents":0},
        "amounts":{"grossCents":gross,"taxableGrossCents":gross,"socialInsuranceGrossCents":gross,"regularMonthlySocialInsuranceGrossCents":gross},
        "pension":{"scheme":scheme,"contributionBasisCents":gross,"regularContributionBasisCents":gross},"specialCases":[]
    });
    input
}

fn monthly(month: &str, gross: i64, scheme: &str) -> Value {
    let input = input(month, gross, scheme);
    serde_json::to_value(calculate_monthly_net_pay(&input, CalculationMode::Forecast).unwrap())
        .unwrap()
}

#[test]
fn separate_pap_and_contribution_years() {
    let before = monthly("2026-12", 885000, "NONE");
    let after = monthly("2027-01", 885000, "NONE");
    assert_eq!(before["netCents"], 510245);
    assert_eq!(after["netCents"], 497819);
    assert_eq!(after["tax"], before["tax"]);
    assert_eq!(after["socialInsurance"]["careCents"], 17213);
    assert_eq!(after["socialInsurance"]["healthBasisCents"], 637500);
    assert_eq!(after["socialInsurance"]["pensionBasisCents"], 885000);
    assert_eq!(
        after["calculationBasis"]["status"],
        "PREVIOUS_YEAR_ESTIMATE"
    );
    assert_eq!(monthly("2028-01", 500000, "NONE")["status"], "unsupported");
}

#[test]
fn occupational_pension_changes_follow_payroll_month() {
    for (scheme, gross, old, new) in [
        ("VBL_EAST", 500000, 301226, 298167),
        ("KZVK", 500000, 311985, 309602),
        ("KVBW_I", 500000, 305525, 307857),
        ("KVBW_II", 850000, 487707, 476955),
    ] {
        assert_eq!(
            monthly("2026-12", gross, scheme)["netCents"],
            old,
            "{scheme}"
        );
        assert_eq!(
            monthly("2027-01", gross, scheme)["netCents"],
            new,
            "{scheme}"
        );
    }
}

#[test]
fn separate_bonus_room_after_may_payment() {
    use luna_engine::net::{
        NetPayProfile, NetPayResult, annual_payment::add_annual_salary_payment,
    };
    let facts = input("2027-11", 630000, "NONE");
    let profile = NetPayProfile::parse(&facts["profile"]).unwrap();
    let NetPayResult::Available(base) =
        calculate_monthly_net_pay(&facts, CalculationMode::Forecast).unwrap()
    else {
        panic!("expected forecast")
    };
    let payments = json!([
        {"revision":1,"payoutMonth":"2027-05","grossCents":45000,"netBasis":{"kind":"CONSTANT_PAY"}},
        {"revision":1,"payoutMonth":"2027-11","grossCents":100000,"netBasis":{"kind":"CONSTANT_PAY"}}
    ]);
    let result = add_annual_salary_payment(&base, &profile, &payments).unwrap();
    assert_eq!(
        result.pay.social_insurance.care_cents - base.social_insurance.care_cents,
        1215
    );
    assert_eq!(
        result.pay.social_insurance.health_cents - base.social_insurance.health_cents,
        3938
    );
}
