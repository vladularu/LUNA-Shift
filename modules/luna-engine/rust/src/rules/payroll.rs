//! Payroll-only TVöD P continuation. Exact catalog and compliance queries keep
//! the original review dates. A calculation owns its references and memoized rules.
use super::{RuleKind, RulePackage, RuleResolutionFailure, RuleResolver};
use serde_json::{Value, json};
use std::collections::BTreeSet;
use std::sync::{Mutex, OnceLock};

#[derive(Debug)]
pub(super) struct Continuation {
    start: String,
    references: Mutex<BTreeSet<String>>,
    packages: Vec<OnceLock<RulePackage>>,
}

impl RuleResolver {
    // Only the validated app catalog enables estimates. Raw catalog consumers
    // and historical engine reference replays retain exact-only resolution.
    pub(crate) fn with_payroll_continuation(mut self) -> Self {
        self.payroll_continuation_enabled = true;
        self
    }

    // Only the validated application catalog supplies the complete dated
    // payroll inputs beyond the original 2026 annual proposal contract.
    pub(crate) fn supports_annual_proposal(&self, year: i32) -> bool {
        self.payroll_continuation_enabled || self.payroll_policy().is_some() || year == 2026
    }

    pub(crate) fn payroll_continuation_enabled(&self) -> bool {
        self.payroll_continuation_enabled
    }

    pub(crate) fn for_payroll(&self, month: &str) -> Self {
        if !self.payroll_continuation_enabled {
            return self.clone();
        }
        Self {
            payroll: Some(
                Continuation {
                    start: format!("{month}-01"),
                    references: Default::default(),
                    packages: (0..self.catalog.tariff.len())
                        .map(|_| OnceLock::new())
                        .collect(),
                }
                .into(),
            ),
            ..self.clone()
        }
    }

    pub(crate) fn is_payroll(&self) -> bool {
        self.payroll.is_some()
    }

    pub(crate) fn annotate_payroll(&self, estimate: &mut Value) {
        if let Some(state) = &self.payroll {
            let references = state.references.lock().unwrap_or_else(|e| e.into_inner());
            if !references.is_empty() {
                estimate["provisionalTariffMonths"] = json!(*references);
            }
        }
    }

    pub(super) fn continue_payroll(
        &self,
        failure: RuleResolutionFailure,
    ) -> Result<&RulePackage, RuleResolutionFailure> {
        let Some(state) = &self.payroll else {
            return Err(failure);
        };
        let package_id = failure.package_id.as_str();
        if failure.code != "RULE_PACKAGE_NOT_FOUND"
            || !matches!(package_id, "tvoed-vka-bt-k" | "tvoed-p-vka-legacy")
        {
            return Err(failure);
        }
        let date = failure.effective_date.as_str();
        let Some((index, previous, end)) = self
            .catalog
            .tariff
            .iter()
            .enumerate()
            .filter(|(_, package)| package.package_id == package_id)
            .filter_map(|(i, p)| Some((i, p, p.valid_to.as_deref()?)))
            .filter(|(_, _, end)| *end < date)
            .max_by_key(|(_, _, end)| *end)
        else {
            return Err(failure);
        };
        if !self
            .resolve(RuleKind::Tariff, end, package_id)
            .is_ok_and(|package| std::ptr::eq(package, previous))
        {
            return Err(failure);
        }
        if date >= state.start.as_str() {
            state
                .references
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert(end[..7].to_owned());
        }
        Ok(state.packages[index].get_or_init(|| {
            let mut estimate = previous.clone();
            estimate.legacy_pay_rules = OnceLock::new();
            estimate.validation = OnceLock::new();
            estimate.continued_for_payroll = true;
            // The package keeps its actual validity. Only recurring amounts
            // that ended with it may continue; separate tables stay closed.
            for rule in estimate.rules["allowanceRules"]
                .as_array_mut()
                .into_iter()
                .flatten()
            {
                if rule["validTo"] == end
                    && matches!(
                        rule["allowanceType"].as_str(),
                        Some("alternating-shift" | "shift" | "care" | "tvoed")
                    )
                {
                    rule["validTo"] = Value::Null;
                }
            }
            estimate
        }))
    }
}
