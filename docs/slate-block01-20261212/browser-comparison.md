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
