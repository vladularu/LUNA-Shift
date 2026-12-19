mod common;
#[path = "support/value_pool.rs"]
mod value_pool;
use luna_engine::report::export_view::{
    model::{ReportDocumentRef, ReportRow},
    report_view,
};
#[test]
fn original_month_year_partial_zero_provisional_and_first_seen_rows_match() {
    let fixture = value_pool::decode(include_str!("../../reference/export-view-golden.json"));
    let cases = fixture["cases"].as_array().unwrap();
    assert_eq!(cases.len(), 96);
    for case in cases {
        let input = &case["input"];
        let rows = input["rows"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| ReportRow {
                section: row["section"].as_str().unwrap().into(),
                period: row["period"].as_str().unwrap().into(),
                field: row["field"].as_str().unwrap().into(),
                value: row["value"].as_str().unwrap().into(),
            })
            .collect::<Vec<_>>();
        let document = ReportDocumentRef {
            period: input["period"].as_str().unwrap(),
            created_at: input["createdAt"].as_str().unwrap(),
            rows: &rows,
            entries: &[],
            targets: &[],
        };
        let actual = serde_json::to_value(
            report_view(&document).unwrap_or_else(|error| panic!("{}: {error}", case["id"])),
        )
        .unwrap();
        common::assert_json_eq(&actual, &case["expected"], case["id"].as_str().unwrap());
    }
}
fn salary_row(period: &str, field: &str, value: &str) -> ReportRow {
    ReportRow {
        section: "Gehaltsprognose".into(),
        period: period.into(),
        field: field.into(),
        value: value.into(),
    }
}

#[test]
fn rollover_pays_only_available_months_and_preserves_zero() {
    let mut rows: Vec<_> = (1..=12)
        .map(|month| {
            salary_row(
                &format!("2027-{month:02}"),
                "estimatedGrossAmount",
                match month {
                    1 => "3100,31",
                    2 => "3220,52",
                    3 => "0",
                    _ => "Nicht verfügbar",
                },
            )
        })
        .collect();
    for month in 1..=12 {
        rows.push(salary_row(
            &format!("2027-{month:02}"),
            "available",
            if month <= 3 { "Ja" } else { "Nein" },
        ));
    }
    for (field, value) in [
        ("estimatedGrossAmount", "9000"),
        ("availablePayMonthCount", "12"),
    ] {
        rows.push(ReportRow {
            section: "Jahresauswertung".into(),
            ..salary_row("2027", field, value)
        });
    }
    let report = ReportDocumentRef {
        period: "2027",
        created_at: "2027-01-15T00:00:00Z",
        rows: &rows,
        entries: &[],
        targets: &[],
    };
    let facts = report_view(&report).unwrap().facts;
    assert_eq!(facts["gross"].as_f64(), Some(6320.83));
    assert_eq!(facts["payCount"].as_f64(), Some(3.0));
    assert_eq!(facts["netBasisNote"], "Brutto nach Auszahlungsmonat");
}

#[test]
fn payout_allowances_include_absence_and_each_substitution_once_in_euros() {
    let rows = [
        ("careAllowanceAmount", "129,99"),
        ("tvoedAllowanceAmount", "0"),
        ("allowanceAmount", "0"),
        ("absencePayAmount", "14,13"),
        ("substitutionBonuses.0.amountCents", "75,51"),
        ("substitutionBonuses.1.amountCents", "20,01"),
        ("substitutionBonuses.1.amountCents", "20,01"),
        ("other.0.amountCents", "800"),
    ]
    .map(|(field, value)| salary_row("2027-01", field, value));
    let report = ReportDocumentRef {
        period: "2027-01",
        created_at: "2027-01-15T00:00:00Z",
        rows: &rows,
        entries: &[],
        targets: &[],
    };
    assert_eq!(
        report_view(&report).unwrap().facts["allowances"].as_f64(),
        Some(239.64)
    );
}

#[test]
fn tariff_notes_follow_payout_rows_even_without_net_settings() {
    let rows = [
        salary_row("2027-04", "provisionalTariffMonths.0", "2027-03"),
        salary_row("2027-04", "provisionalTariffMonths.1", "2027-03"),
        salary_row("2027-04", "provisionalTariffMonths.2", "2027-13"),
        salary_row("2027-04", "provisionalTariffMonths.3", "2027-00"),
        salary_row("2027-04", "nested.provisionalTariffMonths.0", "2027-02"),
        salary_row("2027-11", "provisionalTariffMonths.0", "2027-09"),
        salary_row("2026-12", "provisionalTariffMonths.0", "2026-08"),
    ];
    for (period, expected) in [
        ("2027-04", "Vorläufiger Tarifstand März 2027"),
        ("2027", "Vorläufiger Tarifstand März 2027 / September 2027"),
        ("2027-01", ""),
        ("2026-12", ""),
    ] {
        let doc = ReportDocumentRef {
            period,
            created_at: "2027-11-15T00:00:00Z",
            rows: &rows,
            entries: &[],
            targets: &[],
        };
        assert_eq!(report_view(&doc).unwrap().facts["netBasisNote"], expected);
    }
}

#[test]
fn invalid_period_is_not_a_ready_display_with_invented_values() {
    for period in ["", "2026-13", "2026-1", "nope"] {
        let document = ReportDocumentRef {
            period,
            created_at: "2026-11-14T00:00:00Z",
            rows: &[],
            entries: &[],
            targets: &[],
        };
        assert!(report_view(&document).is_err());
    }
}
