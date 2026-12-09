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

Veröffentlichter Commit: `ed587ca9e2722b29e0a3dd857363499b3fd078be`. Deployment: `dpl_DqBVyeMRSvW2oRHFPgoDehqrj4YJ`. Unverändertes altes Inventar: **1425** Quellen. Heutiger Gesamtumfang bei dieser Auswertung: **3174** Quellen.

| Sprache | Vergleichbar erforderlich | Vorher gültig | Nachher gültig | Vorher fehlerhaft | Nachher fehlerhaft | Vorher % | Nachher % |
|---|---:|---:|---:|---:|---:|---:|---:|
| en | 3109 | 2680 | 3109 | 429 | 0 | 86.2014 | 100 |
| de | 3109 | 1951 | 3109 | 1158 | 0 | 62.7533 | 100 |
| es | 3109 | 1494 | 3109 | 1615 | 0 | 48.054 | 100 |
| fr | 3109 | 1482 | 3109 | 1627 | 0 | 47.6681 | 100 |
| pt | 3109 | 1481 | 3109 | 1628 | 0 | 47.6359 | 100 |
| it | 3109 | 1482 | 3109 | 1627 | 0 | 47.6681 | 100 |
| pl | 3109 | 1469 | 3109 | 1640 | 0 | 47.2499 | 100 |
| tr | 3109 | 1463 | 3109 | 1646 | 0 | 47.0569 | 100 |
| ru | 3109 | 1478 | 3109 | 1631 | 0 | 47.5394 | 100 |
| hr | 3109 | 1465 | 3109 | 1644 | 0 | 47.1213 | 100 |
| cs | 3109 | 1466 | 3109 | 1643 | 0 | 47.1534 | 100 |
| sk | 3109 | 1466 | 3109 | 1643 | 0 | 47.1534 | 100 |
| hu | 3109 | 1464 | 3109 | 1645 | 0 | 47.0891 | 100 |
| ro | 3109 | 1466 | 3109 | 1643 | 0 | 47.1534 | 100 |
| sr | 3109 | 1464 | 3109 | 1645 | 0 | 47.0891 | 100 |
| uk | 3109 | 1464 | 3109 | 1645 | 0 | 47.0891 | 100 |
| th | 3109 | 1464 | 3109 | 1645 | 0 | 47.0891 | 100 |
| zh | 3109 | 1492 | 3109 | 1617 | 0 | 47.9897 | 100 |
| vi | 3109 | 1493 | 3109 | 1616 | 0 | 48.0219 | 100 |

Abgrenzung:

- `comparable`: 3109 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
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
| `original-visible-literal` | 1 | 0 |

Fehler beim Laden oder Rekonstruieren historischer Quellen: **0**. Diese Zahl ist kein Test- oder Freigabeergebnis für eine Veröffentlichung.

Datenbankbeobachtung vom 2026-12-09: **205 Datensätze / 50 eindeutige Geschichten**. Sie ist weder an diesen Commit noch historisch an ein Netzwerk gebunden und bleibt außerhalb der Git-Baseline.

## Testnet

Veröffentlichter Commit: `cf6d644238d63ac3928d843165538bc13a0d67d0`. Deployment: `dpl_4BwHEDi2jR34FFKJy7riTHnPiGYq`. Unverändertes altes Inventar: **1380** Quellen. Heutiger Gesamtumfang bei dieser Auswertung: **3122** Quellen.

| Sprache | Vergleichbar erforderlich | Vorher gültig | Nachher gültig | Vorher fehlerhaft | Nachher fehlerhaft | Vorher % | Nachher % |
|---|---:|---:|---:|---:|---:|---:|---:|
| en | 3053 | 2644 | 3053 | 409 | 0 | 86.6033 | 100 |
| de | 3053 | 1895 | 3053 | 1158 | 0 | 62.0701 | 100 |
| es | 3053 | 1458 | 3053 | 1595 | 0 | 47.7563 | 100 |
| fr | 3053 | 1446 | 3053 | 1607 | 0 | 47.3632 | 100 |
| pt | 3053 | 1445 | 3053 | 1608 | 0 | 47.3305 | 100 |
| it | 3053 | 1446 | 3053 | 1607 | 0 | 47.3632 | 100 |
| pl | 3053 | 1433 | 3053 | 1620 | 0 | 46.9374 | 100 |
| tr | 3053 | 1427 | 3053 | 1626 | 0 | 46.7409 | 100 |
| ru | 3053 | 1442 | 3053 | 1611 | 0 | 47.2322 | 100 |
| hr | 3053 | 1429 | 3053 | 1624 | 0 | 46.8064 | 100 |
| cs | 3053 | 1430 | 3053 | 1623 | 0 | 46.8392 | 100 |
| sk | 3053 | 1430 | 3053 | 1623 | 0 | 46.8392 | 100 |
| hu | 3053 | 1428 | 3053 | 1625 | 0 | 46.7737 | 100 |
| ro | 3053 | 1430 | 3053 | 1623 | 0 | 46.8392 | 100 |
| sr | 3053 | 1428 | 3053 | 1625 | 0 | 46.7737 | 100 |
| uk | 3053 | 1428 | 3053 | 1625 | 0 | 46.7737 | 100 |
| th | 3053 | 1428 | 3053 | 1625 | 0 | 46.7737 | 100 |
| zh | 3053 | 1456 | 3053 | 1597 | 0 | 47.6908 | 100 |
| vi | 3053 | 1457 | 3053 | 1596 | 0 | 47.7236 | 100 |

Abgrenzung:

- `comparable`: 3053 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `absent-historical-source`: 5 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `other-network-document`: 14 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `external-snapshot`: 50 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.

| Ausgabepfad der historischen Fehler | Englisch | Deutsch |
|---|---:|---:|
| `original-English-canvas-crawl` | 0 | 789 |
| `original-chapter-title` | 0 | 59 |
| `original-emergency-fallback` | 9 | 0 |
| `original-explicit-catalog` | 0 | 1 |
| `original-forced-admin-de` | 356 | 1 |
| `original-privacy-Markdown` | 0 | 4 |
| `original-raw-NFT-text` | 0 | 304 |
| `original-terms-Markdown` | 25 | 0 |
| `original-untranslated-API-response` | 18 | 0 |
| `original-visible-literal` | 1 | 0 |

Fehler beim Laden oder Rekonstruieren historischer Quellen: **0**. Diese Zahl ist kein Test- oder Freigabeergebnis für eine Veröffentlichung.

Datenbankbeobachtung vom 2026-12-09: **205 Datensätze / 50 eindeutige Geschichten**. Sie ist weder an diesen Commit noch historisch an ein Netzwerk gebunden und bleibt außerhalb der Git-Baseline.

## Reproduktion und Grenzen

Aufruf aus dem Repository: `node --experimental-strip-types frontend/scripts/localization-baseline.mjs`.

Erforderlich sind die originalen Git-Objekte sowie die projektspezifischen Node-/esbuild-/TypeScript-Abhängigkeiten. Jeder extrahierte Blob wird gegen seine Git-Objektkennung geprüft. Die Auswertung verändert weder den Testnet-Arbeitsbaum noch die archivierten Legacy-Inventare. Temporäre Audit-Verzeichnisse werden anschließend entfernt.

Die JSON-Dateien enthalten die Hashes der angewendeten festen Prüfregeln, Quellorte, historische effektive Texte je Sprache, Fehlergründe, aktuelle Ergebnisse desselben Vergleichsumfangs und alle ausgeschlossenen IDs. Der Zustand „nachher“ ist der lokale Arbeitsstand zum angegebenen Erstellungszeitpunkt. Visuelle Geräteprüfungen, menschliche sprachliche Abnahme und eine spätere Veröffentlichung müssen getrennt nachgewiesen werden.

Ein Prozentsatz von 100 im vergleichbaren Teilumfang darf nicht als historische oder aktuelle Gesamtfreigabe ausgegeben werden. Maßgeblich bleibt zusätzlich das vollständige aktuelle Freigabeinventar mit seinen Tests und dokumentierten Einschränkungen.

Die vollständigen historischen JSON-Berichte sind verlustfrei als `.json.gz` gespeichert. Die entpackten Bytes bleiben identisch; Prüfsummen und Größen stehen in `before/compressed-baselines.json` (im selben Verzeichnis: `compressed-baselines.json`).
