# Sollzeit und Feiertage zum Jahreswechsel 2026/2027

Prüfstand 18.12.2026 auf Master `6ce2abe1`. Paket D betrifft die gemeinsame iOS-Berechnung in TypeScript und Rust. AVR bleibt aus. Weder gespeicherte Verträge noch Regelpakete, Lohnabrechnungen oder Freigabestände werden migriert.

## Wochenzeit an Unikliniken Ost

[TV-L § 6 Abs. 1 Satz 1 Buchst. c, ÄTV 14, S. 13](https://www.tdl-online.de/fileadmin/downloads/TV-L/260812_TV-L__i.d.F._des_%C3%84TV_Nr._14_VT_neu.pdf#page=13) und [TdL-Einigung III.1](https://www.tdl-online.de/fileadmin/downloads/tarifrunden/Einigungspapier_2026_-_v._14.2.2026__02.55_Uhr__final.pdf#page=3) unterscheiden die allgemeine 40-Stunden-Woche Ost von den betroffenen nichtärztlichen Beschäftigten der Universitätskliniken. Für letztere beträgt die Referenz 2027 wöchentlich 2.370 Minuten. Die gesonderte ärztliche Arbeitszeit ist hier nicht Gegenstand. [TVA-L Pflege § 7 Abs. 1](https://www.tdl-online.de/fileadmin/downloads/TV-Ausbildung/TVA-L-Pflege/260804_TVA-L_Pflege_i.d.F._des_%C3%84TV_Nr._13.pdf#page=6) verweist außerhalb des Jugendarbeitsschutzes auf den Arbeitgeber. Die bestehenden Schutzprüfungen gehen vor.

- Die Projektion übernimmt die ausdrücklich gewählte Uniklinikregion aus dem zutreffenden Beschäftigungsprofil oder der datierten Tarifauswahl. Ein Bundesland, eine KR-Gruppe oder die allgemeine Region `EAST` reichen nicht. Die vereinfachte Profilauswahl `universityRegion` bezeichnet ausdrücklich Unikliniken. Widersprüchliche Gehaltsgrundlagen begründen keine Zuordnung.
- Die Gehaltsregeln kennen die neue Vollzeitbasis bereits. Eine gespeicherte Stundenzahl belegt keine dynamische Vollzeitvereinbarung. Bei über 2.370 Minuten bleiben die betroffenen Tages- und Monatssollwerte 2027 bis zur Klärung offen. Der Hinweis `TVL_EAST_UNIVERSITY_WEEK_EXCEEDED` nennt die datierte Korrektur. Ein bestätigter Ausschluss der Tarifgeltung und ungeprüfte Versionen aktivieren diese Regel nicht.
- Vereinbarte Teilzeit bleibt minutengenau bestehen. Ein Wechsel wird ab seinem Gültigkeitstag berücksichtigt. Das Berechnungsmerkmal `tvlEastUniversity` gehört nur zur Projektion. Datenbank, Backup und Vertragsverlauf behalten ihr Format. Spätere TV-L-Stufen erweitern die bisherige Sollzeit-Prüfdeckung bis Ende 2027 nicht.

## Kalender am Arbeitsort

Die [Bundesbank-Übersicht 2027](https://www.bundesbank.de/resource/blob/749314/d727f4a4d67d280c9d80b52c0f275e9c/472B63F073F071307366337C94F8C870/feiertage-in-deutschland-1-data.pdf) liefert bundesweite und landesbezogene Termine. Ergänzt wurden [Oster- und Pfingstsonntag in Brandenburg](https://bravors.brandenburg.de/gesetze/ftg_2015), [Augsburger Friedensfest und Mariä Himmelfahrt in Bayern](https://www.stmi.bayern.de/staat-und-verfassung/feiertage/) sowie die regionalen Fronleichnamstage in [Sachsen](https://revosax.sachsen.de/vorschrift/4142-FronleichnamsVO) und Thüringen gemäß Bundesbank. Der Arbeitsort muss der entsprechenden Region zugeordnet sein. Die App ermittelt keine Gemeinde aus der Adresse.

Der geprüfte Katalog enthält bereits alle diese Regeln. Der eingebaute Ausweichkatalog der App verwendet für 2027 dasselbe geprüfte Paket `de-holidays/2027`. Das Paket fließt auch in den Schlüssel für zwischengespeicherte Ergebnisse ein. Die Rohreferenzen `createRuleResolver()` und `RuleResolver::bundled()` bleiben für historische Vergleiche erhalten. Die App verwendet `bundledRuleResolver` bzw. `compiled_legacy()`. Externe Kataloge werden weder ergänzt noch bei einer Lücke umgangen. Eine unbekannte Region in BY, SN oder TH bleibt für die datierte Sollzeit ungeklärt. Vor 2027 und ab 2028 bleibt die bisherige Auswahl erhalten.

## Kontrollrechnungen

Für die Werktagsfeiertage gelten im Siebentage-Schichtplan die Voraussetzungen von [TVöD BT-K § 49 Abs. 2](https://vka.de/wp-content/uploads/2026/10/250406_BT-K_AeTV_15_Lesefassung_Stand-01.01.2026.pdf#page=10) bzw. [BT-B](https://vka.de/wp-content/uploads/2026/04/BT-B_AETV_19_Lesefassung_Stand-01_01_2026.pdf#page=9). Bei [TV-L § 43](https://www.gesetze-bayern.de/Content/Document/TV_L-43) ist Arbeit am Feiertag getrennt vom qualifizierten Planfrei zu behandeln. Der 24. und 31. Dezember sind tarifliche Sondertage gemäß [TVöD-AT § 6 Abs. 3](https://www.kav-hessen.de/sites/default/files/2025-10/3822d822d89695ead0c2eed7e8b1f1aa/tvoed-at_ifv_aetv-22_1-1-27.pdf#page=11). Prognosen bestätigen keinen individuellen Tagesanspruch.

| Fall                                                                    | Kontrollwert                                                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Januar 2027, Brandenburg, TV-L Uniklinik Ost mit datierten 39,5 Stunden | 20 × 474 = 9.480 Minuten                                                                          |
| Gleicher Monat mit 20-Stunden-Vertrag                                   | 20 × 240 = 4.800 Minuten                                                                          |
| Mai, TVöD-K mit 38,5 Stunden im Schichtmodell, Sachsen                  | 18 × 462 = 8.316 Minuten, mit regionalem Fronleichnam 7.854 Minuten                               |
| Juli, Wechsel am 16. von 38,5 auf 25 Stunden und feste Wochentage       | 11 × 462 + 11 × 300 = 8.382 Minuten                                                               |
| 25. und 26. Dezember                                                    | Samstag kann eine Fünftelreduktion auslösen. Sonntag löst keine zusätzliche Fünftelreduktion aus. |

Die unabhängigen Datumslisten in `modules/luna-engine/rust/tests/support/holidays-2027.json` werden von beiden Testsuiten gelesen. Sie prüfen für jeden Monat und jedes Bundesland TVöD-K im Schichtmodell und TVöD-B in fester Teilzeit mit beiden App-Katalogen. Abweichende regionale und datierte Fälle ergänzen die Landeswerte. Bestehende Referenzfälle bleiben unverändert.

Die native Änderung benötigt vor einer iPhone-Abnahme eine passende neue Runtime. Lokale Tests schließen weder Geräteabnahme noch Veröffentlichung ein.
