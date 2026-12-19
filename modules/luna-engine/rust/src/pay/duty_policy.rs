//! Monetary duty factors are distinct from recorded/legal working time.
use crate::EngineError;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::BTreeMap, sync::OnceLock};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize)]
pub enum DutyTariffFamily {
    #[serde(rename = "TVOED_K")]
    TvoedK,
    #[serde(rename = "TVOED_B")]
    TvoedB,
    #[serde(rename = "TVL_43")]
    Tvl43,
    #[serde(rename = "TVH_43")]
    Tvh43,
    #[serde(rename = "TVUK")]
    Tvuk,
}
#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DutyRuleSource<'a> {
    pub version: &'a str,
    pub standby: &'a str,
    pub on_call: &'a str,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RatePeriod<'a> {
    pub from: &'a str,
    pub column: usize,
    pub east_column: Option<usize>,
    pub source: &'a str,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct DutyPolicy<'a> {
    #[serde(borrow)]
    sources: BTreeMap<DutyTariffFamily, DutyRuleSource<'a>>,
    reviewed_until: &'a str,
    pub hourly_from: &'a str,
    pub tvoed_table_end: &'a str,
    #[serde(borrow)]
    pub tvl: Vec<RatePeriod<'a>>,
    #[serde(borrow)]
    pub tvh: Vec<RatePeriod<'a>>,
    #[serde(borrow)]
    pub vka: Vec<RatePeriod<'a>>,
}

impl<'a> DutyPolicy<'a> {
    pub(crate) fn source(&self, family: DutyTariffFamily) -> Option<DutyRuleSource<'a>> {
        self.sources.get(&family).copied()
    }

    pub(crate) fn supports(&self, family: DutyTariffFamily, from: &str, to: &str) -> bool {
        self.source(family)
            .is_some_and(|source| from >= source.version && from <= to && to <= self.reviewed_until)
    }
}

pub(crate) fn policy() -> Option<&'static DutyPolicy<'static>> {
    static DATA: OnceLock<Option<DutyPolicy<'static>>> = OnceLock::new();
    DATA.get_or_init(|| serde_json::from_str(include_str!("duty_policy.json")).ok())
        .as_ref()
}

pub fn rule_source(family: DutyTariffFamily) -> DutyRuleSource<'static> {
    policy()
        .and_then(|data| data.source(family))
        .unwrap_or_default()
}

fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) | Some(Value::Bool(false)) => false,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|n| n != 0.0),
        Some(Value::String(s)) => !s.is_empty(),
        _ => true,
    }
}
pub fn duty_tariff_family(profile: &Value) -> Option<DutyTariffFamily> {
    if truthy(profile.get("tvUkNursingTariff")) {
        return Some(DutyTariffFamily::Tvuk);
    }
    if truthy(profile.get("tvhKrTariff")) {
        return Some(DutyTariffFamily::Tvh43);
    }
    if truthy(profile.get("tvalPflegeTariff")) {
        return (profile["tvalPflegeTariff"]["employerScope"] == "SECTION_43")
            .then_some(DutyTariffFamily::Tvl43);
    }
    if truthy(profile.get("tvlKrTariff")) {
        return Some(DutyTariffFamily::Tvl43);
    }
    let sector = profile
        .get("nursingTrainingTariff")
        .and_then(|v| v.get("sector"))
        .filter(|v| !v.is_null())
        .or_else(|| {
            profile
                .get("vkaETariff")
                .and_then(|v| v.get("sector"))
                .filter(|v| !v.is_null())
        })
        .or_else(|| profile.get("tariff").and_then(|v| v.get("sector")))
        .and_then(Value::as_str);
    match sector {
        Some("BT_K") => Some(DutyTariffFamily::TvoedK),
        Some("BT_B") => Some(DutyTariffFamily::TvoedB),
        _ => None,
    }
}
pub fn standby_levels(family: Option<DutyTariffFamily>) -> &'static [&'static str] {
    match family {
        Some(DutyTariffFamily::Tvuk) => &["I", "II"],
        Some(DutyTariffFamily::TvoedK) => &["I", "II", "III"],
        Some(_) => &["A", "B", "C", "D"],
        None => &["I", "II", "III", "A", "B", "C", "D"],
    }
}
pub fn supports_duty_rules(family: DutyTariffFamily, from: &str, to: &str) -> bool {
    policy().is_some_and(|data| data.supports(family, from, to))
}

pub fn standby_normal_factor(
    family: DutyTariffFamily,
    level: &str,
    ordinal: Option<f64>,
    confirmed: bool,
    date: &str,
) -> Option<f64> {
    if !confirmed || !supports_duty_rules(family, date, date) {
        return None;
    }
    standby_factor(family, level, ordinal)
}

/// Applies the bundled algorithm after the selected policy has covered the shift.
pub(crate) fn standby_factor(
    family: DutyTariffFamily,
    level: &str,
    ordinal: Option<f64>,
) -> Option<f64> {
    if family == DutyTariffFamily::Tvuk {
        return match level {
            "I" => Some(0.7),
            "II" => Some(0.9),
            _ => None,
        };
    }
    if family == DutyTariffFamily::TvoedK {
        return match level {
            "I" => Some(0.6),
            "II" => Some(0.75),
            "III" => Some(0.9),
            _ => None,
        };
    }
    let ordinal =
        ordinal.filter(|n| n.is_finite() && n.fract() == 0.0 && (1.0..=100.0).contains(n))?;
    let base = match level {
        "A" => 15.0,
        "B" => 25.0,
        "C" => 40.0,
        "D" => 55.0,
        _ => return None,
    };
    Some(
        (base
            + if ordinal <= 8.0 {
                25.0
            } else if ordinal <= 12.0 {
                35.0
            } else {
                45.0
            })
            / 100.0,
    )
}
pub fn on_call_base_hours(
    family: DutyTariffFamily,
    minutes: f64,
    weekend_or_holiday: bool,
) -> Option<f64> {
    if !minutes.is_finite() || minutes <= 0.0 || minutes > 1440.0 {
        return None;
    }
    if family == DutyTariffFamily::Tvuk {
        return Some((minutes / 60.0) * 0.125);
    }
    if minutes >= 720.0 {
        return Some(if weekend_or_holiday { 4.0 } else { 2.0 });
    }
    Some(
        (if matches!(family, DutyTariffFamily::Tvl43 | DutyTariffFamily::Tvh43) {
            (minutes / 60.0).ceil()
        } else {
            minutes / 60.0
        }) * 0.125,
    )
}
pub fn on_call_paid_minutes(
    family: DutyTariffFamily,
    onsite: &[f64],
    remote: &[f64],
) -> Result<f64, EngineError> {
    if onsite.len() > 100
        || remote.len() > 100
        || onsite
            .iter()
            .chain(remote)
            .any(|m| !m.is_finite() || m.fract() != 0.0 || !(0.0..=1440.0).contains(m))
    {
        return Err(EngineError::InvalidDuration);
    }
    let remote: f64 = remote.iter().sum();
    if family == DutyTariffFamily::Tvuk {
        let external: f64 = onsite.iter().sum();
        return Ok(remote
            + external
            + if onsite.is_empty() {
                0.0
            } else {
                (180.0 - onsite.iter().copied().fold(f64::INFINITY, f64::min)).max(0.0)
            });
    }
    Ok(onsite.iter().map(|m| (m / 60.0).ceil() * 60.0).sum::<f64>()
        + (remote
            / if matches!(family, DutyTariffFamily::Tvl43 | DutyTariffFamily::Tvh43) {
                30.0
            } else {
                60.0
            })
        .ceil()
            * if matches!(family, DutyTariffFamily::Tvl43 | DutyTariffFamily::Tvh43) {
                30.0
            } else {
                60.0
            })
}
