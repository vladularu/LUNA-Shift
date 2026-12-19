use super::NetPayProfile;
use crate::money::round_ratio;
use crate::tax::PapError;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SocialInsuranceLimits {
    #[serde(rename = "healthMonthlyLimitCents")]
    pub health_cents: i64,
    #[serde(rename = "careChildlessSurchargeBps")]
    pub childless_surcharge_bps: i64,
    #[serde(rename = "pensionMonthlyLimitCents")]
    pub pension_cents: i64,
    pub transition_zone_upper_cents: i64,
    pub apprentice_upper_cents: i64,
    pub health_rate_bps: i64,
    pub pension_rate_bps: i64,
    pub unemployment_rate_bps: i64,
    pub care_employee_rate_bps: i64,
    pub saxony_care_employee_rate_bps: i64,
    pub care_child_discount_bps: i64,
}

impl SocialInsuranceLimits {
    pub fn monthly(payroll_year: i16) -> Result<Self, PapError> {
        super::annual_rules::find(payroll_year)
            .map(|annual| annual.social_insurance)
            .ok_or(PapError::InvalidDecimal)
    }

    pub(super) fn valid(&self) -> bool {
        self.apprentice_upper_cents > 0
            && self.apprentice_upper_cents < self.transition_zone_upper_cents
            && self.transition_zone_upper_cents < self.health_cents
            && self.health_cents <= self.pension_cents
            && self.pension_cents <= 10_000_000
            && self.pension_cents % 25 == 0
            && [
                self.health_rate_bps,
                self.pension_rate_bps,
                self.unemployment_rate_bps,
                self.care_employee_rate_bps,
                self.saxony_care_employee_rate_bps,
            ]
            .iter()
            .all(|bps| (1..=10_000).contains(bps))
            && (0..=10_000).contains(&self.childless_surcharge_bps)
            && (0..=10_000).contains(&self.care_child_discount_bps)
            && 4 * self.care_child_discount_bps
                <= self
                    .care_employee_rate_bps
                    .min(self.saxony_care_employee_rate_bps)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialInsurance {
    pub health_basis_cents: i64,
    pub pension_basis_cents: i64,
    pub health_standard_cents: i64,
    pub health_additional_cents: i64,
    pub health_cents: i64,
    pub care_cents: i64,
    pub pension_cents: i64,
    pub unemployment_cents: i64,
    pub total_cents: i64,
}

pub fn care_discount_count(profile: &NetPayProfile) -> i64 {
    (profile.children_under25.min(5) - 1).max(0)
}

fn contribution(cents: i64, rate_bps: i64, shared: bool) -> Result<i64, PapError> {
    let product = cents
        .checked_mul(rate_bps)
        .ok_or(PapError::IntegerOverflow)?;
    round_ratio(product, if shared { 20_000 } else { 10_000 })
        .map_err(|_| PapError::IntegerOverflow)
}

/// Ordinary full-month GKV/RV/AV payroll; caps can be supplied for one-off payments.
pub fn calculate_social_insurance(
    gross_cents: i64,
    profile: &NetPayProfile,
    childless_surcharge: bool,
    limits: SocialInsuranceLimits,
) -> Result<SocialInsurance, PapError> {
    if !(0..=10_000_000).contains(&gross_cents)
        || !(0..=10_000).contains(&profile.health_additional_rate_bps)
        || !(0..=20).contains(&profile.children_under25)
    {
        return Err(PapError::InvalidDecimal);
    }
    if limits.childless_surcharge_bps < 0 || limits.health_cents < 0 || limits.pension_cents < 0 {
        return Err(PapError::InvalidDecimal);
    }
    let health_basis_cents = gross_cents.min(limits.health_cents);
    let pension_basis_cents = gross_cents.min(limits.pension_cents);
    // § 2 BVV: round the standard and additional GKV contributions separately.
    let health_standard_cents = contribution(health_basis_cents, limits.health_rate_bps, true)?;
    let health_additional_cents =
        contribution(health_basis_cents, profile.health_additional_rate_bps, true)?;
    let care_rate_bps = if profile.works_in_saxony {
        limits.saxony_care_employee_rate_bps
    } else {
        limits.care_employee_rate_bps
    } + if childless_surcharge {
        limits.childless_surcharge_bps
    } else {
        0
    } - care_discount_count(profile) * limits.care_child_discount_bps;
    let care_cents = contribution(health_basis_cents, care_rate_bps, false)?;
    let pension_cents = contribution(pension_basis_cents, limits.pension_rate_bps, true)?;
    let unemployment_cents = contribution(pension_basis_cents, limits.unemployment_rate_bps, true)?;
    let health_cents = health_standard_cents + health_additional_cents;
    Ok(SocialInsurance {
        health_basis_cents,
        pension_basis_cents,
        health_standard_cents,
        health_additional_cents,
        health_cents,
        care_cents,
        pension_cents,
        unemployment_cents,
        total_cents: health_cents + care_cents + pension_cents + unemployment_cents,
    })
}
