# Native pointer exit during the localization check

Run 48978931601, WebKit landscape smoke job 150648404620, failed before audio or gameplay at language-route/1/pointer/park-measure-settled. The original artifact 16618597098 is retained as browser-language-route-failure.zip, SHA-256 8996464a92620d965735fd089a7c72c0e4c1b2898c0cc20810df1ffea589b6f6. Its synthetic merge source is b78a1cf5449bbeb6a52943fc1feee74219a5a4c0 (candidate cae645cc61aec56fd612f0d06161b73836439968). This failure is retained as a failure.

The actual button was already hovered. WebKit recorded two trusted pointermove events: the old position (211,305), inside the measured button rectangle (46.75,265.75)-(797.25,323.75), followed by the requested parking point (1,1), outside the target. The target then reported unhovered. Focus, document position and panel position were preserved. The prior assertion incorrectly required even the initial departure position to be outside.

The corrected assertion permits an initial inside event only when the measured initial target was hovered, its coordinates fit the measured target rectangle and no outside event has yet occurred. All events must remain genuine trusted pointermoves with finite coordinates. The final event must be outside and at the exact requested destination. Re-entry, an unhovered initial target, forged trust, invalid geometry, missing final exit, changed focus/scroll, hidden targets and incorrect clicks still fail. No application source, recording, playback rate or production interaction is changed.

The focused ARIA input and complete matrix aggregation controls passed 231 tests, including the observed valid departure and six independent invalid mutations. The real six-profile, nineteen-language browser matrix must be run again before release.
