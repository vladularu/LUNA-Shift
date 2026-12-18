use luna_engine::{
    rules::{RuleResolver, holidays::get_public_holidays},
    runtime::catalog::{compiled_legacy, compiled_preview},
    target::{
        InputStatus, MonthlyTarget, TargetProfile, calculate_monthly_working_time_target,
        profile::create_working_time_calculation_profile,
    },
};
use serde_json::{Value, json};

#[test]
fn reviewed_and_bundled_match_the_independent_2027_calendar() {
    let matrix: Value = serde_json::from_str(include_str!("support/holidays-2027.json")).unwrap();
    let states = matrix["states"].as_object().unwrap();
    assert_eq!(states.len(), 16);
    let fallback = compiled_legacy().unwrap().resolver().as_ref().clone();
    let preview = compiled_preview().unwrap();
    for resolver in [&fallback, preview.resolver().as_ref()] {
        for (state, additional) in states {
            let mut base = matrix["nationwide"].as_array().unwrap().clone();
            base.extend(additional.as_array().unwrap().iter().cloned());
            let check = |region: &str, extra: &[Value]| {
                let mut expected = base
                    .iter()
                    .chain(extra)
                    .map(|d| format!("2027-{}", d.as_str().unwrap()))
                    .collect::<Vec<_>>();
                expected.sort();
                let actual = get_public_holidays(2027, state, region, resolver)
                    .unwrap()
                    .into_iter()
                    .map(|h| h.date)
                    .collect::<Vec<_>>();
                assert_eq!(actual, expected, "{state}/{region}");
            };
            // Independent calendar controls: Sunday holidays never reduce the rotating forecast.
            let weekdays = [21, 20, 23, 22, 21, 22, 22, 22, 22, 21, 22, 23];
            let mut rotating = period();
            rotating["federalState"] = json!(state);
            let mut fixed = rotating.clone();
            fixed["weeklyMinutes"] = json!(1500);
            fixed["tariff"]["kind"] = json!("TVOED_B");
            fixed["model"] =
                json!({"kind":"FIXED_WEEK","weekdayMinutes":[300,300,300,300,300,0,0]});
            let rotation = plan(vec![rotating]);
            let weekdays_only = plan(vec![fixed]);
            for (index, count) in weekdays.iter().enumerate() {
                let month = format!("{:02}", index + 1);
                let mut rotating_days = count - if index == 11 { 2 } else { 0 };
                let mut fixed_days = rotating_days;
                for d in base
                    .iter()
                    .filter_map(Value::as_str)
                    .filter(|s| s.starts_with(&month))
                {
                    match d {
                        "03-28" | "05-16" | "08-15" | "10-03" | "10-31" | "12-26" => (),
                        "05-01" | "12-25" => rotating_days -= 1,
                        _ => {
                            rotating_days -= 1;
                            fixed_days -= 1;
                        }
                    }
                }
                let key = format!("2027-{month}");
                assert_eq!(
                    target(&key, &rotation, resolver).target_minutes,
                    Some(rotating_days * 462),
                    "{state} {key}"
                );
                assert_eq!(
                    target(&key, &weekdays_only, resolver).target_minutes,
                    Some(fixed_days * 300),
                    "{state} {key}"
                );
            }
            check("NONE", &[]);
            check("UNKNOWN", &[]);
            for (region, extra) in matrix["regions"].as_object().unwrap() {
                check(
                    region,
                    if region.starts_with(state) {
                        extra.as_array().unwrap()
                    } else {
                        &[]
                    },
                );
            }
        }
    }
    assert!(
        get_public_holidays(2028, "BE", "NONE", &fallback)
            .unwrap()
            .iter()
            .any(|h| h.date == "2028-06-17")
    );
}

fn target(month: &str, input: &Value, resolver: &RuleResolver) -> MonthlyTarget {
    let p: TargetProfile = serde_json::from_value(input.clone()).unwrap();
    calculate_monthly_working_time_target(month, &p, resolver, None).unwrap()
}

fn projected(minutes: i64, history: &[Value]) -> Value {
    let profile = json!({"federalState":"BB","holidayRegion":"NONE","weeklyMinutes":minutes,"sundayHolidayWorkEligible":true,"tvlKrTariff":{"payGroup":"KR8","payLevel":4,"universityRegion":"EAST"}});
    create_working_time_calculation_profile(
        &profile,
        None,
        history,
        InputStatus::Ready,
        None,
        InputStatus::Ready,
    )
    .unwrap()
}

#[test]
fn training_uses_the_adult_employer_reference_after_youth_checks() {
    let profile = json!({"federalState":"BB","holidayRegion":"NONE","weeklyMinutes":2400,"sundayHolidayWorkEligible":true,"tvalPflegeTariff":{"trainingYear":2,"universityRegion":"EAST","employerScope":"SECTION_43"}});
    for youth in [false, true] {
        let p = create_working_time_calculation_profile(
            &profile,
            None,
            &[],
            InputStatus::Ready,
            Some(youth),
            InputStatus::Ready,
        )
        .unwrap();
        let result = target("2027-01", &p, compiled_legacy().unwrap().resolver());
        assert_eq!(result.target_minutes, None);
        assert_eq!(
            result
                .notices
                .iter()
                .any(|n| n.code == "TVL_EAST_UNIVERSITY_WEEK_EXCEEDED"),
            !youth
        );
        assert_eq!(
            result
                .notices
                .iter()
                .any(|n| n.code == "TRAINING_YOUTH_TARGET_UNSUPPORTED"),
            youth
        );
    }
}

#[test]
fn contractual_hours_are_not_silently_rewritten() {
    let resolver = compiled_legacy().unwrap().resolver().as_ref().clone();
    let p = projected(2400, &[]);
    assert_eq!(
        p["workingTimeTarget"]["context"]["periods"][0]["weeklyMinutes"],
        2400
    );
    assert_eq!(
        target("2026-12", &p, &resolver).target_minutes,
        Some(19 * 480)
    );
    let stale = target("2027-01", &p, &resolver);
    assert_eq!(stale.target_minutes, None);
    let notices = stale
        .notices
        .iter()
        .filter(|n| n.code == "TVL_EAST_UNIVERSITY_WEEK_EXCEEDED")
        .collect::<Vec<_>>();
    assert_eq!(notices.len(), 1);
    assert_eq!(notices[0].date.as_deref(), Some("2027-01-01"));
    for week in [2370, 1800, 1200] {
        assert_eq!(
            target("2027-01", &projected(week, &[]), &resolver).target_minutes,
            Some(20 * week / 5)
        );
    }
}

#[test]
fn generic_east_is_not_a_university_and_dated_changes_take_precedence() {
    let resolver = compiled_legacy().unwrap().resolver().as_ref().clone();
    let row = |date: &str, region: &str, minutes: i64| json!({"effectiveFrom":date,"data":{"version":4,"weeklyMinutes":minutes,"selection":{"kind":"tariff","packageId":"tvl-kr-tdl","variant":"SECTION_43","region":region,"group":"KR5","level":"1","fullTimeWeeklyMinutes":2400}}});
    let prior = row("2026-04-01", "EAST_UNIVERSITY_HOSPITAL", 2400);
    let p = projected(2400, &[prior.clone(), row("2027-02-01", "WEST_38_5", 2310)]);
    assert_eq!(target("2027-01", &p, &resolver).target_minutes, None);
    assert_eq!(
        target("2027-02", &p, &resolver).target_minutes,
        Some(20 * 462)
    );
    let p = projected(2400, &[row("2026-04-01", "EAST", 2400)]);
    assert_eq!(
        target("2027-01", &p, &resolver).target_minutes,
        Some(20 * 480)
    );
    let p = projected(
        2400,
        &[prior, row("2027-01-01", "EAST_UNIVERSITY_HOSPITAL", 2370)],
    );
    assert_eq!(
        target("2027-01", &p, &resolver).target_minutes,
        Some(20 * 474)
    );
}

fn period() -> Value {
    json!({"validFrom":"2026-01-01","validTo":null,"weeklyMinutes":2310,"federalState":"SN","holidayRegion":"NONE","tariff":{"kind":"TVOED_K","scopeConfirmed":true,"version":"2026-01-01"},"model":{"kind":"ROTATING_FIVE_IN_SEVEN","monthlyReference":"WEEKDAYS_ONE_FIFTH","sevenDayShiftPlanConfirmed":true}})
}
fn plan(periods: Vec<Value>) -> Value {
    json!({"federalState":"SN","holidayRegion":"NONE","weeklyMinutes":2310,"workingTimeTarget":{"status":"ready","mode":"FORECAST","notices":[],"context":{"periods":periods,"days":[]}}})
}

#[test]
fn mid_month_contract_and_workplace_changes_use_the_correct_day() {
    let resolver = compiled_legacy().unwrap().resolver().as_ref().clone();
    let mut a = period();
    let mut b = period();
    a["validTo"] = json!("2027-05-26");
    b["validFrom"] = json!("2027-05-27");
    b["holidayRegion"] = json!("SN_FRONLEICHNAM");
    assert_eq!(
        target("2027-05", &plan(vec![a.clone(), b.clone()]), &resolver).target_minutes,
        Some(17 * 462)
    );
    a["holidayRegion"] = json!("SN_FRONLEICHNAM");
    b["holidayRegion"] = json!("NONE");
    assert_eq!(
        target("2027-05", &plan(vec![a.clone(), b.clone()]), &resolver).target_minutes,
        Some(18 * 462)
    );
    a["validTo"] = json!("2027-07-15");
    b["validFrom"] = json!("2027-07-16");
    b["weeklyMinutes"] = json!(1500);
    b["model"] = json!({"kind":"FIXED_WEEK","weekdayMinutes":[300,300,300,300,300,0,0]});
    assert_eq!(
        target("2027-07", &plan(vec![a, b]), &resolver).target_minutes,
        Some(11 * 462 + 11 * 300)
    );
    let mut unknown = period();
    unknown["holidayRegion"] = json!("UNKNOWN");
    assert_eq!(
        target("2027-05", &plan(vec![unknown]), &resolver).target_minutes,
        None
    );
}
#[test]
fn weekend_entitlement_requires_roster_evidence_and_distinguishes_tvl() {
    let resolver = compiled_legacy().unwrap().resolver().as_ref().clone();
    for family in ["TVOED_K", "TVOED_B", "TVL_KR"] {
        let mut p = period();
        p["tariff"]["kind"] = json!(family);
        if family == "TVL_KR" {
            p["tariff"]["version"] = json!("2026-02-14");
        }
        let roster = |date: &str, free: bool, elsewhere: bool| {
            let mut profile = plan(vec![p.clone()]);
            profile["workingTimeTarget"]["mode"] = json!("ROSTER");
            profile["workingTimeTarget"]["context"]["days"] = json!([{"date":date,"rosterStatus":"FINAL","disposition":if free {"ROSTER_FREE"}else{"WORK_REQUIRED"},"mustWorkElsewhere":elsewhere,"lostMinutes":null}]);
            target(&date[..7], &profile, &resolver).statutory_reduction_minutes
        };
        assert_eq!(
            roster("2027-05-01", false, false),
            if family == "TVL_KR" { 0 } else { 462 }
        );
        assert_eq!(roster("2027-12-25", true, true), 462);
        assert_eq!(roster("2027-12-25", true, false), 0);
        assert_eq!(roster("2027-12-26", true, true), 0);
        assert_eq!(roster("2027-10-03", false, false), 0);
    }
}
