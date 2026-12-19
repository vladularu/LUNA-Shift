//! Full payroll years shared with TypeScript. Never fall back to another year's
//! contributions. See docs/netto-jahreswechsel-2027.md for the provisional PNOG.
use super::automation::pension_max_own_rate;
use super::settings::CONTRIBUTING_PENSION_SCHEMES;
use super::social_insurance::SocialInsuranceLimits;
use super::{CalculationBasis, CalculationMode};
use crate::rules::RuleResolver;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::sync::{Arc, LazyLock};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Basis {
    payroll_year: i16,
    rules_year: i16,
    status: String,
    revision: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct PensionRules {
    pub employee_bps: i64,
    pub employee_capital_bps: i64,
    pub employer_capital_bps: i64,
    pub employer_umlage_bps: i64,
    pub flat_tax_allowance_cents: i64,
    pub shared_capital_bps: Option<i64>,
}

impl PensionRules {
    fn valid(&self, scheme: &str) -> bool {
        [
            self.employee_bps,
            self.employee_capital_bps,
            self.employer_capital_bps,
            self.employer_umlage_bps,
        ]
        .iter()
        .all(|bps| (0..=10_000).contains(bps))
            && self.employee_capital_bps <= self.employee_bps
            && (0..=10_000_000).contains(&self.flat_tax_allowance_cents)
            && self.shared_capital_bps == pension_max_own_rate(scheme).map(|max| max * 2)
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct AnnualRules {
    basis: Basis,
    pub rule_version: String,
    pub social_insurance: SocialInsuranceLimits,
    pub pension_basis_upper_cents: i64,
    pub pensions: BTreeMap<String, PensionRules>,
}

impl AnnualRules {
    fn valid(&self) -> bool {
        let basis = &self.basis;
        // An additional PAP implementation needs its own dispatch and reference tests.
        basis.rules_year == 2026
            && !basis.revision.trim().is_empty()
            && !self.rule_version.trim().is_empty()
            && match basis.status.as_str() {
                "VERIFIED" => {
                    basis.payroll_year == basis.rules_year && self.rule_version != basis.revision
                }
                "PREVIOUS_YEAR_ESTIMATE" => {
                    basis.payroll_year == basis.rules_year + 1
                        && self.rule_version == basis.revision
                }
                _ => false,
            }
            && self.social_insurance.valid()
            && (1..=10_000_000).contains(&self.pension_basis_upper_cents)
            && self.pensions.len() == CONTRIBUTING_PENSION_SCHEMES.len()
            && CONTRIBUTING_PENSION_SCHEMES.iter().all(|scheme| {
                self.pensions
                    .get(*scheme)
                    .is_some_and(|row| row.valid(scheme))
            })
    }

    pub fn calculation_basis(&self, mode: CalculationMode) -> Option<CalculationBasis> {
        let basis = &self.basis;
        if basis.status != "VERIFIED" && mode != CalculationMode::Forecast {
            return None;
        }
        Some(CalculationBasis {
            payroll_year: basis.payroll_year,
            rules_year: basis.rules_year,
            status: basis.status.clone(),
            revision: basis.revision.clone(),
        })
    }
}

fn parse(data: &str) -> Option<Vec<AnnualRules>> {
    validated(serde_json::from_str(data).ok()?)
}

fn validated(years: Vec<AnnualRules>) -> Option<Vec<AnnualRules>> {
    for (index, year) in years.iter().enumerate() {
        if !year.valid()
            || years[..index].iter().any(|other| {
                year.basis.payroll_year == other.basis.payroll_year
                    || year.basis.revision == other.basis.revision
                    || year.rule_version == other.rule_version
            })
        {
            return None;
        }
    }
    (!years.is_empty()).then_some(years)
}

/// Catalog data may update parameters, but cannot select a new PAP algorithm
/// or turn an estimate into a verified payroll year.
pub(crate) fn validate_policy_years(value: serde_json::Value) -> bool {
    policy_years(value).is_some()
}

fn policy_years(value: serde_json::Value) -> Option<Vec<AnnualRules>> {
    serde_json::from_value(value)
        .ok()
        .and_then(validated)
        .filter(|years| {
            years.len() == 2
                && years.iter().all(|year| {
                    matches!(
                        (year.basis.payroll_year, year.rule_version.as_str()),
                        (2026, "DE-2026-PAP1-SV2026-PROTOTYPE")
                            | (2027, "DE-NET-2027-PAP2026-SV2027-v2")
                    )
                })
        })
}

/// An automatic salary proof retains the same immutable tables used for SFN,
/// including when a later payment is calculated from several source months.
#[derive(Clone, Debug)]
pub(crate) struct AnnualNetRules(Arc<[AnnualRules]>);

impl AnnualNetRules {
    pub(super) fn bundled() -> Option<&'static Self> {
        static YEARS: LazyLock<Option<AnnualNetRules>> = LazyLock::new(|| {
            parse(include_str!("annual_rules.json")).map(|years| AnnualNetRules(years.into()))
        });
        YEARS.as_ref()
    }

    pub(super) fn resolved(resolver: &RuleResolver) -> Option<&Self> {
        let Some(policy) = resolver.payroll_policy() else {
            return Self::bundled();
        };
        // Only a legacy catalog can use bundled data. Never fill gaps in a
        // supplied policy with values from another catalog or payroll year.
        resolver
            .annual_net
            .get_or_init(|| {
                let mut years = policy.body()["annualNet"].clone();
                crate::input::raw_json::normalize_integral_numbers(&mut years);
                policy_years(years).map(|years| Self(years.into()))
            })
            .as_ref()
    }

    pub(super) fn find(&self, payroll_year: i16) -> Option<&AnnualRules> {
        self.0
            .iter()
            .find(|rules| rules.basis.payroll_year == payroll_year)
    }

    pub(super) fn for_month(&self, month: &str) -> Option<&AnnualRules> {
        if !super::valid_month(month) {
            return None;
        }
        self.find(month[..4].parse().ok()?)
    }
}

pub(super) fn find(payroll_year: i16) -> Option<&'static AnnualRules> {
    AnnualNetRules::bundled()?.find(payroll_year)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    #[test]
    fn rejects_invalid_or_ambiguous_payroll_years() {
        let data = include_str!("annual_rules.json");
        let years: Value = serde_json::from_str(data).unwrap();
        assert!(parse(data).is_some());
        assert!(parse(&json!([years[0], years[0]]).to_string()).is_none());
        for (path, value) in [
            ("/1/basis/status", json!("VERIFIED")),
            ("/1/basis/rulesYear", json!(2027)),
            ("/1/basis/payrollYear", json!(2028)),
            ("/0/socialInsurance/healthRateBps", json!(-1)),
            ("/0/socialInsurance/pensionMonthlyLimitCents", json!(845001)),
            ("/0/pensions/VBL_WEST", Value::Null),
            ("/0/pensions/KZVK/employeeBps", json!(0)),
            ("/0/pensions/EZVK_KARLSRUHE/sharedCapitalBps", json!(10)),
        ] {
            let mut changed = years.clone();
            *changed.pointer_mut(path).unwrap() = value;
            assert!(parse(&changed.to_string()).is_none(), "{path}");
        }
    }

    #[test]
    fn no_unknown_year_can_default_to_a_pension_scheme() {
        for year in [2025, 2028] {
            assert!(find(year).is_none());
            assert!(SocialInsuranceLimits::monthly(year).is_err());
            for scheme in ["NONE", "KZVK"] {
                let input = json!({"scheme": scheme, "basis": 500_000});
                assert!(
                    crate::net::pension::calculate_pension(year, 845_000, &input, "basis").is_err()
                );
            }
        }
    }
}
