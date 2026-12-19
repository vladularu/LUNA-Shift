use crate::{
    calendar::{parse_date, recurrence::CollationRanks},
    credit::{
        context::DailyCreditContextCache,
        daily::{calculate_daily_work_credit_summary_prepared, timed_with_outages},
        prepared::PreparedCreditEntries,
        summary::{MetricsError, decimal_minutes},
    },
    report::{computation::capture_metrics, day_details::holiday_name},
    runtime::{facts::SnapshotFacts, report::ReportIssue},
    target::TargetProfile,
};
use serde_json::{Value, json};

fn paid_day_minutes(date: &str, profile: &TargetProfile) -> i64 {
    let period = profile
        .working_time_target
        .as_ref()
        .and_then(|target| target.context.as_ref())
        .and_then(|context| {
            context.periods.iter().find(|p| {
                p.valid_from.as_str() <= date && p.valid_to.as_deref().is_none_or(|to| date <= to)
            })
        });
    let days = period
        .and_then(|p| p.model.fixed())
        .map(|days| days.iter().filter(|minutes| **minutes > 0).count() as i64)
        .filter(|days| *days > 0)
        .unwrap_or(5);
    let weekly = period.map_or(profile.weekly_minutes, |p| p.weekly_minutes);
    (weekly + days / 2) / days
}

fn summary(
    date: &str,
    entries: &[Value],
    cache: &mut DailyCreditContextCache<'_>,
    ranks: &CollationRanks,
) -> Result<Value, MetricsError> {
    let mut resolved = cache.resolve(date)?;
    let mut shifts = Vec::new();
    let mut missed = Vec::new();
    let mut paid = false;
    // The day sheet contains only entries starting on the viewed date.
    // Appointment recurrences and shared calendars never enter work credit.
    for entry in entries.iter().filter(|entry| {
        entry["kind"] == "SHIFT"
            && entry["date"] == date
            && entry.get("deletedAt") == Some(&Value::Null)
    }) {
        if entry["type"] == "SICK" {
            let absence = &entry["absencePay"];
            let plan = &absence["plannedShift"];
            if !absence["sickRestore"].is_null() && !plan.is_null() {
                missed.push(json!({"date": date, "id": entry["id"], "type":"SICK", "allDay":false,
                    "startTime":plan["startTime"], "endTime":plan["endTime"], "breakMinutes":plan["breakMinutes"]}));
                continue;
            }
            match absence["day"].as_str() {
                Some("PAID") => paid |= plan.is_null(),
                None | Some("AUTO") => {}
                _ => continue,
            }
        }
        shifts.push(entry);
    }
    let prepared = PreparedCreditEntries::from_refs(shifts)?;
    let actual = if missed.is_empty() {
        if paid {
            let profile = cache.target_profile_at(date)?;
            resolved.context.absence_reference_minutes =
                paid_day_minutes(date, profile.profile()).into();
        }
        calculate_daily_work_credit_summary_prepared(
            date,
            &prepared,
            &resolved.time_zone,
            &resolved.context,
            ranks,
        )?
        .actual_minutes
    } else {
        timed_with_outages(
            &prepared.active(date),
            &missed.iter().collect::<Vec<_>>(),
            &resolved.time_zone,
            ranks,
        )?
    };
    let target = &resolved.context.target_minutes;
    let mut result = json!({"date":date, "targetMinutes":decimal_minutes(target)?,
        "actualMinutes":decimal_minutes(&actual)?, "balanceMinutes":decimal_minutes(&(&actual-target))?});
    if !cache.profile()["workingTimeTarget"].is_null() {
        result["targetStatus"] = json!(cache.base_monthly_target(&date[..7], None)?.status);
    }
    Ok(result)
}

pub(super) fn calculate(
    facts: &SnapshotFacts,
    date: &str,
    entries: &[Value],
) -> Result<Value, ReportIssue> {
    parse_date(date).map_err(|_| ReportIssue::new("DAY_DATE_INVALID"))?;
    let targets = facts
        .prepared_targets()?
        .ok_or_else(|| ReportIssue::new("PROFILE_MISSING"))?;
    let mut cache = DailyCreditContextCache::with_source(targets, facts.catalog()?.resolver());
    let summary = capture_metrics(summary(
        date,
        entries,
        &mut cache,
        facts.calendar()?.collation(),
    ))
    .map_err(|_| ReportIssue::new("DAY_METRICS_UNAVAILABLE"))?;
    let holiday = match holiday_name(date, &cache) {
        Ok(name) => name,
        Err(_) if summary.value().is_none() => None,
        Err(_) => return Err(ReportIssue::new("DAY_HOLIDAY_UNAVAILABLE")),
    };
    Ok(json!({"date":date,"summary":summary,"holiday":holiday}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rules::RuleResolver;
    use std::collections::BTreeMap;

    fn metrics(date: &str, entries: &[Value]) -> Value {
        let resolver = RuleResolver::bundled().unwrap();
        let profile = json!({"federalState":"NW","weeklyMinutes":2400, "timeZone":"Europe/Berlin"});
        let mut cache = DailyCreditContextCache::new(&profile, &resolver);
        let ranks: CollationRanks = BTreeMap::from([
            ("duty".to_owned(), 0u32),
            ("sick".to_owned(), 1),
            ("training".to_owned(), 2),
        ])
        .into();
        let result = summary(date, entries, &mut cache, &ranks).unwrap();
        assert_eq!(
            holiday_name("2026-01-01", &cache).unwrap().as_deref(),
            Some("Neujahr")
        );
        result
    }

    #[test]
    fn daily_card_counts_missed_duty_only_outside_work_and_training() {
        let date = "2026-08-04";
        let shifts = [
            json!({"id":"duty","kind":"SHIFT","date":date,"type":"EARLY","deletedAt":null,
                "allDay":false,"startTime":"08:00","endTime":"09:00","breakMinutes":0}),
            json!({"id":"training","kind":"SHIFT","date":date,"type":"TRAINING","deletedAt":null,
                "allDay":false,"startTime":"08:00","endTime":"10:00","breakMinutes":0}),
            json!({"id":"sick","kind":"SHIFT","date":date,"type":"SICK","deletedAt":null,"allDay":true,
                "absencePay":{"day":"PAID","sickRestore":{},"plannedShift":{"startTime":"08:00","endTime":"12:00","breakMinutes":30}}}),
            json!({"kind":"SHIFT","date":date,"type":"VACATION","deletedAt":"deleted"}),
            json!({"kind":"SHIFT","date":"2026-08-03","type":"NIGHT","deletedAt":null}),
            json!({"kind":"APPOINTMENT","date":date,"deletedAt":null}),
        ];
        let value = metrics(date, &shifts);
        assert_eq!(value["targetMinutes"].as_f64(), Some(480.0));
        assert_eq!(value["actualMinutes"].as_f64(), Some(240.0));
        assert_eq!(value["balanceMinutes"].as_f64(), Some(-240.0));
    }

    #[test]
    fn explicit_paid_sunday_is_credited_but_unpaid_and_automatic_days_are_not() {
        for (date, day, minutes) in [
            ("2026-08-09", "PAID", 480.),
            ("2026-08-09", "AUTO", 0.),
            ("2026-08-04", "FREE", 0.),
            ("2026-08-04", "UNPAID", 0.),
            ("2026-08-04", "AUTO", 480.),
        ] {
            let shift = json!({"id":"sick","kind":"SHIFT","date":date,"type":"SICK","deletedAt":null,
                "allDay":true,"absencePay":{"day":day}});
            assert_eq!(
                metrics(date, &[shift])["actualMinutes"].as_f64(),
                Some(minutes),
                "{date} {day}"
            );
        }
    }
}
