//! The saved salary month and the provisional day preview share one calendar
//! and the same dated claims, workday decisions and reference periods.
use super::{self as absence_pay, BTreeMap, BTreeSet, Value, json};
use crate::{
    credit::duty::project_regular_pay_shifts,
    employment::employment_overlay_at,
    net::{
        payment_schedule::{ScheduleError, add_salary_payment_months},
        provider::compose_special_gross,
    },
    pay::{
        month::{MonthPayInput, calculate_regular_month},
        pattern::WorkPatternSettings,
        special::calculate_special_duty_pay,
    },
    rules::{RuleResolver, holidays::holiday_map_for_month},
};
use jiff::civil::Date;
use std::borrow::Cow;

pub(crate) enum Decisions<'a> {
    Indexed(&'a BTreeMap<String, Value>),
    Rows(&'a [Value]),
}

pub(crate) struct Source<'a> {
    pub profile: &'a Value,
    pub pricing_profile: &'a Value,
    pub resolver: &'a RuleResolver,
    pub settings: &'a WorkPatternSettings,
    pub decisions: Decisions<'a>,
    pub tests: &'a BTreeSet<String>,
}

pub(crate) fn reference_months(month: &str) -> Result<[String; 3], ScheduleError> {
    let prior = |delta| add_salary_payment_months(month, delta);
    Ok([prior(-3)?, prior(-2)?, prior(-1)?])
}

#[derive(Clone, Copy, Eq, PartialEq, Ord, PartialOrd)]
pub(crate) enum Family {
    Vka,
    Tvl,
    Tvh,
    Tvaoed,
    Tval,
}
pub(super) const VKA_CHANGES: [&str; 2] = ["2025-04-01", "2026-05-01"];
pub(super) type Memo = BTreeMap<(String, Option<String>), Value>;

pub(super) fn field<'a>(profile: &'a Value, date: &str, key: &str) -> &'a Value {
    employment_overlay_at(profile, date)
        .ok()
        .flatten()
        .and_then(|overlay| overlay.get(key))
        .unwrap_or(&profile[key])
}
pub(crate) fn family(profile: &Value, date: &str) -> Option<Family> {
    let overlay = employment_overlay_at(profile, date).ok()?;
    selected_family(|key| {
        overlay
            .and_then(|row| row.get(key))
            .unwrap_or(&profile[key])
    })
}
pub(super) fn selected_family<'a>(dated: impl Fn(&str) -> &'a Value) -> Option<Family> {
    if dated("salaryBasisConflict") == true
        || !dated("manualMonthlyGrossCents").is_null()
        || !dated("tvUkNursingTariff").is_null()
        || !dated("ownRemuneration").is_null()
    {
        return None;
    }
    let mut families = [
        ("tariff", Family::Vka),
        ("vkaETariff", Family::Vka),
        ("tvlKrTariff", Family::Tvl),
        ("tvhKrTariff", Family::Tvh),
        ("nursingTrainingTariff", Family::Tvaoed),
        ("tvalPflegeTariff", Family::Tval),
    ]
    .into_iter()
    .filter_map(|(key, family)| (!dated(key).is_null()).then_some(family));
    let first = families.next()?;
    families.next().is_none().then_some(first)
}

pub(crate) fn plan_id(s: &Value) -> String {
    let id = s["id"].as_str().unwrap_or("");
    if s["specialDuty"]["kind"] == "SPLIT" {
        format!("{id}:part:0")
    } else {
        id.into()
    }
}
pub(crate) struct History<'a> {
    pub source: &'a Source<'a>,
    pub shifts: &'a [Value],
    pub plans: BTreeMap<String, bool>,
    pub by_date: BTreeMap<&'a str, Vec<&'a Value>>,
    assessment: Cow<'a, [Value]>,
}

impl<'a> History<'a> {
    pub fn new(
        source: &'a Source<'a>,
        shifts: &'a [Value],
        assessment: Option<&'a [Value]>,
    ) -> Self {
        let mut plans = BTreeMap::new();
        let mut by_date: BTreeMap<&str, Vec<&Value>> = BTreeMap::new();
        for s in shifts {
            let Some(date) = s["date"].as_str() else {
                continue;
            };
            if s["deletedAt"].is_null()
                && s["tariffOvertimeConfirmed"] == true
                && s["overtimeMinutes"].as_f64().unwrap_or_default() > 0.0
                && let Some(answer) = s["absencePay"]["rosteredOvertime"].as_bool()
            {
                plans.insert(plan_id(s), answer);
            }
            if absence_pay::absence(s) {
                by_date.entry(date).or_default().push(s);
            }
        }
        // The saved provider already has the full regular allowance roster.
        // Only a draft needs to project a new one.
        let assessment = assessment.map(Cow::Borrowed).unwrap_or_else(|| {
            let regular = shifts
                .iter()
                .filter(|s| s["specialDuty"].is_null())
                .cloned();
            let planned = shifts
                .iter()
                .filter_map(|s| planned_assessment(source.profile, s));
            Cow::Owned(regular.chain(planned).collect())
        });
        Self {
            source,
            shifts,
            plans,
            by_date,
            assessment,
        }
    }

    // A reference slice limits payable work only. The allowance assessment
    // keeps the full roster, including planned shifts on confirmed absences.
    pub fn base(&self, month: &str, from: &str, before: Option<&str>) -> Result<Value, String> {
        let shifts = self
            .shifts
            .iter()
            .filter(|s| {
                s["date"].as_str().is_some_and(|date| {
                    date.starts_with(month) && date >= from && before.is_none_or(|end| date < end)
                })
            })
            .cloned()
            .collect::<Vec<_>>();
        let projected;
        let regular = if shifts.iter().any(|row| !row["specialDuty"].is_null()) {
            projected = project_regular_pay_shifts(&shifts).map_err(|e| e.to_string())?;
            &projected
        } else {
            &shifts
        };
        let input = MonthPayInput {
            month,
            shifts: regular,
            profile: self.source.pricing_profile,
            decision: match self.source.decisions {
                Decisions::Indexed(index) => index.get(month),
                Decisions::Rows(rows) => rows.iter().find(|row| row["month"] == month),
            },
            assessment_shifts: &self.assessment,
            settings: self.source.settings,
        };
        let pay =
            calculate_regular_month(&input, self.source.resolver).map_err(|e| e.to_string())?;
        let special = calculate_special_duty_pay(
            month,
            &shifts,
            self.source.pricing_profile,
            &self.source.resolver.for_payroll(month),
        )
        .map_err(|e| e.to_string())?;
        compose_special_gross(pay, special)
            .map_err(|_| "Die vollständige Gehaltsprognose konnte nicht berechnet werden.".into())
    }

    fn workday(&self, date: &str, civil: Date, shift: &Value) -> Option<bool> {
        let profile = self.source.profile;
        let context = &profile["workingTimeTarget"]["context"];
        if let Some(day) = context["days"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|day| day["date"] == date && day["rosterStatus"] == "FINAL")
        {
            match day["disposition"].as_str() {
                Some("WORK_REQUIRED") => return Some(true),
                Some("ROSTER_FREE") => return Some(false),
                Some("RELEASED") if !day["lostMinutes"].is_null() => {
                    return day["lostMinutes"].as_f64().map(|n| n > 0.0);
                }
                _ => {}
            }
        }
        if shift["absencePay"]["plannedShift"].is_object() {
            return Some(true);
        }
        let index = civil.weekday().to_monday_zero_offset() as usize;
        let model = absence_pay::period(context, date).map(|p| &p["model"]);
        let off = match model.filter(|v| v["kind"] == "FIXED_WEEK") {
            Some(model) => model["weekdayMinutes"][index].as_f64().unwrap_or_default() == 0.0,
            None => index >= 5,
        };
        if off {
            return Some(false);
        }
        holiday_map_for_month(
            &date[..7],
            field(profile, date, "federalState").as_str()?,
            field(profile, date, "holidayRegion")
                .as_str()
                .unwrap_or("NONE"),
            self.source.resolver,
        )
        .ok()
        .map(|days| !days.contains_key(date))
    }

    pub fn price(
        &self,
        month: &str,
        before: Option<&str>,
        depth: u8,
        memo: &mut Memo,
    ) -> Result<Value, String> {
        let key = (month.to_string(), before.map(str::to_string));
        if let Some(pay) = memo.get(&key) {
            return Ok(pay.clone());
        }
        let mut pay = self.base(month, "", before)?;
        self.apply(month, &mut pay, before, depth, memo);
        memo.insert(key, pay.clone());
        Ok(pay)
    }

    // Apply after the regular and special pay have been priced. Keep the
    // provider's premium evidence and its shared gross core untouched.
    pub fn apply_month(&self, month: &str, pay: &mut Value) {
        self.apply(month, pay, None, 0, &mut Memo::new());
    }

    fn apply(
        &self,
        month: &str,
        pay: &mut Value,
        before: Option<&str>,
        depth: u8,
        memo: &mut Memo,
    ) {
        let profile = self.source.profile;
        let target = &profile["workingTimeTarget"];
        let employment = &target["context"]["employment"];
        let mut previous: Option<(Date, &str, Family, &str)> = None;
        let mut rates = BTreeMap::new();
        let mut automatic_rates = BTreeMap::new();
        let mut history = BTreeMap::new();
        let mut paid_history = BTreeMap::new();
        let mut days = Vec::new();
        let mut notes = Vec::new();
        let mut cents = 0_i64;
        let mut uncertain_base = false;
        for (&date, group) in &self.by_date {
            let Ok(civil) = date.parse::<Date>() else {
                continue;
            };
            if date.len() != 10 || !date.is_ascii() {
                continue;
            }
            if &date[..7] > month || before.is_some_and(|end| date >= end) {
                break;
            }
            let Some(tariff) = family(profile, date) else {
                previous = None;
                continue;
            };
            let active = group
                .iter()
                .copied()
                .filter(|row| {
                    !matches!(
                        row["absencePay"]["day"].as_str(),
                        Some("FREE" | "UNPAID" | "EXCUSED_UNPAID")
                    )
                })
                .collect::<Vec<_>>();
            let shift = active.first().copied().unwrap_or(group[0]);
            let kind = shift["type"].as_str().unwrap_or("");
            let facts = &shift["absencePay"];
            let start = facts["eventStart"]
                .as_str()
                .filter(|s| s.len() == 10 && s.is_ascii() && s.parse::<Date>().is_ok())
                .or_else(|| {
                    previous
                        .filter(|(prior, other, f, _)| {
                            *other == kind && *f == tariff && prior.tomorrow().ok() == Some(civil)
                        })
                        .map(|(_, _, _, s)| s)
                })
                .unwrap_or(date);
            previous = Some((civil, kind, tariff, start));
            let change = if tariff == Family::Vka {
                VKA_CHANGES.iter().filter(|change| **change <= date).count()
            } else {
                0
            };
            let event = (start, kind, tariff, change);
            if let Some(rate) = facts["dailyRateCents"].as_f64() {
                rates.insert(event, rate as i64);
            }
            if facts["historyComplete"] == true
                || ["workdaysPerWeek", "referenceCents", "referenceDays"]
                    .iter()
                    .any(|k| !facts[*k].is_null())
            {
                history.insert(event, facts);
            }
            if active.is_empty()
                || employment["from"].as_str().is_some_and(|from| date < from)
                || employment["to"].as_str().is_some_and(|to| date > to)
            {
                continue;
            }
            let mut reason = None;
            if !target.is_null()
                && target["status"] != "ready"
                && facts["day"].as_str().unwrap_or("AUTO") == "AUTO"
                && facts["plannedShift"].is_null()
            {
                reason = Some(if target["status"] == "loading" {
                    "Der Dienstplan wird geladen."
                } else {
                    "Der Dienstplan konnte nicht geladen werden."
                });
            }
            if active.len() > 1
                && !active
                    .iter()
                    .all(|s| s["type"] == "SICK" && s["absencePay"]["sickRestore"].is_object())
            {
                reason = Some("Mehrere Abwesenheiten. Bezahlten Ausfall eindeutig zuordnen.");
            }
            if reason.is_none() && facts["day"] != "PAID" {
                match self.workday(date, civil, shift) {
                    Some(false) => continue,
                    None => reason = Some("Der Feiertagskalender für diesen Tag fehlt."),
                    _ => {}
                }
            }
            if reason.is_none()
                && kind == "SICK"
                && start
                    .parse::<Date>()
                    .is_ok_and(|first| civil.since(first).is_ok_and(|span| span.get_days() >= 42))
            {
                reason = Some(
                    "Nach sechs Wochen Krankheit ist der Anspruch auf Entgeltfortzahlung zu klären.",
                );
                if date.starts_with(month) {
                    uncertain_base = true;
                }
            }
            paid_history.insert(date, reason.is_none());
            if !date.starts_with(month) {
                continue;
            }
            if let Some(reason) = reason {
                notes.push(format!("{date} · {reason}"));
                continue;
            }
            if matches!(tariff, Family::Tvaoed | Family::Tval) {
                continue;
            }
            let rate = rates.get(&event).copied();
            let amount = if let Some(cents) = rate {
                Ok(cents)
            } else {
                // A multi-day event keeps its rate until an input correction
                // or a dated tariff change. No cache crosses this calculation.
                let facts = history.get(&event).copied().unwrap_or(facts);
                let inputs = ["workdaysPerWeek", "referenceCents", "referenceDays"]
                    .map(|field| facts[field].as_f64().map(f64::to_bits));
                let key = (event, inputs, facts["historyComplete"] == true);
                automatic_rates
                    .entry(key)
                    .or_insert_with(|| {
                        self.automatic(
                            super::rate::Request {
                                start,
                                date,
                                tariff,
                                facts,
                                paid: &paid_history,
                                depth,
                            },
                            memo,
                        )
                    })
                    .clone()
            };
            match amount {
                Ok(amount) => {
                    cents += amount;
                    days.push(json!({"date":date,"type":kind,"eventStart":start,"dailyRateCents":amount,"manual":rate.is_some()}));
                }
                Err(reason) => notes.push(format!("{date} · {reason}")),
            }
        }
        if days.is_empty() && notes.is_empty() {
            return;
        }
        let plus = |amount: f64| json!(((amount * 100.0).round() as i64 + cents) as f64 / 100.0);
        let gross = pay["estimatedGrossAmount"].as_f64().map(plus);
        if uncertain_base {
            pay["personalBaseAmount"] = Value::Null;
            if let Some(fields) = pay.as_object_mut() {
                fields.remove("knownGrossAmount");
            }
        } else if let Some(known) = pay["knownGrossAmount"].as_f64() {
            pay["knownGrossAmount"] = plus(known);
        } else if !notes.is_empty()
            && let Some(known) = &gross
        {
            pay["knownGrossAmount"] = known.clone();
        }
        if notes.is_empty() {
            pay["estimatedGrossAmount"] = gross.unwrap_or(Value::Null);
        } else {
            pay["available"] = json!(false);
            pay["estimatedGrossAmount"] = Value::Null;
        }
        pay["absencePayAmount"] = json!(cents as f64 / 100.0);
        pay["absencePayDays"] = json!(days);
        pay["absencePayNotes"] = json!(notes);
    }
}

pub(crate) fn planned_assessment(profile: &Value, shift: &Value) -> Option<Value> {
    let plan = absence_pay::planned_assessment(shift)?;
    family(profile, shift["date"].as_str()?)?;
    Some(plan)
}
