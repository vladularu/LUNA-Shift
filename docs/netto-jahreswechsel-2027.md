# LUNA Netto zum Jahreswechsel 2026/2027

Prüfstand 18. Dezember 2026 · Paket A · iOS, TypeScript und Rust

## Was LUNA für 2027 berechnet

Die Berechnung bleibt auf den Prognosemodus beschränkt. `payrollYear` steuert die Sozialversicherung und die betriebliche Zusatzversorgung. `rulesYear` bezeichnet den für Lohnsteuer und SFN verwendeten Stand. Die Revision `DE-NET-2027-PAP2026-SV2027-v2` unterscheidet die neue Prognose von der reinen Vorjahresschätzung. Für 2026 bleiben Regelversion, Berechnungsweg und Ergebniswerte erhalten.

Das [BMF-Schreiben vom 4. Dezember](https://www.bundesfinanzministerium.de/Content/DE/Downloads/Steuern/Steuerarten/Lohnsteuer/Programmablaufplan/2026-12-04-berechnung-ermittlung-LSt-ab-Januar-2027.html) schreibt vorübergehend den Programmablaufplan vom 12. November 2025 vor. Deshalb bleiben auch die internen Parameter des Steuerprogramms unverändert. Nach Ende der Übergangsregelung ist der Lohnsteuerabzug laut BMF in der Regel zu korrigieren. Sobald der endgültige Plan vorliegt, sind der Wechseltermin und die Neuberechnung bisheriger Prognosen zu prüfen. Der aktuelle Hinweis in Gehalt und Export nennt den Lohnsteuerstand. Die vorläufige Rundung bleibt erhalten.

| Monatliche Grenze                                                        |       2026 | Prognose 2027 |
| ------------------------------------------------------------------------ | ---------: | ------------: |
| Krankenversicherung                                                      | 5.812,50 € |    6.375,00 € |
| Pflegeversicherung                                                       | 5.812,50 € |    6.375,00 € |
| Renten- und Arbeitslosenversicherung                                     | 8.450,00 € |    8.850,00 € |
| Kapitalgedeckte Zusatzversorgung, steuerfrei bis 8 % der RV-Grenze       |      676 € |         708 € |
| SV-freier Kapitalbeitrag und Grenze der steuerfreien Umlage, jeweils 4 % |      338 € |         354 € |

Die [Bundesregierung](https://www.bundesregierung.de/breg-de/bundesregierung/bundeskanzleramt/beitragsbemessungsgrenzen-2027-2454638) bestätigt die geänderten Grenzen. Für die KV zählt der hinterlegte volle Zusatzbeitrag der Kasse. Der [Durchschnitt von 2,9 %](https://www.bundesgesundheitsministerium.de/presse/pressemitteilungen/zusatzbeitragssatz-gkv-2027-festgelegt) überschreibt keine Profile. Die regulären Sätze von [18,6 % RV](https://www.deutsche-rentenversicherung.de/DRV/DE/Ueber-uns-und-Presse/Presse/Pressemitteilungen/Pressemitteilungen-aktuell/2026/2026-12-14-rv-aenderungen-2027.html) und [2,6 % AV](https://www.gesetze-im-internet.de/sgb_3/__341.html) bleiben im Modell.

## Pflegeversicherung ab Januar

Der [Bundesrat hat die Pflegereform am 18. Dezember 2026 unter TOP 50 gebilligt](https://www.bundesrat.de/SharedDocs/beratungsvorgaenge/2026/0701-0800/0727-26.html). Er hat den Vermittlungsausschuss nicht angerufen. Der [Gesetzesbeschluss, Art. 1 Nr. 47 und Art. 15](https://dserver.bundestag.de/brd/2026/0727-26.pdf) sieht zum 1. Januar 2027 eine gemeinsame Beitragsbemessungsgrenze von KV und PV nach § 223 Abs. 4 SGB V sowie 0,9 Prozentpunkte Kinderlosenzuschlag vor. Das [BMG erläutert diese Änderungen](https://www.bundesgesundheitsministerium.de/service/gesetze-und-verordnungen/guv-21-lp/pnog). Der allgemeine Satz beträgt weiterhin 3,6 %. Kinderabschläge und die Aufteilung in Sachsen bleiben erhalten.

Die 2027-Prognose folgt dem parlamentarisch beschlossenen Text. Die Verkündung im [Bundesgesetzblatt](https://www.recht.bund.de/) war beim Abgleich noch nicht nachweisbar. Vor einer Auslieferung den Wortlaut, die Verkündung und den Zeitpunkt des Inkrafttretens verifizieren. Die bisherige Fassung von [§ 55 SGB XI](https://www.gesetze-im-internet.de/sgb_11/__55.html) mit 0,6 Prozentpunkten bleibt für 2026 maßgeblich. Die steuerlichen PAP-Parameter folgen weiterhin dem BMF.

Laufende Beiträge und Einmalzahlungen nutzen den gemeinsamen KV/PV-Spielraum und den getrennten RV/AV-Spielraum des jeweiligen Abrechnungsjahrs. Die Prognose berücksichtigt frühere Sonderzahlungen und die Prüfung der Märzklausel. Für nachträglich ausgezahlte Zulagen bleiben die bestehenden Zuordnungsregeln zum Anspruchs- oder Auszahlungsmonat maßgeblich.

## Zusatzversorgung

Die monatliche Verteilung der Freibeträge und die bisherige Anrechnung von Kapitalbeiträgen vor der Umlage bleiben erhalten. Es gelten weiterhin die Standardmodelle ohne Riester, Entgeltumwandlung oder individuell vereinbarte Sonderbeiträge.

- [VBL Ost](https://www.vbl.de/documents/d/vbl/rechengroessen_2027_ost?download=true) erhöht die Arbeitgeberumlage von 1,06 auf 2,59 %. Die kapitalgedeckten Anteile bleiben bei 2 % Arbeitgeber und 4,25 % Arbeitnehmer. [VBL West](https://www.vbl.de/documents/d/vbl/rechengroessen_2027_west?download=true) behält die Aufteilung bei.
- [KZVK Köln](https://www.kzvk.de/fileadmin/downloads/infoportal-beitragssatz/kzvk-anschreiben-versicherte-an-eigenbeteiligung.pdf) erhöht den Pflichtbeitrag auf 6,7 %. Das bestehende Modell mit Eigenbeteiligung verwendet 5,95 % Arbeitgeber und 0,75 % Arbeitnehmer. Abweichende arbeitsrechtliche Vereinbarungen können andere Beträge ergeben.
- [KVBW I](https://www.kvbw.de/pb/site/KVBW_temp/get/documents_E464680936/kvbw/Datenquelle_2018/PDF-Dateien/Zusatzversorgung/Berechnungswerte/541-612-16A_Berechnungswerte_2027.pdf) verwendet in der Prognose die vorläufig publizierte Umlage von 3,45 % Arbeitgeber und 0,15 % Arbeitnehmer sowie 4,20 % Zusatzbeitrag des Arbeitgebers. Die [Mitgliederinformation 84](https://www.kvbw.de/pb/site/KVBW_temp/get/documents_E1665104970/kvbw/Datenquelle_2018/PDF-Dateien/Zusatzversorgung/Mitgliederinfo/ZR_84_Mitgliederinfo.pdf) nennt einen Bestätigungs- und Veröffentlichungsvorbehalt. Vor der Auslieferung die endgültige Fassung prüfen. Verband II bleibt unverändert.
- Abgleich weiterer Modelle mit [ZVK Darmstadt](https://www.vk-darmstadt.de/fileadmin/user_upload/ZVK_Extranet/Dateien/Berechnungswerte_2027.pdf), [ZVK Thüringen](https://zvk.meinezvk.de/?page_id=163811), [Brandenburg](https://kvbbg.de/files/KVBbg/Dokumente/Zusatzversorgung/Zusatzversorgung_Grenzwerte/Vorlaeufige_Grenzwerte_2027.pdf), [KZVK Dortmund](https://www.kzvk-dortmund.de/arbeitgeber/rechengroessen), [EZVK](https://www.ezvk.de/fuer-arbeitgeber/ezvkgrund), [RZVK](https://www.versorgungskassen.de/zusatzversorgung/pflichtversicherung/versicherungspflicht/finanzierung.html) und [KVK](https://www.kvk-kassel.de/de/kvkwiki/umlage-kvk-zusatzrente). Für unveränderte Kassen gelten die bestehenden Tarifannahmen aus [der Modellübersicht](brutto-netto-zusatzversorgung-erweiterung.md). Die Tabellen für [kvw](https://www.kvw-muenster.de/media/filer_public/23/34/23342b4a-75b8-480c-8157-10dc63c3a1df/berechnungs-_und_grenzwerte_ab_01_01_2027.pdf) und [Sachsen](https://www.kv-sachsen.de/fileadmin/dokumente_links/zusatzversorgung/arbeitgeber/informationen/Rechengroessen_und_Grenzwerte_fuer_2027.pdf) bestätigen die hinterlegten Umlage- und Beitragssätze für 2027.

Die bisherige konservative Prüfgrenze von 8.973,96 € für zusätzliche Versorgungsbeiträge bleibt bestehen. Sie ist eine Modellgrenze und kann auch bei höheren offiziellen Grenzwerten zur Nichtberechnung führen.

## Lokale Kontrolle

Die Tests in `src/engine/net-pay-rollover.test.ts` und `modules/luna-engine/rust/tests/net_rollover.rs` prüfen den Monatswechsel, Beitragsgrenzen, kassenspezifische Beiträge und den verbleibenden PV-Spielraum nach einer früheren Einmalzahlung. Der Jahresvergleich mit 8.850 € Brutto, Klasse I, kinderlos über 23, ohne Kirchensteuer, außerhalb Sachsens und mit 2,9 % Zusatzbeitrag ergibt bei gleichem Steuerprogramm 1.543,79 € Arbeitnehmer-SV im Dezember und 1.668,05 € im Januar.

Die aktualisierten Referenzdaten behalten ihre ursprünglichen Eingaben. Die bisherigen 2026-Fälle sind Kontrollfälle. Eine Geräteabnahme der nativen Ausgabe und der PDF-Darstellung steht aus.
