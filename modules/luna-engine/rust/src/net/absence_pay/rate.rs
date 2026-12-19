//! Reference-period rules from engine/vka-absence-pay.ts. The regular month
//! and the comparison scenario use the same pricing and rounding sequence.
use super::{
    self as absence_pay, BTreeMap, BTreeSet, Value,
    history::{Family, History, Memo, VKA_CHANGES, family, field, reference_months},
};
use crate::runtime::target_ui::month_title;
use jiff::civil::Date;
use serde_json::json;

pub(super) struct Request<'a> {
    pub start: &'a str,
    pub date: &'a str,
    pub facts: &'a Value,
    pub tariff: Family,
    // Entries exist only for payable days or a day with unresolved eligibility.
    pub paid: &'a BTreeMap<&'a str, bool>,
    pub depth: u8,
}

fn cents(amount: &Value) -> i64 {
    (100.0 * amount.as_f64().unwrap_or_default()).round() as i64
}

fn reference_money(pay: &Value, tariff: Family, plans: &BTreeMap<String, bool>) -> Option<i64> {
    if pay["available"] != true {
        return None;
    }
    let mut planned = 0;
    let mut accounted = 0;
    for row in pay["shiftBreakdowns"].as_array().into_iter().flatten() {
        let overtime = cents(&row["overtimeBaseAmount"]) + cents(&row["overtimePremiumAmount"]);
        if overtime == 0 {
            continue;
        }
        if *plans.get(row["shiftId"].as_str()?)? {
            planned += overtime;
        }
        accounted += overtime;
    }
    if accounted != cents(&pay["overtimeAmount"]) {
        return None;
    }
    if tariff == Family::Vka
        && pay["specialDutyBreakdowns"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|line| {
                ["baseAmountCents", "overtimePremiumCents"]
                    .iter()
                    .any(|key| line["calloutPay"][*key].as_f64().unwrap_or_default() != 0.0)
            })
    {
        return None;
    }
    let monthly = pay["confirmedAllowance"]
        .as_str()
        .or_else(|| pay["assessment"]["suggestedAllowance"].as_str())
        .is_some_and(|s| s.ends_with("_MONTHLY"));
    let hourly = if monthly {
        0
    } else {
        cents(&pay["allowanceAmount"])
    };
    let prior = if matches!(tariff, Family::Vka | Family::Tvh) {
        cents(&pay["absencePayAmount"])
    } else {
        0
    };
    Some(
        planned
            + cents(&pay["timePremiumAmount"])
            + hourly
            + cents(&pay["specialDutyAmount"])
            + prior,
    )
}

fn adjusted(mut cents: i64, claim: &str, event: &str, tariff: Family) -> i64 {
    let changes: &[(&str, i64)] = match tariff {
        Family::Tvl => &[
            ("2024-11-01", 428),
            ("2025-02-01", 495),
            ("2026-04-01", 254),
            ("2027-03-01", 180),
            ("2028-01-01", 90),
        ],
        Family::Tvh => &[
            ("2025-02-01", 432),
            ("2025-08-01", 495),
            ("2026-07-01", 273),
            ("2027-10-01", 252),
        ],
        _ => &[],
    };
    for &(effective, bps) in changes {
        if claim < &effective[..7] && event >= effective {
            cents = ((cents as f64) * (10000 + bps) as f64 / 10000.0).round() as i64;
        }
    }
    cents
}

impl History<'_> {
    fn bound(&self, start: &str) -> String {
        let profile = self.source.profile;
        let context = &profile["workingTimeTarget"]["context"];
        let mut bound = context["employment"]["from"].as_str().unwrap_or("");
        let mut periods = context["periods"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|p| p["validFrom"].as_str().is_some_and(|date| date <= start))
            .collect::<Vec<_>>();
        periods.sort_by_key(|row| row["validFrom"].as_str());
        for pair in periods.windows(2) {
            if pair[0]["weeklyMinutes"] != pair[1]["weeklyMinutes"] {
                bound = bound.max(pair[1]["validFrom"].as_str().unwrap_or(""));
            }
        }
        for row in profile["employmentTimeline"]
            .as_array()
            .into_iter()
            .flatten()
        {
            let Some(from) = row["effectiveFrom"]
                .as_str()
                .filter(|date| *date > bound && *date <= start)
            else {
                continue;
            };
            if row["employment"].is_null() {
                continue;
            }
            let Ok(before) = from.parse::<Date>().and_then(|date| date.yesterday()) else {
                continue;
            };
            let before = before.to_string();
            if field(profile, &before, "weeklyMinutes") != field(profile, from, "weeklyMinutes")
                || family(profile, &before) != family(profile, from)
            {
                bound = from;
            }
        }
        bound.into()
    }

    fn short_period(
        &self,
        request: &Request<'_>,
        bound: &str,
        memo: &mut Memo,
    ) -> Result<i64, String> {
        let Request {
            start,
            facts,
            tariff,
            depth,
            ..
        } = *request;
        let worked = self
            .shifts
            .iter()
            .filter(|s| {
                s["allDay"] != true
                    && matches!(
                        s["type"].as_str(),
                        Some("EARLY" | "LATE" | "NIGHT" | "DAY" | "CUSTOM")
                    )
            })
            .filter_map(|s| s["date"].as_str())
            .filter(|date| date.len() == 10 && date.is_ascii() && *date >= bound && *date < start)
            .collect::<BTreeSet<_>>();
        let automatic = matches!(tariff, Family::Tvl | Family::Tvh);
        let days = facts["referenceDays"].as_f64().unwrap_or_else(|| {
            if automatic || facts["historyComplete"] == true {
                worked.len() as f64
            } else {
                0.0
            }
        });
        if days > 0.0 {
            if let Some(sum) = facts["referenceCents"].as_f64() {
                return Ok((sum / days).round() as i64);
            }
            if automatic {
                let mut sum = 0;
                let missing = "Für den Zeitraum seit Eintritt oder Arbeitszeitwechsel fehlen anrechenbare Bezüge.";
                for claim in worked.iter().map(|day| &day[..7]).collect::<BTreeSet<_>>() {
                    if depth >= 36 || self.source.tests.contains(claim) {
                        return Err(missing.into());
                    }
                    let mut raw = self.base(claim, bound, Some(start)).map_err(|_| missing)?;
                    if tariff == Family::Tvh
                        && request
                            .paid
                            .keys()
                            .any(|day| *day >= bound && *day < start && day.starts_with(claim))
                    {
                        let earlier = self
                            .price(claim, Some(start), depth + 1, memo)
                            .map_err(|_| missing)?;
                        if earlier["absencePayNotes"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .filter_map(Value::as_str)
                            .any(|s| s.get(..10).is_some_and(|date| date >= bound))
                        {
                            return Err(missing.into());
                        }
                        let prior = earlier["absencePayDays"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .filter(|row| row["date"].as_str().is_some_and(|date| date >= bound))
                            .filter_map(|row| row["dailyRateCents"].as_i64())
                            .sum::<i64>();
                        raw["absencePayAmount"] = json!(prior as f64 / 100.0);
                    }
                    let amount = reference_money(&raw, tariff, &self.plans).ok_or(missing)?;
                    sum += adjusted(amount, claim, start, tariff);
                }
                return Ok((sum as f64 / days).round() as i64);
            }
        }
        Err(
            "Seit Beginn oder Änderung der Arbeitszeit liegt noch kein voller Referenzmonat vor."
                .into(),
        )
    }

    pub(super) fn automatic(&self, request: Request<'_>, memo: &mut Memo) -> Result<i64, String> {
        let Request {
            start,
            date,
            facts,
            tariff,
            paid,
            depth,
        } = request;
        let sum = facts["referenceCents"].as_f64();
        let days = facts["referenceDays"].as_f64();
        if let (Some(sum), Some(days)) = (sum, days) {
            return Ok((sum / days).round() as i64);
        }
        let bound = self.bound(start);
        let months = reference_months(&start[..7])
            .map_err(|_| "Ungültiger Referenzzeitraum.")?
            .into_iter()
            .filter(|month| format!("{month}-01") >= bound)
            .collect::<Vec<_>>();
        if months.is_empty() {
            return self.short_period(&request, &bound, memo);
        }
        if sum.is_none() && facts["historyComplete"] != true {
            let missing = months
                .iter()
                .filter(|month| {
                    !self.shifts.iter().any(|s| {
                        s["date"]
                            .as_str()
                            .is_some_and(|date| date.starts_with(*month))
                            && s["allDay"] != true
                            && s["startTime"].is_string()
                            && s["endTime"].is_string()
                    })
                })
                .filter_map(|month| month_title(month).ok())
                .collect::<Vec<_>>();
            if !missing.is_empty() {
                return Err(format!(
                    "Für die Schätzung fehlen erfasste Dienste für {}.",
                    missing.join(", ")
                ));
            }
        }
        let first = format!("{}-01", months[0]);
        if sum.is_none()
            && tariff == Family::Vka
            && VKA_CHANGES
                .iter()
                .any(|change| first.as_str() < *change && *change <= date)
        {
            return Err("Der Vergleichszeitraum enthält eine Tariferhöhung. Die angepassten Bezüge liegen noch nicht vor.".into());
        }
        let context = &self.source.profile["workingTimeTarget"]["context"];
        let week = facts["workdaysPerWeek"]
            .as_f64()
            .or_else(|| {
                let model = &absence_pay::period(context, &first)?["model"];
                (model["kind"] == "FIXED_WEEK").then(|| {
                    model["weekdayMinutes"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter(|v| v.as_f64().unwrap_or_default() > 0.0)
                        .count() as f64
                })
            })
            .unwrap_or(5.0);
        if week == 0.0 && days.is_none() {
            return Err("Regelmäßige Arbeitstage pro Woche fehlen.".into());
        }
        let included = |d: &str| months.iter().any(|m| d.starts_with(m));
        let excluded = match tariff {
            Family::Vka => self
                .by_date
                .iter()
                .filter(|(d, group)| {
                    included(d)
                        && group
                            .iter()
                            .any(|s| s["absencePay"]["day"] == "EXCUSED_UNPAID")
                })
                .count(),
            Family::Tvl => {
                if days.is_none() && paid.iter().any(|(d, known)| included(d) && !known) {
                    return Err("Für einen früheren Ausfalltag ist der Anspruch noch offen.".into());
                }
                paid.iter()
                    .filter(|(d, known)| included(d) && **known)
                    .count()
            }
            _ => 0,
        };
        let full = 13.0 * week;
        let short = full * months.len() as f64 / 3.0;
        let divisor = if months.len() == 3 {
            full
        } else if tariff == Family::Vka {
            short.round()
        } else {
            (short * 100.0).round() / 100.0
        };
        let days = days.unwrap_or(divisor - excluded as f64);
        if days <= 0.0 {
            return Err("Maßgebliche Arbeitstage im Vergleichszeitraum fehlen.".into());
        }
        if let Some(sum) = sum {
            return Ok((sum / days).round() as i64);
        }
        let mut total = 0;
        for claim in months {
            let prior = if depth >= 36 || self.source.tests.contains(&claim) {
                None
            } else if tariff == Family::Tvl {
                self.base(&claim, &format!("{claim}-01"), Some(start)).ok()
            } else {
                self.price(&claim, None, depth + 1, memo).ok()
            };
            let Some(amount) = prior
                .as_ref()
                .and_then(|p| reference_money(p, tariff, &self.plans))
            else {
                let title = month_title(&claim).unwrap_or(claim);
                if let Some(pay) = prior {
                    if pay["absencePayNotes"]
                        .as_array()
                        .is_some_and(|rows| !rows.is_empty())
                    {
                        return Err(format!(
                            "Im Referenzmonat {title} ist ein früherer U/K-Aufschlag offen."
                        ));
                    }
                    if pay["overtimeAmount"].as_f64().unwrap_or_default() != 0.0 {
                        return Err(format!(
                            "Für {title} ist offen, welche Mehrarbeit laut Dienstplan vorgesehen war."
                        ));
                    }
                }
                return Err(format!(
                    "Die anrechenbaren Bezüge für {title} sind noch unvollständig."
                ));
            };
            total += adjusted(amount, &claim, start, tariff);
        }
        Ok((total as f64 / days).round() as i64)
    }
}
