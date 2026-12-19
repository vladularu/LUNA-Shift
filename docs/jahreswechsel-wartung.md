# Wartung zum Jahreswechsel

## Daten prüfen

Vor jedem neuen Abrechnungsjahr die tatsächlich veröffentlichten Quellen prüfen und Fundstelle, Gültigkeit sowie Prüfdatum dokumentieren. Für Lohnsteuer und Sonderzahlungen den veröffentlichten Programmablaufplan beim [Bundesfinanzministerium](https://www.bundesfinanzministerium.de/) prüfen. Für Sozialversicherung die amtlichen Bekanntmachungen und Unterlagen der zuständigen Träger prüfen. Für Zusatzversorgung die Satzungen und Beitragsinformationen der jeweiligen Kasse heranziehen. Entgelttabellen, Zulagen und Arbeitszeit anhand der unterschriebenen Tariftexte und Anlagen der Tarifparteien prüfen. Ankündigungen und Entwürfe gesondert kennzeichnen.

## Jahresdaten und Tarifzeiten

- Die gemeinsame Datei `modules/luna-engine/rust/src/net/annual_rules.json` enthält vollständige Jahresstände für TypeScript und Rust. Werte in Cent und Basispunkten prüfen. Beitragsjahr, verwendetes Regeljahr, Status und Revision getrennt pflegen.
- Der vorhandene Stand für 2027 nutzt für die Steuerberechnung noch die Grundlage von 2026 und ist als Schätzung markiert. Neue PAP- oder SFN-Verfahren benötigen eine geprüfte Implementierung in beiden Engines sowie Referenzfälle. Unbekannte Jahre bleiben ohne belastbare Nettoberechnung. Keine zukünftigen PAP-Werte ableiten.
- Tarifpakete im bestehenden Regelkatalog mit ihren tatsächlichen Gültigkeitsdaten ergänzen. Unterjährige Wechsel und rückwirkende Änderungen berücksichtigen. Unterstützte Katalogdaten können über den vorhandenen geprüften Remote-Katalog aktualisiert werden. Gebündelte JSON-Daten sind Teil des Quellstands. Für Änderungen am nativen Rust-Bundle ist ein neuer nativer Build nötig. Ein Remote-Katalog ersetzt keine fehlende Rechenlogik.
- In `modules/luna-engine/rust/src/pay/duty_policy.json` stehen die geprüften Sonderdienstzeiträume und die Stichtage für die Spalten in `src/engine/standby-tables.json`. Eine neue Bereitschaftstabelle erfordert die passenden Stundensätze, Zeiträume und Quellen. Den bisherigen Hinweis auf die fehlende TVöD-Tabelle ab April 2027 im gleichen Schritt prüfen. Vereinbarte Sätze und Tabellenvergütung getrennt testen.
- In `modules/luna-engine/rust/src/report/financial/annual_salary_rules.json` stehen die geprüften Jahresbereiche, Referenzmonate und Prozentsätze für die Jahressonderzahlung. Bei geänderten Sätzen den alten Eintrag abschließen und einen neuen ohne Überschneidung anlegen. Ein vorläufiger Referenzmonat reicht für einen automatischen Vorschlag nicht aus.
- `modules/luna-engine/rust/src/compliance/tariff/review.json` enthält die geprüften Zeiträume je Tariffamilie. Nur nach fachlicher Prüfung verlängern. Das Prüfende ist vom tariflichen Ablauf und vom Ende einer Entgelttabelle unabhängig.

## Verhalten bei fehlenden Daten

Datierte, passende Tabellen haben Vorrang. Die unterstützte Fortschreibung letzter Tarifwerte bleibt vorläufig und wird entsprechend ausgewiesen. Mehrdeutige Katalogtreffer und nicht unterstützte Fälle dürfen keine bestätigten Ergebnisse erzeugen. Bei fehlender nativer Fähigkeit oder abweichendem Profil die vorhandene TypeScript-Berechnung prüfen. Fehlende Prüfgrundlagen im Prüfstatus sichtbar lassen.

## Auswahl auf dem iPhone

`src/features/analysis/analysis-calculator.ts` entscheidet vor dem Cache-Zugriff über den Rechenweg. Die Monatsauswertung prüft bei neueren Zeiträumen die vom nativen Modul gemeldeten Fähigkeiten `payrollContinuationVersion` und `timeChecksVersion`. Version 1 deckt beim Monatsbrutto TVöD P für passende Profile mit dem mitgelieferten oder eingebetteten geprüften Katalog ab. Andere Kataloge und nicht unterstützte Profile nutzen die Berechnung in TypeScript. Ab dem Auszahlungsjahr 2027 bleiben Jahresauswertung und Nettoprognose in TypeScript, bis die native Schnittstelle diese Auszahlungen mit allen vorläufigen Referenzen nachweislich liefert. Alte App-Versionen ohne die Fähigkeiten behalten ihren bisherigen Rechenweg für bestätigte Monate bis Ende 2026.

Bei jeder Änderung am nativen Vertrag die Versionskennung in Swift und die unterstützten Versionen in TypeScript gemeinsam prüfen. Neue native Daten erst mit einem kompatiblen iOS-Build verwenden. Beim Jahreswechsel kein Datum in der Steuerung hochzählen. Die fachliche Abdeckung in den Regelquellen und die Vergleichstests bestimmen die Freigabe.

## Umsetzung und Tests

1. Quellen und betroffene Zeiträume mit dem bisherigen Stand vergleichen. Jahresstände und Tarifpakete ergänzen, historische Werte erhalten.
2. TypeScript und Rust mit unabhängigen Referenzfällen prüfen. Jahresgrenze, unterjährige Wechsel, fehlende Jahre, widersprüchliche Pakete, Sozialversicherungsgrenzen und Zusatzversorgung abdecken. Jahreszahlungen nach ihrem Auszahlungszeitpunkt prüfen.
3. Bei Änderungen der Berechnungsquellen den Cache-Vertrag aktualisieren und die erzeugte Änderung prüfen.

```powershell
node scripts/analysis-cache-contract.mjs --write
node scripts/analysis-cache-contract.mjs
npm.cmd exec -- vitest run src/engine/net-pay-annual-rules.test.ts src/engine/payroll-future-catalog.test.ts
cargo test --locked --manifest-path modules/luna-engine/rust/Cargo.toml --test payroll_continuation --test compliance_tariff_reference --test annual_salary_rules --test net_rollover
npm.cmd run verify:fast
```

Zusätzlich die betroffenen Analyse-, Export- und Komponententests ausführen. Fehler und ausgelassene Prüfungen dokumentieren. Bei einer Katalogänderung die vorhandenen Katalogprüfungen und den Offline-Bestand prüfen.

## iPhone-Abnahme

Für einen Vergleich mit den Testfällen TVöD P8 Stufe 4 in Nordrhein-Westfalen auswählen. Mit eingebettetem geprüftem Katalog am 6. April 2027 einen Nachtdienst von 21 bis 7 Uhr mit 60 Minuten Pause prüfen. Erwartet werden 36,93 € und der vorläufige Tarifstand März 2027. Mit dem älteren gebündelten Ersatzkatalog sind es 36,45 €. Bei Bereitschaft Stufe II von 6 bis 14 Uhr mit vereinbarten 25 €/h sind es 150 €. Die reine Tabellenvergütung bleibt offen.

Auf dem Zielgerät Dezember und Januar öffnen, einen unterjährigen Tarifwechsel prüfen und die Kennzeichnung vorläufiger Werte kontrollieren. Monatsansicht, Jahresansicht und Export mit denselben Eingaben vergleichen. Offline neu starten und ältere Monate erneut öffnen. Fehlende Prüfgrundlagen im Prüfstatus ansehen. Build, Runtime, getestete Fälle und sichtbare Ergebnisse festhalten. Erst nach tatsächlicher Geräteprüfung die Abnahme dokumentieren. Veröffentlichung und native Builds benötigen eine eigene Freigabe.
