use luna_engine::rules::RuleResolver;
use serde_json::{Value, json};
fn data(raw: &str) -> Value {
    serde_json::from_str(raw).unwrap()
}

pub fn carrier() -> Value {
    let mut package = data(include_str!(
        "../../../../../rules/packages/reviewed/de-arbzg-care/2026-01-youth-r2.json"
    ));
    package["engineContractVersion"] = json!(20);
    package["rules"]["payrollPolicy"] = json!({
        "version": 1,
        "revision": "test-1",
        "annualNet": data(include_str!("../../src/net/annual_rules.json")),
        "annualSalary": data(include_str!("../../src/report/financial/annual_salary_rules.json")),
        "duty": data(include_str!("../../src/pay/duty_policy.json")),
        "review": data(include_str!("../../src/compliance/tariff/review.json")),
        "standby": data(include_str!("../../../../../src/engine/standby-tables.json")),
    });
    package
}

#[allow(dead_code)]
pub fn reviewed(carrier: Value) -> RuleResolver {
    let mut snapshot = data(include_str!("../../src/rules/embedded-preview.json"));
    assert_eq!(carrier["packageId"], snapshot["packageIds"]["legal"]);
    snapshot["catalog"]["legal"] = json!([carrier]);
    RuleResolver::new(
        serde_json::from_value(snapshot["catalog"].take()).unwrap(),
        serde_json::from_value(snapshot["packageIds"].take()).unwrap(),
        None,
    )
    .unwrap()
    .with_collation_ranks(serde_json::from_value(snapshot["collationRanks"].take()).unwrap())
}
