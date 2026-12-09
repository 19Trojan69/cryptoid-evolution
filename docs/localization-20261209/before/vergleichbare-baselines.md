# Vergleichbare Lokalisierungs-Baselines

Diese Auswertung ergänzt die unveränderten Ausgangsinventare. Sie lädt die ursprünglichen Kataloge und Funktionen aus den tatsächlich veröffentlichten Git-Commits in isolierten Audit-Verzeichnissen. Aktuelle Übersetzungswerte werden nicht in historische Prüfungen übernommen.

Die Spalte „vergleichbar“ enthält ausschließlich heute erforderliche Texte, deren unveränderter Ursprung und damaliger Ausgabepfad belegt sind. Der Nenner des alten, eingeschränkten Inventars ist kein Nachweis für den heutigen vollständigen Umfang. Nicht belegbare, neu eingeführte und zum anderen Netzwerk gehörende Texte stehen mit aufgelösten IDs außerhalb dieses Nenners.

## Prüfung der tatsächlichen historischen Ausgabe

- Die alte Admin-Hilfe erzwang Deutsch. Vorhandene Übersetzungen für andere Sprachen verbesserten diesen Ausgabepfad nicht.
- Die ursprüngliche Markdown-Komponente zeigte Nutzungsbedingungen auf Deutsch. Die Datenschutzerklärung erschien auf Deutsch beziehungsweise für alle anderen Sprachen auf Englisch. Zwei unvollständige deutsche Absätze sind als veralteter Inhalt gekennzeichnet.
- NFT-Geschichten aus dem Backend und Kapiteltitel wurden als englische Originale ausgegeben. Fehlende neue JSON-Manifeste werden deshalb nicht als erfundene historische Katalogfehler gezählt.
- Alle 789 gesprochenen Cue-Texte werden genau einmal gezählt, aber auf beiden damaligen Textpfaden geprüft: übersetzter DOM-Untertitel und englische Canvas-Laufschrift. Für die 18 nicht englischen Sprachen war der Canvas-Pfad unübersetzt. Das wird als fremdsprachiger Ausgabepfad ausgewiesen; die vorhandenen Untertitel werden nicht als fehlende Katalogwerte bezeichnet. Nur bestehende Sprecheraufnahmen und eingebettete Originalgrafik bleiben gesonderte Medien.
- Collection-Lore wird aus den damaligen öffentlichen Sprachpaketen und den damaligen Boss-/Schiffsfunktionen zusammengesetzt; Inline-Ausnahmen der ursprünglichen fünf Sprachen werden mitgeprüft.

## Mainnet

Veröffentlichter Commit: `ed587ca9e2722b29e0a3dd857363499b3fd078be`. Deployment: `dpl_DqBVyeMRSvW2oRHFPgoDehqrj4YJ`. Unverändertes altes Inventar: **1425** Quellen. Heutiger Gesamtumfang bei dieser Auswertung: **3204** Quellen.

| Sprache | Vergleichbar erforderlich | Vorher gültig | Nachher gültig | Vorher fehlerhaft | Nachher fehlerhaft | Vorher % | Nachher % |
|---|---:|---:|---:|---:|---:|---:|---:|
| en | 3139 | 2692 | 3139 | 447 | 0 | 85.7598 | 100 |
| de | 3139 | 1970 | 3139 | 1169 | 0 | 62.7588 | 100 |
| es | 3139 | 1494 | 3139 | 1645 | 0 | 47.5948 | 100 |
| fr | 3139 | 1482 | 3139 | 1657 | 0 | 47.2125 | 100 |
| pt | 3139 | 1483 | 3139 | 1656 | 0 | 47.2443 | 100 |
| it | 3139 | 1484 | 3139 | 1655 | 0 | 47.2762 | 100 |
| pl | 3139 | 1471 | 3139 | 1668 | 0 | 46.8621 | 100 |
| tr | 3139 | 1465 | 3139 | 1674 | 0 | 46.6709 | 100 |
| ru | 3139 | 1478 | 3139 | 1661 | 0 | 47.0851 | 100 |
| hr | 3139 | 1467 | 3139 | 1672 | 0 | 46.7346 | 100 |
| cs | 3139 | 1468 | 3139 | 1671 | 0 | 46.7665 | 100 |
| sk | 3139 | 1468 | 3139 | 1671 | 0 | 46.7665 | 100 |
| hu | 3139 | 1464 | 3139 | 1675 | 0 | 46.6391 | 100 |
| ro | 3139 | 1466 | 3139 | 1673 | 0 | 46.7028 | 100 |
| sr | 3139 | 1464 | 3139 | 1675 | 0 | 46.6391 | 100 |
| uk | 3139 | 1464 | 3139 | 1675 | 0 | 46.6391 | 100 |
| th | 3139 | 1464 | 3139 | 1675 | 0 | 46.6391 | 100 |
| zh | 3139 | 1492 | 3139 | 1647 | 0 | 47.5311 | 100 |
| vi | 3139 | 1493 | 3139 | 1646 | 0 | 47.5629 | 100 |

Abgrenzung:

- `comparable`: 3139 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `absent-historical-source`: 5 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `other-network-document`: 10 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `external-snapshot`: 50 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.

| Ausgabepfad der historischen Fehler | Englisch | Deutsch |
|---|---:|---:|
| `original-English-canvas-crawl` | 0 | 789 |
| `original-chapter-title` | 0 | 59 |
| `original-emergency-fallback` | 9 | 0 |
| `original-explicit-catalog` | 0 | 1 |
| `original-forced-admin-de` | 372 | 1 |
| `original-privacy-Markdown` | 0 | 4 |
| `original-raw-NFT-text` | 0 | 304 |
| `original-terms-Markdown` | 29 | 0 |
| `original-untranslated-API-response` | 18 | 0 |
| `original-visible-asset` | 18 | 11 |
| `original-visible-literal` | 1 | 0 |

Fehler beim Laden oder Rekonstruieren historischer Quellen: **0**. Diese Zahl ist kein Test- oder Freigabeergebnis für eine Veröffentlichung.

Datenbankbeobachtung vom 2026-12-09: **205 Datensätze / 50 eindeutige Geschichten**. Sie ist weder an diesen Commit noch historisch an ein Netzwerk gebunden und bleibt außerhalb der Git-Baseline.

## Testnet

Veröffentlichter Commit: `cf6d644238d63ac3928d843165538bc13a0d67d0`. Deployment: `dpl_4BwHEDi2jR34FFKJy7riTHnPiGYq`. Unverändertes altes Inventar: **1380** Quellen. Heutiger Gesamtumfang bei dieser Auswertung: **3204** Quellen.

| Sprache | Vergleichbar erforderlich | Vorher gültig | Nachher gültig | Vorher fehlerhaft | Nachher fehlerhaft | Vorher % | Nachher % |
|---|---:|---:|---:|---:|---:|---:|---:|
| en | 3073 | 2648 | 3073 | 425 | 0 | 86.1699 | 100 |
| de | 3073 | 1905 | 3073 | 1168 | 0 | 61.9915 | 100 |
| es | 3073 | 1451 | 3073 | 1622 | 0 | 47.2177 | 100 |
| fr | 3073 | 1439 | 3073 | 1634 | 0 | 46.8272 | 100 |
| pt | 3073 | 1440 | 3073 | 1633 | 0 | 46.8597 | 100 |
| it | 3073 | 1441 | 3073 | 1632 | 0 | 46.8923 | 100 |
| pl | 3073 | 1428 | 3073 | 1645 | 0 | 46.4692 | 100 |
| tr | 3073 | 1422 | 3073 | 1651 | 0 | 46.274 | 100 |
| ru | 3073 | 1435 | 3073 | 1638 | 0 | 46.697 | 100 |
| hr | 3073 | 1424 | 3073 | 1649 | 0 | 46.3391 | 100 |
| cs | 3073 | 1425 | 3073 | 1648 | 0 | 46.3716 | 100 |
| sk | 3073 | 1425 | 3073 | 1648 | 0 | 46.3716 | 100 |
| hu | 3073 | 1421 | 3073 | 1652 | 0 | 46.2415 | 100 |
| ro | 3073 | 1423 | 3073 | 1650 | 0 | 46.3065 | 100 |
| sr | 3073 | 1421 | 3073 | 1652 | 0 | 46.2415 | 100 |
| uk | 3073 | 1421 | 3073 | 1652 | 0 | 46.2415 | 100 |
| th | 3073 | 1421 | 3073 | 1652 | 0 | 46.2415 | 100 |
| zh | 3073 | 1449 | 3073 | 1624 | 0 | 47.1526 | 100 |
| vi | 3073 | 1450 | 3073 | 1623 | 0 | 47.1852 | 100 |

Abgrenzung:

- `comparable`: 3073 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `absent-historical-source`: 65 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `changed-source`: 2 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `other-network-document`: 14 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `external-snapshot`: 50 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.

| Ausgabepfad der historischen Fehler | Englisch | Deutsch |
|---|---:|---:|
| `original-English-canvas-crawl` | 0 | 789 |
| `original-chapter-title` | 0 | 59 |
| `original-emergency-fallback` | 9 | 0 |
| `original-explicit-catalog` | 0 | 1 |
| `original-forced-admin-de` | 354 | 1 |
| `original-privacy-Markdown` | 0 | 4 |
| `original-raw-NFT-text` | 0 | 304 |
| `original-terms-Markdown` | 25 | 0 |
| `original-untranslated-API-response` | 18 | 0 |
| `original-visible-asset` | 18 | 10 |
| `original-visible-literal` | 1 | 0 |

Fehler beim Laden oder Rekonstruieren historischer Quellen: **0**. Diese Zahl ist kein Test- oder Freigabeergebnis für eine Veröffentlichung.

Datenbankbeobachtung vom 2026-12-09: **205 Datensätze / 50 eindeutige Geschichten**. Sie ist weder an diesen Commit noch historisch an ein Netzwerk gebunden und bleibt außerhalb der Git-Baseline.

## Reproduktion und Grenzen

Aufruf aus dem Repository: `node --experimental-strip-types frontend/scripts/localization-baseline.mjs`.

Erforderlich sind die originalen Git-Objekte sowie die projektspezifischen Node-/esbuild-/TypeScript-Abhängigkeiten. Jeder extrahierte Blob wird gegen seine Git-Objektkennung geprüft. Die Auswertung verändert weder den Testnet-Arbeitsbaum noch die archivierten Legacy-Inventare. Temporäre Audit-Verzeichnisse werden anschließend entfernt.

Die verlustfrei komprimierten JSON-Dateien (`revalidated-*.json.gz`) enthalten die Hashes der angewendeten festen Prüfregeln, Quellorte, historische effektive Texte je Sprache, Fehlergründe, aktuelle Ergebnisse desselben Vergleichsumfangs und alle ausgeschlossenen IDs. Sie können mit gzip oder Node.js zlib gelesen werden; kein Eintrag wurde für die Speicherung gekürzt. Der Zustand „nachher“ ist der lokale Arbeitsstand zum angegebenen Erstellungszeitpunkt. Visuelle Geräteprüfungen, menschliche sprachliche Abnahme und eine spätere Veröffentlichung müssen getrennt nachgewiesen werden.

Ein Prozentsatz von 100 im vergleichbaren Teilumfang darf nicht als historische oder aktuelle Gesamtfreigabe ausgegeben werden. Maßgeblich bleibt zusätzlich das vollständige aktuelle Freigabeinventar mit seinen Tests und dokumentierten Einschränkungen.
