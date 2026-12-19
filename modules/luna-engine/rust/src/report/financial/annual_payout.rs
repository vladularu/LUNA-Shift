//! Cash amounts before and after the separate annual salary payment.
use super::{AnnualNetPayMonth, FinancialError, SalaryPaymentProjection};
use crate::net::{gross_evidence::forecast_cents, integer_in_range};
use serde::Serialize;
use serde_json::{Value, json};

/// Keep all source shifts, tax profiles and contribution rows off the wire.
#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AnnualPayout {
    gross_cents: i64,
    base_cents: i64,
    premium_cents: i64,
    overtime_cents: i64,
    allowance_cents: i64,
    special_duty_cents: i64,
    tariff_months: Vec<String>,
}

fn invalid() -> FinancialError {
    FinancialError::invalid("Ungültige Auszahlungsbeträge.")
}

pub(crate) fn from_projection(
    projection: &SalaryPaymentProjection,
) -> Result<Option<AnnualPayout>, FinancialError> {
    let pay = &projection.pay;
    if pay["available"] != true || pay["estimatedGrossAmount"].is_null() {
        return Ok(None);
    }
    let mut row = AnnualPayout {
        gross_cents: forecast_cents(&pay["estimatedGrossAmount"]).map_err(|_| invalid())?,
        tariff_months: pay["provisionalTariffMonths"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|month| month.as_str().map(str::to_owned).ok_or_else(invalid))
            .collect::<Result<_, _>>()?,
        ..Default::default()
    };
    for part in &projection.contributions {
        if part.amount_cents < 0 {
            return Err(invalid());
        }
        let total = match part.group.as_str() {
            "BASE" => &mut row.base_cents,
            "PREMIUMS" => &mut row.premium_cents,
            "OVERTIME" => &mut row.overtime_cents,
            "SPECIAL_DUTY" => &mut row.special_duty_cents,
            _ => &mut row.allowance_cents,
        };
        *total += part.amount_cents;
    }
    if row.base_cents + row.variable_cents() != row.gross_cents {
        return Err(invalid());
    }
    Ok(Some(row))
}

impl AnnualPayout {
    fn variable_cents(&self) -> i64 {
        self.premium_cents + self.overtime_cents + self.allowance_cents + self.special_duty_cents
    }
}

fn euros(cents: i64) -> f64 {
    cents as f64 / 100.0
}

/// The UI's monthly premium includes all variable components. Its yearly
/// premium is time premiums alone, with the other groups shown separately.
pub(crate) fn totals(
    months: &[AnnualNetPayMonth],
    payouts: &[Option<AnnualPayout>],
    payments: &Value,
) -> Result<Value, FinancialError> {
    let payments = payments.as_array().ok_or_else(invalid)?;
    let mut rows = Vec::with_capacity(months.len());
    let (mut gross, mut premiums, mut overtime, mut allowances, mut duties, mut annual) =
        (0, 0, 0, 0, 0, 0);
    let mut count = 0;
    for (month, payout) in months.iter().zip(payouts) {
        let Some(payout) = payout else {
            rows.push(json!({
                "month":month.month, "estimatedGrossAmount":null, "timePremiumAmount":null,
                "premiumAmount":0, "annualPaymentAmount":0
            }));
            continue;
        };
        let bonus = match payments
            .iter()
            .find(|row| row["payoutMonth"] == month.month)
        {
            Some(payment) => {
                integer_in_range(&payment["grossCents"], 0, crate::money::MAX_SAFE_INTEGER)
                    .ok_or_else(invalid)?
            }
            None => 0,
        };
        let total = payout.gross_cents + bonus;
        count += 1;
        gross += total;
        premiums += payout.premium_cents;
        overtime += payout.overtime_cents;
        allowances += payout.allowance_cents;
        duties += payout.special_duty_cents;
        annual += bonus;
        rows.push(json!({
            "month":month.month, "estimatedGrossAmount":euros(total),
            "timePremiumAmount":euros(payout.premium_cents),
            "premiumAmount":euros(payout.variable_cents()),
            "annualPaymentAmount":euros(bonus), "provisionalTariffMonths":payout.tariff_months
        }));
    }
    if gross > crate::money::MAX_SAFE_INTEGER {
        return Err(invalid());
    }
    Ok(json!({
        "paymentBasis":"PAYOUT","availablePayMonthCount":count,
        "estimatedGrossAmount":euros(gross),"premiumAmount":euros(premiums),
        "overtimeAmount":euros(overtime),"allowanceAmount":euros(allowances),
        "specialDutyAmount":euros(duties),"annualPaymentAmount":euros(annual),
        "months":rows
    }))
}
