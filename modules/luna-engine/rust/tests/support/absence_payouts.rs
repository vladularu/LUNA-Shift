//! Same reference inputs as the TypeScript payment adapter, with the original
//! SQLite field names. Neither the shift prices nor their attribution are sent.
use super::*;

pub(super) fn check(template: &Value) {
    let fixture: Value =
        serde_json::from_str(include_str!("../fixtures/absence-payouts.json")).unwrap();
    let mut work = template["work"].clone();
    let profile = &mut work["profileRow"];
    profile["pay_level"] = json!(4);
    profile["regular_rotating_night_work"] = json!(0);
    profile["sunday_holiday_work_eligible"] = json!(1);
    profile["all_employment_work_recorded"] = json!(1);
    let stamp = "2026-01-01T00:00:00Z";
    let mut decisions = vec![];
    let mut rows = vec![];
    for d in fixture["days"].as_array().unwrap() {
        let date = d["date"].as_str().unwrap();
        let id = format!("vac-{}", &date[..7]);
        let mut row = template["shiftRows"][0].clone();
        row["date"] = json!(date);
        row["id"] = json!(id);
        row["type"] = json!("VACATION");
        row["all_day"] = json!(1);
        row["start_time"] = Value::Null;
        row["end_time"] = Value::Null;
        row["break_minutes"] = json!(0);
        row["note"] = Value::Null;
        row["title"] = json!("Urlaub");
        row["absence_pay_json"]=json!(json!({"day":"PAID","dailyRateCents":d["cents"],"workdaysPerWeek":null,"historyComplete":false,"eventStart":null}).to_string());
        rows.push(row);
        decisions.push(json!({"month":&date[..7],"allowance_status":"NONE","revision":1,"confirmed_at":stamp,"updated_at":stamp}));
    }
    let prepared = luna_engine::input::calendar_rows::PreparedCalendarRows::from_rows(
        std::sync::Arc::new(rows.clone()),
        std::sync::Arc::new(vec![]),
    )
    .unwrap();
    let ranks = prepared
        .collation_candidates()
        .iter()
        .enumerate()
        .map(|(i, k)| (k.clone(), json!(i)))
        .collect::<serde_json::Map<_, _>>();
    let calendar = json!({"shiftRows":rows,"appointmentRows":[],"platformCollationRanks":ranks});
    for (index, case) in fixture["checks"].as_array().unwrap().iter().enumerate() {
        let epoch = 1000 + index as u64;
        let binding =
            serde_json::to_vec(&json!({"ownerScope":"ffi-raw-finance","ownerEpoch":epoch}))
                .unwrap();
        // SAFETY: binding is owned for the duration of this synchronous call.
        assert_eq!(
            take(unsafe { luna_engine_bind_owner(binding.as_ptr(), binding.len()) })["ok"],
            true
        );
        let mut raw = snapshot::raw_snapshot(1, "ffi-raw-finance", epoch);
        for kind in [
            SourceKind::RemunerationProfiles,
            SourceKind::WorkPatternSettings,
            SourceKind::TestMonths,
            SourceKind::ActualAnnualPayments,
            SourceKind::TariffAnnualClaims,
        ] {
            set(&mut raw, kind, ready(json!([])));
        }
        let mut target = ready(Value::Null);
        target["payload"]["data"] = json!({"kind":"NULL"});
        set(&mut raw, SourceKind::WorkingTimeTarget, target);
        set(&mut raw, SourceKind::WorkProfile, ready(work.clone()));
        set(
            &mut raw,
            SourceKind::CalendarEntries,
            ready(calendar.clone()),
        );
        set(
            &mut raw,
            SourceKind::LegacyTariffDecisions,
            ready(json!(decisions)),
        );
        set(
            &mut raw,
            SourceKind::NetPaySettingsTimeline,
            ready(
                json!([{"month":"2026-01","settings_json":fixture["settings"].to_string(),"revision":1,"created_at":stamp,"updated_at":stamp}]),
            ),
        );
        let periods=case["plan"].as_array().unwrap().iter().map(|p|json!({"effectiveMonth":p["month"],"delays":{"PREMIUMS":p["lag"],"MONTHLY_ALLOWANCE":0,"HOURLY_ALLOWANCE":0,"OVERTIME":0,"SPECIAL_DUTY":0}})).collect::<Vec<_>>();
        let prefs = json!({"version":1,"periods":periods,"reviewedEmptyMonths":[],"socialInsuranceAttribution":"CASH_VARIABLE"});
        set(
            &mut raw,
            SourceKind::SalaryPaymentPreferences,
            ready(json!({"value":prefs.to_string()})),
        );
        raw["catalogs"]["current"]["selectedPackageIds"] = json!({"tariff":["tvoed-vka-bt-k"],"legal":["de-arbzg-care"],"holiday":["de-holidays"]});
        for kind in ["tariff", "legal", "holiday"] {
            raw["catalogs"]["current"][kind] = ready(json!({"mode":"COMPILED_PREVIEW_PAYROLL_V1"}));
        }
        snapshot::seal(&mut raw);
        let registered = execute(json!({"kind":"REGISTER_SNAPSHOT","snapshot":raw}));
        assert_eq!(registered["state"], "REGISTERED", "{registered}");
        let request = json!({"guard":{"snapshot":raw["identity"],"requestId":format!("vac-{index}"),"requestRevision":1},"periods":[{"kind":"MONTH","month":case["month"]}],"sections":{"time":false,"gross":true,"net":true,"checks":false},"perspective":"PAYOUT","priority":"INTERACTIVE"});
        let bytes = envelope(json!({"kind":"CALCULATE","request":request}));
        // SAFETY: the bytes live until admission returns.
        let admitted = take(unsafe { luna_engine_admit(bytes.as_ptr(), bytes.len(), 0) });
        assert_eq!(admitted["state"], "QUEUED", "{admitted}");
        let result = take(luna_engine_run_next(0));
        let sections = &result["result"]["reports"][0]["sections"];
        let gross = &sections["gross"];
        assert_eq!(gross["state"], "READY", "{gross}");
        assert_eq!(
            gross["value"]["legacy"]["state"], "READY",
            "case {index}: {sections}"
        );
        let projection = &gross["value"]["legacy"]["value"];
        let pay = &projection["pay"];
        assert_eq!(
            pay["estimatedGrossAmount"]
                .as_f64()
                .map(|v| (v * 100.).round() as i64),
            case["grossCents"].as_i64(),
            "case {index}: {pay}"
        );
        let paid: Vec<_> = projection["contributions"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|c| c["group"] == "ABSENCE_PAY")
            .map(|c| json!({"month":c["claimMonth"],"cents":c["amountCents"]}))
            .collect();
        assert_eq!(json!(paid), case["paid"], "case {index}");
        let net = &sections["net"];
        assert_eq!(
            net["value"]["result"]["pay"]["netCents"], case["netCents"],
            "case {index}: {net}"
        );
        if case["month"] == "2027-01" {
            let mut annual = request.clone();
            annual["guard"]["requestId"] = json!(format!("vac-year-{index}"));
            annual["guard"]["requestRevision"] = json!(2);
            annual["periods"] = json!([{"kind":"YEAR","year":2027}]);
            annual["sections"]["gross"] = json!(false);
            annual["annualNetSummary"] = json!(true);
            let bytes = envelope(json!({"kind":"CALCULATE","request":annual}));
            // SAFETY: admission is synchronous and the request remains owned by this scope.
            let accepted = take(unsafe { luna_engine_admit(bytes.as_ptr(), bytes.len(), 0) });
            assert_eq!(accepted["state"], "QUEUED", "{accepted}");
            let report = take(luna_engine_run_next(0));
            let net = &report["result"]["reports"][0]["sections"]["net"];
            assert_eq!(net["state"], "READY", "{net}");
            let january = &net["value"]["months"][0];
            assert_eq!(january["month"], "2027-01");
            assert_eq!(
                january["payout"]["grossCents"], case["grossCents"],
                "{index}: {january}"
            );
            assert_eq!(january["netCents"], case["netCents"], "{index}: {january}");
        }
    }
}
