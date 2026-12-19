use super::{ReportIssue, SnapshotFacts};
use crate::{
    employment::employment_profile_at,
    pay::{special::calculate_special_duty_pay, trace::tariff_payroll_trace},
    remuneration::base::shift_days::remuneration_shift_days,
};
use serde_json::{Value, json};
fn invalid() -> ReportIssue {
    ReportIssue::new("INVALID_SHIFT_PREVIEW")
}

fn special(line: &Value) -> Result<Value, ReportIssue> {
    let call = &line["calloutPay"];
    let standby = &line["standbyPay"];
    let complete = line["complete"].as_bool().ok_or_else(invalid)?;
    let mut premiums: Vec<(String, i64)> = vec![];
    for trace in call["payrollTraces"].as_array().into_iter().flatten() {
        for p in trace["payments"].as_array().ok_or_else(invalid)? {
            let category = p["category"].as_str().unwrap_or("OTHER");
            let amount = p["amountCents"].as_i64().ok_or_else(invalid)?;
            if let Some((_, sum)) = premiums.iter_mut().find(|(key, _)| key == category) {
                *sum = sum.checked_add(amount).ok_or_else(invalid)?;
            } else {
                premiums.push((category.to_owned(), amount));
            }
        }
    }
    let pay = call["baseAmountCents"]
        .as_i64()
        .unwrap_or(0)
        .checked_add(call["overtimePremiumCents"].as_i64().unwrap_or(0))
        .ok_or_else(invalid)?;
    let amount = match line["baseAmountCents"].as_i64() {
        None => None,
        Some(_) if !complete && standby.is_object() => None,
        Some(base) if !complete => Some(base),
        Some(base) => Some(
            base.checked_add(pay)
                .and_then(|v| v.checked_add(call["timePremiumCents"].as_i64().unwrap_or(0)))
                .ok_or_else(invalid)?,
        ),
    };
    Ok(json!({"line":line,"amountCents":amount,"calloutCents":pay,"premiums":premiums}))
}

pub(super) fn calculate(
    facts: &SnapshotFacts,
    date: &str,
    shift: &Value,
) -> Result<Value, ReportIssue> {
    if shift["kind"] != "SHIFT" || shift["date"] != date || !shift["id"].is_string() {
        return Err(invalid());
    }
    let profile = facts.calculation_profile()?.ok_or_else(invalid)?;
    let month = date.get(..7).ok_or_else(invalid)?;
    let resolver = facts.catalog()?.resolver().for_payroll(month);
    let mut result = if shift["specialDuty"].is_object() && shift["specialDuty"]["kind"] != "SPLIT"
    {
        let lines =
            calculate_special_duty_pay(month, std::slice::from_ref(shift), profile, &resolver)
                .map_err(|_| invalid())?;
        special(lines.first().ok_or_else(invalid)?)?
    } else {
        let dated = employment_profile_at(profile, date).map_err(|_| invalid())?;
        let bonus = shift["substitutionBonusCents"].as_i64().unwrap_or(0).max(0);
        let days = remuneration_shift_days(shift, dated["timeZone"].as_str().ok_or_else(invalid)?)
            .map_err(|_| invalid())?;
        if dated["tariff"].is_null()
            || resolver.resolve_tariff(date, None).is_err()
            || days
                .iter()
                .any(|d| resolver.resolve_tariff(&d.date, None).is_err())
        {
            return Ok(json!({"timePremium":null,"total":(bonus>0).then_some(bonus as f64/100.)}));
        }
        if !crate::pay::pattern::is_pay_work_shift(shift) {
            let mut value = json!({"timePremium":0.0,"total":bonus as f64/100.});
            resolver.annotate_payroll(&mut value);
            return Ok(value);
        }
        let Ok(trace) = tariff_payroll_trace(shift, &dated, &Default::default(), &resolver) else {
            return Ok(json!({"timePremium":null,"total":(bonus>0).then_some(bonus as f64/100.)}));
        };
        let b = trace.breakdown;
        let mut total = b["overtimePremiumAmount"].as_f64().ok_or_else(invalid)?;
        for line in b["premiumLines"].as_array().ok_or_else(invalid)? {
            total += line["amount"].as_f64().ok_or_else(invalid)?;
        }
        json!({"timePremium":total,"total":total+bonus as f64/100.})
    };
    resolver.annotate_payroll(&mut result);
    Ok(result)
}
