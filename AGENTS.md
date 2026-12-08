# LUNA Shift Arbeitsregeln

## Expo-Version

Vor jeder Codeänderung:

1. Die installierte Expo-Hauptversion aus `package.json` lesen.
2. Die exakt passende versionierte Expo-Dokumentation verwenden.
3. Dokumentation älterer SDK-Versionen nur für ausdrücklich beauftragte Migrationen heranziehen.

Aktueller Stand: Expo SDK 57. Referenz: https://docs.expo.dev/versions/v57.0.0/

## Verbindlicher Ablauf

1. Aufgabe zunächst read-only untersuchen.
2. Ziel, Nicht-Ziele, Plattform, Dateiscope und Abnahmekriterien festhalten.
3. Bei erwarteten Änderungen in mehr als 15 Dateien oder über UI, Fachlogik und native Integration hinweg die Aufgabe in getrennte Arbeitspakete teilen.
4. Änderungen auf einem kurzlebigen Branch `codex/<thema>` umsetzen.
5. `npm.cmd run verify:fast` und die aufgabenspezifischen Tests ausführen.
6. Native und visuelle Änderungen auf dem Zielgerät abnehmen. EAS-Metadaten, Exporte und Komponententests ersetzen keinen Screenshot- oder Gerätenachweis.
7. Erst nach erfolgreicher Pull-Request-CI nach `master` mergen.
8. Änderungen zuerst im bestehenden iOS-Preview-Kanal (`preview`, `APP_VARIANT=internal`) testen. Kleine Korrekturen werden zunächst dort geprüft und anschließend gesammelt nach separater Freigabe in die TestFlight-Beta übernommen; siehe `WORKFLOW.md`.
9. Den versionierten TestFlight-Quellvergleich mit `node scripts/verify-testflight-baseline.mjs` bestehen lassen. Ungeklärte Änderungen, fehlende Dateien oder entfernte Pflicht-Regressionstests blockieren die Auslieferung. Die Baseline darf nur nach zugeordneter iPhone-Abnahme aktualisiert werden.

Production-/TestFlight-OTAs werden nach bestehender Veröffentlichungsfreigabe ausschließlich über `node scripts/publish-testflight-ota.mjs --publish --message "..."` ausgeführt; vorher mit `--dry-run` prüfen. Der Einstieg prüft Quellstand, letzte abgenommene Live-OTA, Production-Umgebung, Pflichtfälle, tatsächliche Runtime und Export-Stabilität. Kein direkter `eas update`-Aufruf und keine manuelle Runtime-Überschreibung. Eine ausdrücklich beauftragte akute Wiederherstellung darf die exakt geprüfte, zuvor abgenommene Gruppe mit `eas update:republish` erneut ausliefern; dabei gelten Kanal-, Runtime-, Bundle- und Asset-Abgleich weiterhin.

Commit, Push, EAS Build, EAS Update und Store-Veröffentlichung benötigen jeweils eine ausdrückliche Freigabe. Unabhängige Änderungen im Arbeitsverzeichnis bleiben unberührt.

Einmal pro Checkout wird `npm.cmd run workflow:setup` ausgeführt. Der versionierte Pre-Push-Hook blockiert direkte lokale Pushes nach `master`.

Die ausführliche Arbeitsweise und Task-Vorlage stehen in `WORKFLOW.md`.

<!-- graft:start -->

## Graft — repo context graph

This repo is indexed in `graft/`: small linked markdown nodes that explain each
system and carry exact file:line spans, kept in sync with the code through git.

For ANY task here — understanding how something works, finding where code lives,
or scoping a change — get context from the graph before grepping or opening
source files. Re-ask freely (it's cheap) and reuse literal identifiers you
already have (symbol, error string, file name) as the query. New to this repo?
Run `graft map` first — a token-budgeted orientation (dir clusters, hubs,
hotspots), no LLM, no key. If the graph is missing in a fresh checkout, run `graft build` there before querying it.

- Run `graft ask "<your question>" --source` → ranked nodes with the relevant
  code spans inlined (each hit's ≤8-line crux by default; `--full` for whole
  definitions when the crux isn't enough). Match the tool to the task shape:
  for understanding or editing, the top node IS the answer — cite its
  `covers:` file:line spans and edit straight from `--source`. For
  exhaustive tasks ("every occurrence / every caller of this pattern"), ranked
  results are top-N, not complete — run `graft grep "<literal>"` instead
  (exhaustive over indexed files, grouped by enclosing symbol), falling back
  to raw `grep -rn` only for unindexed files.
- `graft skeleton <file>` → every definition's signature + span, ~10× cheaper
  than reading the file; use it to skim an API surface.
- `graft callers <symbol>` gives precomputed, exact edges — who calls this.
  Add `--direction out` for what it calls, or `--depth N` to walk
  transitively for the full blast radius. For structural questions, skip
  ranking and use this directly.
- Or browse: `graft/INDEX.md` lists every node; follow the links.
- Monorepos and folders of multiple repos rank fairly across sub-projects —
  hits carry `[scope/]` labels naming which one they're from. Narrow with
  `graft ask "<task>" --in <scope>/` once you know where you're working.

If a returned span is truncated ("+N more lines"), open the file at that exact
range before finalizing. Only open source files when a node genuinely lacks a
needed detail, and then at the exact file:line the node points to — never
re-read whole files.

After big code changes, refresh the graph with `graft build` (deterministic,
no API key, $0).
<!-- graft:end -->
