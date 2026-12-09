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

Veröffentlichter Commit: `ed587ca9e2722b29e0a3dd857363499b3fd078be`. Deployment: `dpl_DqBVyeMRSvW2oRHFPgoDehqrj4YJ`. Unverändertes altes Inventar: **1425** Quellen. Heutiger Gesamtumfang bei dieser Auswertung: **3152** Quellen.

| Sprache | Vergleichbar erforderlich | Vorher gültig | Nachher gültig | Vorher fehlerhaft | Nachher fehlerhaft | Vorher % | Nachher % |
|---|---:|---:|---:|---:|---:|---:|---:|
| en | 3077 | 2648 | 3077 | 429 | 0 | 86.0578 | 100 |
| de | 3077 | 1909 | 3077 | 1168 | 0 | 62.0409 | 100 |
| es | 3077 | 1451 | 3077 | 1626 | 0 | 47.1563 | 100 |
| fr | 3077 | 1439 | 3077 | 1638 | 0 | 46.7663 | 100 |
| pt | 3077 | 1440 | 3077 | 1637 | 0 | 46.7988 | 100 |
| it | 3077 | 1441 | 3077 | 1636 | 0 | 46.8313 | 100 |
| pl | 3077 | 1428 | 3077 | 1649 | 0 | 46.4088 | 100 |
| tr | 3077 | 1422 | 3077 | 1655 | 0 | 46.2138 | 100 |
| ru | 3077 | 1435 | 3077 | 1642 | 0 | 46.6363 | 100 |
| hr | 3077 | 1424 | 3077 | 1653 | 0 | 46.2788 | 100 |
| cs | 3077 | 1425 | 3077 | 1652 | 0 | 46.3113 | 100 |
| sk | 3077 | 1425 | 3077 | 1652 | 0 | 46.3113 | 100 |
| hu | 3077 | 1421 | 3077 | 1656 | 0 | 46.1813 | 100 |
| ro | 3077 | 1423 | 3077 | 1654 | 0 | 46.2463 | 100 |
| sr | 3077 | 1421 | 3077 | 1656 | 0 | 46.1813 | 100 |
| uk | 3077 | 1421 | 3077 | 1656 | 0 | 46.1813 | 100 |
| th | 3077 | 1421 | 3077 | 1656 | 0 | 46.1813 | 100 |
| zh | 3077 | 1449 | 3077 | 1628 | 0 | 47.0913 | 100 |
| vi | 3077 | 1450 | 3077 | 1627 | 0 | 47.1238 | 100 |

Abgrenzung:

- `comparable`: 3077 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `absent-historical-source`: 13 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `changed-source`: 2 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
- `other-network-document`: 10 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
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
| `original-terms-Markdown` | 29 | 0 |
| `original-untranslated-API-response` | 18 | 0 |
| `original-visible-asset` | 18 | 10 |
| `original-visible-literal` | 1 | 0 |

Fehler beim Laden oder Rekonstruieren historischer Quellen: **0**. Diese Zahl ist kein Test- oder Freigabeergebnis für eine Veröffentlichung.

Datenbankbeobachtung vom 2026-12-09: **205 Datensätze / 50 eindeutige Geschichten**. Sie ist weder an diesen Commit noch historisch an ein Netzwerk gebunden und bleibt außerhalb der Git-Baseline.

## Testnet

Veröffentlichter Commit: `cf6d644238d63ac3928d843165538bc13a0d67d0`. Deployment: `dpl_4BwHEDi2jR34FFKJy7riTHnPiGYq`. Unverändertes altes Inventar: **1380** Quellen. Heutiger Gesamtumfang bei dieser Auswertung: **3152** Quellen.

| Sprache | Vergleichbar erforderlich | Vorher gültig | Nachher gültig | Vorher fehlerhaft | Nachher fehlerhaft | Vorher % | Nachher % |
|---|---:|---:|---:|---:|---:|---:|---:|
| en | 3083 | 2656 | 3083 | 427 | 0 | 86.1499 | 100 |
| de | 3083 | 1914 | 3083 | 1169 | 0 | 62.0824 | 100 |
| es | 3083 | 1458 | 3083 | 1625 | 0 | 47.2916 | 100 |
| fr | 3083 | 1446 | 3083 | 1637 | 0 | 46.9024 | 100 |
| pt | 3083 | 1447 | 3083 | 1636 | 0 | 46.9348 | 100 |
| it | 3083 | 1448 | 3083 | 1635 | 0 | 46.9672 | 100 |
| pl | 3083 | 1435 | 3083 | 1648 | 0 | 46.5456 | 100 |
| tr | 3083 | 1429 | 3083 | 1654 | 0 | 46.351 | 100 |
| ru | 3083 | 1442 | 3083 | 1641 | 0 | 46.7726 | 100 |
| hr | 3083 | 1431 | 3083 | 1652 | 0 | 46.4158 | 100 |
| cs | 3083 | 1432 | 3083 | 1651 | 0 | 46.4483 | 100 |
| sk | 3083 | 1432 | 3083 | 1651 | 0 | 46.4483 | 100 |
| hu | 3083 | 1428 | 3083 | 1655 | 0 | 46.3185 | 100 |
| ro | 3083 | 1430 | 3083 | 1653 | 0 | 46.3834 | 100 |
| sr | 3083 | 1428 | 3083 | 1655 | 0 | 46.3185 | 100 |
| uk | 3083 | 1428 | 3083 | 1655 | 0 | 46.3185 | 100 |
| th | 3083 | 1428 | 3083 | 1655 | 0 | 46.3185 | 100 |
| zh | 3083 | 1456 | 3083 | 1627 | 0 | 47.2267 | 100 |
| vi | 3083 | 1457 | 3083 | 1626 | 0 | 47.2592 | 100 |

Abgrenzung:

- `comparable`: 3083 Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.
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
| `original-visible-asset` | 18 | 11 |
| `original-visible-literal` | 1 | 0 |

Fehler beim Laden oder Rekonstruieren historischer Quellen: **0**. Diese Zahl ist kein Test- oder Freigabeergebnis für eine Veröffentlichung.

Datenbankbeobachtung vom 2026-12-09: **205 Datensätze / 50 eindeutige Geschichten**. Sie ist weder an diesen Commit noch historisch an ein Netzwerk gebunden und bleibt außerhalb der Git-Baseline.

## Reproduktion und Grenzen

Aufruf aus dem Repository: `node --experimental-strip-types frontend/scripts/localization-baseline.mjs`.

Erforderlich sind die originalen Git-Objekte sowie die projektspezifischen Node-/esbuild-/TypeScript-Abhängigkeiten. Jeder extrahierte Blob wird gegen seine Git-Objektkennung geprüft. Die Auswertung verändert weder den Testnet-Arbeitsbaum noch die archivierten Legacy-Inventare. Temporäre Audit-Verzeichnisse werden anschließend entfernt.

Die verlustfrei komprimierten JSON-Dateien (`revalidated-*.json.gz`) enthalten die Hashes der angewendeten festen Prüfregeln, Quellorte, historische effektive Texte je Sprache, Fehlergründe, aktuelle Ergebnisse desselben Vergleichsumfangs und alle ausgeschlossenen IDs. Sie können mit gzip oder Node.js zlib gelesen werden; kein Eintrag wurde für die Speicherung gekürzt. Der Zustand „nachher“ ist der lokale Arbeitsstand zum angegebenen Erstellungszeitpunkt. Visuelle Geräteprüfungen, menschliche sprachliche Abnahme und eine spätere Veröffentlichung müssen getrennt nachgewiesen werden.

Ein Prozentsatz von 100 im vergleichbaren Teilumfang darf nicht als historische oder aktuelle Gesamtfreigabe ausgegeben werden. Maßgeblich bleibt zusätzlich das vollständige aktuelle Freigabeinventar mit seinen Tests und dokumentierten Einschränkungen.
