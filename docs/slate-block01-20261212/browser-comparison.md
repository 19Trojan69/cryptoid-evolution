# Natural playback: first CI result and controlled follow-up

The first real-browser run is [48970915543](https://github.com/19Trojan69/cryptoid-evolution/actions/runs/48970915543), head `9df956bc74cf6b29b6110f4fa5662410961cc664`. Both engines installed successfully. All 22 cases executed: all 11 Chromium cases and seven WebKit cases passed. Four WebKit cases failed the unchanged elapsed-wall-time check: `drelvorn`, `level-four`, `talvrek`, and `talvrek-outro`.

Each failed case reports `Playback cannot be accelerated`, with no page errors or prohibited network requests. The first harness assigned raw media observations only after its assertions, so the failed cases do not retain their numeric elapsed durations or event arrays. Those values cannot be recovered from the original artifact or logs and are not inferred. The exact artifact, original extracted JSON, hashes and source provenance are retained alongside this note.

Successful WebKit cases range from roughly three seconds later than the media duration to 245 ms earlier. This does not establish the cause of the four failures. Concurrent Linux audio graphs are an unproven environment hypothesis.

The controlled follow-up keeps the product source, recordings, all 22 required cases, natural playback, playback rate 1, no-seek rule, and exact 250 ms lower-bound tolerance. Only WebKit case concurrency changes from three contexts to one. Chromium keeps three contexts. Read-only wall-clock and AudioContext-clock observations are additionally captured, and all raw observations are saved before assertions, including failed cases. Per-case results are printed during CI execution. There are no retries or successful-case substitutions inside the verifier.

The follow-up must independently pass all 22 cases before browser acceptance is claimed. The first failed run remains part of the record even if the controlled follow-up succeeds. Neither Linux engine is a physical iPhone or Pi Browser acceptance test.
