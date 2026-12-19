mod common;
#[path = "support/snapshot.rs"]
mod snapshot;
#[path = "support/value_pool.rs"]
mod value_pool;
use luna_engine::{
    contract::{self, SourceKind},
    ffi::*,
    input::{
        employment::RawEmploymentHistory, profile_clock::prepare_profile_clock,
        stored_profile::checked_stored_work_profile,
    },
};
use serde_json::{Value, json};
use std::sync::Arc;
fn take(buffer: EngineBuffer) -> Value {
    assert!(!buffer.bytes.is_null());
    // SAFETY: the live native buffer is readable until its matching release.
    let result =
        serde_json::from_slice(unsafe { std::slice::from_raw_parts(buffer.bytes, buffer.length) })
            .unwrap();
    if buffer.handle != 0 {
        assert!(luna_engine_release_buffer(buffer.handle));
    }
    result
}
fn envelope(command: Value) -> Vec<u8> {
    serde_json::to_vec(&json!({"wireSchemaVersion":1,"expectedEngineVersion":luna_engine::ENGINE_VERSION,"calculationContractVersion":contract::CONTRACT_VERSION,"command":command})).unwrap()
}
fn execute(command: Value) -> Value {
    let bytes = envelope(command);
    take(unsafe { luna_engine_execute(bytes.as_ptr(), bytes.len()) })
}
fn ready(value: Value) -> Value {
    let data = if value.is_null() {
        json!({"kind":"NULL"})
    } else {
        json!({"kind":"VALUE","value":value})
    };
    json!({"state":"READY","revision":1,"coverage":{"kind":"ALL_HISTORY"},"payload":{"schemaVersion":1,"data":data}})
}

fn set(raw: &mut Value, kind: SourceKind, value: Value) {
    let kind = serde_json::to_value(kind).unwrap();
    raw["sources"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|g| g["kind"] == kind)
        .unwrap()["source"] = ready(value);
}
fn register(input: &Value, epoch: u64, mode: &str) -> Value {
    let owner = serde_json::to_vec(&json!({"ownerScope":"ffi-export","ownerEpoch":epoch})).unwrap();
    assert_eq!(
        take(unsafe { luna_engine_bind_owner(owner.as_ptr(), owner.len()) })["ok"],
        true
    );
    let mut raw = snapshot::raw_snapshot(1, "ffi-export", epoch);
    let work = &input["profile"];
    let stored = checked_stored_work_profile(
        Arc::new(work["profileRow"].clone()),
        Arc::new(work["salaryRows"].as_array().unwrap().clone()),
    )
    .unwrap();
    let history = RawEmploymentHistory::try_from_rows(Arc::new(
        input["historyRows"].as_array().unwrap().clone(),
    ))
    .unwrap();
    let clock = prepare_profile_clock(
        Some(&stored),
        Some(&history),
        input["epoch"].as_i64().unwrap(),
    )
    .unwrap();
    raw["clockContext"] = json!({"observedEpochMilliseconds":input["epoch"]});
    raw["referenceDate"] = clock.clock_metadata()["referenceDate"].clone();
    for (kind, value) in [
        (SourceKind::WorkProfile, work.clone()),
        (
            SourceKind::RemunerationProfiles,
            input["historyRows"].clone(),
        ),
        (
            SourceKind::WorkPatternSettings,
            input["patternRows"].clone(),
        ),
        (SourceKind::CalendarEntries, input["calendar"].clone()),
        (SourceKind::WorkingTimeTarget, input["targetRow"].clone()),
        (
            SourceKind::YouthPreference,
            input["youthPreference"].clone(),
        ),
        (SourceKind::LegacyTariffDecisions, json!([])),
        (SourceKind::TestMonths, json!([])),
    ] {
        set(&mut raw, kind, value);
    }
    raw["catalogs"]["current"]["selectedPackageIds"] =
        json!({"tariff":["tvoed-vka-bt-k"],"legal":["de-arbzg-care"],"holiday":["de-holidays"]});
    for key in ["tariff", "legal", "holiday"] {
        raw["catalogs"]["current"][key] = ready(json!({"mode":mode}));
    }
    snapshot::seal(&mut raw);
    let parsed = contract::parse_request(&envelope(
        json!({"kind":"REGISTER_SNAPSHOT","snapshot":raw}),
    ))
    .unwrap();
    let contract::ValidatedRequest::RegisterSnapshot(parsed) = parsed else {
        panic!("raw snapshot")
    };
    let facts = luna_engine::runtime::facts::SnapshotFacts::new(parsed);
    assert!(
        facts.work_pattern().is_ok(),
        "pattern: {:?}",
        facts.work_pattern().err()
    );
    assert!(
        facts.tariff_decisions().is_ok(),
        "decisions: {:?}",
        facts.tariff_decisions().err()
    );
    assert!(
        facts.test_months().is_ok(),
        "test months: {:?}",
        facts.test_months().err()
    );
    let source = luna_engine::runtime::export_report::NativeTimeExportSource::from_facts(&facts);
    assert!(source.is_ok(), "native profile source: {:?}", source.err());
    let result = execute(json!({"kind":"REGISTER_SNAPSHOT","snapshot":raw}));
    assert_eq!(result["state"], "REGISTERED", "{result}");
    raw["identity"].clone()
}
#[test]
fn actual_provider_records_and_sql_profiles_cross_the_real_export_finance_writer() {
    let fixture = value_pool::decode(include_str!(
        "../../reference/export-direct-runtime-golden.json"
    ));
    let supplement = value_pool::decode(include_str!(
        "../../reference/export-large-admit-golden.json"
    ));
    let original = fixture["cases"].as_array().unwrap();
    let mut artifacts = Vec::new();
    for (index, case) in original
        .iter()
        .chain(supplement["cases"].as_array().unwrap())
        .enumerate()
    {
        let identity = register(&case["raw"], index as u64 + 1, "COMPILED_PREVIEW");
        let request_input = &case["request"];
        let period = if request_input["period"].as_str().unwrap().len() == 4 {
            json!({"kind":"YEAR","year":2026})
        } else {
            json!({"kind":"MONTH","month":request_input["period"]})
        };
        let mut intent = request_input.clone();
        intent.as_object_mut().unwrap().remove("period");
        let request = json!({"guard":{"snapshot":identity,"requestId":format!("export-{index}"),"requestRevision":1},"periods":[period],"sections":{"time":false,"gross":false,"net":false,"checks":false},"perspective":"PAYOUT","priority":"INTERACTIVE","exportReport":intent});
        let bytes = envelope(json!({"kind":"CALCULATE","request":request}));
        if index >= original.len() {
            assert!(
                bytes.len() > 8192,
                "The genuine original long-note request must cross the old C cap"
            );
            let mut ordinary = request.clone();
            ordinary.as_object_mut().unwrap().remove("exportReport");
            ordinary["sections"]["gross"] = json!(true);
            let mut oversized = envelope(json!({"kind":"CALCULATE","request":ordinary}));
            oversized.extend(std::iter::repeat_n(b' ', 8193));
            // SAFETY: valid ordinary request plus whitespace remains readable;
            // its original 8KiB cap remains closed on the Finance lane.
            assert_eq!(
                take(unsafe { luna_engine_admit(oversized.as_ptr(), oversized.len(), 0) })["code"],
                "INPUT_TOO_LARGE"
            );
        }
        assert_eq!(
            take(unsafe { luna_engine_admit(bytes.as_ptr(), bytes.len(), 1) })["ok"],
            false,
            "Checks must not run export"
        );
        let admitted = take(unsafe { luna_engine_admit(bytes.as_ptr(), bytes.len(), 0) });
        assert_eq!(admitted["state"], "QUEUED", "{admitted}");
        let completed = take(luna_engine_run_next(0));
        assert_eq!(completed["state"], "COMPLETED", "{completed}");
        let report = &completed["result"]["reports"][0];
        for key in ["time", "gross", "net", "checks"] {
            assert_eq!(report["sections"][key]["state"], "NOT_REQUESTED");
        }
        assert!(
            report["views"]
                .as_object()
                .unwrap()
                .values()
                .all(|v| v["state"] == "NOT_REQUESTED")
        );
        let output = &report["sections"]["exportReport"];
        assert_eq!(output["state"], "READY", "{}: {output}", case["id"]);
        let echo = &completed["result"]["request"]["exportReport"];
        assert_eq!(echo.as_object().unwrap().len(), 5);
        for key in ["records", "ranks", "netSettingsRows", "salaryPreferenceRow"] {
            assert!(echo.get(key).is_none());
        }
        if output["value"]["format"] == "CSV" {
            common::assert_json_eq(
                &output["value"]["text"],
                &case["expectedCsv"],
                case["id"].as_str().unwrap(),
            );
        }
        if index < original.len() {
            artifacts.push(
            json!({"id":case["id"],"artifact":output["value"],"expectedHtml":case["expectedHtml"]}),
        );
        }
    }
    if let Ok(path) = std::env::var("LUNA_EXPORT_RUNTIME_DUMP") {
        std::fs::write(path,serde_json::to_vec(&json!({"schemaVersion":1,"engineVersion":luna_engine::ENGINE_VERSION,"cases":artifacts})).unwrap()).unwrap();
    }
    let current = original
        .iter()
        .find(|case| {
            case["id"]
                .as_str()
                .unwrap()
                .ends_with("/pdf-year-v2-lag1/standard")
        })
        .unwrap();
    current_exports(current);
    day_previews(current);
    take(luna_engine_reset());
}

// Keep all real-FFI work in the same test. The queue and owner are process-wide.
fn current_exports(case: &Value) {
    let identity = register(&case["raw"], 500, "COMPILED_PREVIEW_PAYROLL_V1");
    let mut intent = case["request"].clone();
    intent.as_object_mut().unwrap().remove("period");
    intent["exportVersion"] = json!(1);
    // The legacy collation fixture duplicates the same overnight shift. A
    // supported payroll input has no overlapping shifts.
    intent["records"]["entries"]
        .as_array_mut()
        .unwrap()
        .remove(1);
    // Transfer only the strings the provider actually collects.
    let candidates = luna_engine::report::export_candidates::execute(
        &serde_json::to_vec(&intent["records"]).unwrap(),
    )
    .unwrap();
    intent["ranks"].as_object_mut().unwrap().retain(|key, _| {
        candidates["candidates"]
            .as_array()
            .unwrap()
            .iter()
            .any(|item| item == key)
    });
    let mut preferences: Value =
        serde_json::from_str(intent["salaryPreferenceRow"]["value"].as_str().unwrap()).unwrap();
    // Lag one requires the October source to confirm November. Other missing
    // months deliberately remain unreviewed and unavailable.
    preferences["reviewedEmptyMonths"] = json!(["2027-10"]);
    preferences["socialInsuranceAttribution"] = json!("CASH_VARIABLE");
    intent["salaryPreferenceRow"]["value"] = json!(preferences.to_string());
    for row in intent["netSettingsRows"].as_array_mut().unwrap() {
        let mut settings: Value =
            serde_json::from_str(row["settings_json"].as_str().unwrap()).unwrap();
        // The base fixture switches to part-time. Keep the synthetic tax
        // example above the unsupported transitional wage range.
        settings["automation"]["additionalRecurringGrossCents"] = json!(120000);
        settings["automation"]["annualPayments"] = json!([{
            "revision":1,"payoutMonth":"2027-11","grossCents":123456,"netBasis":{"kind":"CONSTANT_PAY"}
        }]);
        row["settings_json"] = json!(settings.to_string());
    }
    let mut revision = 0;
    let mut export = |intent: &Value, period: Value| {
        revision += 1;
        let request = json!({"guard":{"snapshot":identity,"requestId":format!("current-{revision}"),"requestRevision":revision},"periods":[period],"sections":{"time":false,"gross":false,"net":false,"checks":false},"perspective":"PAYOUT","priority":"INTERACTIVE","exportReport":intent});
        let bytes = envelope(json!({"kind":"CALCULATE","request":request}));
        let admitted = take(unsafe { luna_engine_admit(bytes.as_ptr(), bytes.len(), 0) });
        assert_eq!(admitted["state"], "QUEUED", "{admitted}");
        let completed = take(luna_engine_run_next(0));
        let report = &completed["result"]["reports"][0]["sections"]["exportReport"];
        assert_eq!(report["state"], "READY", "{completed}");
        let echo = &completed["result"]["request"]["exportReport"];
        assert_eq!(echo["exportVersion"], 1);
        for key in ["records", "ranks", "salaryPreferenceRow", "netSettingsRows"] {
            assert!(echo.get(key).is_none());
        }
        let output = &report["value"];
        for key in ["rows", "plan", "netSettingsRows", "payrollTrace"] {
            assert!(output.get(key).is_none());
        }
        output.clone()
    };
    let year = json!({"kind":"YEAR","year":2027});
    let january = json!({"kind":"MONTH","month":"2027-01"});
    let annual = export(&intent, year.clone());
    let view = &annual["view"];
    assert_eq!(annual["checkSources"].as_array().unwrap().len(), 12);
    assert_eq!(annual["entries"], json!([]));
    assert_eq!(view["monthly"].as_array().unwrap().len(), 12);
    assert!(
        view["netBasisNote"]
            .as_str()
            .unwrap()
            .contains("Brutto nach Auszahlungsmonat")
    );
    let january_view = export(&intent, january.clone())["view"].take();
    assert_eq!(january_view["gross"], view["monthly"][0]["gross"]);
    assert_eq!(january_view["net"], view["monthly"][0]["net"]);
    assert!(
        january_view["premiums"].as_f64().unwrap() > 0.0,
        "{january_view}"
    );
    let november = export(&intent, json!({"kind":"MONTH","month":"2027-11"}));
    assert_eq!(november["view"]["gross"], view["monthly"][10]["gross"]);
    assert_eq!(
        november["view"]["annualPaymentAmount"], 1234.56,
        "{november}"
    );
    assert!(view["monthly"][1]["gross"].is_null(), "{view}");
    assert!(january_view["net"].is_number(), "{view}");
    assert_eq!(january_view["netDisplay"]["fractionDigits"], 0);
    assert_eq!(view["payCount"], 2.0);
    for (field, count) in [("gross", "payCount"), ("net", "netCount")] {
        let cents = |amount: f64| (amount * 100.0).round() as i64;
        let values = view["monthly"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|month| month[field].as_f64())
            .map(cents)
            .collect::<Vec<_>>();
        assert_eq!(view[count], values.len() as f64);
        assert_eq!(
            cents(view[field].as_f64().unwrap()),
            values.iter().sum::<i64>()
        );
    }
    let earned = export(&intent, json!({"kind":"YEAR","year":2026}));
    assert!(earned["view"]["gross"].is_number());
    assert!(
        !earned["view"]["netBasisNote"]
            .as_str()
            .unwrap()
            .contains("Brutto nach Auszahlungsmonat")
    );
    assert_eq!(earned["view"]["payCount"], 12.0);
    intent["includeSalary"] = json!(false);
    intent["salaryPreferenceRow"] = json!({"value":"unused invalid salary data"});
    let hidden = export(&intent, year);
    assert!(hidden["view"]["gross"].is_null() && hidden["view"]["net"].is_null());
    assert!(
        hidden["view"]["monthly"]
            .as_array()
            .unwrap()
            .iter()
            .all(|m| m["net"].is_null() && m["gross"].is_null())
    );
    intent["format"] = json!("CSV");
    intent["csvContent"] = json!("checks");
    let checks = export(&intent, january);
    assert_eq!(checks["checkSources"][0]["month"], "2027-01");
    assert!(checks.get("text").is_none());
    intent["csvContent"] = json!("entries");
    let entries = export(&intent, json!({"kind":"MONTH","month":"2026-12"}));
    assert!(entries["text"].as_str().unwrap().contains("Year end"));
    assert!(entries.get("checkSources").is_none());
}

fn day_previews(case: &Value) {
    let mut shift = case["request"]["records"]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["kind"] == "SHIFT" && r["startTime"].is_string() && r["specialDuty"].is_null())
        .unwrap()
        .clone();
    shift["note"] = json!("PRIVATE".repeat(1450));
    shift["substitutionBonusCents"] = json!(1234);
    let date = shift["date"].as_str().unwrap();
    for (index, kind) in ["METRICS", "SALARY", "ABSENCE"].into_iter().enumerate() {
        let identity = register(
            &case["raw"],
            700 + index as u64,
            "COMPILED_PREVIEW_PAYROLL_V1",
        );
        let date = if kind == "ABSENCE" {
            "2026-12-15"
        } else {
            date
        };
        let mut preview = json!({"kind":kind,"date":date,"entries":[shift]});
        if kind == "SALARY" {
            preview["draft"] = shift.clone();
        } else if kind == "ABSENCE" {
            preview["draft"] = json!({"type":"VACATION","original":null,"expanded":false,"matchesSaved":false,"value":{"day":"PAID","workdaysPerWeek":null,"dailyRateCents":888,"historyComplete":false,"eventStart":null}});
        }
        let request = json!({"guard":{"snapshot":identity,"requestId":format!("day-{kind}"),"requestRevision":1},"periods":[{"kind":"MONTH","month":&date[..7]}],"sections":{"time":false,"gross":true,"net":false,"checks":false},"perspective":"EARNED","priority":"INTERACTIVE","dayPreview":preview});
        let mut bad = request.clone();
        bad["sections"]["net"] = json!(true);
        assert!(
            contract::parse_request(&envelope(json!({"kind":"CALCULATE","request":bad}))).is_err()
        );
        let bytes = envelope(json!({"kind":"CALCULATE","request":request}));
        assert!(bytes.len() > 8192);
        assert_eq!(
            take(unsafe { luna_engine_admit(bytes.as_ptr(), bytes.len(), 1) })["ok"],
            false
        );
        let admitted = take(unsafe { luna_engine_admit(bytes.as_ptr(), bytes.len(), 0) });
        assert_eq!(admitted["state"], "QUEUED", "{admitted}");
        let result = take(luna_engine_run_next(0));
        assert_eq!(result["state"], "COMPLETED", "{result}");
        assert!(!result.to_string().contains("PRIVATE"));
        assert_eq!(
            result["result"]["request"]["dayPreview"],
            json!({"kind":kind,"date":date})
        );
        let gross = &result["result"]["reports"][0]["sections"]["gross"];
        assert_eq!(gross["state"], "READY", "{kind}: {gross}");
        let value = &gross["value"];
        if kind == "METRICS" {
            assert_eq!(
                value["summary"]["value"]["actualMinutes"].as_f64(),
                Some(450.),
                "{value}"
            );
        } else if kind == "ABSENCE" {
            assert_eq!(
                value,
                &json!({"dailyRateCents":888,"manual":true,"detail":"Tagessatz laut Abrechnung."})
            );
        } else {
            assert_eq!(
                value["total"].as_f64(),
                Some(value["timePremium"].as_f64().unwrap() + 12.34)
            );
        }
    }
}
