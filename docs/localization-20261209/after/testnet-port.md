# Kontrollierter Testnet-Port der vollständigen Lokalisierung

## Ergebnis und Grenzen

Im lokalen Testnet-Arbeitsstand sind **3122 von 3122 inventarisierten Texte pro Sprache** technisch vollständig, für alle **19 unterstützten Sprachen**. Die Zahl besteht aus 1511 Core-Texten und 1611 Texten aus den zusätzlich geprüften Domänen. Fehlende, leere, kopierte, ungebundene oder fehlerhaft parametrisierte erforderliche Texte und veraltete Revisionsnachweise: jeweils 0. Die vollständige Frontendsammlung besteht mit **1206 von 1206 Tests**, ohne Fehler oder ausgelassene Tests. Der vollständige Frontend-Build einschließlich seiner vorgeschalteten Gates und der Backend-TypeScript-Build sind erfolgreich.

Die **gesamte Abnahme ist noch nicht erfüllt**: Die visuelle Browsermatrix konnte mangels Chromium-/WebKit-Executables keinen Fall ausführen. Die beiden Runner protokollieren jeweils 0 geprüfte Fälle und einen Infrastrukturfehler. Physische iPhones, Android-Geräte und der echte Pi Browser wurden nicht geprüft. Im Backend bestehen 273 von 274 Tests; ein bereits vorhandener Test für verschlüsselte Premium-Illustrationen bleibt ohne PREMIUM_NFT_ART_KEY ausgelassen. Diese Punkte werden ausdrücklich nicht als bestanden gewertet. Eine echte Zahlung, NFT-Ausgabe, Datenbankänderung oder Veröffentlichung wurde für diese Prüfungen nicht durchgeführt.

## Ausgangspunkt und Übertragung

Testnet-Ausgangscommit: `cf6d644238d63ac3928d843165538bc13a0d67d0`. Arbeitsbranch: `codex/localization-all19-testnet-20261209`. Die Lokalisierungsänderungen stammen aus Mainnet-Commit `7954a86b604f62374386feb1dea00a88a113effd`; anschließend wurden ausschließlich die verlustfreie Berichtskompression und ihre Leser aus `4d4d9eb205c51db96197c59b5046368ad5ce637f` übernommen. Die Tests beziehen sich auf den damit aufgebauten lokalen Arbeitsstand; dieser Bericht behauptet keine aktive Domainversion.

Der Port löste 15 Konfliktdateien mit 21 einzeln dokumentierten Entscheidungen. Testnet behält seine bestehende Authentifizierung, Netzwerkpolitik, Preiswerte, Beschränkungen, Admin-Berechtigungen und Erwerbsbedingungen. Die im Testnet nicht vorhandenen Mainnet-Commerce-Komponenten und deren spezieller Test bleiben entfernt. Die zusätzliche Mainnet-Farbauswahl wurde nicht nach Testnet übertragen. Die vier bestehenden Testnet-Hinweise mit dem READY-Status wurden in allen Sprachen gesondert geprüft und vollständig übersetzt. Zwei zusätzlich im Testnet vorhandene deutsche Texte der Mainnet-Freigabeoberfläche sind in allen 19 Sprachen ergänzt und mit ihrer tatsächlichen deutschen Originalsprache registriert.

Die Vercel-Konfiguration ist gegenüber dem Testnet-Ausgangspunkt identisch, abgesehen von zwei bewusst deaktivierten automatischen Deployments der Lokalisierungsbranches. Die Testnet-CI verwendet weiterhin `env -u VERCEL -u CRYPTOID_TESTNET_ACCOUNT_DELETION` für die Backendprüfungen und den tatsächlichen Testnet-Browserkontext. Der Browser-Harness verwendet die realen Testnet-Komponenten ohne Mainnet-spezifische Farbeigenschaften.

## Schutzvergleich

Von 196 vorab erfassten Schutzdateien sind **193 byteidentisch**. Jede Datei ist in `testnet-protected-files.json` mit dem ursprünglichen und aktuellen Git-Blob-Hash aufgeführt. Die drei begrenzten Ausnahmen sind:

- `backend/src/apiGateway.test.mjs`: zusätzliche Tests zum Vorrang expliziter chinesischer Schriftcodes vor Regionscodes; Gateway-Produktionslogik unverändert.
- `frontend/scripts/startupRecovery.test.mjs`: zusätzliche entsprechende Sprachwahl-Testfälle, bestehende Assertions erhalten.
- `frontend/src/locales/bossNftGallery.ts`: eine deutsche Formulierung ersetzt den eingebetteten englischen Ausdruck „Mainnet ready“. Der Rest der Datei ist mit der Testnet-Basis identisch.

908 zunächst fehlende und anschließend zwei weitere durch Sparse-Checkout ausgeblendete Assets wurden aus exakt überprüften Testnet-Git-Blobs materialisiert. Insgesamt sind 910 Originaldateien mit Git-Hashnachweisen dokumentiert. Bilder, Musik und Sprecheraufnahmen wurden nicht bearbeitet. Die reguläre Hull-Vorbereitung erzeugte 1740 Varianten mit der unveränderten Testnet-Revision `456c6c3014ef50da18d7`; das bestehende generierte Manifest blieb identisch. Die vollständige Testausführung bestätigt zudem alle 1740 PNGs gegen den authentischen historischen Encoder.

## Vergleichbarer Vorher-Nachher-Umfang

Die historische Testnet-Auswertung wurde aus dem finalen Testnet-Inventar neu erzeugt. **3053 unveränderte, historisch nachweisbare Quellen** bilden vor und nach der Bearbeitung dieselbe Vergleichsmenge. Weitere 5 Quellen waren historisch nicht vorhanden, 14 gehören ausschließlich zum Rechtstext des anderen Netzwerks und 50 Geschichten stammen aus einer gesondert datierten Datenbankbeobachtung; sie werden nicht als historisch geprüft ausgegeben. Im vollständigen aktuellen Vertrag werden alle 3122 Texte geprüft.

„Fehler vorher“ umfasst auch tatsächlich fremdsprachig ausgegebene Texte und Fallbacks; „explizit fehlend“ bezeichnet nur fehlende direkte Übersetzungseinträge. Diese Größen dürfen nicht addiert werden. Für jede Zeile gilt: automatisches aktuelles Inventar bestanden, visuelle Prüfung nicht ausgeführt. Die historischen Originalberichte bleiben unverändert erhalten; die neu berechnete strenge Auswertung befindet sich in `before/revalidated-testnet.json.gz`. Mainnet behält seinen eigenen, separat ermittelten historischen Vergleichsbericht.

| Sprache | Übersetzt vorher / 3053 | Explizit fehlend vorher | Fehler vorher | Grad vorher | Übersetzt nachher im Vergleich | Aktuell vollständig |
|---|---:|---:|---:|---:|---:|---:|
| en – Englisch | 2644 | 157 | 409 | 86.6033 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| de – Deutsch | 1895 | 363 | 1158 | 62.0701 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| es – Spanisch | 1458 | 545 | 1595 | 47.7563 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| fr – Französisch | 1446 | 646 | 1607 | 47.3632 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| pt – Portugiesisch | 1445 | 647 | 1608 | 47.3305 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| it – Italienisch | 1446 | 647 | 1607 | 47.3632 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| pl – Polnisch | 1433 | 805 | 1620 | 46.9374 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| tr – Türkisch | 1427 | 807 | 1626 | 46.7409 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| ru – Russisch | 1442 | 647 | 1611 | 47.2322 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| hr – Kroatisch | 1429 | 807 | 1624 | 46.8064 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| cs – Tschechisch | 1430 | 806 | 1623 | 46.8392 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| sk – Slowakisch | 1430 | 806 | 1623 | 46.8392 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| hu – Ungarisch | 1428 | 807 | 1625 | 46.7737 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| ro – Rumänisch | 1430 | 806 | 1623 | 46.8392 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| sr – Serbisch | 1428 | 807 | 1625 | 46.7737 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| uk – Ukrainisch | 1428 | 807 | 1625 | 46.7737 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| th – Thailändisch | 1428 | 807 | 1625 | 46.7737 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| zh – Vereinfachtes Chinesisch | 1456 | 545 | 1597 | 47.6908 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |
| vi – Vietnamesisch | 1457 | 545 | 1596 | 47.7236 % | 3053 / 3053 (100 %) | 3122 / 3122 (100 %) |

## Prüfergebnisse

| Prüfung | Ergebnis |
|---|---|
| Striktes Core-/Domäneninventar | 19 Sprachen, je 3122/3122, Freigabeprüfung erfolgreich |
| Lokalisierungssammlung einschließlich Negativtests | 163/163, keine Fehler oder Skips |
| Vollständige Frontendsammlung | 1206/1206, keine Fehler oder Skips |
| Historische Belege und gzip-Leser | 20/20, keine Fehler oder Skips |
| Gezielte Netzwerk-, Shop- und Authentifizierungstests | 58/58 |
| Backend einschließlich TypeScript-Build | 273 bestanden, 0 Fehler, 1 bestehender Schlüssel-abhängiger Skip |
| Frontend und realer Browser-Harness, TypeScript | Exit 0 |
| Vollständiger Frontend-Releasebuild | Exit 0; Vite weist weiterhin auf große Chunks hin |
| Chromium- und WebKit-Matrix | Je 0 Fälle, fehlende Executables; nicht bestanden |
| iPhone, Android und Pi Browser | Nicht überprüft |

Alle acht geforderten Negativfälle scheitern zuverlässig an den Prüfregeln: entfernte französische Übersetzung, entfernte thailändische Übersetzung, englische Originalkopie im vietnamesischen Katalog, leerer Eintrag, fehlender Platzhalter, neu eingefügter nicht lokalisierter UI-Text, nicht lesbare Lore-Datei und fehlende unterstützte Sprache. Die Tests verwenden isolierte Mutationen; keine künstlichen Fehler verbleiben im Arbeitsstand. Weitere negative Fälle für Datentypen, zusätzliche Sprachen, Quelländerungen, rechtliche Texte, NFT-Geschichten, Untertitel und Szenentitel sind Bestandteil derselben Sammlung.

Die ersten Buildversuche offenbarten ausschließlich den unvollständigen lokalen Sparse-Checkout. Die fehlenden Originalassets wurden bytegetreu ergänzt, anschließend liefen die Gates erfolgreich. Die ersten Ausgaben bleiben als `testnet-*-setup-attempt.log` beziehungsweise `testnet-build-source-assets-attempt.log` nachvollziehbar; maßgeblich sind die abschließenden Logs und `testnet-verification.json`.

## Nachweise und Veröffentlichung

`testnet-verification.json` enthält alle 19 Sprachzeilen mit vollständigen Zählwerten, Testzahlen, Negativtest-Ergebnissen und Grenzen. `testnet-inventory.json` löst sämtliche Texte und Quelldateien auf. Die Konflikt-, Schutz- und Assetberichte stehen im selben Verzeichnis. Die beiden vollständigen historischen JSON-Berichte sind verlustfrei gzip-komprimiert; unkomprimierte und komprimierte SHA-256-Werte, Größen und die bestätigte Bytegleichheit nach dem Entpacken stehen in `before/compressed-baselines.json`.

Die lokale technische Vorbereitung erlaubt noch keine Behauptung einer vollständigen visuellen oder produktiven Abnahme. Remote-Commit, Pull Request, CI-Ergebnisse und spätere autorisierte Deployments werden getrennt durch die Release-Koordination dokumentiert. Die hier gespeicherten Tests haben keine aktive Domain geändert.
