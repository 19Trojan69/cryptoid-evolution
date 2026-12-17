# Block06 actual raw ASR

Verified original source: `Block 06 - Level 25-29 - Slates 072-086.mp3`, 6,274,281 bytes, SHA-256 `424a490960a3dda2b2ac5a7a977327562db658276114d4aa30cc091c30b5f0f4`. Decoded source is 13,440,000 frames, 280.0 seconds, 48 kHz stereo.

| Actual full-source independent recognition | small.en | base.en |
|---|---:|---:|
| Raw segments | 71 | 71 |
| Raw words | 654 | 654 |
| Zero-duration word estimates | 0 | 0 |
| Overlapping adjacent word estimates | 0 | 0 |
| First word start, source seconds | 1.82 | 1.82 |
| Last word end, source seconds | 275.38 | 275.30 |
| Remaining original source, seconds | 4.62 | 4.70 |
| Run wall time, seconds | 38.47 | 15.86 |

Both runs used faster-whisper 1.2.1 / CTranslate2 4.9.3, CPU int8, 4 threads, English, beam 5, temperature 0, word timestamps enabled, VAD disabled, previous recognized text enabled. Neither run received canonical text, an initial prompt, or hotwords. The 16 kHz mono float32 conversion was exclusive to ASR. The original source remains 48 kHz stereo.

The original provider is `Systran/faster-whisper-small.en` at `d1d751a5f8271d482d14ca55d9e2deeebbae577f` and `Systran/faster-whisper-base.en` at `3d3d5dee26484f91867d81cb899cfcf72b96be6c`. All required files match prior SHA-256/size and the official provider revision API's LFS SHA-256 or Git blob ID. `model-provenance.json` retains exact official URLs and checks. `toolchain-provenance.json`, `requirements.lock.txt`, and `pip-install-report.json` retain isolated package provenance; no repository or system dependencies changed.

The canonical 655-token sequence comparison is performed separately by the pipeline. Both full-source models merge canonical “tow bay” into one homophone word, blocking an independent split for Slate078/group0. Additional prompt-free small/base/medium recognition of the continuous100.8–135.6 s source context also merges it; every run is retained unchanged. Medium.en uses official revision `a29b04bd15381511a9af671baec01072039215e3`, provider-verified weights SHA-256 `11b220779aea4c6f3ce9d2549c8a95ea869ed84066864b999531ef53e594fe5b`. No canonical phrase was supplied to recognition.

The explicit fallback calls official `ctranslate2.models.Whisper.align` on real features from original source 112.6–127.2 s, supplying canonical neighboring-group text only to acoustic alignment. Native token paths/probabilities, feature hashes, exact sample offsets and versions are retained in `alignment-canonical-context-level27-g0-base.en.json` (SHA-256 `23e56daf45960a8dbd75c4a5b13d6e0d2e12a191277ee6f46bda01c9c5072ffb`). Its native lexical boundaries are tow 120.34–120.52 s and bay 120.52–120.76 s, inside original raw base Tobey 120.34–120.80 s. The final selection uses the complete eight-word group from the anchored base acoustic alignment. All eight timestamps are explicitly canonical assisted machine estimates; the other 70 groups retain independent ASR-derived timestamps. This is labeled canonicalTextProvided=true, independentRecognition=false, arbitraryInterpolation=false; it cannot be reported as independent confirmation. DTW resolution is 20 ms and base/small split estimates span 120.50–120.62 s. Bare/context variants are retained; no first-word padding artifact, duration heuristic or arbitrary split is adopted.

Both raw final sentences end with the model estimate for “sale.” at 275.38/275.30 seconds, leaving 4.62/4.70 seconds of original source. These estimates do not establish audibility or silence. Keep the original tail; do not transfer Block05 tail assumptions. No human listening, physical-device, or browser acceptance claim is made.
