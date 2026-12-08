# LUNA-Einladungslinks für einen späteren Build

Vorbereitung vom 3. November 2026 · Quellabgleich am 8. Dezember 2026 mit `f5ba424c`

## Stand in der App

- Die URL-Erzeugung unterstützt eine konfigurierte öffentliche HTTPS-Basis über `EXPO_PUBLIC_SHARING_INVITE_URL`. Ohne Konfiguration verwendet sie das Schema der jeweiligen App-Variante. [URL-Erzeugung](../src/application/calendar-sharing-invite-url.ts) · [Konfiguration im Sharing-Provider](../src/composition/calendar-sharing-provider.tsx)
- Die Korrektur für den doppelten Einladungslink im Systemversand ist seit PR #355 enthalten. Der iOS-Systemdialog übergibt die URL als eigenes Element. [Versand im Quellcode](../src/infrastructure/sharing/invitation-delivery.ts) · [Preview-Nachweis](einladung-einmal-preview-ota.md) · [PR #355](https://github.com/vladularu/LUNA-Shift/pull/355)
- Die Expo-Konfiguration auf diesem Stand enthält keine Associated Domains für Einladungen. Hosting, native Zuordnung und Geräteabnahme bleiben Teil des vorbereiteten HTTPS-Pakets. [App-Konfiguration](../app.config.ts)

## Vorbereitetes HTTPS-Paket

Die lokale Implementierung liegt im separaten Worktree `codex/teilbare-einladungslinks` auf Basis `c56c2ff72442f5c357c3c042f20f2609f80ef8c6`. Sie umfasst die URL-Auswahl pro App-Variante, die Aktualisierung gespeicherter Einladungslinks, eine statische Einladungsseite, die Vorbereitung der iOS Associated Domains und die zugehörigen Tests. Der darin enthaltene Versandfix ist bereits über PR #355 integriert.

Die ausführliche Implementierungsnotiz liegt im separaten Worktree unter `docs/deferred-sharing-links-build.md`. Unter `artifacts/sharing-links-2026-11-03/` im bisherigen MediShift-Checkout liegen lokal der Patch, das ZIP der betroffenen Dateien, das SHA-256-Manifest und das damalige Prüfprotokoll. Für eine spätere Integration den Patch gegen den dann aktuellen Quellstand abgleichen.

## Offene Schritte

1. Öffentliche HTTPS-Domain und Hosting für den Einladungspfad festlegen. Einladungsseite und `.well-known/apple-app-site-association` für die tatsächlich eingesetzten App-Varianten bereitstellen. [Apple, Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains)
2. Die Pfade in der AASA-Datei und die dazu passenden Entitlements für die vorgesehenen Bundle-IDs abgleichen. Das Paket mit der vorhandenen Versandkorrektur zusammenführen und die Weiterleitung einschließlich der App-Variante testen.
3. Nach Freigabe den nativen iOS-Preview-Build erstellen. Auf zwei iPhones prüfen, ob der WhatsApp-Link einmal erscheint, beim Empfänger in der vorgesehenen App-Variante öffnet und die Einladung angenommen werden kann. Die Einladungsseite im Browser ebenfalls prüfen.
