use luna_engine::{
    pay::pattern::WorkPatternSettings,
    report::financial::{
        FinancialSnapshotInput, annual_salary::annual_salary_proposal_result,
        source::FinancialContext,
    },
    runtime::catalog::compiled_preview,
};
use serde_json::json;
use std::sync::Arc;

#[test]
fn conflicting_tariffs_do_not_choose_a_single_supported_family_in_2027() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    let profile = json!({
        "federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
        "timeZone":"Europe/Berlin","regularRotatingNightWork":false,
        "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
        "tariff":{"fullTimeWeeklyMinutes":2310,"payGroup":"P8","payLevel":4,"sector":"BT_K","tariffRegion":"OTHER"},
        "tvlKrTariff":{"payGroup":"KR12","payLevel":4,"universityRegion":"WEST"},
        "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"
    });
    let mut book = FinancialContext::new(
        &FinancialSnapshotInput {
            profile: &Arc::new(profile),
            entries: &Arc::new(Vec::new()),
            tariff_decisions: &[],
            work_pattern_settings: &WorkPatternSettings::default(),
            test_months: &Default::default(),
        },
        catalog.resolver(),
    )
    .unwrap();
    let result = annual_salary_proposal_result(2027, &mut book).unwrap();
    assert!(result.proposal.is_none());
    assert_eq!(result.issue, Some(json!({"code":"SALARY_BASIS_CONFLICT"})));
}

#[test]
fn only_supported_reference_months_receive_a_proposal() {
    let catalog = compiled_preview().unwrap().with_payroll_continuation();
    for (field, tariff, basis, rate) in [
        (
            "tvlKrTariff",
            json!({"payGroup":"KR12","payLevel":4,"universityRegion":"WEST"}),
            541296,
            7435,
        ),
        (
            "tvalPflegeTariff",
            json!({"trainingYear":2,"universityRegion":"WEST"}),
            156670,
            9500,
        ),
        (
            "tvUkNursingTariff",
            json!({"payGroup":"PUK7","payLevel":4}),
            442500,
            8800,
        ),
    ] {
        let mut profile = json!({
            "federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
            "timeZone":"Europe/Berlin","regularRotatingNightWork":false,
            "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
            "tariff":null,
            "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"
        });
        profile[field] = tariff;
        let mut book = FinancialContext::new(
            &FinancialSnapshotInput {
                profile: &Arc::new(profile),
                entries: &Arc::new(Vec::new()),
                tariff_decisions: &[],
                work_pattern_settings: &WorkPatternSettings::default(),
                test_months: &Default::default(),
            },
            catalog.resolver(),
        )
        .unwrap();
        let result = annual_salary_proposal_result(2027, &mut book).unwrap();
        let proposal = result
            .proposal
            .unwrap_or_else(|| panic!("{field}: {:?}", result.issue));
        assert_eq!(proposal.basis_cents, basis);
        assert_eq!(proposal.rate_basis_points, rate);
        assert_eq!(proposal.gross_cents, (basis * rate + 5000) / 10000);
        assert!(
            annual_salary_proposal_result(2028, &mut book)
                .unwrap()
                .proposal
                .is_none()
        );
    }
}

mod common_payroll;

#[test]
fn same_engine_uses_the_selected_annual_bands_and_retains_prior_results() {
    let old = common_payroll::carrier();
    let mut next = old.clone();
    let rows = next["rules"]["payrollPolicy"]["annualSalary"]
        .as_array_mut()
        .unwrap();
    rows.reverse();
    let row = rows
        .iter_mut()
        .find(|row| row["field"] == "tvUkNursingTariff")
        .unwrap();
    row["bands"][0]["rateBps"] = json!(9100);
    row["months"] = json!([8, 9]);
    let first = common_payroll::reviewed(old);
    let second = common_payroll::reviewed(next);
    for (catalog, rate, months) in [(&first, 8800, 3), (&second, 9100, 2), (&first, 8800, 3)] {
        let profile = json!({
            "federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
            "timeZone":"Europe/Berlin","regularRotatingNightWork":false,
            "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
            "tariff":null,"tvUkNursingTariff":{"payGroup":"PUK7","payLevel":4},
            "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"
        });
        let mut book = FinancialContext::new(
            &FinancialSnapshotInput {
                profile: &Arc::new(profile),
                entries: &Arc::new(Vec::new()),
                tariff_decisions: &[],
                work_pattern_settings: &WorkPatternSettings::default(),
                test_months: &Default::default(),
            },
            catalog,
        )
        .unwrap();
        let value = annual_salary_proposal_result(2027, &mut book)
            .unwrap()
            .proposal
            .unwrap();
        assert_eq!(value.rate_basis_points, rate);
        assert_eq!(value.gross_cents, 442500 * rate / 10000);
        assert_eq!(value.reference_months.len(), months);
        assert!(
            annual_salary_proposal_result(2028, &mut book)
                .unwrap()
                .proposal
                .is_none()
        );
    }
}
