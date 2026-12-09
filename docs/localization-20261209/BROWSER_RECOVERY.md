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
bestehenden Mauszeiger beginnen. Das daraufhin ergänzte Warten auf endliche
Übergänge genügte nicht: Im [Testnet-Lauf 48335587151](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48335587151)
verschob sich die Schaltfläche in elf Chromium-Querformatfällen weiterhin um
exakt einen Pixel, obwohl jeweils keine laufende Übergangsanimation vorhanden war.

Die Prüfung kontrolliert deshalb zunächst das echte Bedienelement vollständig
und bewegt dann den nativen Mauszeiger an eine gemessene Viewportecke außerhalb
der Schaltfläche. Ein vertrauenswürdiges `pointermove`-Ereignis muss diese Position
bestätigen. Nach nativen Animationsframes und gegebenenfalls tatsächlich laufenden
endlichen Übergängen muss `:hover` beendet sein. Dokumentposition, Panelposition,
Viewport und der vom Produkt gesetzte Fokus müssen erhalten bleiben.

Erst danach beginnen die ursprünglichen Stabilitätsmessungen. Die anschließende
Mausbewegung auf die Schaltfläche und ihr vorhandener Hover-Effekt bleiben Teil
der Prüfung; die Grenze von 0,5 CSS-Pixeln für stabile Beobachtungen wird nicht
geändert. Der Gesamtprüfer verlangt die zusätzlichen Positions-, Ereignis- und
Reihenfolgenachweise. Eine gezielte Regression reproduziert die verzögerte
Ein-Pixel-Verschiebung ohne laufende Animation und prüft den korrigierten Ablauf.
Ein vollständiger neuer Browsernachweis bleibt erforderlich.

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

## Verbliebener Chromium-Hänger nach der Sichtbarkeitskorrektur

Der [Mainnet-Lauf 48335573590](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48335573590)
blieb im englischen Chromium-Hochformatfall bei Galaxieposition 21 mit
`scrollTop=11970` hängen. Die neuen Zeitstempel grenzen den Befund ein: Schrift,
endliche Übergänge und zwei Animationsframes waren abgeschlossen. Der einzelne
Aufruf der synchronen DOM-Messung blieb anschließend 163,699 Sekunden offen, bis
die unveränderte Fallgrenze den Fehler beendete. Die vorherigen 21 Positionen
hatten ihre Messungen abgeschlossen. Damit ist dieser Fall keine bloße Addition
vieler langsam abgeschlossener Messungen.

Im zeitgleichen Testnet-Lauf bestanden zunächst 16 Chromium-Hochformatsprachen.
Thai blieb bei Position 87 mit `scrollTop=45675` bereits im synchronen
Scrollsetter-/Rückleseaufruf offen. Die vorherige Layoutmessung dauerte elf
Millisekunden. Diese Hängestelle ist von der Mainnet-DOM-Messung zu unterscheiden.

Die Sichtbarkeitskorrektur und ihre native Negativkontrolle belegen erhaltene
Glyphenprüfung, aber keine vollständige Behebung dieser Hänger. Weitere Diagnose
muss den tatsächlich offenen nativen Zugriff und den Browserprozess beobachten.
Ein erfolgreicher einzelner Diagnoselauf ersetzt keinen fehlgeschlagenen
vollständigen Lauf; Fehlerberichte und die bisherigen Abnahmebedingungen bleiben
erhalten.

## Begrenzte Diagnose für weitere echte Scanfehler

Zwei getrennte, ausdrücklich als Diagnose markierte Einzelversuche reproduzierten
die neuen Chromium-Hänger nicht: Mainnet/Englisch prüfte alle 87 Positionen,
Testnet/Thai alle 94. Beobachter an der zuvor betroffenen Messung beziehungsweise
am unveränderten Scrollsetter zeigten dort kurze abgeschlossene Zugriffe. Diese
Ergebnisse ersetzen die fehlgeschlagenen Gesamtläufe nicht.

Der reguläre Chromium-Prüfer zeichnet deshalb während des tatsächlichen
Galaxiescans eine begrenzte Browserprozess-Ringspur auf. Er verwendet nur
`devtools.timeline` und `disabled-by-default-devtools.timeline.stack` mit einem
Puffer von 8 MiB. Die DOM-Funktionen, Scrollpositionen, Schriftprüfung und
sämtlichen Layoutbedingungen bleiben unverändert. Begleitende Prozessdaten
enthalten CPU-Zähler, Speicherwerte und Wartezustände, keine Befehlszeilen oder
Umgebungswerte.

Ein Prüfschritt, der nach fünf Sekunden noch offen ist, löst nur einen
Diagnosehinweis aus. Zuerst werden die Hostdaten atomar gespeichert, danach wird
die Spur unabhängig vom DOM mit einer eigenen kurzen Grenze angefordert. Die
bestehende 180-Sekunden-Fallgrenze bleibt zuständig für Fehler und Prozessende.
Ein Fehler bei der Diagnose darf den ursprünglichen Fehler nicht ersetzen.
Normale abgeschlossene Scans verwerfen die Rohspur; langsame oder fehlgeschlagene
Scans bewahren sie beziehungsweise den genauen Aufnahmefehler.

Die Auswertung zählt tatsächlich vorhandene Layout-Ereignisse und Aufrufstapel.
Sie behauptet weder vollständige Aufrufstapel noch einen bestimmten nativen
DOM-Knoten, wenn der Trace diese Information nicht enthält. Das Verhalten eines
permanent blockierten nativen Renderers ist durch eine kurz begrenzte synthetische
Kontrolle allein nicht nachgewiesen.

## Gezielte native Nachweise der neuen Prüferänderungen

Die unabhängige Prüfung der tatsächlichen Einstellungen besteht für Tschechisch
in Chromium-Querformat auf Testnet-Commit `862c2b7` und für Kroatisch in
WebKit-Querformat auf Mainnet-Commit `01d8107`. Beide prüfen jeweils alle drei
originalen Sprachwechselwege einschließlich Originalschriften, Neuladen,
Sprachpräferenz, Home-/Picker-Scrollmessungen und vertrauenswürdiger nativer
Eingabe. Der tschechische erste Weg zeigt den ursprünglichen Zustand konkret:
vor der Zeigerbewegung `:hover=true` und `top=266.25`, danach `:hover=false` und
stabile `top=267.25`; das anschließende beabsichtigte Hover endet stabil bei
`top=266.25`. Die Fehlerpfadkorrektur zur Listener-Bereinigung liegt zeitlich
nach diesem tschechischen Nachweis; der kroatische Nachweis enthält sie bereits.

Die schmale Ringspur wurde auf dem unveränderten Chromium 151 mit Playwright
1.62.1 separat nativ geprüft. Der finale Observer mit SHA256
`6d977ceaa82bf11cd158cd804b70168a7312e9ab907e72b877bcd8b36e07500f`
erhält das ursprüngliche positive und negative Glyphenergebnis exakt. Im normalen
Abschluss wird die Spur verworfen. Bei einer kontrolliert auf eine Sekunde
begrenzten synchronen Rendereraufgabe wird die Spur unabhängig gespeichert:
zehn Ereignisse, zwei tatsächliche Layout-Ereignisse mit jeweils vorhandenem
Aufrufstapel und kein gemeldeter Datenverlust. Das ist ein Methodenbeleg,
keine Reproduktion der zuvor fehlgeschlagenen Galaxiefälle.

Vierzehn gezielte Diagnose-Regressionen prüfen zusätzlich blockierte CDP-Aufrufe,
Speichergrenzen, unveränderliche Zuordnung der ersten Spur, spätere Hinweise,
Fehler während des Abschlusses und die sofortige Weitergabe eines ursprünglichen
Scanfehlers. Diagnose- und Routenberichte bleiben ausdrücklich von der
vollständigen 114-Fälle-Abnahme ausgeschlossen.

## Nachweis des nativen Chromium-Wartens und gezielte Browserkorrektur

Die Kandidaten `3eb00aac` (Mainnet) und `788a2654` (Testnet) bestanden die
statischen Prüfungen; beide vollständigen Browserläufe endeten jedoch mit Fehlern.
Das offizielle Mainnet-Aggregat enthält 95 erfolgreiche, einen fehlgeschlagenen
und 18 nach dem Timeout nicht ausgeführte Fälle. Auf Testnet sind es 97 erfolgreiche,
zwei fehlgeschlagene und 15 nicht ausgeführte Fälle. Die
Mainnet-Ringspur zeigte ein offenes natives `ScrollLayer` auf dem tatsächlichen
Galaxiecontainer. Der französische Testnet-Fall blieb ebenfalls im
Scroll-/Rückleseaufruf offen, enthielt jedoch keinen offenen ScrollLayer-Scope.
Diese beiden Befunde bleiben getrennt dokumentiert.

Eine anschließend isolierte Diagnose verwendete den unveränderten
Mainnet-Produktbaum von `3eb00aac`, Chromium 151.0.7922.34 und die ursprünglichen
Layout-/Scrollfunktionen. Sie ergänzte ausschließlich die Diagnosekategorien
`cc` und `disabled-by-default-cc.debug`, einmalige begrenzte native Threadstacks
beim ersten Stillstand und höchstens fünf vollständige Galaxiescans innerhalb
der unveränderten 180-Sekunden-Fallgrenze. Der vierte Scan blieb bei Position 29
(`scrollTop=16530`) während der Animationsframe-Synchronisierung stehen. Der
ursprüngliche Timeout wurde nach 180001 Millisekunden als Fehler erhalten.

Die aufgezeichnete Folge ist konkreter als ein bloß ausstehender Playwright-Aufruf:
Frame 2687 erreicht `ProxyImpl::ReadyToCommit`; ein Pending-Tree bleibt nicht
aktivierbar; trotzdem wird Frame 2688 gesendet. Dessen
`ProxyMain::BeginMainFrame` und `LayerTreeHost::WaitForCommitCompletion` bleiben
offen. GDB zeigt den Rendererhauptthread in `pthread_cond_wait`. Der native
Trace meldet Datenverlust; die vollständigen Chromium-Aufrufstapel sind nicht
symbolisiert. Der Schedulerzustand wird deshalb nur aus den erhaltenen
Ereignissen und der versionsgenauen Implementierung abgeleitet, nicht als
vollständig aufgezeichneter Speicherzustand ausgegeben.

Dieser Ablauf trifft die Kombination des
[Chromium-Fixes 60cb3619](https://github.com/chromium/chromium/commit/60cb36196b907fd102823a366306e738abd92783).
Der Schutz verhindert einen zusätzlichen Mainframe hinter einem durch einen
Pending-Tree blockierten Commit. Er fehlt in Chromium 151 und ist in
[Chromium 159.0.8154.6](https://github.com/chromium/chromium/blob/159.0.8154.6/cc/scheduler/scheduler_state_machine.cc)
standardmäßig aktiv. Die genaue letzte Ursache der ausbleibenden Tree-Aktivierung
ist damit nicht vollständig bewiesen.

Der kontrollierte Vergleich änderte am Diagnoseprogramm ausschließlich den
Playwright-Import von 1.62.1 auf 1.65.2. Produktquellen, Native-Input-Prüfer,
Scrollpositionen, Layoutbedingungen und Zeitgrenzen blieben identisch. Mit dem
tatsächlich gestarteten Chromium 159.0.8154.6 bestanden alle fünf Galaxiescans
mit jeweils 87 vollständig gemessenen Positionen, die übrigen ursprünglichen
Seiten und alle sechs Negativkontrollen. Der Diagnoseprozess dauerte 79,327
Sekunden; keine Pending- oder Fehleraufnahme war erforderlich.

Deshalb ist Playwright jetzt exakt auf **1.65.2** festgelegt. Der
[offizielle Browserkatalog dieses Tags](https://github.com/microsoft/playwright/blob/v1.65.2/packages/playwright-core/browsers.json)
enthält Chromium/Headless Shell 159.0.8154.6 und WebKit 27.2. Es werden keine
Browser-Flags, Produkt-CSS, Scrollpositionen oder Fehlergrenzen abgeschwächt.
Die Bibliotheksänderung benötigt weiterhin die vollständige neue Matrix auf
beiden Netzen; der Diagnosevergleich bleibt ausdrücklich von deren Zählung
ausgeschlossen. Die alten roten Läufe werden nicht neu bewertet.

## Gültige Zwischenpunkte beim nativen Parken des Mauszeigers

Der vollständige Testnet-Lauf
[48348584816](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48348584816)
enthielt außerdem einen rumänischen WebKit-Querformatfall mit zwei
vertrauenswürdigen Bewegungsereignissen: `(211,194)` gefolgt vom gemessenen
Parkpunkt `(1,1)`. Beide lagen außerhalb des Zielknopfs; Hover, Fokus, Dokument-
und Panelposition blieben korrekt. Die bisherige Auswertung verlangte irrtümlich,
dass bereits jeder Zwischenpunkt dem Endpunkt entspricht.

Jetzt muss das letzte Ereignis den Parkpunkt innerhalb der unveränderten
0,5-Pixel-Toleranz erreichen. Die Sequenz bleibt nichtleer; jedes Ereignis muss
ein vertrauenswürdiges `pointermove` mit endlichen Koordinaten außerhalb des
Targets sein. Alle folgenden Hover-, Geometrie-, Fokus-, Scroll- und
Klickbedingungen bleiben unverändert. Eine Regression mit der echten
Ereignisfolge scheitert vor der Korrektur und besteht danach; fünf zusätzliche
Negativvarianten sichern die unveränderten Grenzen ab. Die gezielten Input- und
Aggregatprüfungen bestehen auf beiden Netzen mit jeweils 230 Fällen.

Die anschließende native Routenprüfung des Testnet-Commits `08a45c4b` besteht
für Rumänisch in WebKit 26.5 mit allen drei ursprünglichen Sprachwechselwegen,
Originalschriften, Präferenzspeicherung und Scroll-/Fokusnachweisen. Der Prozess
dauert 22,737 Sekunden, der Fall 22,555 Sekunden. In diesem Einzelversuch enthält
jeder Parkbeleg genau ein Ereignis am Endpunkt; die tatsächliche Zweiersequenz
des früheren Fehlers wird durch die Regression geprüft. Dieser Diagnosebericht
bleibt von der vollständigen Matrix mit dem neu gepinnten WebKit 27.2 ausgeschlossen.

## Abnahmegrenze

Erst sechs vollständige Berichte desselben Quellcommits ergeben pro Netz
19 Sprachen × drei Ansichten × zwei Browser = 114 erfolgreiche Fälle. Fehlende,
doppelte, veraltete oder fehlgeschlagene Fälle verhindern die Freigabe. Die
Prüfung verwendet Originalgrafiken und nachweisbar originale Schriftantworten.

Diese Browsernachweise betreffen die isolierte Fixture. Sie ersetzen keine
physische iPhone-/Android-Prüfung, keinen echten Pi-Browser-Login und keine
vollständige gespielte Kampagne. Eine Veröffentlichung auf den produktiven
Mainnet- oder Testnet-Adressen ist ein eigener, ausdrücklich freizugebender Schritt.
