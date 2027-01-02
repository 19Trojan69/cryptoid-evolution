# Block 09 – Audiovorbereitung und technische Abnahme

15 Slates 117–131 für Level 40–44 sind vollständig der unveränderten Quelle zugeordnet. Quelle: b902127fa7936590175f84708eead8afb6d3c968b74ae9f7addce773571b183c,48 kHz Stereo,13.574.400 Frames,282,8 Sekunden.634 Sollwörter in70 Satzgruppen stimmen mit dem gelieferten Text und dem tatsächlich veröffentlichten Testnet-Snapshot 31c992425f5c1ce611bdd04b65f4b33f04cc1b5e überein. Bestehende alte Laufzeiten werden nicht als neue Messung benutzt.

|Level|Boss|Slates|
|---|---|---|
|40|Velzhar|117–119|
|41|Korthaven|120–122|
|42|Azravel|123–125|
|43|Threvask|126–128|
|44|Dorzheva|129–131|

Zwei unveränderte, promptfreie Modelle (faster-whisper base.en und small.en; festgelegte Revisionen und Dateihashes im Originaltranskript) erkannten unabhängig die gleiche vollständige Quelldatei. Kein Solltext, keine Namenshinweise, keine neuen ASR-Läufe und keine erzwungenen oder erfundenen Zeitstempel. Alle 70 Gruppen besitzen eine positive, monotone Option eines der beiden Originalmodelle. Die jeweiligen Null-Dauer-Einträge „Every“ beziehungsweise „His“ bleiben in den Rohtranskripten erhalten; die betroffene Gruppe verwendet das andere Modell vollständig.

15/15 Medienprüfungen bestanden: Originaltempo 1×, konstante48 kHz Stereo, vollständige Quellabdeckung, jedes ausgerichtete Wortintervall genau einmal und alle 1.274 positiven Original-ASR-Intervalle innerhalb genau eines Clips und mindestens 350 ms außerhalb der Blenden. Sieben nach Modellintervallen sprachfreie Musiküberlappungen ergeben insgesamt 0,94 s; keine positive ASR-Wortspanne wird dupliziert. Der minimale gemessene Kodierungs-SNR beträgt 44,926896 dB bei unveränderter 35 dB-Grenze.

Die erste nur auf DP-zugeordnete Wörter gestützte Grenze ließ dem zusätzlichen rohen „That“-Fragment 230 ms Abstand zur Blende. Eine Kollision mit der Blende gab es nicht, der geforderte 350 ms-Abstand war dennoch unterschritten. Diese erste Ausgabe und alle Nachweise bleiben erhalten. Die finalen Sprachhüllen umfassen sämtliche positiven Rohintervalle beider Originalmodelle, einschließlich aller sechs zusätzlichen Tokenfragmente. Die Negativkontrolle weist die alte Ausgabe zurück. Nur die Audiodateien 123 und 124 änderten sich; 13 Dateien sind byteidentisch. Quelldatei und gemessene Wortausrichtung wurden nicht verändert. Laufzeitmarken wurden aus den endgültigen Quellgrenzen neu berechnet. Auf dem verworfenen Zwischenstand wurde keine Browser-Qualifikationsmatrix ausgeführt.

Das konservative Modell-Sprachende liegt bei 276,38 s. Die Quelle bleibt bis 282,8 s vollständig erhalten, also 6,42 s danach; eine 600 ms-Blende liegt vollständig im geschützten Schlussbereich. Dies ist eine neue, quellspezifische Entscheidung.

34 zugeordnete ASR-Hinweiszeilen ergeben 20 eindeutige Hörhinweise; 13 Wortpositionen weichen in beiden Modellen ab. Sechs weitere Rohbeobachtungen („That“, „as“, „Three/Three’ve“) sind als zusätzlicher Kontext bereits vorhandener Hinweise erhalten, nicht als sechs bestätigte Zusatzwörter. Diese Maschinenbefunde bestätigen weder gehörte Wortgleichheit noch einen gesprochenen Fehler. Persönliche Hör-, Klang- und Wortlautkontrolle sowie die Kontrolle auf physischen Geräten bleiben offen.
