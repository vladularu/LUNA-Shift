# LUNA iOS – Abrechnung zum Jahreswechsel 2026/2027

Paket E prüft die vorhandenen Tarife am Beispiel von TVöD-P und den Referenzfällen der Pakete A, B und D. Basis ist `master` bei `4ab3a055`. AVR bleibt deaktiviert. Die Tarifwerte und die Steuer-, Beitrags- und Zeitregeln bleiben unverändert.

## Zwei Fehler im Bericht

- Im Jahres-PDF konnte die Summe der erarbeiteten Ansprüche über einer Tabelle der tatsächlichen Auszahlungsmonate stehen. Im Test mit zwei Monaten Versatz ergab das 51.462,39 € statt 51.726,85 €. Die PDF-Auswertung behält bis einschließlich 2026 die historische Jahressumme der erarbeiteten Ansprüche bei. Ab 2027 summiert sie die verfügbaren Monatsbruttowerte centgenau. Null zählt als verfügbar. Fehlen alle Beträge, bleibt die Summe offen. Bekannte Teilbeträge machen einen Monat nicht vollständig. Fehlen in älteren Dokumenten die Verfügbarkeits- oder Statuszeilen für einzelne Monate, gilt die vorhandene Jahresübersicht.
- In der monatlichen Zeile „Zulagen“ fehlten Einspringzulagen und der Aufschlag für Urlaub und Krankheit (U/K). Im Test standen dort 129,99 € statt 205,50 €. Brutto und Netto enthielten die 75,51 € bereits. Die PDF-Auswertung liest jeden Eintrag einmal in Euro. Die Umrechnung aus Cent erfolgt bereits beim Erzeugen der Berichtszeilen.

Die Korrekturen betreffen `report-view-data.ts` und `export_view/selection.rs`. Die erarbeitete Jahresauswertung und der Kalender-CSV bleiben eigenständig. Der bereits vorhandene TypeScript-Pfad bereitet die Prognose für 2027 und die in der installierten Engine fehlenden Kalenderfälle vor. Die Tests für die Rust-Berichtsauswertung setzen bei den übergebenen Berichtszeilen an.

## Abnahmefälle

| Nr. | Fall                        | Prüfpunkt und Testdatei                                                                                                                                                                                                      |
| --- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Nachtdienst über Silvester  | 480 Nachtminuten, 180 Minuten Silvester und 360 Minuten Neujahr nach Kalendertag. Dienstbeginn im Dezember. `report-export.test.ts`, `net-pay-sfn-month-attribution.test.ts`                                                 |
| 2   | Bereitschaft über Silvester | Dezember 180 Minuten und 62,88 €, Januar 420 Minuten und 173,80 €. `standby-pay.test.ts`, `special_duty_pay_reference.rs`                                                                                                    |
| 3   | November → Januar           | 3.552,02 € brutto und 2.361,08 € prognostiziertes Netto. `report-export.test.ts`                                                                                                                                             |
| 4   | Dezember → Februar          | 3.623,78 € brutto und 2.432,84 € prognostiziertes Netto. `report-export.test.ts`                                                                                                                                             |
| 5   | Einspringen                 | 75,51 € aus dem Anspruchsmonat, 92 € aus dem Auszahlungsmonat erst später. Auch zwei fällige Zulagen im selben Monat. `salary-payment-input.test.ts`, `report-export.test.ts`, `export_view_reference.rs`                    |
| 6   | Sonder- und Einmalzahlungen | Novemberprognose, Nachzahlung mit Einmalzahlung und fehlende Nettogrundlagen. `annual-salary-availability.test.ts`, `net-pay-payment-forecast.test.ts`, `net_rollover.rs`                                                    |
| 7   | Stufe zum 1. Januar         | P8 Stufe 4 für den Anspruch, Stufe 5 für das laufende Grundgehalt. `report-export.test.ts`                                                                                                                                   |
| 8   | Krankheit am Feiertag       | 570 Minuten ausgefallener Nachtdienst an Neujahr ohne Arbeitsminuten. Separat ein bestätigter U/K-Tag an Weihnachten mit 15 € im Februar. `sick-outage-credit.test.ts`, `report-export.test.ts`                              |
| 9   | Zusatzbeitrag               | Testprofil mit Wechsel von 2,90 auf 3,50 Prozent zum Januar, 317,93 € Krankenversicherung im kombinierten Beispiel. `report-export.test.ts`, `net-pay-payment-forecast.test.ts`                                              |
| 10  | Teilzeit                    | Wechsel von 38,5 auf 30 Wochenstunden, laufendes Grundentgelt 3.310,07 €. `report-export.test.ts`                                                                                                                            |
| 11  | Gehalt, Netto und PDF       | Vergleich der vorbereiteten Gehaltsdaten, der Prognose und der PDF-Daten. Verfügbare Monate, echte Null und fehlende Werte getrennt. `report-export.test.ts`, `report-annual-net-parity.test.ts`, `export_view_reference.rs` |
| 12  | Historie                    | Bestehende Referenzen für 2026 bleiben unverändert. `net_rollover.rs`, `export_document_reference.rs`, `export_view_reference.rs`, `export_pdf_reference.rs`                                                                 |

Die Geldbeträge sind Kontrollwerte für die jeweiligen Testprofile. Die PDF-Anzeige rundet vorläufiges Netto weiterhin und weist den verwendeten Steuerstand aus. Verglichen wird vor dieser Anzeigerundung. Die lokalen Tests prüfen die PDF-Daten und das Druck-HTML. Beim späteren gemeinsamen iOS-Build bleiben die Sichtprüfung auf dem iPhone und der erzeugten PDF-Datei offen.

## Paket F – Jahresgehalt nach Auszahlungsmonat

Ausgehend von `c00d1e83` zeigt die Gehaltsansicht für 2027 das Brutto nach Auszahlungsmonat. Die Karte „Zuschläge erarbeitet“ bleibt beim Dienstmonat. Die Anzeige für 2026 bleibt unverändert. Fehlt die Nettoeinrichtung, kann LUNA verfügbare Bruttowerte trotzdem ausweisen. Ein echter Nullbetrag zählt als verfügbar. Sonderzahlungen fließen einmal im Auszahlungsmonat ein.

`report-annual-net-parity.test.ts` vergleicht alle zwölf Monatswerte und die Jahressumme mit dem PDF. Das Testprofil enthält je einen Dienst am 5. jedes Monats sowie Einspringzulagen von 75,23 € im November und 134,56 € im Dezember 2026. Diese Gegenprobe nutzt den geprüften eingebetteten Tarifkatalog (`embeddedReviewedRuleResolver`). Die älteren Vergleichswerte aus Paket E beruhen auf `bundledRuleResolver`.

| Auszahlungsversatz | Jahresbrutto 2027 in App und PDF | Zeitzuschläge ausgezahlt | Zeitzuschläge erarbeitet |
| ------------------ | -------------------------------: | -----------------------: | -----------------------: |
| Gleicher Monat     |                      51.469,67 € |                 560,87 € |                 560,87 € |
| Ein Monat          |                      51.659,62 € |                 616,26 € |                 560,87 € |
| Zwei Monate        |                      51.734,85 € |                 616,26 € |                 560,87 € |

Beide App-Pfade verwenden für 2027 die bestehende TypeScript-Vorbereitung. TypeScript und Rust lesen die vorläufigen Tarifstände aus den ausgewählten Gehaltszeilen des Berichts. Standard- und Kompakt-PDF weisen diese Monate auch ohne Nettoprognose aus. Bei ausgeblendetem Gehalt entfallen die Hinweise. Auf dem iPhone sind später die Jahreskarte, die Monatsdetails und beide PDF-Layouts mit demselben Profil zu prüfen.

Siehe [Netto](netto-jahreswechsel-2027.md), [Sonderdienste](sonderdienste-jahreswechsel-2027.md) und [Sollzeit](jahreswechsel-2027-sollzeit.md).
