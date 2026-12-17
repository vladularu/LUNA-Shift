# TestFlight-Release-Schutz

## Referenz und Auftrag

Die wiederhergestellte iOS-TestFlight-OTA für Build 9 wurde am 04.11.2026 am iPhone bestätigt: „Auf iPhone passt das, erledige die restliche Aufgaben wie beschrieben.“

Referenz: Gruppe `ac656e8a-0c56-4e5b-8229-ab34cfe1cdc3`, Update `01a1a4fe-ffeb-7cfd-bb3a-15efac9aa2f2`, Runtime `c223286c3cbf6ce5f7873c6e595d558028d9d8fb`. Das ausgelieferte Bundle hat SHA-256 `a3dadbef8e72eb8d9359d2bd9c33862c06b951e9a4e5a011df28fc01a0cb9c8c`; alle 34 Assets sind bytegleich zur zuvor geprüften TestFlight-Version.

Ziel dieses Pakets ist ein automatischer Schutz vor erneutem Verlust bestehender Funktionen. Es führt keine weitere OTA, keinen Build und keine Änderung von Nutzer- oder Tarifdaten aus.

## Was geprüft wird

- `build-9.accepted.json` enthält die akzeptierte Update-/Build-Identität, Bundle-/Asset-Hashes und 1.168 eingefrorene App-, Asset-, native und Regeldateien einschließlich wichtiger Regressionstests.
- Textdateien werden für Windows/Linux mit LF normalisiert gehasht, Binärdateien bytegenau. Dokumentation, allgemeine Tests und drei nicht ausgelieferte ursprüngliche Marken-JPEGs gehören nicht zum App-Quellvergleich. Die fest aufgelisteten Pflicht-Regressionstests sind ausdrücklich eingeschlossen.
- Neue, geänderte oder entfernte Quellen werden vollständig aufgelistet. Jede erlaubte Abweichung benötigt exakten Pfad, Art, Kandidaten-Hash und eine konkrete Begründung in `build-9.reviewed-changes.json`.
- Eine Freigabe gilt nur für genau diesen Inhalt. Weitere Änderungen derselben Datei, Wildcards, doppelte oder veraltete Einträge sowie entfernte Pflicht-Tests schlagen fehl.
- Die bewusst beibehaltenen master-Änderungen betreffen ausschließlich den bereits gemergten geprüften Regelkatalog samt Historie/Testfixture und den erweiterten bestehenden Runtime-Prüfeinstieg. Abhängigkeiten und vorhandene Nativebasis entsprechen weiterhin Build 9.
- Die Referenz wird nicht automatisch auf den aktuellen Arbeitsstand angehoben, um einen Fehler zu verdecken.

Die CI führt den Quellvergleich und die Release-Prüfungen im bestehenden Job `production-safety` aus. `verify:fast` prüft zusätzlich den Quellstand und die Schutz-/Widget-Vertragstests. Alle sieben bestehenden CI-Gates bleiben erforderlich.

## Feste Funktionsprüfungen

`node scripts/verify-testflight-baseline.mjs --contracts` prüft:

- Widget-Daten in Tages-, Wochen- und Monatsraster: Pastell, Termine, Feiertags-/Sondertagsnamen und Tagesfarben.
- Geteilte Termine getrennt von Diensten; ausgeblendete Termine dürfen keinen Dienst verdrängen.
- Eigene Dienste, mehrere Einträge, Hintergrund, Hell-/Dunkelmodus und Schutz privater Notizen/Orte.
- Die bestehenden Netto-Fälle mit geänderten Monatsgrundlagen und Jahreswechsel.
- Die vorhandenen Netto-UI- und Einladungs-Prüfungen.
- Die isolierte Widget-Runtime inklusive Darstellung und vorhandener Alt-Snapshots.

## Vor einer später freigegebenen OTA

```powershell
node scripts/verify-testflight-baseline.mjs
node scripts/verify-testflight-baseline.mjs --live
node scripts/publish-testflight-ota.mjs --dry-run
```

Der Dry-Run lädt die EAS-Production-Umgebung, prüft die Pflichtfälle und berechnet den tatsächlichen Fingerprint. Er exportiert und veröffentlicht keine OTA.

Eine Veröffentlichung ist erst nach der bereits vorgeschriebenen Preview-Abnahme desselben App-/Asset-Quellstands und ausdrücklicher TestFlight-OTA-Freigabe zulässig:

```powershell
node scripts/publish-testflight-ota.mjs --publish --message "Kurze konkrete Beschreibung"
```

Der Einstiegspunkt:

1. Bindet den Plan an die akzeptierte Baseline, die explizit geprüften Änderungen und einen vollständigen eingefrorenen Kandidaten-Quellstand.
2. Prüft den aktuellen Production-Vorgänger live einschließlich Update-ID, Runtime, Bundle- und allen Asset-Hashes.
3. Prüft Production-Konfiguration, Pflichtfälle und tatsächlichen Build-9-Fingerprint ohne Überschreibung.
4. Exportiert nur iOS und kontrolliert Quellstand, Vorgänger, Exportmetadaten, Bundle und Assets erneut vor dem Upload.
5. Veröffentlicht das bereits geprüfte Bundle und verifiziert anschließend die tatsächlich gelieferten Bytes.
6. Speichert Plan und Ergebnis unter `artifacts/testflight-release/<id>/`. Technische Auslieferung bleibt bis zum zugeordneten iPhone-Nachweis als Geräteabnahme offen.

Unbekannte Optionen, Runtime-/Kanal-Overrides, fehlende Umgebung, ein anderer Live-Vorgänger oder zwischenzeitlich veränderte Dateien blockieren den Ablauf. Nach einem Fehler nach der Veröffentlichung muss zuerst der Serverstand geprüft werden; nicht ungeprüft erneut veröffentlichen.

## Erste OTA für iOS Build 14

Das ausgewählte Release-Ziel enthält den Fingerprint des signierten Production-Archivs, den auf dem iPhone bestätigten Preview-Stand und die Hashes von Quellstand und Production-Bundle.

- Den Trockenlauf mit `node scripts/publish-testflight-ota.mjs --build 14 --dry-run` ausführen.
- Nach Freigabe mit `node scripts/publish-testflight-ota.mjs --build 14 --publish --message "Kurze konkrete Beschreibung"` veröffentlichen.
- Beide Läufe prüfen die Store-Build-Metadaten bei EAS, die bestätigte Preview-Manifest-ID und HTTP 204 für die Production-Runtime. Vor dem Upload prüft der Publisher diese Bedingungen erneut und vergleicht den lokal bereitgestellten Production-Export mit den geprüften Hashes für Bundle, Assets und Metadaten. Danach verifiziert er Bundle und Assets aus dem ausgelieferten Manifest.

Die bestehende Build-9-Referenz und ihr Standardablauf bleiben erhalten. Sobald Build 14 bereits ein OTA erhält, lehnt der Erstveröffentlichungsweg weitere Updates ab. Die TestFlight-Geräteabnahme wird gesondert dokumentiert.

## Folgeupdates für iOS Build 15

`build-15.first-ota.json` hält die native Identität, die erste Preview-Abnahme und den ursprünglichen Export fest. Die erste Auslieferung mit leerer Production-Runtime ist historisch. Für weitere Updates immer `--build 15 --follow-up` verwenden. Ohne Build-Auswahl gilt weiterhin der Build-9-Pfad.

`build-15.accepted.json` enthält den zuletzt bestätigten Production-Vorgänger mit seinen ausgelieferten Bytes als SHA-256-Werte. Die erste Übernahme stammt aus dem Auslieferungsprotokoll der Monatsauswertung [#474](https://github.com/vladularu/LUNA-Shift/pull/474) und der zugehörigen TestFlight-Rückmeldung vom 17.12.2026. Diese Rückmeldung gilt für die Monatsauswertung. Sie ersetzt keine Abnahme anderer Funktionen. Die bisherige Build-9-Quellprüfung und die begründeten Einzelabweichungen bleiben bei jedem Schritt aktiv.

### Lokal prüfen

```powershell
node scripts/verify-testflight-baseline.mjs --build 15
node --test scripts/testflight-baseline.test.mjs scripts/publish-testflight-ota.test.mjs scripts/accept-testflight-baseline.test.mjs
```

Der erste Aufruf braucht weder Zugangsdaten noch frühere Exportverzeichnisse. `matchesAcceptedSource` zeigt, ob die aktuelle App noch der abgenommenen Version entspricht. `liveBaselineVerified` bleibt ohne `--live` falsch.

### Neuen Kandidaten vorbereiten

Die Vorbereitung benötigt einen bereits geprüften iOS-Production-Export unter `dist/` und den Nachweis der auf dem iPhone abgenommenen Preview. Sie erstellt selbst keinen Export und kontaktiert keine Dienste. Das Eingabedokument hat die folgenden Felder wie das Objekt `preview` in der ersten Referenz.

- `build`, `runtime`, `updateId` und `group` der tatsächlichen iOS-Preview
- `sourceDigest` aus der Quellprüfung des abgenommenen Preview-Standes
- `bundleSha256` der Preview und `assetsSha256` ihrer vollständigen Assetliste. Letzterer ist SHA-256 über die kompakte JSON-Darstellung der sortierten Zeichenketten `key:sha256`. Die Bundles der Kanäle können sich unterscheiden. Die Assetliste muss zum neuen Export passen.
- `deviceAcceptance` mit `status` gleich `accepted`, derselben `updateId`, `confirmedOn` im Format `YYYY-MM-DD` und der tatsächlichen `confirmation` vom iPhone

```powershell
node scripts/prepare-testflight-15.mjs artifacts/preview.json dist/ios-production
node scripts/verify-testflight-baseline.mjs --build 15 --follow-up
```

Die Beispielpfade bezeichnen die neu bereitgestellten Eingaben. Das erste Kommando erzeugt einmalig `releases/testflight/build-15.candidate.json` und überschreibt keinen bestehenden Plan. Den Plan mit den Freigaben abgleichen und für den Vorgang unverändert aufbewahren. Er bindet den Vorgänger, die abgenommene Preview, den Quellstand und den exakten Export. Eine Änderung am Vorgänger macht ihn ungültig. Die Anzahl der Assets darf sich zwischen Auslieferungen ändern.

### Nach gesonderter OTA-Freigabe

```powershell
node scripts/verify-testflight-baseline.mjs --live --build 15 --follow-up
node scripts/publish-testflight-ota.mjs --build 15 --follow-up --dry-run
node scripts/publish-testflight-ota.mjs --build 15 --follow-up --publish --message "Freigegebene Änderung"
```

Nur nach erfolgreichem Trockenlauf mit unveränderten Eingaben veröffentlichen. Die Live-Prüfung liest die aktuellen Kanäle und überprüft zusätzlich die Update-Gruppen. Vor der Veröffentlichung prüft der Publisher erneut die Quell- und Schutzdateien, den Production-Vorgänger, die Preview und die Exportbytes. Bei unklarem Auslieferungsergebnis zuerst den Kanal abgleichen und keinen zweiten Versuch automatisch starten.

### Nächsten Vorgänger festhalten

Die Geräteabnahme bleibt nach der Auslieferung offen. Erst nach echter Bestätigung aller vier unten beschriebenen Abläufe den Nachweis mit `build` gleich `15` und der konkreten Update-ID anlegen. Den Kandidaten bis dahin unverändert lassen. Für die spätere Abnahme die drei Pfade aus demselben Veröffentlichungsvorgang verwenden.

```powershell
node scripts/accept-testflight-baseline.mjs --build 15 --plan artifacts/testflight-release/<id>/plan.json --result artifacts/testflight-release/<id>/result.json --evidence artifacts/testflight-release/<id>/device-acceptance.json
```

Die Prüfung vergleicht Plan, Ergebnis, Gerätefeedback, Quellstand, native Identität und erneut alle live ausgelieferten Bytes. Sie schreibt nur die lokale Build-15-Referenz und lässt die Build-9-Dateien unverändert. Den verbrauchten Kandidaten danach mit dem Vorgang archivieren und die neue Referenz separat über den Git-Workflow sichern.

## Neue Referenz nach Geräteabnahme für Build 9

Eine Bestätigung einzelner Funktionen reicht nicht aus, die gesamte neue OTA als abgenommen zu markieren. Der Nachweis muss zur Update-ID und zum `sourceDigest` aus Plan/Ergebnis gehören und die vier Flows zuordnen:

```json
{
  "status": "accepted",
  "build": 9,
  "updateId": "<veröffentlichte Update-ID>",
  "sourceDigest": "<sourceDigest aus plan.json>",
  "date": "2026-11-04",
  "quote": "<tatsächliche Nutzerbestätigung>",
  "flows": {
    "calendar": "passed",
    "widgets": "passed",
    "netPay": "passed",
    "invitation": "passed"
  }
}
```

Nach tatsächlich vorliegender Abnahme:

```powershell
node scripts/accept-testflight-baseline.mjs --plan artifacts/testflight-release/<id>/plan.json --result artifacts/testflight-release/<id>/result.json --evidence artifacts/testflight-release/<id>/device-acceptance.json
```

Der Befehl prüft den Veröffentlichungsnachweis, den unveränderten eingefrorenen Quellstand, vollständige Geräteabnahme und die aktuell ausgelieferte OTA. Erst danach schreibt er die neue Baseline und leert die überholten Einzelabweichungen. Die Baseline-Änderung braucht weiterhin die normale Git-Freigabe, PR und CI.

Für eine neue native Build-/Runtime-Linie ist eine eigene ausdrücklich freigegebene Migration der Referenz erforderlich; die Build-9-Runtime darf nicht erzwungen werden.

## Verifikation dieses Pakets

Die Tests des Schutzes simulieren unter anderem fehlende/abgeänderte Quellen, entfernte und zurückgesetzte Tests, ungültige Einzel-Freigaben, einen anderen Server-Vorgänger, falsche Runtime, veränderte Exportbytes und unvollständige Geräteabnahme. Eine Gegenprobe am zuvor fehlerhaften master wird im lokalen Auslieferungsnachweis dokumentiert. Die tatsächlich veröffentlichte, inzwischen akzeptierte OTA bleibt unverändert.
