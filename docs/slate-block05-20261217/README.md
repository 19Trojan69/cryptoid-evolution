# Block 05 — Slates 057–071, 17 December 2026

Prepared from the actually published Testnet commit
`c52d0278801ad6f14c0ef5df872f6b5750a4143c` on
`codex/story-subtitles-testnet-20261211`. The supplied original replaces all
fifteen Level 20–24 briefings, boss intros and boss outros for Vorathen,
Drazkell, Nethrava, Valdrek and Korzeth in their existing order.
All 629 canonical word strings, 70 sentence groups and eighteen translated
caption packs remain unchanged. Only these scenes' audio URLs and complete
source-aligned word/playback timings change. The opening, Blocks 01–04,
other scenes, gameplay and owner-only Admin authorization are preserved.
The existing Admin Story view exposes the same fifteen recordings individually.

## Source, unchanged rate and complete coverage

The original uploaded MP3 is 6,133,487 bytes, 48 kHz stereo and decodes to
13,376,640 stereo sampleframes = 278.680000 seconds. SHA-256:
`620a3318ae6ea67f529fbb9737fd6aa45c735bf7ad6c57fb4cad22d4d1ffc966`.
The source Library identity is recorded in the manifest. The original upload
and machine/model caches are not copied into Git or public game assets.

All original source frames are retained at least once and in order; all aligned
spoken intervals are retained exactly once. No speed, pitch, resampling,
normalization, dynamics compression or voice generation is applied to exports.
The permitted transforms are contiguous source intervals, guarded squared outer
music fades and digital-silence padding. Exports retain 48 kHz stereo and rate 1.
Every ordinary fade lasts at least 300 ms and stays at least 350 ms outside the
independently estimated spoken boundary. Every clip has at least 600 ms lead-in
and 1.8 seconds after the last canonical word, with silence padding when needed.

Four short gaps would allow only 50–70 ms midpoint fades in the tightest cases.
Measured music-only overlaps instead retain smooth guarded fades. These are
explicit source-music duplicates, not duplicated speech or duplicated slates:

| Adjacent scenes | Source interval (seconds) | Duplicated frames | Music seconds | Guard to each neighboring speech boundary |
| --- | --- | --- | --- | --- |
| vorathen-outro → level-21 | 57.830000–57.930000 | 4,800 | 0.100000 | 0.55 s |
| nethrava-outro → level-23 | 166.990000–167.450000 | 22,080 | 0.460000 | 0.19 s |
| valdrek-outro → level-24 | 218.290000–218.790000 | 24,000 | 0.500000 | 0.15 s |
| korzeth → korzeth-outro | 255.470000–255.630000 | 7,680 | 0.160000 | 0.49 s |

Total duplicated music is 58,560 sampleframes = 1.22 seconds; retained source
frames including overlap are 13,435,200. The verifier independently measures
these exact sample intervals, requires at least 50 ms separation from both
adjacent spoken boundaries, rejects speech duplication/omission/reordering and
requires the declared and measured overlap lists to agree. There is no claim
that every source frame appears globally exactly once.

## Scoped preservation of the uncertain original ending

The last canonical word in Slate 071 ends at source 273.32 seconds. Its complete
original post-canonical tail is 5.36 seconds. Prompt-free small.en additionally
emits an unconfirmed website-like phrase at 277.26–278.66 seconds. That segment
has no_speech_prob 0.9608452916; the first word has probability 0.0008892569,
and seven subsequent word estimates have zero duration at 278.66 seconds.
Prompt-free base.en emits no corresponding phrase. These are model observations,
not a personal determination of what is audible. No added phrase is adopted into
the canonical script, and the raw recognition remains available for hearing review.

An artificial final fade would touch that uncertain interval. The last clip
therefore preserves its entire original ending without an added final fade.
Its source tail is bit-identical before encoding; an exact tail PCM hash binds
that claim. 85,440 frames = 1.78 seconds of silence follow the source, leaving
1.8 seconds after even the uncertain 278.66-second endpoint. The full final clip
lasts 24.99 seconds. No tail audio was trimmed based on ASR.

This is a tightly bounded verifier exception for exactly source SHA above,
`korzeth-outro`/Slate 071, original source end frame 13,376,640,
uncertain interval frames [13,308,480, 13,375,680], zero added ending-fade samples
and exactly 85,440 padding frames. All other fades remain mandatory. Both the
renderer and verifier guard zero-fade transforms explicitly, never applying
`cut[-0:]` to the whole clip. The canonical and uncertain endpoints remain
separate. Neither endpoint is human listening approval.

## Encoding review and the single PCM16 WAV

Fourteen final clips use 320 kbps MP3. Slate 068 (`valdrek-outro`) instead uses
PCM16 WAV with the same 48 kHz stereo sample count, rate, gain, fades and padding.
The initial default MP3 measured 34.920130 dB SNR, below the unchanged 35 dB gate.
Explicit LAME algorithm quality 0 measured 32.984114 dB. A bounded comparison of
qualities 0–5 with joint/true stereo at 320 kbps found no passing candidate;
the best measured 34.981822 dB. Original failure reports and structured codec
comparison remain in the private proof history. `codec-review.json` records
all twelve configurations and the selected fallback without changing source PCM.

PCM16 WAV measures 84.319789 dB against the same expected float PCM. Converting
float source samples to PCM16 quantizes them; mathematical losslessness is not
claimed. No source processing or weakened quality gate was used to force a pass.
The superseded rejected public MP3 is absent. Exactly fifteen active outputs
remain (fourteen MP3 plus one WAV). Across all fifteen clips the minimum measured
SNR is 35.723667 dB. MP3 encoding is lossy.

## Recognition, canonical alignment and private full-clip hearing samples

Full, independent, prompt-free small.en and base.en recognition returned 639 and
631 words, with 619 and 611 normalized exact canonical token matches. Both split
two canonical hyphenated compounds into separate ASR words; their complete
intervals are merged without changing source time. Small's eight extra tail words
are kept as unconfirmed model-only evidence outside canonical alignment.
All 629 canonical words have positive monotonic source times. Whole sentence
groups select one independent model, avoiding three zero-duration estimates in
each raw model; no supplied-token acoustic alignment is used in Block 05.
`alignment-report.json` retains all group selections and raw timing limitations.

`model-provenance.json`, raw transcripts, `asr-comparison.json` and
`asr-provenance.json` record model revisions/checksums and recognition settings.
The source's embedded lyrics match the canonical script after whitespace
normalization; metadata confirms the supplied script, not its actual pronunciation.
ASR input is separately converted to mono 16 kHz float32 only to avoid the
PyAV 19 decoding incompatibility; exported recordings retain original stereo48kHz.

`hearing-review.json` has five priority candidates: her/a in 063, as/has in 064,
records/record in 065, signed/sign in 071, and the uncertain noncanonical tail in
071. Twelve secondary proper-name, homophone or word-ending recognition
observations remain recorded. They are not established audio defects. All prior
Block 01/03/04 findings remain referenced and open for the shared final review.

A private hearing collection byte-copies each of the twelve affected COMPLETE
verified production clips exactly once, retaining its actual MP3/WAV extension.
Its index binds hashes, durations, source and individual-clip times, candidate
phrases and review status. These are full original-rate clips, with no extra
cutting, re-encoding or gain changes. The private collection is outside Git and
is retained with the Library proof archive. No personal hearing approval or
physical iPhone/Pi Browser acceptance is claimed.

## Reproduction and required release validation

From this checkout, with the original authorized uploaded source retained outside
Git:

```sh
python docs/slate-block05-20261217/render_media.py --source '/absolute/path/Block 05 - Level 20-24 - Slates 057-071.mp3'
python docs/slate-block05-20261217/verify_media.py --source '/absolute/path/Block 05 - Level 20-24 - Slates 057-071.mp3' --report /tmp/block05-media-check.json
```

`recognize.py` reproduces both pinned prompt-free full decodes;
`align_source.py` reconstructs the canonical-token mapping from the retained raw
independent transcripts. The media verifier reconstructs exact pre-encode PCM,
checks every canonical token/sample timestamp, full ordered coverage, all overlap
and fade constraints, output sample counts and SNR >=35 dB. All fifteen media
checks passed locally; source preservation and browser checks are recorded
separately by the release process.

Before Testnet publication require all fifteen complete rate-1 recordings in the
real StoryBriefing/MusicPlayer path in Chromium and WebKit, including the PCM16
WAV, no seeking, media errors or early transition, and full end/fade/return/finish.
Preserve all previous-block regressions and the existing strict 19-language,
three-viewport, two-engine matrix and original font/glyph/scroll/negative/native
frame gates. Frontend/backend, typecheck and localization gates must pass.
Finally check every newly served audio byte and actual bundle binding, record
commit/deployment and keep Mainnet outside this release. Technical playback and
ASR do not replace personal listening.

## Native foreground activation verification, 17 December 2026

The original release matrix run 49958370980 failed twice in Chromium portrait:
first during a Polish Admin native frame callback, then during a Russian Galaxy
scroll assignment. Original failures and native diagnostics remain preserved in
the private checkpoint. No specific Chromium internal cause is established.

Isolated diagnostic run 49979307830, source
`c3352f8b0a1f506d533e27184f3fa515b8e7ab41`, completed successfully with the
original Playwright 1.65.2 / Chromium 159 pins and all nineteen portrait languages.
It tests a minimal harness correction: freshly observe visibility and focus
before every native callback, and request real foreground activation only when
the observed page needs it. Activation is followed by a fresh state read.
Already-visible focused pages retain the same strict state predicate without
repeated activation. Initial state and requested/performed activation are recorded.

The release candidate adopts only that layout helper and its tests. The native
requestAnimationFrame observer, two strictly increasing callback timestamps from
one document, 32-callback budget, 180-second deadline, font/glyph/scroll/negative
controls and all product/audio sources remain unchanged by this correction.
Thrown activation or failed visibility reads cannot reach frame qualification.
The isolated diagnostic is evidence for this mitigation, not release acceptance
or proof of a specific Chromium lock. A new complete six-profile, 114-case
release matrix must pass for the updated candidate before publication.

## Explicit native tracing in the mandatory Chromium QA configuration

The regular e98 candidate run 50000320780 failed in portrait in both attempts:
first a French Galaxy second-frame request, then a Spanish first-frame request.
The complete failed reports remain preserved. Redundant foreground activation
was therefore not established as a reliable correction of the native hang.
Independent controls 49979307830 and 50003418547 each passed all nineteen portrait
languages with native tracing plus the external host observer. The latter used
the exact e98 source without an Admin or product patch. These observations do not
establish tracing-only causality or a particular internal Chromium defect.

The mandatory matrix now explicitly enables its existing Galaxy native tracing
option in every Chromium profile. WebKit retains its existing configuration.
This defines the instrumented QA environment; it does not claim an uninstrumented
browser or physical-device fix. No product, rendering flag, browser pin, callback,
font, glyph, scroll, input, negative control or deadline changes accompany it.
Real two-frame qualification, the 32-callback budget and 180-second locale bound
remain mandatory. The observer's timers never satisfy a frame requirement.

Publication requires fresh complete 114-case and 142-playback evidence bound to
this exact candidate, with tracing actually requested, enabled and started in
all 57 Chromium cases. Successful traces are discarded by the existing bounded
observer; diagnostic failures remain visible in the independent review. Earlier
uninstrumented failures remain part of the release record. A passing instrumented
matrix establishes functional coverage in that environment, not a reliable
native scheduling fix. Personal listening and physical-device acceptance stay open.


## Preserve failed layout receipts without changing acceptance

The d8597efb candidate's WebKit portrait Chinese Terms check failed at
`legal-terms/desktop-keyboard-end` with the existing same-document time-origin
guard. Its default internal layout evidence was discarded when measurement threw,
so that failed run does not contain the raw origin pair and its cause is unknown.

Caught layout failures now retain a bounded, immutable host-side snapshot on the
original Error, with a WeakMap fallback for frozen errors. The report stores all
retained raw attempts, including the rejected receipt, before further diagnostics;
the locale entry keeps its first snapshot. Metadata capture/formatting failure
cannot replace the original throw. Finite clocks remain exact; nonfinite diagnostic
values are tagged for JSON. No snapshot is used to qualify native frames.

The observer, same-document/clock/visibility predicates, two-frame requirement,
32-attempt budget, 180-second deadline and font/scroll/negative gates are unchanged.
Seventeen appended failure-evidence controls and all 79 original focused gate tests
pass in an isolated Node fixture. They do not recover the previous missing pair,
identify a native cause, establish browser/physical-device acceptance or override
the failed full matrix. New candidate checks remain mandatory before any release;
all earlier failed artifacts and open hearing findings remain preserved.

## Retain the actual Document during layout verification

Mandatory run `50017242587`, from verifier parent `40a3014` and CI source
`91c09116150f782f1b1816185dd8c7f48fd3ae3d`, retained a different WebKit failure:
Czech landscape Admin layout callbacks had native clocks `50894` and `50910`,
with raw origins `1797499597675` and `1797499597676`. Both receipts were visible,
focused and needed no activation. The old verifier rejected the one-millisecond
origin difference. Its receipts contain no actual Document reference, so they
cannot establish whether navigation happened. The earlier Chinese raw pair is
still unavailable. Neither failure is relabeled as a proved browser defect.

The numeric origin was an unreliable identity proxy. Official Playwright 1.65.2
declares WebKit 27.2/revision 2388 and pins upstream
[`5b391e6d3b14d549908dad2c6695999291313f30`](https://github.com/microsoft/playwright/blob/v1.65.2/browser_patches/webkit/UPSTREAM_CONFIG.sh).
That source's
[`Performance::timeOrigin()`](https://github.com/WebKit/WebKit/blob/5b391e6d3b14d549908dad2c6695999291313f30/Source/WebCore/page/Performance.cpp#L164)
recomputes a wall-clock approximation on every getter. Its
[`GenericTimeMixin::approximate()`](https://github.com/WebKit/WebKit/blob/5b391e6d3b14d549908dad2c6695999291313f30/Source/WTF/wtf/GenericTimeMixin.h#L115)
samples both current clocks. Official [WebKit bug 258572](https://bugs.webkit.org/show_bug.cgi?id=258572)
records same-page origin drift and identifies that recomputation. This supports
repairing the proxy, without proving the cause of either failed case.
[HR-Time sections 4 and 7.2](https://www.w3.org/TR/2026/WD-hr-time-3-20261106/)
define a stored time origin and initialized monotonic epoch; this repair does
not claim that changing origins are intended specification behavior. The pinned
source already includes the rounded return type from the separate
[May 2026 precision-conversion fix](https://github.com/WebKit/WebKit/commit/086636ae5104545f47d901c6dc6ee634ca547a3b).

The verifier now retains one plain `JSHandle` wrapper containing the actual
Document before fonts settle. Every evaluation uses the current page context
and the original wrapper. Font readiness, finite transitions, every native
callback attempt and final DOM measurement check actual object equality.
Both the pre-request and delivered-callback identity observations must be
exactly true, including ignored equal-clock attempts. Navigation, disposed or
wrong-context handles and a different actual Document fail closed; there is no
reacquisition. A plain wrapper avoids automatic DOM-node handle adoption.
Official [Playwright handle documentation](https://github.com/microsoft/playwright/blob/v1.65.2/docs/src/api/class-jshandle.md)
and [context guards](https://github.com/microsoft/playwright/blob/v1.65.2/packages/playwright-core/src/server/javascript.ts#L266)
describe that reference/context lifetime.

Finite raw origins before and after callbacks remain exact diagnostic evidence;
origin changes are explicitly recorded. Two strictly increasing real native
callback clocks, the 32-callback budget, existing 180-second lifecycle deadline,
fonts, glyphs, scroll and input gates remain mandatory. There is no timer frame
substitute, changed browser pin or new rendering flag. The wrapper is disposed
after completed success or failure; disposal failure cannot replace an earlier
error or make a successful settlement pass. Blocked operations remain owned by
the existing deadline and context cleanup. Bounded failure snapshots include
observed identity booleans and raw origins. The explicit phase cap is now
`2 * 32 + 4 = 68` for the single capture phase, still under the 64 KiB bound.

The regular harness additionally requires a native positive measurement plus
isolated navigation, disposed-handle, wrong-context and different-Document
negative controls. Aggregation rejects omitted or inconsistent control evidence.
The navigation control counts two host frame evaluations, with only the first
native callback delivered before navigation makes the retained wrapper unusable.
This is distinct from claiming two native requests in that rejected fixture.

Local preparation passed 304 focused controlled Node tests, including a complete
32-attempt/68-phase untruncated failure trace below 64 KiB. These fixtures do not
establish native browser behavior. The new regular native controls and a fresh
complete 114-case/142-playback candidate run remain required; they were not run
during this preparation. Chromium's native scheduling cause, physical-device
acceptance, personal listening and publication remain unresolved.
