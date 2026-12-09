# Sprachabhängige Originalmedien

Die Textkatalogquote ist kein Nachweis übersetzter Bild- oder Tondateien. Dieses
Verzeichnis trennt die weiterhin vorhandenen Originalmedien ausdrücklich von den
übersetzten Oberflächentexten. Die einzelnen Szenen, Bildpfade und Git-Prüfsummen
stehen in `media-inventory.json`.

## Sprecheraufnahmen und Musik

Die 150 aktiven Zwischensequenzen verwenden weiterhin ihre vorhandenen englischen
Sprecheraufnahmen: 35 Dateien im Verzeichnis `frontend/public/story/robot`,
114 im Verzeichnis `frontend/public/story/recorded` und die Kampagneneinleitung.
Die Originalaufnahmen und die Musik wurden nicht ersetzt. Die Untertitel liegen
für alle 19 Sprachen vor. Eine lokalisierte Sprecheraufnahme wird für die anderen
18 Sprachen ausdrücklich nicht behauptet.

## NFT-Bildtexte

Die 60 bestehenden Schiff-NFT-Bilder unter `backend/ship-nft-previews` gehören
zur vorhandenen Edition. Sie enthalten weiterhin eingebettete englische Texte,
unter anderem die Stufe, die Geschichte und „ORIGINAL LIVERY“. Die angezeigten
zugehörigen Geschichten und Stufenbeschriftungen sind in den neuen Katalogen
übersetzt; dadurch wird das gespeicherte Bild selbst nicht übersetzt.

Alle 60 Originalkarten wurden auf vollständig nummerierten Kontaktbögen betrachtet
(je Bild bis zu 300 × 400 Pixel). Auf jeder Karte sind englische Stufen- und Geschichtstexte
sowie die Original- beziehungsweise Metallic-Edition-Beschriftung sichtbar. Zusätzlich
wurde jede unveränderte Originaldatei in ihrer ursprünglichen Auflösung mit OCR geprüft.
Die Dateiprüfsummen stimmen für alle 60 Karten mit beiden veröffentlichten Basiscommits
überein. Die vorhandenen Bilder und damit die Originaleditionen bleiben erhalten.

Auch sämtliche 40 Retro-Illustrationen und 110 Weltraum-Kartenhintergründe wurden auf
Kontaktbögen betrachtet (bis zu 230 × 300 Pixel je Bild). Bei dieser Sichtprüfung wurden keine
sprachabhängigen Beschriftungen gefunden. Die 110 Hintergründe bestehen aus 107 WebP-
und 3 PNG-Dateien. OCR wurde für sämtliche 150 Originaldateien zusätzlich ausgeführt;
dabei entstehen aus Sternen und geometrischen Details viele falsche Buchstaben. Die
Bewertung stützt sich deshalb nicht allein auf OCR. Eine pixelweise visuelle Prüfung
in voller Auflösung wird ausdrücklich nicht behauptet. Einzeldateien, Git-Prüfsummen,
OCR-Ausgaben, Prüfmethode und Befunde stehen in
[after/media-raster-review.json](after/media-raster-review.json).

Die Geschichten aus der Datenbank wurden ausschließlich gelesen und als
Textquellen geprüft. Die geschützten Premium-Originalbilder wurden nicht für den
Bericht entschlüsselt oder kopiert. Die beiden Premium-Vorschaulayouts im
Browser-Test verwenden die echte Komponente mit synthetischen Lesedaten.

## Auswirkung auf die Abnahme

Die fest eingebetteten englischen Schiff-NFT-Texte bleiben eine separat ausgewiesene
sprachabhängige Mediengrenze. Eine Quote von 100 % bei den geprüften Textquellen
bedeutet deshalb nicht, dass diese Originalbilder in 19 Bildfassungen vorliegen.
Falls auch die Originaleditionen als Bilder lokalisiert werden sollen, ist dafür
eine eigene Gestaltung und Abnahme erforderlich. Es wurde keine pauschale
Ausnahme eingeführt, die neue unübersetzte Oberflächentexte zulässt.

## Dekorativer SVG-Hintergrund

`frontend/public/planets/saturn.svg` wird ausschließlich als CSS-Hintergrund eingesetzt.
Seine ungenutzte englische ARIA-Beschriftung wurde durch die korrekte Kennzeichnung als
dekorativ ersetzt (`role="presentation"`, `aria-hidden="true"`, `focusable="false"`).
Geometrie, Farben und sichtbares Bild bleiben unverändert. Dies ist keine Ausnahme für
sichtbare SVG-Texte: Der erweiterte Inventarscanner prüft neu hinzukommende SVG-Schrift
und zugängliche Beschriftungen weiterhin.
