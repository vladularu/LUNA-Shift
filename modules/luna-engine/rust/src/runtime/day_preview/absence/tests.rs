mod monthly;

use super::*;
use crate::pay::pattern::WorkPatternSettings;
use crate::runtime::catalog::compiled_legacy;
use std::collections::BTreeSet;

fn vka() -> Value {
    json!({"federalState":"NW","holidayRegion":"NONE","weeklyMinutes":2310,
        "timeZone":"Europe/Berlin","regularRotatingNightWork":false,
        "sundayHolidayWorkEligible":true,"allEmploymentWorkRecorded":true,
        "tariff":{"payGroup":"P8","payLevel":4,"sector":"BT_K","tariffRegion":"OTHER","fullTimeWeeklyMinutes":2310},
        "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"})
}
fn draft() -> Value {
    json!({"original":null,"type":"VACATION","expanded":false,"value":{"day":"PAID","eventStart":null,
        "dailyRateCents":null,"workdaysPerWeek":null,"historyComplete":false}})
}
fn run(profile: &Value, date: &str, entries: &[Value], draft: &Value, tests: &[&str]) -> Value {
    // The TS oracle uses bundledRuleResolver. The preview catalog has its own
    // dated VKA table and would intentionally return a different amount here.
    let catalog = compiled_legacy().unwrap().with_payroll_continuation();
    preview(
        &Source {
            profile,
            pricing_profile: profile,
            resolver: catalog.resolver(),
            settings: &WorkPatternSettings::default(),
            decisions: history::Decisions::Rows(&[]),
            tests: &tests.iter().map(|s| s.to_string()).collect(),
        },
        date,
        entries,
        draft,
    )
    .unwrap()
}
#[test]
fn manual_and_empty_reference() {
    let mut draft = draft();
    let date = "2026-10-15";
    let missing = run(&vka(), date, &[], &draft, &[]);
    assert_eq!(
        missing["reason"],
        "Für die Schätzung fehlen erfasste Dienste für Juli 2026, August 2026, September 2026.",
        "{missing}"
    );
    draft["value"]["dailyRateCents"] = json!(0);
    let manual = run(&vka(), date, &[], &draft, &[]);
    assert_eq!(
        manual,
        json!({"dailyRateCents":0,"manual":true,"detail":"Tagessatz laut Abrechnung."})
    );
}
fn profile(key: &str) -> Value {
    let mut profile = vka();
    profile["tariff"] = Value::Null;
    match key {
        "vka" => return vka(),
        "e" => {
            profile["vkaETariff"] =
                json!({"payGroup":"E8","payLevel":4,"sector":"BT_K","tariffRegion":"OTHER"})
        }
        "tvl" => {
            profile["tvlKrTariff"] =
                json!({"payGroup":"KR8","payLevel":4,"universityRegion":"WEST"})
        }
        "tvh" => {
            profile["federalState"] = json!("HE");
            profile["tvhKrTariff"] =
                json!({"payGroup":"KR8","payLevel":4,"fullTimeWeeklyMinutes":2310});
        }
        "tvaoed" => {
            profile["nursingTrainingTariff"] =
                json!({"trainingYear":2,"sector":"BT_K","tariffRegion":"OTHER"})
        }
        "tval" => profile["tvalPflegeTariff"] = json!({"trainingYear":2,"universityRegion":"WEST"}),
        "none" => {}
        _ => panic!(),
    }
    profile
}
fn night(date: &str) -> Value {
    json!({"kind":"SHIFT","id":date,"date":date,"templateId":null,"title":"Nachtdienst",
        "type":"NIGHT","startTime":"21:00","endTime":"07:00","breakMinutes":60,"color":"#EA5B55",
        "symbol":"N","note":null,"overtimeMinutes":0,"tariffOvertimeConfirmed":false,
        "holidayPremiumMode":"WITH_TIME_OFF","revision":1,"createdAt":"2026-01-01T00:00:00Z",
        "updatedAt":"2026-01-01T00:00:00Z","deletedAt":null})
}
fn nights() -> Vec<Value> {
    ["2026-07-12", "2026-08-09", "2026-09-13"]
        .map(night)
        .to_vec()
}
fn leave(date: &str, amount: i64) -> Value {
    let mut row = night(date);
    row["type"] = json!("SICK");
    row["allDay"] = json!(true);
    row["startTime"] = Value::Null;
    row["endTime"] = Value::Null;
    row["absencePay"] = draft()["value"].take();
    row["absencePay"]["dailyRateCents"] = json!(amount);
    row
}
const DAY: &str = "2026-10-15";

#[test]
fn preview_table_and_fallback_cents_never_cross_catalogs() {
    let catalog = crate::runtime::catalog::compiled_preview()
        .unwrap()
        .with_payroll_continuation();
    let p = vka();
    let source = Source {
        profile: &p,
        pricing_profile: &p,
        resolver: catalog.resolver(),
        settings: &WorkPatternSettings::default(),
        decisions: history::Decisions::Rows(&[]),
        tests: &BTreeSet::new(),
    };
    let mut entries = nights();
    assert_eq!(
        preview(&source, DAY, &entries, &draft()).unwrap()["dailyRateCents"],
        250
    );
    assert_eq!(run(&p, DAY, &entries, &draft(), &[])["dailyRateCents"], 247);
    entries[1]["tariffOvertimeConfirmed"] = json!(true);
    entries[1]["overtimeMinutes"] = json!(90);
    entries[1]["absencePay"] = json!({"day":"AUTO","dailyRateCents":null,"workdaysPerWeek":null,
        "historyComplete":false,"eventStart":null,"rosteredOvertime":true});
    assert_eq!(
        preview(&source, DAY, &entries, &draft()).unwrap()["dailyRateCents"],
        323
    );
}

#[test]
fn employment_change_and_roster_override_the_default_week() {
    let mut p = vka();
    let mut later = p.clone();
    later["weeklyMinutes"] = json!(1800);
    p["employmentTimeline"] = json!([
        {"effectiveFrom":null,"revision":1,"employment":vka(),"data":{"version":1,"weeklyMinutes":2310,"selection":{"kind":"unconfigured"}}},
        {"effectiveFrom":"2026-07-14","revision":2,"employment":later,"data":{"version":1,"weeklyMinutes":1800,"selection":{"kind":"unconfigured"}}}
    ]);
    let rate = run(&p, DAY, &nights(), &draft(), &[]);
    assert_eq!(rate["dailyRateCents"], 249, "{rate}");
    let mut d = draft();
    d["value"]["day"] = json!("AUTO");
    d["value"]["referenceCents"] = json!(65000);
    assert_eq!(
        run(&vka(), "2026-10-17", &[], &d, &[])["value"],
        "Kein Aufschlag"
    );
    let mut roster = vka();
    roster["workingTimeTarget"] = json!({"status":"ready","context":{"periods":[{"validFrom":"2026-01-01","model":{
        "kind":"FIXED_WEEK","weekdayMinutes":[480,480,480,480,0,0,0]}}],"days":[{"date":"2026-10-17","rosterStatus":"FINAL","disposition":"WORK_REQUIRED"}]}});
    assert_eq!(
        run(&roster, "2026-10-17", &[], &d, &[])["dailyRateCents"],
        1250
    );
    roster["workingTimeTarget"]["status"] = json!("loading");
    assert_eq!(
        run(&roster, "2026-10-17", &[], &d, &[])["reason"],
        "Der Dienstplan wird geladen."
    );
    assert!(unsupported(
        &json!({"employmentTimeline":[{"employment":{"tvUkNursingTariff":{}}}]})
    ));
    assert!(unsupported(&json!({"ownRemuneration":{}})));
}

// Exact cents from salaryMonthInput with forecastProfile and forecastShift.
// The comparison must equal an explicit "not rostered" response without
// modifying the unconfirmed calendar or carrying answers into a second run.
#[test]
fn expanded_comparison_matches_actual_monthly_pricing() {
    for (name, excluded, included) in [
        ("vka", 247, 318),
        ("e", 249, 320),
        ("tvl", 249, 320),
        ("tvh", 252, 325),
    ] {
        let p = profile(name);
        let mut d = draft();
        let mut entries = nights();
        let actual = run(&p, DAY, &entries, &d, &[]);
        assert_eq!(actual["dailyRateCents"], excluded, "{name}: {actual}");
        entries[1]["tariffOvertimeConfirmed"] = json!(true);
        entries[1]["overtimeMinutes"] = json!(90);
        let closed = run(&p, DAY, &entries, &d, &[]);
        assert!(closed.get("comparison").is_none());
        d["expanded"] = json!(true);
        let open = run(&p, DAY, &entries, &d, &[]);
        assert_eq!(
            open["reason"],
            "Für August 2026 ist offen, welche Mehrarbeit laut Dienstplan vorgesehen war.",
            "{name}: {open}"
        );
        assert_eq!(
            open["comparison"],
            json!({"services":["09.08.2026 · Nachtdienst · 90 Min."],"amountCents":excluded})
        );
        assert_eq!(run(&p, DAY, &entries, &d, &[]), open);
        let mut answer = draft()["value"].take();
        answer["day"] = json!("AUTO");
        for (planned, expected) in [(true, included), (false, excluded)] {
            answer["rosteredOvertime"] = json!(planned);
            assert!(absence_pay::validate(&answer, &entries[1]).is_ok());
            entries[1]["absencePay"] = answer.clone();
            let actual = run(&p, DAY, &entries, &d, &[]);
            assert_eq!(actual["dailyRateCents"], expected, "{name}: {actual}");
        }
    }
}

#[test]
fn prior_absences_short_periods_and_dated_increases() {
    for (name, prior, partial, short, increase) in [
        ("vka", 270, 249, None, None),
        ("e", 272, 251, None, None),
        ("tvl", 252, 249, Some(5386), Some(248)),
        ("tvh", 275, 252, Some(5466), Some(245)),
    ] {
        let mut p = profile(name);
        let mut rows = nights();
        rows.push(leave("2026-08-12", 1500));
        let result = run(&p, DAY, &rows, &draft(), &[]);
        assert_eq!(result["dailyRateCents"], prior, "{name}: {result}");
        let march = ["2026-03-08", "2026-04-12", "2026-05-10"].map(night);
        let adjusted = run(&p, "2026-06-15", &march, &draft(), &[]);
        assert_eq!(
            adjusted["dailyRateCents"],
            json!(increase),
            "{name}: {adjusted}"
        );
        if increase.is_none() {
            assert_eq!(
                adjusted["reason"],
                "Der Vergleichszeitraum enthält eine Tariferhöhung. Die angepassten Bezüge liegen noch nicht vor."
            );
        }
        rows.pop();
        rows.push(night("2026-10-04"));
        p["workingTimeTarget"] = json!({"status":"ready","context":{"employment":{"from":"2026-07-14"},"periods":[],"days":[]}});
        let adjusted = run(&p, DAY, &rows, &draft(), &[]);
        assert_eq!(adjusted["dailyRateCents"], partial, "{name}: {adjusted}");
        p["workingTimeTarget"]["context"]["employment"]["from"] = json!("2026-09-10");
        let adjusted = run(&p, DAY, &rows, &draft(), &[]);
        assert_eq!(
            adjusted["dailyRateCents"],
            json!(short),
            "{name}: {adjusted}"
        );
        if short.is_none() {
            assert_eq!(
                adjusted["reason"],
                "Seit Beginn oder Änderung der Arbeitszeit liegt noch kein voller Referenzmonat vor."
            );
        }
    }
}
#[test]
fn missing_profiles_training_and_six_weeks() {
    let mut d = draft();
    assert_eq!(
        run(&profile("none"), DAY, &[], &d, &[])["reason"],
        "Für diesen Monat fehlen Berechnungsgrundlagen."
    );
    assert_eq!(
        run(&vka(), DAY, &nights(), &d, &["2026-08"])["reason"],
        "Die anrechenbaren Bezüge für August 2026 sind noch unvollständig."
    );
    for name in ["tval", "tvaoed"] {
        let result = run(&profile(name), DAY, &[], &d, &[]);
        assert_eq!(result["value"], "Im Monatsgehalt", "{result}");
        assert_eq!(result["label"], "Ausbildungsentgelt");
        let mut unpaid = d.clone();
        unpaid["value"]["day"] = json!("UNPAID");
        assert_eq!(
            run(&profile(name), DAY, &[], &unpaid, &[])["value"],
            "Unbezahlt"
        );
    }
    d["type"] = json!("SICK");
    d["value"]["eventStart"] = json!("2026-09-03");
    assert_eq!(
        run(&vka(), DAY, &[], &d, &[])["reason"],
        "Nach sechs Wochen Krankheit ist der Anspruch auf Entgeltfortzahlung zu klären."
    );
    d["value"]["day"] = json!("FREE");
    assert_eq!(
        run(&vka(), DAY, &[], &d, &["2026-10"])["value"],
        "Kein Aufschlag"
    );
    d["value"]["referenceDays"] = json!(0);
    assert_eq!(
        run(&vka(), DAY, &[], &d, &["2026-10"])["value"],
        "Eingabe prüfen"
    );
}

#[test]
fn restored_sickness_and_saved_entries_are_not_counted_twice() {
    let mut row = leave(DAY, 777);
    let mut d = draft();
    d["type"] = json!("SICK");
    d["value"] = row["absencePay"].clone();
    d["value"]["plannedShift"] =
        json!({"type":"TRAINING","startTime":"08:00","endTime":"16:00","breakMinutes":30});
    d["value"]["sickRestore"] = json!({"overtimeMinutes":0,"tariffOvertimeConfirmed":false,"substitutionBonusCents":null,
        "alarmEnabled":true,"alarm":{"time":"05:00"},"notification":{"amount":1,"unit":"HOUR","direction":"BEFORE","reference":"START"}});
    row["absencePay"] = d["value"].clone();
    d["original"] = row.clone();
    d["matchesSaved"] = json!(true);
    let rows = vec![row];
    assert_eq!(run(&vka(), DAY, &rows, &d, &[])["dailyRateCents"], 777);
    d["value"]["dailyRateCents"] = json!(888);
    assert_eq!(run(&vka(), DAY, &rows, &d, &[])["dailyRateCents"], 888);
    d["value"]["sickRestore"]["alarm"]["time"] = json!("28:00");
    assert_eq!(run(&vka(), DAY, &rows, &d, &[])["value"], "Eingabe prüfen");
    d["value"]["sickRestore"]["alarm"] = Value::Null;
    d["value"]["sickRestore"]["allDayPlan"] = json!({"type":"VACATION","absencePay":null});
    d["value"]["plannedShift"] = Value::Null;
    assert_eq!(run(&vka(), DAY, &rows, &d, &[])["dailyRateCents"], 888);
    d["value"]["sickRestore"]["allDayPlan"]["absencePay"] = json!({"invalid":true});
    assert_eq!(run(&vka(), DAY, &rows, &d, &[])["value"], "Eingabe prüfen");
}
