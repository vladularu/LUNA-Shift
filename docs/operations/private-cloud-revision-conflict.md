# Versionsabgleich der privaten Cloud

Stand 17.12.2026 · Ausgangspunkt auf GitHub `92940f6d` · Supabase-Produktion nur lesend geprüft

## Welche Migration ist bereits aktiv?

| Migration                                                                                                                        | Version im Repository | Version in Produktion |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------- | --------------------- |
| [Terminwecker im Backup](../../supabase/migrations/20261210225634_private_cloud_entry_alarm_clock.sql)                           | `20261210225634`      | `20261214053431`      |
| [Schreibkonflikt im privaten Cloud-Konto](../../supabase/migrations/20261216070557_private_cloud_revision_conflict_http_409.sql) | `20261216070557`      | `20261216070557`      |

Bei den Terminweckern hat dieselbe SQL-Anweisung zwei Versionsnummern. Der bisherige Dateiname bleibt erhalten, da ihn auch der [Schematest](../../src/infrastructure/private-cloud/private-cloud-schema-contract.test.ts) verwendet. Die Konfliktmigration ergänzt den bereits produktiven Stand im Repository. Beide Migrationen sind in Produktion schon ausgeführt.

## Abgleich vor dem nächsten Datenbank-Deployment

1. Die Migrationshistorie der Zielumgebung lesend mit den lokalen Dateien vergleichen. In Produktion kann die Wecker-Migration gleichzeitig als nur lokal und nur remote erscheinen.
2. Bei diesen beiden Migrationen enthält `supabase_migrations.schema_migrations.statements` jeweils genau eine Anweisung. Für den Vergleich die lokale Datei und `statements[1]` als UTF-8 mit LF-Zeilenenden hashen, einschließlich abschließendem Zeilenumbruch. Am Prüftag ergaben sich je Paar identische SHA-256-Werte.
   - Terminwecker `139710bf537a646df3dde28ae9930ff109a2ac70c3d7abfb4251812a2e1ecec1`
   - Schreibkonflikt `2196427aff6d4f75505d0c087bb9aea88b2c7a8de0b509d52bece29eac4f09bc`
3. In Produktion keine der beiden Migrationen erneut ausführen. Falls der Versionsunterschied ein Deployment blockiert, die Zuordnung vorab separat klären. Dieser Abgleich ändert keine Historieneinträge. Eine leere lokale Datenbank verwendet die Repository-Dateien in ihrer normalen Reihenfolge.

## Verhalten bei einem Schreibkonflikt

In `public.private_cloud_write` löst eine veraltete Revision jetzt `PT409` anstelle von `40001` aus. Die Meldung `CLOUD_REVISION_CONFLICT` bleibt erhalten. Der iOS-Client erkennt daran den Konflikt. Die aktive Funktionsdefinition wurde mit dem lokalen Funktionskörper abgeglichen.

`node --test supabase/tests/private-cloud-security.test.mjs` prüft in einer lokalen In-Memory-Datenbank den Fehlercode, den unveränderten Datenstand und Verlauf sowie den nächsten erfolgreichen Schreibversuch mit aktueller Revision. Der Test misst weder die HTTP-Antwort noch die Anzahl der Wiederholungen am produktiven Gateway.
