mod common_payroll;

use luna_engine::pay::pattern::WorkPatternSettings;
use luna_engine::report::financial::fingerprint::{
    FinancialFingerprint, FinancialFingerprintBook, FinancialFingerprintInput, LegacyFinancialView,
    StableFinancialDataSpace,
};
use luna_engine::rules::RuleResolver;
use luna_engine::runtime::catalog::compiled_preview;
use serde_json::json;
use std::sync::Arc;

fn key(resolver: Arc<RuleResolver>) -> FinancialFingerprint {
    let input = FinancialFingerprintInput {
        profile: Arc::new(
            json!({"tariff":null,"manualMonthlyGrossCents":400000,"weeklyMinutes":2340,"employmentTimeline":[]}),
        ),
        entries: Arc::new(vec![]),
        tariff_decisions: Arc::new(vec![]),
        settings: WorkPatternSettings::default(),
        test_months: Default::default(),
    };
    FinancialFingerprintBook::new(
        StableFinancialDataSpace::new("luna:offline:test").unwrap(),
        input,
        resolver,
    )
    .unwrap()
    .legacy_month("2026-05", LegacyFinancialView::Salary)
    .unwrap()
}

#[test]
fn unchanged_revision_cannot_reuse_different_values_or_calculation_modes() {
    let mut data = common_payroll::carrier();
    let original = Arc::new(common_payroll::reviewed(data.clone()));
    let before = key(original.clone());
    data["rules"]["payrollPolicy"]["annualNet"][1]["socialInsurance"]["healthMonthlyLimitCents"] =
        json!(637600);
    let after = key(Arc::new(common_payroll::reviewed(data)));
    assert_ne!(before, after);
    assert_eq!(before, key(original));
    let catalog = compiled_preview().unwrap();
    let exact = key(catalog.resolver().clone());
    let estimates = key(catalog.with_payroll_continuation().resolver().clone());
    assert_ne!(exact, estimates);
}
