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

Elf gezielte Lifecycle-Regressionen prüfen unter anderem echte Kindprozesse mit
nie endendem Browserstart, Auswerten und Aufräumen. Diese müssen selbstständig mit
Status 1 enden und einen Fehlerbericht hinterlassen. Das beweist die begrenzte
Fehlerbehandlung, noch keinen erfolgreichen vollständigen Browserlauf.

Push und Pull-Request-Aktualisierung derselben Quellbranch teilen sich eine
Workflow-Gruppe. Ein neuer Lauf ersetzt einen veralteten oder doppelten Lauf;
die sechs Browserprofile und alle 114 Pflichtfälle bleiben erhalten.

Die vollständige Profilstufe erhält mit den zusätzlichen Beleg- und Audioprüfungen
45 Minuten, der gesamte Browserjob 55 Minuten einschließlich Installation und
Artefaktübertragung. Ein beobachteter WebKit-Runner benötigte bereits 121 Sekunden
für seinen englischen Smoke-Fall. Die Grenze je Sprachfall bleibt unverändert
bei 180 Sekunden; diese zusätzliche Gesamtzeit verlängert keinen hängenden Fall.

Für eine gezielte Vorprüfung lässt sich ausschließlich im Smoke-Modus mit
`CRYPTOID_BROWSER_SMOKE_LOCALE=fr` beispielsweise Französisch auswählen. Ohne
Angabe bleibt die Vorprüfung Englisch. Der vollständige Modus akzeptiert keine
Sprachauswahl und prüft weiterhin alle 19 Sprachen; Smoke-Berichte sind im
Gesamtprüfer grundsätzlich keine vollständigen Sprachnachweise.

## Tatsächliche Sprachauswahl und Eingabereihenfolge

Der Testnet-WebKit-Desktopfall für Slowakisch stürzte beim dritten Öffnen der
Sprachauswahl während Playwrights implizitem Scrollen ab. Die Ursache des
Browserabsturzes ist damit nicht bestimmt. Die bisherige Bedienfolge wartete
jedoch nicht auf den vorhandenen Scroll-/Fokus-Callback von `SystemSettings`.
Die Prüfung wartet nun auf den tatsächlich fokussierten Sprachabschnitt und
führt anschließend eine echte Mausbewegung und einen nativen Mausklick aus.

Vor dem Klick müssen der reale ARIA-Dialog, das Bedienelement und sämtliche
Vorfahren bis HTML sichtbar, verbunden und innerhalb ihrer Begrenzungen liegen.
Treffertest, stabile Geometrie nach dem unveränderten Hover-Effekt sowie feste
Dokument-/Panelpositionen werden protokolliert. Drei vertrauenswürdige Ereignisse
(`pointerdown`, `mousedown`, `click`) müssen das tatsächliche Bedienelement
erreichen. Alle drei Sprachwechselwege jedes Falls tragen diesen Nachweis;
der Gesamtprüfer validiert ihn erneut. Die getrennten Prüfregeln für native
`dialog`-Elemente bleiben unverändert.

Die folgende vollständige Runde erkannte außerdem einen um genau einen Pixel
versetzten ersten Messvergleich: Kroatisch in Mainnet/WebKit-Querformat und
Tschechisch in Testnet/Chromium-Querformat. Nur die Schaltfläche bewegte sich;
Dokument, Panel, Fokus und alle anderen Vorfahren blieben unverändert. Der
vorhandene Hover-Effekt konnte schon beim Öffnen der Einstellungen unter dem
bestehenden Mauszeiger beginnen. Deshalb wartet der Prüfer diesen tatsächlichen
endlichen Übergang auch vor der ersten Geometrieaufnahme ab. Die strengen
Stabilitätsbedingungen werden nicht gelockert.

## Präzisierter Scrollbefund

Im anschließenden [Testnet-Lauf 48316665904](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48316665904)
bestand Englisch; der deutsche Chromium-Hochformatfall wurde nach 180 Sekunden
begrenzt beendet. Bis dahin waren alle zehn Galaxieregionen, vier Stationsdialoge,
die 320-Pixel-Prüfung und 47 Positionen des tatsächlichen Galaxiescrollers ohne
Layoutfehler geprüft. Der folgende `Locator.evaluate`-Aufruf blieb offen. Der
englische Fall hatte denselben Scrollbereich mit 96 Positionen vollständig geprüft.
Das neue Zeitlimit machte damit einen zuvor nicht zugeordneten Hänger lokalisierbar.

Der Befund unterscheidet noch nicht zwischen dem Scrollsetter im Browser und den
zusätzlichen ElementHandle-/Protokollaufrufen von `Locator.evaluate`. Es wurde kein
Produktfehler der Spielmechanik oder der deutschen Übersetzungen daraus abgeleitet.

Die nachfolgende Prüferkorrektur verwendet pro Scrollposition einen synchronen
`page.evaluate`-Aufruf mit dem bereits markierten, verbundenen DOM-Element. Sie
kontrolliert den tatsächlich erreichten Offset und die Abmessungen. Alle geplanten
Scrollpositionen und anschließenden Layoutprüfungen bleiben erhalten. Bereich,
Index, Sollposition sowie Setzen und Messen werden getrennt protokolliert; jeder
Fehler erhält seinen eigenen Stack. Fehlende oder abgetrennte Ziele und unpassende
Positionsrückmeldungen ergeben Fehler statt ausgelassener Prüfschritte.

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

Diese zusätzliche Prüfung fand auf Testnet einen tatsächlichen Überlauf bei den
langen Einzelwörtern `Скорострельность` und `Fegyverfejlesztés`. Die Audioschaltflächen
erlauben deshalb nun einen notwendigen Umbruch innerhalb eines zu langen Wortes
(`overflow-wrap: anywhere`) und besitzen keine erzwungene Mindestbreite des Inhalts.
Die CSS-Regel ist auf die direkten Audioschaltflächen des Testnet-Adminbereichs
beschränkt. Ein erneuter vollständiger Browsernachweis muss diese Korrektur prüfen.

## Nachfolgender Befund bei verzögert dargestellten Galaxieregionen

Der nächste [Mainnet-Lauf 48326124075](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48326124075)
erfasste weitere Zeitüberschreitungen: Spanisch im Chromium-Querformat blieb an
Position 63 bei `scrollTop=15120`, Tschechisch im Hochformat an Position 46 bei
`scrollTop=26220`. Die jeweiligen Scroll-Rücklesewerte waren bereits korrekt;
offen war die anschließende Layoutmessung. Im
[Testnet-Lauf 48326128603](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48326128603)
blieb Polnisch im Hochformat an Position 18 bei `scrollTop=9234` innerhalb des
vorgeschalteten Beruhigungsschritts offen. Diese Unterschiede werden beibehalten.
Die bisherigen Berichte enthalten keine Startzeit jedes einzelnen Messaufrufs;
aus ihnen allein lässt sich eine lange Einzelmessung nicht sicher von kumulierter
Verlangsamung unterscheiden.

Die Sichtbarkeitsprüfung las bisher zuerst die Geometrie aller Kandidaten und
prüfte erst danach deren Sichtbarkeit. Das kann bei den vorhandenen
`content-visibility: auto`-Regionen unnötige Darstellung erzwingen.
[Chromiums Dokumentation](https://web.dev/articles/content-visibility) beschreibt
diese Einschränkung; die
[CSSOM-Schnittstelle](https://drafts.csswg.org/cssom-view/#dom-element-checkvisibility)
bietet dafür die Prüfung `contentVisibilityAuto`. Die genaue native Ursache der
beobachteten Zeitüberschreitungen ist dadurch noch nicht bewiesen.

Die native Sichtbarkeitsabfrage erfolgt nun vor jeder Kandidatengeometrie und
wird an jeder Scrollposition erneut ausgeführt. Die bisherige Prüfung von
Text-Ranges, Vorfahren-Clips und sämtlichen Scrollintervallen bleibt erhalten.
Ein zusätzlicher sechster Browser-Kontrollfall weist zunächst native
Darstellungsauslassung ohne Abmessungszugriffe auf die ausgelassenen Inhalte nach.
Nach einem echten Mausrad-Scroll müssen dieselben Texte gemessen werden:
ein unbeschnittener Kontrolltext bleibt fehlerfrei, abgeschnittene Texte und
gemalter Text unter `display: contents` müssen korrekt erkannt werden.
Der Gesamtprüfer kontrolliert die Sichtbarkeitswerte, Eingabeereignisse,
Scrollpositionen, Zugriffszähler und konkreten Glyphenbegrenzungen erneut.

Jede Scanmessung protokolliert außerdem Beginn, Ende und Dauer der ursprünglichen
Schritte Schriftbereitschaft, endliche Übergänge, zwei Animationsframes und
eigentliche DOM-Messung. Ein noch offener Aufruf darf keine abgeschlossene
Messung melden. Die Grenzen je Sprachfall und der Umfang der 114 Pflichtfälle
bleiben unverändert.

## Abnahmegrenze

Erst sechs vollständige Berichte desselben Quellcommits ergeben pro Netz
19 Sprachen × drei Ansichten × zwei Browser = 114 erfolgreiche Fälle. Fehlende,
doppelte, veraltete oder fehlgeschlagene Fälle verhindern die Freigabe. Die
Prüfung verwendet Originalgrafiken und nachweisbar originale Schriftantworten.

Diese Browsernachweise betreffen die isolierte Fixture. Sie ersetzen keine
physische iPhone-/Android-Prüfung, keinen echten Pi-Browser-Login und keine
vollständige gespielte Kampagne. Eine Veröffentlichung auf den produktiven
Mainnet- oder Testnet-Adressen ist ein eigener, ausdrücklich freizugebender Schritt.
