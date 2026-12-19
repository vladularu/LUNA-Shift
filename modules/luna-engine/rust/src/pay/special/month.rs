use super::SpecialDutyError;
use super::types::{clock_minute, duty, duty_end_minute, integer, text};
use crate::employment::employment_profile_at;
use crate::pay::duty_policy::{DutyPolicy, DutyTariffFamily as F, duty_tariff_family};
use serde_json::{Value, json};
use std::borrow::Cow;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum DailyFlat {
    Start,
    Following,
}

/// Project one reviewed New Year's Eve service without changing the saved record.
/// Ambiguous allocations retain the original entry and its month-boundary warning.
pub(super) fn project<'a>(
    month: &str,
    entry: &'a Value,
    profile: &Value,
    policy: &DutyPolicy<'_>,
) -> Result<(Cow<'a, Value>, Option<DailyFlat>), SpecialDutyError> {
    let original = (Cow::Borrowed(entry), None);
    let d = duty(entry)?;
    let date = text(entry, "date")?;
    if date < policy.hourly_from
        || !date.ends_with("-12-31")
        || d["endDay"] != 1
        || entry["endTime"] == "00:00"
    {
        return Ok(original);
    }
    let next = format!(
        "{}-01-01",
        i32::from(crate::calendar::parse_date(date)?.year()) + 1
    );
    let first = date.starts_with(month);
    if !first && !next.starts_with(month) {
        return Ok(original);
    }
    let work = employment_profile_at(profile, date)?;
    let Some(family) = duty_tariff_family(&work) else {
        return Ok(original);
    };
    if !policy.supports(family, date, &next) {
        return Ok(original);
    }
    let after = employment_profile_at(profile, &next)?;
    if duty_tariff_family(&after) != Some(family)
        || ["federalState", "holidayRegion", "timeZone"]
            .iter()
            .any(|key| work.get(*key) != after.get(*key))
    {
        return Ok(original);
    }
    let begin = clock_minute(text(entry, "startTime")?)?;
    let end = duty_end_minute(entry)?;
    if end - begin > 1440 || end <= 1440 {
        return Ok(original);
    }
    let (start, stop, offset) = if first {
        (begin, 1440, 0)
    } else {
        (1440, end, 1440)
    };
    let mut flat = None;
    let mut calls = Vec::new();
    if d["kind"] == "ON_CALL" {
        if family != F::Tvuk && end - begin >= 720 {
            flat = Some(if first {
                DailyFlat::Start
            } else {
                DailyFlat::Following
            });
        } else if matches!(family, F::Tvl43 | F::Tvh43) && begin % 60 != 0 {
            return Ok(original);
        }
        let mut remote_side = None;
        for c in d["callouts"]
            .as_array()
            .ok_or(SpecialDutyError::InvalidInput)?
        {
            let before = integer(c, "departure")? < 1440;
            if before && integer(c, "returned")? > 1440 {
                return Ok(original);
            }
            if c["kind"] == "REMOTE"
                && remote_side
                    .replace(before)
                    .is_some_and(|prev| prev != before)
            {
                return Ok(original);
            }
            if first == before {
                let mut call = c.clone();
                for key in ["departure", "start", "end", "returned"] {
                    call[key] = json!(
                        integer(c, key)?
                            .checked_sub(offset)
                            .ok_or(SpecialDutyError::InvalidInput)?
                    );
                }
                calls.push(call);
            }
        }
    }
    let mut pause = 0;
    let mut break_start = Value::Null;
    let minutes = integer(entry, "breakMinutes")?;
    if minutes != 0 {
        let Some(at) = d["breakStart"].as_i64() else {
            return Ok(original);
        };
        if minutes < 0 || minutes > 1440 || at < begin || at > end - minutes {
            return Ok(original);
        }
        let finish = at + minutes;
        if at == begin && finish >= 1440 || at <= 1440 && finish == end {
            return Ok(original);
        }
        pause = (stop.min(finish) - start.max(at)).max(0);
        if pause > 0 {
            break_start = json!(start.max(at) - offset);
        }
    }
    let mut part = entry.clone();
    if first {
        part["endTime"] = json!("00:00")
    } else {
        part["date"] = json!(next);
        part["startTime"] = json!("00:00");
        part["specialDuty"]["endDay"] = json!(0);
    }
    part["breakMinutes"] = json!(pause);
    part["specialDuty"]["breakStart"] = break_start;
    part["specialDuty"]["callouts"] = Value::Array(calls);
    Ok((Cow::Owned(part), flat))
}
