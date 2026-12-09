# Lokalisierung aller 19 Sprachen – Prüfunterlagen

Dieses Verzeichnis enthält die nachvollziehbaren Quellen, Inventare und Prüfergebnisse
der Überarbeitung vom 9. Dezember 2026. Es dokumentiert technische Textvollständigkeit,
Laufzeitverhalten, ursprüngliche Veröffentlichungen und ausdrücklich auch die Grenzen
der Abnahme. Ein erfolgreicher Build allein ist keine vollständige visuelle Abnahme.

Die nach der Unterbrechung wiederhergestellten Quellen, die bisherigen Browserabbrüche
und die ergänzte Prüfung der echten Adminansichten beschreibt
[BROWSER_RECOVERY.md](BROWSER_RECOVERY.md).

## Verbindlicher Umfang

Aktiv sind genau `en`, `de`, `es`, `fr`, `pt`, `it`, `pl`, `tr`, `ru`, `hr`, `cs`, `sk`,
`hu`, `ro`, `sr`, `uk`, `th`, `zh` und `vi`. `zh` steht für vereinfachtes Chinesisch
und wird im Dokument als `zh-Hans` ausgezeichnet. Weitere vorbereitete Kataloge
werden nicht aktiviert.

Die technische Architektur, Quellenrevisionen, eng begrenzten Ausnahmen und
Prüfbefehle beschreibt [QUALITY_GATES.md](QUALITY_GATES.md). Die getrennte
Medienbewertung steht in [MEDIEN.md](MEDIEN.md), mit konkreten Dateipfaden und
Git-Prüfsummen in [media-inventory.json](media-inventory.json).

## Veröffentlichte Ausgangsversionen

| Netzwerk | Ausgangscommit | Deployment |
|---|---|---|
| Mainnet | `ed587ca9e2722b29e0a3dd857363499b3fd078be` | `dpl_DqBVyeMRSvW2oRHFPgoDehqrj4YJ` |
| Testnet | `cf6d644238d63ac3928d843165538bc13a0d67d0` | `dpl_4BwHEDi2jR34FFKJy7riTHnPiGYq` |

Die Domain-, Branch- und Projektnachweise stehen in
[before/deployments.json](before/deployments.json). Der Standardbranch `main`
ist nicht mit dem veröffentlichten Mainnet gleichgesetzt worden. Die Netze
erhalten getrennte Änderungen auf Grundlage ihrer tatsächlichen Versionen.

## Vorher und nachher richtig vergleichen

`before/mainnet-inventory.json`, `before/testnet-inventory.json` und
`before/working-inventory.json` bewahren die ursprünglichen Inventarausgaben.
Der damalige Prüfumfang war unvollständig. Seine grünen Ergebnisse für fünf
Sprachen werden nicht nachträglich als Abnahme aller 19 Sprachen interpretiert.

Die erweiterten historischen Berichte `before/revalidated-mainnet.json.gz` und
`before/revalidated-testnet.json.gz` führen die tatsächlich damaligen Kataloge und
Laufzeitfunktionen aus den jeweiligen Git-Commits aus. Sie verwenden keine
heutigen Übersetzungen für das Vorher-Ergebnis. Gemeinsame Quellen, neu hinzugefügte
Quellen, geänderte Formulierungen, Netzunterschiede und zeitlich nicht rückwirkend
belegbare Datenbankgeschichten sind getrennt ausgewiesen. Die Methoden- und
Zahlenübersicht steht in
[before/vergleichbare-baselines.md](before/vergleichbare-baselines.md).

Die aktuellen vollständigen Inventare liegen unter `after/`. Jeder Fehler ist
auf Originaltext, Quellsprache und Datei aufgelöst. `combinedCoverage` beschreibt
die Summe zentraler UI-Texte und zusätzlicher Textdomänen. Sie ist kein Wortzähler
und keine Behauptung, jedes Konto oder jeden Bildschirmzustand live geöffnet zu haben.

## Tests und geschützte Funktionen

Die Protokolle unter `test-recovery/` unterscheiden den vollständigen bestehenden
Frontend-Lauf von später hinzugefügten gezielten Prüfungen. Historische Regressionen
verwenden authentische Git-Blobs und dokumentierte, eng begrenzte
Darstellungsänderungen. Audio, Gameplay, Zahlungen, Preise, NFT-Auflagen und
Netzwerkgrenzen werden nicht für einen grünen Test künstlich vereinfacht.

Der CI-Workflow `Mandatory localization in all 19 languages` prüft die 19-Sprachen-
Pflicht, Quellenrevisionen und Negativmutationen. Seine Browserjobs speichern
Screenshots und maschinenlesbare Ergebnisse für Chromium und WebKit, jeweils
mit Hochformat, Querformat und Desktop. Sie verwenden echte Komponenten mit
synthetischen Lesedaten. Reale API-Anfragen und Schreibzugriffe sind blockiert.

Die Browserartefakte dokumentieren ihre Grenzen ausdrücklich: Emulation ist keine
physische iPhone-/Android-Prüfung und kein echter Pi-Browser-Anmeldevorgang.
Statische Fixture-Prüfungen werden nicht als ausgeführte Browserprüfungen gezählt.

## Veröffentlichungsstatus

Die neuen Prüf-Branches deaktivieren automatische Vercel-Gitdeployments. Ein Draft-PR
oder eine geschützte Preview ist keine Veröffentlichung auf den aktiven Domains.
Die endgültige Netz-/Commit-/PR-/Deployment-Zuordnung und die verbleibenden
Abnahmepunkte werden im Abschlussbericht dokumentiert.

Die vollständigen historischen JSON-Berichte sind verlustfrei als `.json.gz` gespeichert. Die entpackten Bytes bleiben identisch; Prüfsummen und Größen stehen in `before/compressed-baselines.json` (im selben Verzeichnis: `compressed-baselines.json`).
