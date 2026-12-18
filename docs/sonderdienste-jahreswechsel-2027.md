# LUNA Sonderdienste zum Jahreswechsel 2026/27

Prüfstand 18. Dezember 2026 · Paket B · iOS · Basis `ea2515f6`

## Ziel und Abnahme

Bereitschaftsdienst und Rufbereitschaft sollen für geprüfte Zeiträume in TypeScript und Rust gleich vergütet werden. Für Silvester müssen die Kalendermonate gemeinsam die Dienstzeit ergeben. Pausen, Zulagen und Rufpauschalen dürfen nur einmal einfließen. Die Dienst-ID, die gespeicherte Vereinbarung, die vom Nutzer bestätigte Dienstnummer und die ursprünglichen Kalenderzeiten bleiben erhalten.

- **Tarife** betreffen `src/engine/special-duty-tariff.ts`, `standby-hourly-rate.ts`, die gemeinsame Datei `standby-tables.json` sowie die Rust-Module `pay/duty_policy.rs` und `pay/special`.
- **Monatsabrechnung** betrifft die Aufteilung in `special-duty-month.ts` und `pay/special/month.rs`, die Vergütungsberechnung und das Zeitkonto. Die neue Analysekennung verhindert die Wiederverwendung einer alten Prognose.
- **Prüfung** umfasst die Tests in `standby-pay.test.ts` und `special_duty_pay_reference.rs` sowie die entsprechenden Referenzwerte und Einzelbegründungen im Quellvergleich.

Keine Änderung an Cloud, Datenbank, Anstellungsverlauf, Arbeitszeitrecht, Caritas-Überleitung oder veröffentlichten App-Versionen. Keine neue Tarifzuordnung. Eine spätere iPhone-Abnahme benötigt eine zur Rust-Änderung passende native Version.

## Geprüfte Quellen und Grenzen

Die zeitliche Prüfung des Regelwerks reicht bis einschließlich 31. Dezember 2027. Jede Berechnung benötigt zusätzlich einen passenden Entgeltstand. Stundensätze stammen aus veröffentlichten Tabellen oder einer ausdrücklich hinterlegten Vereinbarung. Die App rechnet fehlende Tabellenwerte nicht aus prozentualen Tariferhöhungen hoch.

- **TVöD** · [§ 8 Abs. 3](https://vka.de/wp-content/uploads/2026/04/250406_TVoeD_Pflege_u_Betreuungseinrichtungen.pdf#page=24), [BT-K §§ 45–46 mit Anlage G](https://vka.de/wp-content/uploads/2026/04/BT-K_AETV_15_Lesefassung_Stand-01_01_2026.pdf) und [BT-B §§ 45–46 mit Anlage G](https://vka.de/wp-content/uploads/2026/04/BT-B_AETV_19_Lesefassung_Stand-01_01_2026.pdf). Die vorhandenen festen Bereitschaftsentgelte gelten im Modell bis 31. März 2027. Die [VKA bestätigt die Kündigung der Entgeltregelungen zu diesem Datum](https://vka.de/kommunale-haushaltsdefizite-lassen-sich-nicht-wegstreiken/). Danach bleibt die Tabelle offen, bis eine belastbare Grundlage vorliegt.
- **TV-L** · [§ 8 Abs. 5 und §§ 42–43](https://www.tdl-online.de/fileadmin/downloads/TV-L/260812_TV-L__i.d.F._des_%C3%84TV_Nr._14_VT_neu.pdf) und [Anlage E, Seite 2](https://www.tdl-online.de/fileadmin/downloads/TV-L/TV-L_Anlagen/TV-L_Anlage_E_neu.pdf#page=2). Ab 1. März 2027 gelten je 14 neue KR-Werte für West und Ost. Kr. VI steigt im Westen von 28,06 auf 28,62 Euro, im Osten von 27,02 auf 27,56 Euro.
- **TV-H** · [§ 8 Abs. 5, §§ 42–43 und Anlage D](https://innen.hessen.de/sites/innen.hessen.de/files/2023-01/tv-h_fassung_aendtv_nr._20_vom_15.10.2021.pdf), [Tabelle bis September 2027](https://innen.hessen.de/sites/innen.hessen.de/files/2026-06/besitzstaende_ab_1-juli_2026.pdf#page=2) und [Tabelle ab Oktober 2027](https://innen.hessen.de/sites/innen.hessen.de/files/2026-06/besitzstaende_ab_1-oktober_2027.pdf#page=2). Die 14 Werte in der mittleren Spalte der hessischen Tabelle gelten für die dort genannten Kr.-Gruppen. Kr. VI steigt von 28,62 auf 29,42 Euro.
- **TV-UK** · [§ 12](https://agu-uniklinika.de/wp-content/uploads/2025/07/01_TV-UK_durchgeschrieben-Fassung-Ae9-vom-03.07.2024.pdf#page=8) verweist für die Rufbereitschaft auf 12,5 Prozent der Zeit mit Überstundenvergütung. Der [Entgeltwechsel im Dezember 2027](https://agu-uniklinika.de/entgelttarifverhandlungen-2026-tarifparteien-erzielen-einigung/) ist in der regulären Grundlage enthalten.
- **Ausbildung** · Die vorhandenen Voraussetzungen für TVAöD und TVA-L bleiben bestehen. Die Bereitschaftsvergütung erfordert bei Ausbildung einen bestätigten Arbeitgeberstundensatz. Die Zuordnung zu § 43 wird bei TVA-L nicht unterstellt.

Die erste und zweite Spalte der TV-H-Daten bleiben unverändert, die dritte enthält Oktober 2027. In den TV-L-Daten bleiben die ersten vier Werte jeder Gruppe erhalten. Die letzten zwei Werte ergänzen März 2027 in der Reihenfolge West und Ost. Alle 42 neuen Beträge wurden in Cent gegen die PDF-Tabellen geprüft.

## Jahreswechsel im Detail

Die Aufteilung gilt für einen Dienst vom 31. Dezember zum 1. Januar ab dem Jahreswechsel 2026/27 innerhalb des geprüften Zeitraums. Andere Monatswechsel behalten ihre bisherigen Prüfgrenzen. Ein Dienstende genau um Mitternacht erzeugt keinen zweiten Abrechnungsanteil.

- Beim Bereitschaftsdienst werden die lokale Nachtzeit, der Feiertag, Pausen und die Zeitgutschrift für jeden Monatsanteil ermittelt. Die Bewertung folgt der gespeicherten Vereinbarung. Der Stundensatz und die Zuschläge werden je Monatsanteil auf Cent gerundet.
- Bei einer durchgehenden Rufbereitschaft von mindestens zwölf Stunden unter TVöD, TV-L oder TV-H zählt der Starttag für die Tagespauschale. Der Folgemonat erhält keine zweite Pauschale. TV-UK verwendet die anteilige Stundenvergütung. Einsätze samt Wegen werden dem tatsächlich betroffenen Monat zugeordnet.
- Offen bleiben unter anderem Einsätze mit Wegen über den Jahreswechsel, gemeinsame Rundung von Ferneinsätzen aus beiden Monaten, unklare angefangene Stunden bei TV-L und TV-H, fehlende Pausenlage, eine den ganzen Monatsanteil belegende Pause, Wechsel der Tariffamilie oder der Feiertagsregion und Dienste von mehr als 24 Stunden. Die bestehende Warnung zur offenen Aufteilung bleibt sichtbar.

### Kontrollfall für TVöD BT-K

P8, Stufe 4, Bereitschaftsstufe II, ohne Pause, Auszahlung, 21 Uhr bis 7 Uhr, 23,29 Euro Bereitschaftsstundensatz.

| Monat         | Dienstminuten | Gewertete Minuten | Grundbetrag |   Nacht | Feiertag | Auszahlung brutto |
| ------------- | ------------: | ----------------: | ----------: | ------: | -------: | ----------------: |
| Dezember 2026 |           180 |               135 |     52,40 € | 10,48 € |   0,00 € |           62,88 € |
| Januar 2027   |           420 |               315 |    122,27 € | 20,96 € |  30,57 € |          173,80 € |

Bei einer Pause von 23:45 bis 00:15 bleiben 165 und 405 tatsächlich geleistete Minuten. Bei vereinbartem gewichtetem Freizeitausgleich enthalten die Zeitgutschriften zusätzlich die tariflichen Nacht- und Feiertagsanteile. Im Referenzsatz mit 766 Fällen ändern sich bei gleichbleibenden Eingaben nur drei Erwartungen für den Silvesterdienst. Die Einzelbewertung ohne Abrechnungsmonat lässt eine monatsübergreifende Aufteilung weiterhin offen.

Die nachgelagerten Referenzen für Monats- und Jahreszeit, Monatsdaten, Gehaltsquelle, Netto und Detailansicht bilden denselben Silvesterdienst ab. Im separaten Grundlagentest erhalten 122 von 700 Kombinationen am 1. Januar 2027 einen gültigen Bewertungsfaktor. Die weiteren 578 bleiben ohne Wert. Sämtliche Eingaben bleiben unverändert.
