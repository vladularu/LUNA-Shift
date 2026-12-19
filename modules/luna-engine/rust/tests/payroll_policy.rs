use luna_engine::rules::{
    CatalogError, HistoricalCatalog, PackageIds, RuleResolver, RuleResolverCatalog,
    validation::{validate_rule_catalog, validate_rule_package},
};
use serde_json::{Value, json};

fn data(raw: &str) -> Value {
    serde_json::from_str(raw).unwrap()
}

fn carrier() -> Value {
    let mut package = data(include_str!(
        "../../../../rules/packages/reviewed/de-arbzg-care/2026-01-youth-r2.json"
    ));
    package["engineContractVersion"] = json!(20);
    package["rules"]["payrollPolicy"] = json!({
        "version": 1,
        "revision": "test-1",
        "annualNet": data(include_str!("../src/net/annual_rules.json")),
        "annualSalary": data(include_str!("../src/report/financial/annual_salary_rules.json")),
        "duty": data(include_str!("../src/pay/duty_policy.json")),
        "review": data(include_str!("../src/compliance/tariff/review.json")),
        "standby": data(include_str!("../../../../src/engine/standby-tables.json")),
    });
    package
}

fn ids() -> PackageIds {
    PackageIds {
        tariff: "tariff".into(),
        legal: "de-arbzg-care".into(),
        holiday: "holiday".into(),
    }
}

fn catalog(legal: &[Value]) -> RuleResolverCatalog {
    serde_json::from_value(json!({"tariff": [], "holiday": [], "legal": legal})).unwrap()
}

fn resolver(legal: &[Value]) -> Result<RuleResolver, CatalogError> {
    RuleResolver::new(catalog(legal), ids(), None)
}

#[test]
fn snapshots_remain_local_to_their_generation_and_independent_of_legal_dates() {
    assert!(RuleResolver::bundled().unwrap().payroll_policy().is_none());
    let mut input = carrier();
    input["validFrom"] = json!("2027-01-01");
    let before = resolver(std::slice::from_ref(&input)).unwrap();
    assert!(before.resolve_legal("2026-01-01").is_err());
    let old = before.payroll_policy().unwrap();
    assert_eq!(old.body()["annualNet"][0]["basis"]["payrollYear"], 2026);
    assert_eq!(old.revision(), "test-1");

    let snapshot = &mut input["rules"]["payrollPolicy"];
    snapshot["revision"] = json!("test-2");
    snapshot["annualNet"][1]["socialInsurance"]["healthMonthlyLimitCents"] = json!(637600);
    snapshot["annualSalary"][1]["lastYear"] = json!(2026);
    let mut next = snapshot["annualSalary"][1].clone();
    next["firstYear"] = json!(2027);
    next["lastYear"] = json!(2028);
    snapshot["annualSalary"].as_array_mut().unwrap().push(next);
    let second = resolver(&[input]).unwrap();
    let new = second.payroll_policy().unwrap();
    assert_eq!(new.revision(), "test-2");
    let limit = "/annualNet/1/socialInsurance/healthMonthlyLimitCents";
    assert_eq!(old.body().pointer(limit).unwrap(), 637500);
    assert_eq!(new.body().pointer(limit).unwrap(), 637600);
    // Validation alone must never reconfigure the existing calculation path.
    assert_eq!(
        luna_engine::net::social_insurance::SocialInsuranceLimits::monthly(2027)
            .unwrap()
            .health_cents,
        637500
    );
}

#[test]
fn structural_errors_cannot_downgrade_to_legacy_or_supply_a_shadow_policy() {
    let input = carrier();
    for (pointer, replacement) in [
        ("/engineContractVersion", json!(10)),
        ("/rules/payrollPolicy/version", json!(2)),
        (
            "/rules/payrollPolicy/annualNet/1/basis/rulesYear",
            json!(2027),
        ),
        ("/rules/payrollPolicy/standby/vka/TVOED_K/P7/0", json!(-1)),
    ] {
        let mut bad = input.clone();
        *bad.pointer_mut(pointer).unwrap() = replacement;
        assert!(
            !validate_rule_package(&bad).unwrap().is_empty(),
            "{pointer}"
        );
        assert_eq!(resolver(&[bad]).unwrap_err(), CatalogError::Malformed);
    }
    let mut extra = input.clone();
    extra["rules"]["payrollPolicy"]["review"]["untrusted"] = json!(true);
    assert_eq!(resolver(&[extra]).unwrap_err(), CatalogError::Malformed);
    let mut missing = input.clone();
    missing["rules"]
        .as_object_mut()
        .unwrap()
        .remove("payrollPolicy");
    assert_eq!(resolver(&[missing]).unwrap_err(), CatalogError::Malformed);
    let mut foreign = input.clone();
    foreign["packageId"] = json!("foreign");
    assert_eq!(resolver(&[foreign]).unwrap_err(), CatalogError::Malformed);
    assert_eq!(
        resolver(&[input.clone(), input.clone()]).unwrap_err(),
        CatalogError::Malformed
    );
    let historical = HistoricalCatalog {
        catalog: catalog(&[input]),
        package_ids: ids(),
        compatible_package_ids: ids(),
        valid_before: ids(),
    };
    assert_eq!(
        RuleResolver::new(catalog(&[]), ids(), Some(historical)).unwrap_err(),
        CatalogError::Malformed
    );
}

#[test]
fn valid_shapes_with_inconsistent_data_fail_closed() {
    let input = carrier();
    let issues = validate_rule_package(&input).unwrap();
    assert!(issues.is_empty(), "{issues:?}");
    for (pointer, replacement) in [
        (
            "/annualNet/1",
            input["rules"]["payrollPolicy"]["annualNet"][0].clone(),
        ),
        ("/annualNet/1/basis/status", json!("VERIFIED")),
        (
            "/annualNet/0/pensions/VBL_WEST/employeeCapitalBps",
            json!(182),
        ),
        (
            "/annualNet/1/socialInsurance/pensionMonthlyLimitCents",
            json!(885001),
        ),
        ("/annualSalary/1/lastYear", json!(2026)),
        ("/annualSalary/2/field", json!("vkaETariff")),
        ("/annualSalary/2/months", json!([8, 7, 9])),
        ("/annualSalary/2/bands/0/through", Value::Null),
        (
            "/annualSalary/2/bands",
            json!([{"through": 1, "rateBps": 9000}]),
        ),
        ("/annualSalary/5/bands/1/through", json!(11)),
        ("/review/from", json!("2026-01-02")),
        ("/review/until/TVL_KR", json!("2027-12-30")),
        ("/review/until/TVH_KR", json!("2026-02-29")),
        ("/review/until/TVUK", json!("2025-12-31")),
        ("/duty/tvoedTableEnd", json!("2028-01-01")),
        ("/duty/tvoedTableEnd", json!("2027-03-30")),
        ("/duty/reviewedUntil", json!("2027-12-30")),
        ("/duty/hourlyFrom", json!("2026-01-02")),
        ("/duty/vka/0/from", json!("2025-04-02")),
        ("/duty/tvl/1/from", json!("2026-04-02")),
        ("/duty/tvh/2/from", json!("2027-10-02")),
        ("/duty/tvl/1/eastColumn", json!(5)),
        ("/duty/tvh/1/from", json!("2025-08-01")),
        ("/duty/sources/TVUK/version", json!("2028-01-01")),
        ("/duty/sources/TVL_43/version", json!("2026-02-15")),
        ("/standby/tvl/KR_X", json!([1234])),
        ("/standby/_sources/0/retrievedOn", json!("2026-11-31")),
    ] {
        let mut bad = input.clone();
        *bad["rules"]["payrollPolicy"].pointer_mut(pointer).unwrap() = replacement;
        let issues = validate_rule_package(&bad).unwrap();
        assert_eq!(issues.len(), 1, "{pointer} {issues:?}");
        assert_eq!(issues[0].code, "INVALID_PAYROLL_POLICY", "{pointer}");
        assert_eq!(issues[0].path, "/rules/payrollPolicy");
        assert_eq!(resolver(&[bad]).unwrap_err(), CatalogError::Malformed);
    }
}

#[test]
fn publication_rejects_multiple_carriers_even_across_disjoint_legal_intervals() {
    let mut manifest = data(include_str!(
        "../../../../rules/examples/manifest.valid.json"
    ));
    let mut first = carrier();
    let sample = data(include_str!(
        "../../../../rules/examples/legal-package.valid.json"
    ));
    for key in ["status", "review", "versionId"] {
        first[key] = sample[key].clone();
    }
    manifest["packages"][1]["engineContractVersion"] = json!(20);
    let mut packages = vec![
        data(include_str!(
            "../../../../rules/examples/tariff-package.valid.json"
        )),
        first,
        data(include_str!(
            "../../../../rules/examples/holiday-package.valid.json"
        )),
    ];
    let issues = validate_rule_catalog(&manifest, &packages).unwrap();
    assert!(issues.is_empty(), "{issues:?}");
    let mut second = packages[1].clone();
    let mut descriptor = manifest["packages"][1].clone();
    for item in [&mut second, &mut descriptor] {
        item["versionId"] = json!("2027-01");
        item["validFrom"] = json!("2027-01-01");
    }
    packages[1]["validTo"] = json!("2026-12-31");
    manifest["packages"][1]["validTo"] = json!("2026-12-31");
    descriptor["path"] = json!("packages/de-arbzg-care/2027-01.json");
    packages.push(second);
    manifest["packages"]
        .as_array_mut()
        .unwrap()
        .push(descriptor);
    let issues = validate_rule_catalog(&manifest, &packages).unwrap();
    assert_eq!(issues.len(), 1, "{issues:?}");
    assert_eq!(issues[0].code, "AMBIGUOUS_PAYROLL_POLICY");
    assert_eq!(issues[0].path, "/catalogPackages");
}
