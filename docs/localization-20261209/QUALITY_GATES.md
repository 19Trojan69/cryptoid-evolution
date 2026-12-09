# Verbindliche Lokalisierungsprüfung

## Sprachvertrag

`frontend/src/locales/config.ts` definiert die 19 aktiven Codes in `supportedLocaleCodes`.
Sprachwahl, Geräteerkennung, Vollständigkeitsalias und Inventar verwenden diese Quelle.
Weitere vorbereitete Kataloge sind keine auswählbaren Sprachen. Der Releasevertrag prüft
zusätzlich die exakt beauftragte Liste und deren Reihenfolge. Backend- und Spezialkataloge
werden auf denselben Vertrag geprüft.

Explizite chinesische Schriftcodes haben Vorrang vor der Region: `zh-Hans-TW`,
`zh-Hans-HK` und `zh-Hans-MO` verwenden den vereinfachten Katalog. `zh-Hant-CN`
wird ebenso wenig als unterstützt ausgegeben wie `zh-TW`, `zh-HK` oder `zh-MO` ohne
einen ausdrücklichen Hans-Code. Frontend, Startfehleranzeige und Backend-Arcade werden
auf diese gemeinsamen Auflösungsregeln geprüft.

`completeLanguages` ist ausschließlich ein Kompatibilitätsalias. Es vergibt keine Freigabe.
Der Releasecheck prüft jeden erforderlichen Text für jede unterstützte Sprache.

## Ausführen

Node.js 24 wird für die TypeScript-Quelldateien verwendet. Die Abhängigkeiten aus den
vorhandenen Frontend- und Backend-Paketen müssen installiert sein.

```sh
node --experimental-strip-types frontend/scripts/localization-inventory.mjs --json
node --experimental-strip-types frontend/scripts/localization-inventory.mjs --check
npm run test:i18n --prefix frontend
npm run build --prefix frontend
env -u VERCEL npm test --prefix backend
```

Der JSON-Bericht enthält die vollständig aufgelösten Originaltexte und Quelldateien.
`entries` und `coverage` beschreiben die zentralen UI-Kataloge. `domainCoverage` enthält
separate Untertitel, Rechtsdokumente, direkte NFT-Kataloge und serverseitige Arcade-Texte.
`combinedCoverage` addiert die erforderlichen Texteinheiten beider Prüfbereiche.
Statische Textschlüssel werden innerhalb eines Bereichs dedupliziert; unterschiedliche
Spezialoberflächen besitzen eigene stabile IDs. Die Zahl der Einheiten ist daher kein
Wortzähler und kein Zähler von Bildschirmaufrufen.

Fehlende, leere und nicht als Zeichenketten gespeicherte Werte sowie unerlaubte Kopien
und beschädigte Platzhalter werden getrennt ausgewiesen. Die Prozentzahl beschreibt
die maschinell gültigen Einträge. Eine Sprachprüfung, echte Geräteprüfung oder vollständige
Kampagnenprüfung lässt sich daraus nicht ableiten.

## Sichtbare Quellen

Die Prüfung erfasst direkte und umbenannte Übersetzungsaufrufe, lokale indirekte
Variablen/Funktionsrückgaben, sichtbare Datenfelder, Fehlermeldungen und JSX-Texte.
Sie prüft auch statische ARIA-Beschriftungen, Alt-Texte, Platzhalter und Titel.
Bestehende spezielle Datenquellen für Sammlung, Ausrüstung und Spielmenüs bleiben
zusätzlich enthalten. Interne Statusdiskriminanten werden nicht als Oberflächentexte
interpretiert. Ihre direkt gerenderten Literale unterliegen weiterhin der JSX-Prüfung.

Für API-Anzeigen definiert `backend-localization-sources.mjs` einen engen Vertrag über
`detail`, `explanation` und das Labelargument von `integrationCheck`. Neue Textwerte
in diesen Feldern werden automatisch Pflichtquellen; unauflösbare Ausdrücke sind Fehler.
Interne API-Fehlercodes, URLs und Anmeldedaten sind nicht Teil dieses Anzeigevertrags.
Der bestehende dynamische Blockalter-Satz wird vor der Übersetzung auf den stabilen
Platzhalter `{age}` normalisiert und mit `Intl.NumberFormat` für die gewählte Sprache
formatiert. Der Backend-Endpunkt und seine reinen Leseabfragen bleiben unverändert.

Die indirekte Farbfunktion und das Inventar verwenden dieselbe Tabelle
`metallicPaintSources`. Gold-, Silber- und Bronzelack besitzen damit einen anderen
Übersetzungskontext als Auszeichnungsmedaillen.

Bei dynamischen Quellen ergänzt die Domänenprüfung die Syntaxanalyse. Die Sammlung
behält Karten-IDs, Zeilenanzahl, eindeutige Titel und den Hash der Originalgeschichten
als Pflichtbedingungen. Fehlende oder unlesbare Dateien sind Freigabefehler.

## Originalsprache und erlaubte gleiche Schreibweisen

`sourceLanguages.json` benennt die ursprüngliche Sprache der deutschen Verwaltungstexte.
Dateinamen bestimmen die Originalsprache nicht. So werden englische Texte in einer
Admin-Komponente nicht versehentlich als Deutsch behandelt.

`identityExceptions.json` enthält ausschließlich bestimmte Textschlüssel, den erlaubten
Wert, die betroffenen Zielsprachen und eine Begründung. Beispiele sind bestehende Marken,
Pi/Test-Pi/Shards, Einheiten und tatsächlich gleich geschriebene Wörter oder etablierte
Lehnwörter. Eine Ausnahme für einen bestimmten Wert erlaubt keine beliebige spätere
englische Ersatzübersetzung. Es gibt keine Ausnahme für ganze Sprachen oder Komponenten.
Die Spezialkataloge besitzen dieselbe eng begrenzte Regel in `domainIdentityExceptions.json`.

## Laufzeit und Notfallanzeige

`inspectTranslation` prüft die tatsächlich wirksamen Katalogwerte einschließlich Aliasse
und älterer Kataloge. Eine ungültige neue Übersetzung wird nicht durch einen älteren Eintrag
verdeckt. `hasExplicitTranslation` zählt weder einen Notfallrückfall noch einen leeren,
beschädigten oder unzulässig kopierten Wert als Übersetzung.

`translate` behält eine Notfallanzeige bei. Jeder Fehler für eine aktive Sprache wird
in einer auf 1.000 unterschiedliche Einträge begrenzten lokalen Diagnose festgehalten.
`getLocalizationFailures`, `resetLocalizationFailures` und `setLocalizationFailureHandler`
sind die Schnittstellen für Browserprüfungen. Zusätzlich wird beim ersten Auftreten
`cryptoid-localization-error` ausgelöst. Es gibt keine automatische Übermittlung,
keine zusätzlichen Timer und keine Konto- oder Zahlungsaktion.

Untertitel werden vor der Anzeige auf die erwartete Szenen- und Cue-Struktur geprüft.
Fehlende oder beschädigte Sprachdateien erzeugen eine lokalisierte Fehlermeldung mit
Wiederholungsmöglichkeit; englische DOM-Untertitel ersetzen die gewählte Sprache nicht.
Die vorhandene englische Sprecheraufnahme bleibt erhalten. Die dynamisch gezeichnete
Canvas-Laufschrift verwendet dieselben vollständigen lokalisierten Cues wie die DOM-Untertitel.
Die Zielzeilen werden innerhalb der bestehenden Cue-Zeitintervalle verteilt; Audiodateien,
Narrationszeiten, Szenendauer und Boss-Enthüllung bleiben unverändert. Ein fehlendes
Sprachpaket blendet keine englische Laufschrift ein. Auch Canvas-Titel, Boss-Beschriftungen,
Boss-Dossier-Titel und Kapiteltitel sind lokalisiert. Die 59 eindeutigen Kapitelquellen und die
Zuordnung aller 150 Szenen werden über `storyTitles/sources.json` geprüft. Intro-/Outro-,
Level- und Übertragungsbeschriftungen verwenden ebenfalls die Pflichtkataloge.

Die Darstellung liest aktualisierte Beschriftungen aus einer Ref, ohne das laufende Audio
oder die Zeitsteuerung neu zu starten. Lange Canvas-Beschriftungen brechen innerhalb
der verfügbaren Breite um; kombinierende Zeichen bleiben als Grapheme zusammen.
Thailändische und chinesische Zeilen werden zusammenhängend gezeichnet, damit die
Schriftformung erhalten bleibt; beim entfernten Wirbeleffekt bleiben geformte Wörter
beziehungsweise vollständige Grapheme zusammen. Boss-Untertitel erhalten mindestens 14 CSS-Pixel. Die Wiederholung des Untertitelladens startet Audio oder Szene nicht neu.

`collectionLoreContract.json` bindet heruntergeladene Geschichten an den aktuellen
Quellhash, die genauen Karten-IDs, die Absatzanzahl, nichtleere Texte und eindeutige
Boss-Titel. Der Releasecheck gleicht diesen Laufzeitvertrag mit den Originalgeschichten ab.
Fehlerhafte Downloads werden vor dem Kartenrendern abgewiesen; die Lore-Funktionen
geben bei fehlenden Sprachpaketen keine englische Geschichte zurück.

## Änderungen am Originaltext

Die Quellenrevisionen binden jeden Schlüssel an Originalsprache und aufgelösten
englischen Text sowie an die Prüfsummen aller wirksamen Zieltexte. Damit wird auch eine
Änderung hinter einem unveränderten Alias erkannt. Ein Build aktualisiert diese Nachweise
niemals selbst.

Nach der tatsächlichen Übersetzung und Prüfung neuer oder geänderter Texte werden die
Nachweise ausdrücklich aufgenommen:

```sh
npm run record:i18n:sources --prefix frontend
npm run record:i18n:domains --prefix frontend
```

Die Aufnahme zentraler Quellen verweigert ungültige Kataloge. Wenn sich ein bestehender
Originaltext geändert hat, verweigert sie unveränderte Zieltexte. Die gespeicherten
Prüfsummen sind ein technischer Änderungsnachweis, kein fingiertes menschliches Lektorat.

## Dauerhafte Freigabebedingung

Der vorhandene Frontend-Build enthält sowohl die Tests als auch den verpflichtenden
Releasecheck. Die neue Workflow-Datei `cryptoid-localization.yml` läuft zusätzlich bei
Pull Requests und Pushes und speichert das Inventar. Sie benötigt keine Produktionsgeheimnisse.
Eine unvollständige Übersetzung kann somit keinen erfolgreichen regulären Frontend-Build
erzeugen. Eine zusätzliche verpflichtende GitHub-Branchschutzregel bleibt eine Einstellung
des Repositorys und wird durch eine Workflow-Datei allein nicht behauptet.

Die Negativtests erzeugen ihre Defekte durch gezielte Prüfeingaben beziehungsweise eine
temporäre unbekannte Komponente. Sie ändern keine echten Katalogeinträge im Arbeitsbaum.
Temporäre Dateien werden auch bei Fehlschlägen entfernt. Getestet werden französische und
thailändische Lücken, vietnamesische Originalkopien, leere und falsch typisierte Werte,
fehlende Platzhalter, neue unlokalisierte JSX-Texte, unlesbare Lore-Dateien, fehlende oder
zusätzlich aktivierte Sprachen, indirekte Aufrufe und veraltete Quellenrevisionen.

Zusätzliche Domänenmutationen prüfen fehlende französische Rechtsabsätze, fehlende
thailändische NFT-Beschreibungen, fehlende Startbildschirmsprachen, geänderte englische
Quellen hinter stabilen IDs, unlesbare Untertitel, englische NFT-Ersatztexte und nicht
aufgezeichnete Zieltextänderungen. Die Laufzeittests ergänzen beschädigte Lore-Strukturen,
fehlende Untertitel-Cues, erfolgreiches erneutes Laden sowie den Schutz der Audiofortsetzung.

Die Kartenregression rendert zusätzlich alle 1.140 Schiffsgeschichten und alle 2.090
Sammlungskartenkombinationen aus den tatsächlich verwendeten Katalogen. Sie prüft
Platzhalter, Absätze, Ausrüstung und unveränderte Eigennamen sowie eine leere
Laufzeitfehlerdiagnose. Dadurch werden auch versehentliche Doppelübersetzungen
bereits lokalisierter Texte erkannt.
