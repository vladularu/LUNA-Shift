//! Narrow validation shared by raw calendar input and the unsaved day draft.
use serde_json::{Value, json};

pub(super) fn overtime_answer(facts: &Value, shift: &Value) -> bool {
    matches!(
        shift["type"].as_str(),
        Some("EARLY" | "LATE" | "NIGHT" | "DAY" | "CUSTOM" | "TRAINING")
    ) && facts["rosteredOvertime"].is_boolean()
        && *facts
            == json!({"day":"AUTO","dailyRateCents":null,"workdaysPerWeek":null,
            "historyComplete":false,"eventStart":null,"rosteredOvertime":facts["rosteredOvertime"]})
}
fn time(v: &Value) -> bool {
    v.as_str().is_some_and(|s| {
        s.len() == 5 && s.as_bytes()[2] == b':' && s.parse::<jiff::civil::Time>().is_ok()
    })
}
pub(super) fn times(v: &Value) -> bool {
    time(&v["startTime"]) && time(&v["endTime"]) && v["startTime"] != v["endTime"]
}
fn bounded(v: &Value, max: f64) -> bool {
    v.as_f64()
        .is_some_and(|n| n.fract() == 0.0 && (0.0..=max).contains(&n))
}
fn plan(p: &Value, date: &Value) -> bool {
    let Some(fields) = p.as_object() else {
        return false;
    };
    match p["type"].as_str() {
        Some("FREE") => fields.len() == 1,
        Some("VACATION") => {
            fields.len() == 2
                && fields.contains_key("absencePay")
                && (p["absencePay"].is_null()
                    || super::validate(&p["absencePay"], &json!({"type":"VACATION","date":date}))
                        .is_ok())
        }
        Some("EARLY" | "LATE" | "NIGHT" | "DAY" | "CUSTOM" | "TRAINING") => {
            fields.len() == 3 && times(p)
        }
        _ => false,
    }
}
pub(super) fn valid(facts: &Value, shift: &Value) -> bool {
    let value = &facts["sickRestore"];
    if shift["type"] != "SICK" {
        return false;
    }
    let Some(fields) = value.as_object() else {
        return false;
    };
    let has_answer = fields.contains_key("rosteredOvertime");
    let all_day = fields.contains_key("allDayPlan");
    let required = [
        "overtimeMinutes",
        "tariffOvertimeConfirmed",
        "substitutionBonusCents",
        "notification",
        "alarm",
        "alarmEnabled",
    ];
    if fields.len() != required.len() + usize::from(has_answer) + usize::from(all_day)
        || required.iter().any(|key| !fields.contains_key(*key))
        || !bounded(&value["overtimeMinutes"], 1440.0)
        || !value["tariffOvertimeConfirmed"].is_boolean()
        || !value["alarmEnabled"].is_boolean()
        || (has_answer
            && (value["tariffOvertimeConfirmed"] != true
                || value["overtimeMinutes"].as_f64() == Some(0.0)
                || !value["rosteredOvertime"].is_boolean()))
    {
        return false;
    }
    if all_day {
        let p = &value["allDayPlan"];
        if has_answer
            || !facts["plannedShift"].is_null()
            || !plan(p, &shift["date"])
            || (p["type"] == "FREE" && facts["day"] != "FREE")
        {
            return false;
        }
    } else if facts["plannedShift"].is_null() || facts["day"] != "PAID" {
        return false;
    }
    let alarm = &value["alarm"];
    let n = &value["notification"];
    let bonus = &value["substitutionBonusCents"];
    (bonus.is_null() || bounded(bonus, 10_000_000.0))
        && (alarm.is_null()
            || (value["alarmEnabled"] == true
                && alarm.as_object().is_some_and(|o| o.len() == 1)
                && time(&alarm["time"])))
        && (n.is_null()
            || (n.as_object().is_some_and(|o| o.len() == 4)
                && bounded(&n["amount"], 365.0)
                && matches!(n["unit"].as_str(), Some("MINUTE" | "HOUR" | "DAY" | "WEEK"))
                && matches!(n["direction"].as_str(), Some("BEFORE" | "AFTER"))
                && matches!(n["reference"].as_str(), Some("START" | "END"))))
}
