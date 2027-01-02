# Current minimal-observer playback qualification

The selected mode is fixed cleanup-shared: one reused WebKit browser per block
workflow, sequential once-only cases, and one Chromium browser with three workers.
Every case uses a fresh context and the genuine button/StoryBriefing/MusicPlayer
path. There are no adaptive modes, retries or skips. Real Admin finish observes
the final callback, detaches observation, closes the same player and unmounts the
briefing. Native browser/context cleanup failures remain failures.

The isolated five-way diagnostic observed legacy-shared6/6, cleanup-shared6/6,
cleanup-fresh6/6, rich-shared0/6 and rich-fresh0/6, each across two fixed three-case
rounds. Source, artifacts and all failed raw observations remain archived. This
supports using the tested minimal observation bundle in these conditions. It does
not identify one getter, HTTP observer, upstream native defect or physical-device
cause; the variants ran on independent CI runners. The diagnostic PR remains
isolated and is closed unmerged after its evidence is archived.

The six current fixtures are byte-identical to the actual cleanup-only A/B
fixture SHA-256 a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd.
They retain the original EFEB core native event/currentTime/duration/rate/error
observations. Qualification adds no early buffered/played/seekable/readyState or
networkState getters and installs no extra Playwright HTTP/sizes observers.
The original same-origin GET/HEAD safety route and source hashes remain required.
Rich/fresh QA notes and c47 results are historical, not the current release mode.

All original mandatory producer-ended, DOM fade/return/finish order, rate1,
no-seek, media/page/network errors, monotonic time updates and exact250ms fade
predicates remain byte-identical, SHA-256
be3e130e7a560f703319428ffaf3faea01973bea1692dae839bec0a85851a65c.

A separate host-only integer guard binds native producer duration to the COMPLETE
source. All86 existing production recordings were independently decoded read-only
at48k stereo, and their actual decoded frame counts matched every manifest and
round(authoredDuration×48000) exactly. The actual recording hashes, frame counts,
PCM hashes and toolchain are retained in qa-source-durations.json. At qualification
the actual media bytes and authored sample count are rebound before playback.
At EOS, abs(round(nativeDuration×48000)−independentlyDecodedOutputSamples) must be
at most4608samples (0.096seconds/four MP3 frames). Authored samples must equal
full decoded source samples exactly. No source time is rescaled or synthesized.
The170 successful old cases had maximum native/authored deviation2208samples;
the new guard also rejects truncated native EOS that could match its own short
reported duration. Missing EOS still fails the untouched original predicate.

qa-playback-policy.json fixes only the selected shared mode and binds all five
actual diagnostic ZIP hashes. qa-patch-review.json freezes the13 QA sources and
its supporting policy/duration evidence. All six reports hash-bind these files.
33 controlled guards cover actual old predicates, ±4608/4609 boundaries, early
native truncation, authored mismatch, fixed shared lifetimes, failed cleanup and
actual transformed fixture close/unmount behavior. They are controlled evidence,
not fresh native playback acceptance.

Run locally after dependency setup:

```sh
node --test docs/slate-block06-20261217/qa-tests/*.test.mjs
```

The candidate still requires all172 fresh playback cases and114 fresh localization
cases. Prior successes, failed richer QA runs, and diagnostic-only data do not
qualify this final revision. Product source, audio bytes, every language and the
separately reviewed native/package/VM verifier revisions remain unchanged.
