# Natural playback: first CI result and controlled follow-up

The first real-browser run is [48970915543](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48970915543), head `9df956bc74cf6b29b6110f4fa5662410961cc664`. Both engines installed successfully. All 22 cases executed: all 11 Chromium cases and seven WebKit cases passed. Four WebKit cases failed the unchanged elapsed-wall-time check: `drelvorn`, `level-four`, `talvrek`, and `talvrek-outro`.

Each failed case reports `Playback cannot be accelerated`, with no page errors or prohibited network requests. The first harness assigned raw media observations only after its assertions, so the failed cases do not retain their numeric elapsed durations or event arrays. Those values cannot be recovered from the original artifact or logs and are not inferred. The exact artifact, original extracted JSON, hashes and source provenance are retained alongside this note.

Successful WebKit cases range from roughly three seconds later than the media duration to 245 ms earlier. This does not establish the cause of the four failures. Concurrent Linux audio graphs are an unproven environment hypothesis.

The controlled follow-up keeps the product source, recordings, all 22 required cases, natural playback, playback rate 1, no-seek rule, and exact 250 ms lower-bound tolerance. Only WebKit case concurrency changes from three contexts to one. Chromium keeps three contexts. Read-only wall-clock and AudioContext-clock observations are additionally captured, and all raw observations are saved before assertions, including failed cases. Per-case results are printed during CI execution. There are no retries or successful-case substitutions inside the verifier.

The follow-up must independently pass all 22 cases before browser acceptance is claimed. The first failed run remains part of the record even if the controlled follow-up succeeds. Neither Linux engine is a physical iPhone or Pi Browser acceptance test.

## Controlled result

The follow-up [48971768529](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48971768529), head `76dcd193230669fbda901d5c17e3f8a97a963359`, completed all 22 cases and failed acceptance: 12 passed and ten failed. All 11 Chromium cases passed. Only the first serial WebKit case, `varneth`, passed; the remaining ten failed the unchanged 250 ms elapsed-time lower bound.

| WebKit scene | Media duration (ms) | Observed elapsed (ms) | Early amount (ms) |
| --- | ---: | ---: | ---: |
| varneth-outro | 26400 | 25990 | 410 |
| level-two | 25392 | 24743 | 649 |
| korvessa | 25464 | 24746 | 718 |
| korvessa-outro | 24216 | 23497 | 719 |
| level-three | 27336 | 26602 | 734 |
| drelvorn | 30120 | 29407 | 713 |
| drelvorn-outro | 28776 | 28088 | 688 |
| level-four | 25536 | 24779 | 757 |
| talvrek | 27984 | 27243 | 741 |
| talvrek-outro | 35712 | 35021 | 691 |

All observed playback rates remained 1. No seek, media error, page error or prohibited network request was recorded. All media reached their natural `ended` event before the return and finish callbacks. `performance.now()` and `Date.now()` agree within rounding.

The additional raw observations locate a clock offset near startup. For example, `level-two` reports `loadedmetadata` and `playing` 420 ms after the start, with media time already at 1.032 s while the AudioContext clock is approximately 389 ms. The exact observations are retained in `browser-controlled-run.json` and its original artifact; their provenance and hashes are in `browser-controlled-run-provenance.json`.

This does not prove whether audio samples were skipped, queued ahead by the Linux WebKit output path, or affected by another mechanism. A constant initial offset differs from a demonstrated sustained increase in speaking speed. Serial playback did not resolve it, so concurrency alone is not the cause established by this comparison. No tolerance, required case or source guard is relaxed. Browser acceptance remains failed pending a targeted startup-clock investigation.

## Startup controls and actual rendered output

The isolated [32-control run 48973613549](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48973613549), source `7a7d9e53037161da90b8a9b7289fb5b92cc2a8a9`, collected every requested control successfully. Native Audio with MP3, PCM WAV, MP3 without Xing and AAC progresses linearly. Actual MusicPlayer through Web Audio reports a roughly 1.024–1.056 s media-clock discontinuity within one approximately 50 ms observation interval, while the AudioContext clock remains linear. Preloading postpones the same discontinuity. Fresh/reused processes and request interception on/off reproduce it. The source/header and request-routing alternatives therefore do not account for this Web Audio-specific clock observation.

The independent [rendered-gain run 48974296123](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48974296123), source `46c7cdd483944d6695f9656a95a46115232fb14c`, captured six actual five-second PCM streams from MusicPlayer's gain output. Its original audible route remained connected. Immediate-click ScriptProcessor captures preserved the original source positions with 75.25–86.875 ms delay and waveform correlation at least 0.99844; source progression remained at normal speed. Prepared AudioWorklet controls likewise retained the source with about 23 ms delay. These are actual output samples, not currentTime or ended observations. Their five-second scope does not establish the full narration tail; two complete-output controls are required separately.

This output evidence invalidates the original raw-producer-ended wall-time check as a measure of acoustic completion. It does not erase either failed run. The corrected full scene gate still requires all 22 cases, rate 1, no seeks, a natural producer end, complete source durations, localization and clean pages. It retains the same exact 250 ms lower-bound tolerance, now applied to the observed DOM transition into `data-phase="leaving"`, before the fade itself begins. Native producer EOS and its raw elapsed clock remain in every report as diagnostics. Return/finish callbacks cannot substitute for the observed fade-start boundary.

The production correction uses only the existing frame/effect path: position advances by at most real active time and the reported source upper bound, without a catch-up burst. A known producer end does not fade or pause queued output until its full nominal duration has elapsed. Valid actual media duration takes precedence; a finite producer end position or authored duration provides bounded recovery if metadata is unavailable. Observable native progress also starts the clock if a host leaves play() pending; a late fulfillment cannot reset progress. Explicit Skip, background suspension, resume, silent fallback and genuine stalls retain their existing behavior. No production tap, AudioWorklet, new timer, speed change or new audio hook is introduced.

## Complete rendered-tail controls

The separate [full-output run 48975419184](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48975419184), source `332d492a5a8ba7b256da95c853320c418660faaa`, succeeded. It recorded actual gain output for Drelvorn (30.59 s) and Talvrek's outro (36.17 s), each through the complete nominal recording plus 0.5 s. The original audible route remained connected; no player pause occurred until capture completion.

Both independent full-reference comparisons passed prefix preservation, normal playback rate, continuity and the complete tail: 58/58 reliable Drelvorn windows and 70/70 Talvrek-outro windows, median local rate 1, `fullNarrationVerified=true`, and no failures. There were no media/page errors, seeks or rate changes. This is complete output proof for those two unchanged recordings through actual MusicPlayer, separate from the required 22 actual StoryBriefing cases.

Original artifact `16616594739` has ZIP SHA-256 `66f28b08feea289e0bec8e45b54fd7c617e8ba4b09a20f7546ceee576a43abd7` and extracted JSON SHA-256 `862a89b2919b01a090aefc45ca65db859581a3f69001e79f87ceb06d68e329cc`. The first two failed raw-EOS runs remain failures in this record; complete output evidence explains the corrected acoustic interpretation rather than replacing them with an undocumented retry.

## Final complete-scene acceptance

The corrected full-scene [run 48976150434](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48976150434), source `632a3bbd202c848cb9bba859bf541d4d68c258f0`, passed all 22 distinct required cases: eleven Chromium and eleven WebKit. All 22 recorded source hashes and all eleven MP3 hashes exactly match that source. Every native producer EOS preceded observed DOM fade-start, return and finish. Playback rates stayed 1; there were no seeks or media errors.

The exact unchanged 250 ms lower-bound check passed at the observed start of the fade in every case. In fact, all fades began after the nominal recording duration: 43.2–163.6 ms later in Chromium and 269–1769 ms later in WebKit. Raw WebKit EOS offsets of −782 to +869 ms remain diagnostic data in the original report. No callback after a fade substitutes for the observed fade boundary.

Original artifact `16618031907` is retained as `browser-final-artifact.zip`, ZIP SHA-256 `c5b3dfcbd9e97c3a5cf7d80bcbba5d64603b8c543c3aec9efbb9533193fad5d7`, extracted JSON SHA-256 `24821ef900aeda9d61804a4dd8489eb2d932e76e3a6503158a8536ae8f62bcbd`. `browser-final-verification.json` and `browser-final-provenance.json` retain the independent acceptance summary. Historical failures above remain recorded. This audio acceptance is separate from the mandatory localization matrix and publication status.
