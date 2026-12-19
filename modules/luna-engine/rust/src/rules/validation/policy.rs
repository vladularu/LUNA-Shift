//! Cross-field checks for the closed LEGAL v20 schema. No policy data is
//! installed globally or used as a fallback for a different year.
use super::common::{a, n, real_date, s};
use serde_json::Value;
use std::collections::HashSet;

pub(super) fn consistent(snapshot: &Value) -> bool {
    // Schema integer values can arrive as e.g. 2026.0 via a JS JSON bridge.
    let mut years = snapshot["annualNet"].clone();
    super::super::normalize_integral_numbers(&mut years);
    crate::net::validate_policy_years(years)
        && valid_salary(a(&snapshot["annualSalary"]))
        && valid_review(&snapshot["review"])
        && valid_duty(&snapshot["duty"], &snapshot["standby"])
}

fn last_group(row: &Value) -> f64 {
    // The schema requires a nonempty list. A null ceiling is open-ended.
    a(&row["bands"])
        .last()
        .and_then(|band| band["through"].as_f64())
        .unwrap_or(f64::INFINITY)
}

fn valid_salary(rows: &[Value]) -> bool {
    // Allow a prior multi-year period to be split, never to disappear.
    let Ok(baseline) = serde_json::from_str::<Vec<Value>>(include_str!(
        "../../report/financial/annual_salary_rules.json"
    )) else {
        return false;
    };
    for prior in baseline {
        let first = n(&prior, "firstYear") as i32;
        let last = n(&prior, "lastYear") as i32;
        for year in first..=last {
            if !rows.iter().any(|row| {
                row["field"] == prior["field"]
                    && n(row, "firstYear") <= f64::from(year)
                    && f64::from(year) <= n(row, "lastYear")
                    && last_group(row) >= last_group(&prior)
            }) {
                return false;
            }
        }
    }
    rows.iter().enumerate().all(|(index, row)| {
        let first = n(row, "firstYear");
        let last = n(row, "lastYear");
        first <= last
            && !rows[..index].iter().any(|other| {
                row["field"] == other["field"]
                    && n(other, "firstYear") <= last
                    && first <= n(other, "lastYear")
            })
            && a(&row["months"])
                .windows(2)
                .all(|pair| pair[0].as_f64() < pair[1].as_f64())
            && a(&row["bands"]).windows(2).all(|pair| {
                !pair[0]["through"].is_null()
                    && (pair[1]["through"].is_null()
                        || n(&pair[0], "through") < n(&pair[1], "through"))
            })
    })
}

fn valid_review(review: &Value) -> bool {
    let Ok(baseline) =
        serde_json::from_str::<Value>(include_str!("../../compliance/tariff/review.json"))
    else {
        return false;
    };
    let first = s(review, "from");
    real_date(first)
        && first <= s(&baseline, "from")
        && review["until"].as_object().is_some_and(|dates| {
            dates.iter().all(|(field, value)| {
                value.as_str().is_some_and(|end| {
                    real_date(end) && first <= end && s(&baseline["until"], field) <= end
                })
            })
        })
}

fn valid_duty(duty: &Value, standby: &Value) -> bool {
    let Ok(baseline) = serde_json::from_str::<Value>(include_str!("../../pay/duty_policy.json"))
    else {
        return false;
    };
    let first = s(duty, "hourlyFrom");
    let end = s(duty, "tvoedTableEnd");
    let reviewed = s(duty, "reviewedUntil");
    let mut urls = HashSet::new();
    real_date(first)
        && real_date(end)
        && real_date(reviewed)
        && first <= end
        && end <= reviewed
        && first <= s(&baseline, "hourlyFrom")
        && end >= s(&baseline, "tvoedTableEnd")
        && reviewed >= s(&baseline, "reviewedUntil")
        && ["vka", "tvl", "tvh"].iter().all(|&family| {
            a(&baseline[family]).iter().all(|prior| {
                a(&duty[family])
                    .iter()
                    .any(|period| period["from"] == prior["from"])
            })
        })
        && duty["sources"].as_object().is_some_and(|sources| {
            sources.iter().all(|(family, source)| {
                let version = s(source, "version");
                // supports_duty_rules uses the source version as the first covered day.
                real_date(version)
                    && version <= reviewed
                    && version <= s(&baseline["sources"][family], "version")
            })
        })
        && valid_rates(
            a(&duty["vka"]),
            &[&standby["vka"]["TVOED_K"], &standby["vka"]["TVOED_B"]],
            end,
        )
        && valid_rates(a(&duty["tvl"]), &[&standby["tvl"]], reviewed)
        && valid_rates(a(&duty["tvh"]), &[&standby["tvh"]], reviewed)
        && a(&standby["_sources"])
            .iter()
            .all(|source| real_date(s(source, "retrievedOn")) && urls.insert(s(source, "url")))
}

fn valid_rates(periods: &[Value], tables: &[&Value], until: &str) -> bool {
    let mut columns = HashSet::new();
    let mut previous = "";
    for period in periods {
        let from = s(period, "from");
        if !real_date(from) || from <= previous || from > until {
            return false;
        }
        previous = from;
        for name in ["column", "eastColumn"] {
            if period.get(name).is_some() && !columns.insert(n(period, name) as usize) {
                return false;
            }
        }
    }
    let width = columns.len();
    columns.iter().all(|&column| column < width)
        && tables.iter().all(|table| {
            table
                .as_object()
                .is_some_and(|rows| rows.values().all(|rates| a(rates).len() == width))
        })
}
