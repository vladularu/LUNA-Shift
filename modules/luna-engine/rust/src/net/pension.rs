use super::integer_in_range;
use crate::money::round_ratio;
use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pension {
    pub scheme: String,
    pub contribution_basis_cents: i64,
    pub employee_cents: i64,
    pub taxable_adjustment_cents: i64,
    pub social_insurance_adjustment_cents: i64,
}

fn rate(cents: i64, bps: i64) -> Result<i64, &'static str> {
    // All validated products are small nonnegative integers, so exact HALF_UP
    // has the same result as Math.round without relying on floating-point money.
    round_ratio(cents * bps, 10_000).map_err(|_| "Die Zusatzversorgungsgrundlage ist ungültig.")
}

/// The raw boundary preserves missing versus explicitly null employee rates.
pub fn calculate_pension(
    year: i16,
    pension_limit: i64,
    input: &Value,
    basis_field: &str,
) -> Result<Pension, &'static str> {
    calculate_pension_for(
        super::annual_rules::find(year),
        pension_limit,
        input,
        basis_field,
    )
}

pub(super) fn calculate_pension_for(
    annual: Option<&super::annual_rules::AnnualRules>,
    pension_limit: i64,
    input: &Value,
    basis_field: &str,
) -> Result<Pension, &'static str> {
    let basis = integer_in_range(&input[basis_field], 0, 10_000_000)
        .ok_or("Die Zusatzversorgungsgrundlage ist ungültig.")?;
    let annual = annual.ok_or("Unbekanntes Beitragsjahr")?;
    let scheme = input["scheme"].as_str().unwrap_or("");
    if scheme == "OTHER" {
        return Err("Für diese Zusatzversorgung fehlen die Beitrags- und Steuerregeln.");
    }
    if scheme == "NONE" {
        return Ok(Pension {
            scheme: scheme.into(),
            contribution_basis_cents: basis,
            employee_cents: 0,
            taxable_adjustment_cents: 0,
            social_insurance_adjustment_cents: 0,
        });
    }
    let sv_limit = pension_limit * 4 / 100;
    let tax_limit = sv_limit * 2;
    let rules = annual
        .pensions
        .get(scheme)
        .ok_or("Die Zusatzversorgung ist ungültig.")?;
    let own_rate = match rules.shared_capital_bps {
        Some(shared) => integer_in_range(&input["employeeRateBps"], 0, shared / 2),
        None if input.get("employeeRateBps").is_none() => Some(rules.employee_bps),
        None => None,
    }
    .ok_or("Der Eigenanteil der Zusatzversorgung fehlt oder ist ungültig.")?;
    if basis > annual.pension_basis_upper_cents {
        return Err("Für dieses Entgelt müssen zusätzliche Versorgungsbeiträge geprüft werden.");
    }
    let employee_cents = rate(basis, own_rate)?;
    let employer_capital = rate(
        basis,
        rules
            .shared_capital_bps
            .map(|shared| shared - own_rate)
            .unwrap_or(rules.employer_capital_bps),
    )?;
    let employee_capital = rate(
        basis,
        if rules.shared_capital_bps.is_some() {
            own_rate
        } else {
            rules.employee_capital_bps
        },
    )?;
    let employee_tax_free = employee_capital.min((tax_limit - employer_capital).max(0));
    let employer_taxable = (employer_capital - tax_limit).max(0);
    let employee_sv_free = employee_capital.min((sv_limit - employer_capital).max(0));
    let employer_sv_liable = (employer_capital - sv_limit).max(0);
    let umlage_bps = rules.employer_umlage_bps;
    let umlage = rate(basis, umlage_bps)?;
    let umlage_tax_free = umlage.min((sv_limit - employer_capital - employee_tax_free).max(0));
    let umlage_taxable = (umlage - umlage_tax_free - rules.flat_tax_allowance_cents).max(0);
    let exempt_umlage = umlage - umlage_taxable;
    let capped_umlage = exempt_umlage.min(10_000);
    let hinzurechnung = if umlage_bps == 0 {
        0
    } else {
        (round_ratio(capped_umlage * umlage_bps.min(250), umlage_bps)
            .map_err(|_| "Die Zusatzversorgungsgrundlage ist ungültig.")?
            - 1_330)
            .max(0)
    };
    let umlage_sv = umlage_taxable + (exempt_umlage - 10_000).max(0) + hinzurechnung;
    Ok(Pension {
        scheme: scheme.into(),
        contribution_basis_cents: basis,
        employee_cents,
        taxable_adjustment_cents: employer_taxable - employee_tax_free + umlage_taxable,
        social_insurance_adjustment_cents: employer_sv_liable - employee_sv_free + umlage_sv,
    })
}
