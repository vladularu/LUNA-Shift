//! Raw render policy. Persisted profile admission remains in the private editor resource.
use super::{InputError, form_number};
use crate::{
    credit::duty,
    employment::profile_view::EmploymentProfileRef,
    net::js_truthy,
    pay::duty_policy,
    time::{self, ShiftTime},
};
use serde::Deserialize;
use serde_json::{Value, json};
fn invalid() -> InputError {
    InputError::source("Der Eintragsentwurf konnte nicht gelesen werden.", "Error")
}
fn text<'a>(value: &'a Value, key: &str) -> Result<&'a str, InputError> {
    value[key].as_str().ok_or_else(invalid)
}
fn duration(shift: &Value, zone: &str) -> Option<Value> {
    if js_truthy(&shift["specialDuty"]) {
        return duty::special_duty_work_minutes(shift).ok();
    }
    if js_truthy(&shift["allDay"]) || shift["startTime"].is_null() || shift["endTime"].is_null() {
        return Some(json!(0));
    }
    let input = ShiftTime {
        date: shift["date"].as_str()?.to_owned(),
        start_time: Some(shift["startTime"].as_str()?.to_owned()),
        end_time: Some(shift["endTime"].as_str()?.to_owned()),
        break_minutes: 0,
        all_day: false,
        special_duty: None,
    };
    let gross = time::shift_minutes(&input, zone).ok()?;
    let pause = shift["breakMinutes"].as_f64()?;
    Some(json!((gross - pause).max(0.0)))
}
#[derive(Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
enum PreviewMode {
    Template,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct TimedDraft {
    mode: Option<PreviewMode>,
    date: Option<String>,
    time_zone: Option<String>,
    start_time: String,
    end_time: String,
    break_minutes: String,
    overtime_minutes: Option<String>,
    special_duty: Value,
}

/// Read-only preview. No profile, saved entries or calculated amounts enter the form.
pub(crate) fn preview(input: Value) -> Result<Value, InputError> {
    use super::{special_duty_clock as clock, special_duty_feedback as feedback};
    let draft: TimedDraft = serde_json::from_value(input).map_err(|_| invalid())?;
    let pause = form_number::number(&draft.break_minutes);
    let mut shift = json!({
        "date": draft.date, "startTime": draft.start_time, "endTime": draft.end_time,
        "breakMinutes": if pause.is_nan() { 0.0 } else { pause },
    });
    let (mut minutes, exceeds) = match (
        draft.mode,
        draft.date.as_deref(),
        draft.time_zone.as_deref(),
        draft.overtime_minutes.as_deref(),
    ) {
        // Undated templates measure wall-clock intervals, including across midnight.
        (Some(PreviewMode::Template), None, None, None) if !draft.special_duty.is_null() => {
            (None, None)
        }
        (None, Some(_), Some(zone), Some(overtime)) => {
            // Saving checks the main interval, even for split duties.
            let main = duration(&shift, zone);
            let exceeds = main
                .as_ref()
                .and_then(Value::as_f64)
                .map(|minutes| form_number::number(overtime) > minutes);
            (main, exceeds)
        }
        _ => return Err(invalid()),
    };
    let duty = draft.special_duty;
    let mut errors = Value::Null;
    let mut gaps = Vec::new();
    if !duty.is_null() {
        let parent = clock::execute(
            clock::DutyClockOperation::Parent,
            &json!({
                "startTime": draft.start_time, "endTime": draft.end_time,
                "endDay": duty["endDay"], "pause": draft.break_minutes,
            }),
        )?;
        let parent = parent.get("value").ok_or_else(invalid)?;
        let date = draft.date.as_deref();
        errors = feedback::feedback(&duty, parent, date)?;
        if duty["kind"] == "SPLIT" {
            let mut last = &parent["end"];
            for part in duty["parts"].as_array().ok_or_else(invalid)? {
                let gap = if !errors["workMinutes"].is_null() {
                    let start = last.as_f64().ok_or_else(invalid)?;
                    let end = part["start"].as_f64().ok_or_else(invalid)?;
                    if start < end {
                        Some(feedback::interval(
                            start,
                            end,
                            text(&duty, "timeZone")?,
                            date,
                        )?)
                    } else {
                        None
                    }
                } else {
                    None
                };
                gaps.push(gap);
                last = &part["end"];
            }
        }
        if let Some(zone) = &draft.time_zone {
            shift["specialDuty"] = duty;
            minutes = duration(&shift, zone);
        } else {
            minutes = Some(errors["workMinutes"].clone());
        }
    }
    Ok(json!({
        "durationMinutes": minutes, "overtimeExceedsNet": exceeds,
        "feedback": errors, "gapMinutes": gaps,
    }))
}

pub fn prepare_raw(input: &Value) -> Result<Value, InputError> {
    prepare(
        &input["fields"],
        &input["profile"],
        text(input, "date")?,
        text(input, "mode")?,
        &input["initialShift"],
        &input["initialAppointment"],
    )
}
/// Native source resources borrow the genuine profile; never serialize/copy a full
/// 50k history merely to render editor flags or a duration.
pub fn prepare(
    fields: &Value,
    profile: &Value,
    date: &str,
    mode: &str,
    initial_shift: &Value,
    initial_appointment: &Value,
) -> Result<Value, InputError> {
    let zone = profile["timeZone"].as_str().unwrap_or("Europe/Berlin");
    let (display, failed) = match mode {
        "SHIFT" => {
            let absence = ["VACATION", "SICK", "FREE"].contains(&text(fields, "shiftType")?);
            let timed = !absence && !js_truthy(&fields["shiftAllDay"]);
            let raw = form_number::number(text(fields, "breakMinutes")?);
            let pause = if raw.is_nan() || raw == 0.0 { 0.0 } else { raw };
            let shift = json!({"date":initial_shift["date"].as_str().unwrap_or(date),"startTime":fields["startTime"],"endTime":fields["endTime"],"breakMinutes":pause,"allDay":false,"specialDuty":fields["specialDuty"]});
            let value = if timed {
                duration(&shift, zone).unwrap_or(Value::Null)
            } else {
                Value::Null
            };
            (
                json!({"shiftIsAbsence":absence,"shiftIsTimed":timed,"durationMinutes":value,"specialDutyVisible":timed&&fields["shiftType"]!="TRAINING","pauseValue":pause}),
                false,
            )
        }
        "APPOINTMENT" => {
            let all_day = js_truthy(&fields["allDay"]);
            let shift = json!({"date":date,"startTime":fields["appointmentStart"],"endTime":fields["appointmentEnd"],"breakMinutes":0,"allDay":false});
            let value = if all_day {
                Some(Value::Null)
            } else {
                duration(&shift, zone)
            };
            match value {
                Some(value) => (
                    json!({"durationMinutes":value,"isSeries":js_truthy(&initial_appointment["recurrence"])}),
                    false,
                ),
                None => (Value::Null, true),
            }
        }
        _ => return Err(invalid()),
    };
    let (tariff, tariff_error) = if profile.is_null() {
        (Value::Null, Value::Null)
    } else {
        let at = initial_shift["date"].as_str().unwrap_or(date);
        match EmploymentProfileRef::at(profile, at) {
            Ok(effective) => {
                let mut selected = serde_json::Map::new();
                for key in [
                    "tvUkNursingTariff",
                    "tvhKrTariff",
                    "tvalPflegeTariff",
                    "tvlKrTariff",
                    "nursingTrainingTariff",
                    "vkaETariff",
                    "tariff",
                ] {
                    if let Some(value) = effective.get(key) {
                        selected.insert(key.to_owned(), value.clone());
                    }
                }
                (
                    serde_json::to_value(duty_policy::duty_tariff_family(&Value::Object(selected)))
                        .map_err(|_| invalid())?,
                    Value::Null,
                )
            }
            Err(error) => {
                let error = super::employment::employment_error(error);
                (
                    Value::Null,
                    json!({"name":error.name(),"message":error.to_string()}),
                )
            }
        }
    };
    Ok(json!({"display":display,"renderFailed":failed,"tariff":tariff,"tariffError":tariff_error}))
}
