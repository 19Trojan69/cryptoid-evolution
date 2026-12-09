# Fortsetzung der Browserprüfung am 9. Dezember 2026

## Wiederhergestellter Arbeitsstand

Die ältere lokale Sicherungsdatei war nach der Unterbrechung nicht mehr verfügbar.
Die Arbeit wird von den inzwischen auf GitHub vorhandenen, weiter fortgeschrittenen
Lokalisierungsständen fortgesetzt:

| Netz | Wiederhergestellter Commit | Bestehender Entwurf |
| --- | --- | --- |
| Mainnet | `7424960f82b71bf80904f0c687af6fd6e240f492` | [PR 214](https://github.com/19Trojan69/cryptoid-evolution/pull/214) |
| Testnet | `1152e2a860c8f3ee59868b89a182d46cd9de2497` | [PR 215](https://github.com/19Trojan69/cryptoid-evolution/pull/215) |

Diese Stände enthalten bereits die zuvor offenen Zahlungs- und Audiotexte. Eine
direkte Prüfung der wirksamen Übersetzungsfunktionen ergab 798 gültige Beobachtungen
für 30 Beschriftungen und 12 Status-/Ersatzwerte in allen 19 Sprachen, ohne
Laufzeitrückfall. Die Prüfung berücksichtigt die abschließenden redaktionellen
Korrekturen; einzelne unvollständige Teilkataloge sind keine eigenständige Aussage
über den tatsächlich angezeigten Text.

## Warum die bisherigen Browserberichte nicht vollständig waren

Die Lokalisierungs- und Build-Jobs der wiederhergestellten Stände waren erfolgreich.
Keiner der vier zugehörigen Browserläufe ergab eine vollständige Freigabe:

| Lauf | Vollständig erfolgreiche Profile | Fehlende Nachweise |
| --- | --- | --- |
| [Mainnet Push 48289055464](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48289055464) | 4 von 6 | Chromium Hochformat unterbrochen, WebKit Querformat abgestürzt |
| [Mainnet PR 48289065552](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48289065552) | 5 von 6 | Chromium Hochformat unterbrochen |
| [Testnet Push 48289103460](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48289103460) | 5 von 6 | Chromium Hochformat unterbrochen |
| [Testnet PR 48289117663](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48289117663) | 4 von 6 | Chromium Hochformat unterbrochen, WebKit Querformat abgestürzt |

Der gespeicherte Prüfschritt `boot` lag bei den hängenden Fällen nur am Anfang des
Falls vor. Er identifizierte nicht die tatsächliche Hängestelle, weil spätere
Phasen nur im Arbeitsspeicher aktualisiert wurden. Die WebKit-Abstürze waren
dagegen als `Target crashed` beim dritten Öffnen der Sprachauswahl aufgezeichnet.
Ein Speicherüberlauf oder ein bestimmter Produktfehler wurde daraus nicht bewiesen.

## Begrenzte und nachvollziehbare Prüfläufe

Jeder vollständige Sprachfall erhält einen eigenen Browserprozess. Hilfskontexte
für echte Mausrad-/Tastaturprüfungen und die beiden Wrapper-Seiten gehören zum selben
Fall. Vite und der Cache der unveränderten Originalschriftdateien bleiben gemeinsam.

Ein Zeitlimit im Node-Prozess umfasst Browserstart, Prüfung, Fehlerdiagnose und
Aufräumen: 180 Sekunden pro Fall, fünf Sekunden für zusätzliche Fehlerdiagnosen
und zehn Sekunden für das Schließen. Das Zeitlimit hängt nicht vom JavaScript des
geprüften Browserfensters ab. Ein dauerhaft hängender Vorgang speichert einen
Fehler und beendet den Prozess mit einem Fehlercode. Es gibt keinen automatischen
Wiederholungsversuch, der einen fehlgeschlagenen Fall nachträglich als bestanden
ausgibt.

`progress.json` enthält den aktuellen Prüfschritt. `results.json` wird bei jedem
Fehler vor weiteren Zugriffen auf das beschädigte Fenster sowie nach abgeschlossenen
Fällen gespeichert. Ein Absturz oder unerwartetes Trennen des Browsers bleibt ein
Fehler. Die fünf bisherigen Negativkontrollen bleiben verpflichtend und laufen in
separat begrenzten Browserabschnitten.

Zehn gezielte Lifecycle-Regressionen prüfen unter anderem echte Kindprozesse mit
nie endendem Browserstart, Auswerten und Aufräumen. Diese müssen selbstständig mit
Status 1 enden und einen Fehlerbericht hinterlassen. Das beweist die begrenzte
Fehlerbehandlung, noch keinen erfolgreichen vollständigen Browserlauf.

Push und Pull-Request-Aktualisierung derselben Quellbranch teilen sich eine
Workflow-Gruppe. Ein neuer Lauf ersetzt einen veralteten oder doppelten Lauf;
die sechs Browserprofile und alle 114 Pflichtfälle bleiben erhalten.

Für eine gezielte Vorprüfung lässt sich ausschließlich im Smoke-Modus mit
`CRYPTOID_BROWSER_SMOKE_LOCALE=fr` beispielsweise Französisch auswählen. Ohne
Angabe bleibt die Vorprüfung Englisch. Der vollständige Modus akzeptiert keine
Sprachauswahl und prüft weiterhin alle 19 Sprachen; Smoke-Berichte sind im
Gesamtprüfer grundsätzlich keine vollständigen Sprachnachweise.

## Tatsächliche Admin-Oberflächen

Die Fixture mountet jetzt die echte `AdminPage` für Zahlungsbelege und, ausschließlich
im Testnet, für Audioprüfungen. Der Produktionszugang wird nicht geändert. Ein
synthetischer Besitzer und seine Belege existieren nur im flüchtigen GET-Adapter
der Fixture. Nicht lesende Anfragen und unerwartete Admin-Endpunkte werden abgewiesen.

Mainnet prüft seine beiden sichtbaren Netzfilter, drei Belegzustände und alle
31 Detailfelder. Testnet prüft drei Netzfilter, vier repräsentative Belege und
alle 25 Detailfelder. Enthalten sind bestätigte, offene und stornierte Vorgänge,
vorhandene und fehlende Werte sowie Testzahlungen und unbekannte Netzangaben.
Beschriftungen, formatierte Werte und Ersatztexte werden mit den tatsächlich
gerenderten Definitionslisten verglichen.

Die 17 Testnet-Audioschaltflächen werden ohne Wiedergabe geprüft. Die Prüfung
vergleicht jeden Text mit der gewählten Sprache und misst die tatsächlichen
Textrechtecke innerhalb der jeweiligen Schaltfläche. Das Hochformat enthält
zusätzlich eine Breite von 320 CSS-Pixeln. Eine bloße Aussage `passed: true`
ersetzt diese Beobachtungen nicht: Der Gesamtprüfer verlangt die Netz-, Beleg-,
Text- und Geometrienachweise ausdrücklich.

## Abnahmegrenze

Erst sechs vollständige Berichte desselben Quellcommits ergeben pro Netz
19 Sprachen × drei Ansichten × zwei Browser = 114 erfolgreiche Fälle. Fehlende,
doppelte, veraltete oder fehlgeschlagene Fälle verhindern die Freigabe. Die
Prüfung verwendet Originalgrafiken und nachweisbar originale Schriftantworten.

Diese Browsernachweise betreffen die isolierte Fixture. Sie ersetzen keine
physische iPhone-/Android-Prüfung, keinen echten Pi-Browser-Login und keine
vollständige gespielte Kampagne. Eine Veröffentlichung auf den produktiven
Mainnet- oder Testnet-Adressen ist ein eigener, ausdrücklich freizugebender Schritt.
