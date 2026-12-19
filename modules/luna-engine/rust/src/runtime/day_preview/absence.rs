//! Preview only. Neither the edited shift nor the overtime comparison is saved.
mod history;
mod rate;
#[cfg(test)]
mod tests;

use crate::{
    net::{absence_pay, payment_schedule::add_salary_payment_months},
    pay::pattern::WorkPatternSettings,
    rules::RuleResolver,
    runtime::{facts::SnapshotFacts, report::ReportIssue, target_ui::month_title},
};
use history::{Family, History, family};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

struct Source<'a> {
    profile: &'a Value,
    pricing_profile: &'a Value,
    resolver: &'a RuleResolver,
    settings: &'a WorkPatternSettings,
    decisions: &'a [Value],
    tests: &'a BTreeSet<String>,
}

fn invalid() -> ReportIssue {
    ReportIssue::new("ABSENCE_PREVIEW_UNAVAILABLE")
}

// These calculations still use their dedicated resolver in the app. A raw
// caller outside that gate must not receive a misleading zero supplement.
fn unsupported(profile: &Value) -> bool {
    let separate = |p: &Value| !p["tvUkNursingTariff"].is_null() || !p["ownRemuneration"].is_null();
    separate(profile)
        || profile["salaryBasisConflict"] == true
        || profile["employmentTimeline"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|row| {
                let selection = &row["data"]["selection"];
                separate(&row["employment"])
                    || selection["kind"] == "own-configured"
                    || (selection["kind"] == "tariff" && selection["packageId"] == "tv-uk-nursing")
            })
}

pub(super) fn calculate(
    facts: &SnapshotFacts,
    date: &str,
    entries: &[Value],
    draft: &Value,
) -> Result<Value, ReportIssue> {
    let profile = facts.calculation_profile()?.ok_or_else(invalid)?;
    // As in the salary provider, retain the target for roster decisions only.
    // A dated pay period must not copy the full calendar's target history.
    let pricing = crate::employment::profile_view::CalculationProfileStore::new(
        std::sync::Arc::clone(profile),
    )
    .map_err(|_| invalid())?;
    let source = Source {
        profile,
        pricing_profile: pricing.base(),
        resolver: facts.catalog()?.resolver(),
        settings: facts.work_pattern()?.settings(),
        decisions: facts.tariff_decisions()?.decisions(),
        tests: facts.test_months()?.months(),
    };
    preview(&source, date, entries, draft)
}

fn calendar(
    date: &str,
    kind: &str,
    entries: &[Value],
    draft: &Value,
) -> Result<Vec<Value>, ReportIssue> {
    let original = &draft["original"];
    let value = &draft["value"];
    let mut shift = json!({
        "kind":"SHIFT","id":format!("draft-absence-{date}"),"templateId":null,
        "title":if kind=="SICK" {"Krank"} else {"Urlaub"},"color":"","symbol":"","note":null,
        "revision":0,"createdAt":date,"updatedAt":date,"deletedAt":null,"holidayPremiumMode":"WITH_TIME_OFF"
    });
    if !original.is_null() {
        if original["kind"] != "SHIFT" || !original["id"].is_string() {
            return Err(invalid());
        }
        shift
            .as_object_mut()
            .unwrap()
            .extend(original.as_object().unwrap().clone());
    }
    let fields = json!({"type":kind,"date":date,"absencePay":value,"allDay":true,"startTime":null,
        "endTime":null,"breakMinutes":0,"overtimeMinutes":0,"specialDuty":null});
    shift
        .as_object_mut()
        .unwrap()
        .extend(fields.as_object().unwrap().clone());
    if value["sickRestore"].is_object() {
        shift["substitutionBonusCents"] = Value::Null;
        shift["tariffOvertimeConfirmed"] = json!(false);
    }
    let saved = (!original.is_null())
        .then(|| entries.iter().position(|e| e["id"] == original["id"]))
        .flatten();
    let mut shifts = Vec::new();
    for (index, entry) in entries.iter().enumerate() {
        let retain = draft["matchesSaved"] == true
            && entry["kind"] == "SHIFT"
            && entry["date"] == date
            && entry["type"] == kind
            && entry["absencePay"] == *value;
        let row = if saved == Some(index) && !retain {
            &shift
        } else {
            entry
        };
        if row["kind"] == "SHIFT" && row["deletedAt"].is_null() {
            shifts.push(row.clone());
        }
    }
    if saved.is_none() {
        shifts.push(shift);
    }
    Ok(shifts)
}

fn preview(
    source: &Source<'_>,
    date: &str,
    entries: &[Value],
    draft: &Value,
) -> Result<Value, ReportIssue> {
    if date.len() != 10 || crate::calendar::parse_date(date).is_err() {
        return Err(invalid());
    }
    let kind = match draft["type"].as_str() {
        Some(k @ ("SICK" | "VACATION")) => k,
        _ => return Err(invalid()),
    };
    let facts = draft.get("value").ok_or_else(invalid)?;
    if !facts.is_null() && absence_pay::validate(facts, &json!({"date":date,"type":kind})).is_err()
    {
        return Ok(json!({"value":"Eingabe prüfen"}));
    }
    if kind == "SICK" && facts["day"] == "FREE" {
        return Ok(
            json!({"value":"Kein Aufschlag","detail":"An diesem Tag war kein Dienst geplant."}),
        );
    }
    let month = &date[..7];
    if source.tests.contains(month) {
        return Ok(json!({"value":"Testmonat"}));
    }
    if unsupported(source.profile) {
        return Err(ReportIssue::new("ABSENCE_PREVIEW_UNSUPPORTED"));
    }
    let shifts = calendar(date, kind, entries, draft)?;
    let mut history = History::new(source, &shifts);
    let pay = match history.price(month, None, 0, &mut BTreeMap::new()) {
        Ok(pay) => pay,
        Err(reason) => return Ok(json!({"value":"Offen","reason":reason})),
    };
    let day = find_day(&pay, date);
    let note = pay["absencePayNotes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .find_map(|note| note.strip_prefix(&format!("{date} · ")));
    let tariff = family(source.profile, date);
    if matches!(tariff, Some(Family::Tvaoed | Family::Tval)) {
        return Ok(training(tariff, kind, facts, note, &pay));
    }
    let reference = &day
        .and_then(|d| d["eventStart"].as_str())
        .or_else(|| facts["eventStart"].as_str())
        .unwrap_or(date)[..7];
    let basis = match tariff {
        Some(Family::Tvl) => "§ 21 TV-L",
        Some(Family::Tvh) => "§ 21 TV-H",
        _ => "§ 21 TVöD",
    };
    let titles = reference_months(reference)?.map(|m| month_title(&m).unwrap_or(m));
    let detail = if day.is_some_and(|d| d["manual"] == true) {
        "Tagessatz laut Abrechnung.".into()
    } else {
        format!(
            "{basis} · Regulärer Vergleichszeitraum von {} bis {}. Ohne festgelegte Arbeitstage schätzt LUNA mit Montag bis Freitag.",
            titles[0], titles[2]
        )
    };
    if let Some(reason) = note {
        let mut result = json!({"value":"Offen","reason":reason,"detail":detail});
        if matches!(tariff, Some(Family::Vka | Family::Tvl | Family::Tvh))
            && reason.contains("welche Mehrarbeit laut Dienstplan vorgesehen war")
        {
            result["detail"] = json!(format!(
                "{detail} Für den Durchschnitt zählt bei Mehrarbeit nur der im Dienstplan vorgesehene Anteil."
            ));
            if draft["expanded"] == true
                && titles.iter().any(|name| reason.contains(name))
                && let Some(scenario) = comparison(&mut history, date, reference)?
            {
                result["comparison"] = scenario;
            }
        }
        return Ok(result);
    }
    if let Some(day) = day {
        return Ok(
            json!({"dailyRateCents":day["dailyRateCents"],"manual":day["manual"],"detail":detail}),
        );
    }
    if pay["available"] != true && pay["absencePayNotes"].as_array().is_none_or(Vec::is_empty) {
        return Ok(
            json!({"value":"Offen","reason":"Für diesen Monat fehlen Berechnungsgrundlagen.","detail":detail}),
        );
    }
    Ok(json!({"value":"Kein Aufschlag","detail":detail}))
}
fn training(
    tariff: Option<Family>,
    kind: &str,
    facts: &Value,
    note: Option<&str>,
    pay: &Value,
) -> Value {
    let label = "Ausbildungsentgelt";
    if let Some(note) = note {
        return json!({"label":label,"value":"Offen","reason":note});
    }
    if matches!(facts["day"].as_str(), Some("UNPAID" | "EXCUSED_UNPAID")) {
        return json!({"label":label,"value":"Unbezahlt"});
    }
    if pay["available"] != true && pay["personalBaseAmount"].is_null() {
        return json!({"label":label,"value":"Offen","reason":"Die Ausbildungsvergütung für diesen Monat fehlt."});
    }
    let basis = match (tariff, kind) {
        (Some(Family::Tval), "SICK") => "§ 13 TVA-L Pflege",
        (Some(Family::Tval), _) => "§ 9 TVA-L Pflege",
        (_, "SICK") => "§ 12 TVAöD",
        _ => "§ 9 TVAöD-Pflege",
    };
    json!({"label":label,"value":"Im Monatsgehalt","detail":format!("{basis} · Die tarifliche Fortzahlung richtet sich nach dem monatlichen Ausbildungsentgelt.")})
}
fn find_day<'a>(pay: &'a Value, date: &str) -> Option<&'a Value> {
    pay["absencePayDays"]
        .as_array()?
        .iter()
        .find(|row| row["date"] == date)
}
fn reference_months(month: &str) -> Result<[String; 3], ReportIssue> {
    let prior = |delta| add_salary_payment_months(month, delta).map_err(|_| invalid());
    Ok([prior(-3)?, prior(-2)?, prior(-1)?])
}

fn comparison(
    history: &mut History<'_>,
    date: &str,
    reference: &str,
) -> Result<Option<Value>, ReportIssue> {
    let months = reference_months(reference)?;
    let mut services = Vec::new();
    for shift in history.shifts {
        let Some(day) = shift["date"]
            .as_str()
            .filter(|d| d.len() == 10 && d.is_ascii())
        else {
            continue;
        };
        if !months.iter().any(|m| day.starts_with(m))
            || shift["allDay"] == true
            || shift["overtimeMinutes"].as_f64().unwrap_or_default() == 0.0
            || shift["tariffOvertimeConfirmed"] != true
            || shift["absencePay"].get("rosteredOvertime").is_some()
            || (!shift["specialDuty"].is_null() && shift["specialDuty"]["kind"] != "SPLIT")
        {
            continue;
        }
        history.plans.insert(history::plan_id(shift), false);
        services.push((
            day,
            format!(
                "{}.{}.{} · {} · {} Min.",
                &day[8..],
                &day[5..7],
                &day[..4],
                shift["title"].as_str().unwrap_or(""),
                shift["overtimeMinutes"]
            ),
        ));
    }
    if services.is_empty() {
        return Ok(None);
    }
    services.sort_by_key(|row| row.0);
    let mut result =
        json!({"services":services.into_iter().map(|(_,label)|label).collect::<Vec<_>>()});
    // Reprice with the hypothetical answers in this request only. No ordinary
    // monthly forecast, report or persisted calendar entry receives a write.
    if let Ok(pay) = history.price(&date[..7], None, 0, &mut BTreeMap::new())
        && let Some(day) = find_day(&pay, date)
        && day["manual"] == false
        && day["eventStart"]
            .as_str()
            .is_some_and(|s| s.starts_with(reference))
    {
        result["amountCents"] = day["dailyRateCents"].clone();
    }
    Ok(Some(result))
}
