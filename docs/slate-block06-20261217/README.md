# Block06 — Slates072–086, Level25–29

Published baseline: `5d65092392545d81e30ce1c19df6f59dfe7c4b3a`, tree
`4ea865a3858aabaafef9a0d6ee6e9bd150dfd8a0`. Only the fifteen existing briefing/intro/outro scenes receive new audio URLs and complete source-aligned word times. Every canonical word, sentence group, translation, title and gameplay source remains unchanged by the import.

The actual source is the authorized Library original **Block 06 - Level 25-29 -
Slates 072-086.mp3**: SHA-256
`424a490960a3dda2b2ac5a7a977327562db658276114d4aa30cc091c30b5f0f4`,
13,440,000 stereo frames / 280.0 seconds, 48 kHz stereo. Source PCM SHA-256 is
`ad908be47b09d2d01982bd0f67429752ccb02b80acba6977d3b6453adc84881d`.
The original and model caches remain outside Git and public assets.

## Reused implementation and deliberate changes

The actual Block05 helpers are under
`docs/slate-block05-20261217/`. Their `recognize.py` performs
pinned, prompt-free `small.en` and `base.en` recognition; `align_source.py`
maps canonical tokens to independent timestamps and chooses whole groups;
`render_media.py` preserves contiguous source intervals; `verify_media.py`
reconstructs the PCM and enforces source coverage and quality. The private
`recovered-block05/scratch-helpers/integrate_block05.py` preserves every other
raw campaign scene span when integrating only audio and word times.

This preparation parameterizes input paths and canonical counts; it does not
copy Block05 source/frame constants, its Slate068 WAV choice or its special
Slate071 uncertain-tail exception. `align_source.py` recreated the actual
retained Block05 `alignment.json` and `asr-comparison.json` byte-for-byte before
being used on the new source. That regression involved no audio generation.

Audio helpers in this directory:

| File | Purpose |
| --- | --- |
| `align_source.py` | Preserve canonical text, select complete positive-timestamp groups, retain raw differences and fail closed on missing boundaries |
| `plan_intervals.py` | Produce an explicit frame plan without opening source audio; bind conservative two-model edge envelopes and a fresh ending decision |
| `render_media.py` | Render an approved plan to a fresh private folder; source/PCM/ending identity guards remain mandatory |
| `verify_media.py` | Independently reconstruct permitted transforms, enforce all sample/text/quality gates and bind evidence hashes |

## Fresh acoustic limitation and ending decision

Both full independent models return 654 raw words for the 655 canonical tokens.
They merge `a tow bay` / `tow bay` in Slate078 group0 into `Atobe` / `Tobey`.
The original independent whole-group aligner correctly refused that group.
Additional prompt-free context runs, including pinned `medium.en`, retain the
same merge. No word times are interpolated.

The selected resolution is the **entire eight-word group** from the actual,
neighboring-context base.en `ctranslate2.models.Whisper.align` result, not a
hybrid of multiple timestamp runs. The target group is internal to supplied
previous/target/next canonical groups in the continuous 112.6–127.2-second
analysis window. Native acoustic estimates include `tow` 120.34–120.52 and
`bay.` 120.52–120.76. The exact evidence SHA-256 is
`23e56daf45960a8dbd75c4a5b13d6e0d2e12a191277ee6f46bda01c9c5072ffb`.
This one group is explicitly **canonical-text-assisted acoustic alignment**,
with `canonicalTextProvided=true`, `independentRecognition=false` and
`arbitraryInterpolation=false`. The other 70 groups use the original independent
full-source estimates. The report retains `independentOnly=false`; assisted
alignment does not prove the pronounced words or close personal hearing review.

Both full raw models end the final canonical word at 275.38 / 275.30 seconds
and emit no extra tail words. The original tail still has a nonzero terminal
edge. The fresh, separately approved technical decision applies a 600 ms
squared fade at 279.4–280.0 seconds, 4.02 seconds beyond the conservative raw
speech endpoint. All original frames remain retained; no tail is truncated.
`ending-review.json` binds the raw transcripts and numerical tail evidence.
Personal hearing remains open.

## Preserved gates

Every source frame must occur at least once and in original order; every aligned
spoken interval must occur exactly once. Explicit music overlaps must remain
at least 50 ms from both conservative raw speech edges. The planned seven
overlaps total 61,440 frames / 1.28 seconds, with at least 250 ms speech clearance.
All ordinary fades last at least 300 ms and remain at least 350 ms outside
the conservative source-speech envelope. Lead-in is at least 600 ms and ending
tail at least 1.8 seconds, with digital silence padding as required. The complete
original final tail remains inside the last retained interval.

Exports retain 48 kHz stereo, rate 1, original gain outside allowed fades, and
unchanged 655 canonical word strings / 71 group structures. No time stretching,
pitch change, normalization, compression or generated voice is permitted.
Final decoded frame counts must equal exact pre-encode counts. Exact pre-encode
float32 PCM hashes and output hashes are required. Every encoding must meet
SNR >=35 dB; MP3 is lossy. An explicit same-rate PCM16 WAV fallback is permitted
only after fresh measured MP3 failure; PCM16 quantizes float samples and is not
mathematically lossless. No Block05 codec exception is inherited.

## Actual media result

All fifteen initial320kbps MP3 candidates passed the unchanged35dB gate. Minimum measured SNR is **38.340636dB**, in Varnokh's intro; exact decoded frame counts and pre-encode PCM hashes passed for every clip. No WAV fallback was needed. `media-verification.json` binds the exact manifest, runtime updates, alignment, ending review and conservative envelope hashes. These are local source/media checks, not browser or personal hearing acceptance.

`hearing-review.json` records four priority observations (asked/ask, Slate078 tow/bay timing ambiguity, flying/fly, in/and busy ports) and15secondary observations. All previous Block01/03/04/05 findings remain open for the shared END hearing round. These are unconfirmed model observations, not established defects.

## Reproduction

Prerequisites: Python3 + NumPy, ffmpeg/ffprobe. Recognition separately requires
the pinned packages/models recorded in `ASR-EVIDENCE.md` and the retained provenance here; those
are not needed for reproducing alignment from the retained raw JSON evidence.
Run the following commands from the repository root. Alignment/planning/rendering produce fresh private reproduction outputs under `/tmp/block06-reproduction`; they do not overwrite accepted evidence. Use the
authorized source's actual location with `--source`; absolute observed source
paths in evidence are not the only supported runtime paths.

```sh
python docs/slate-block06-20261217/align_source.py \
  --canonical-map docs/slate-block06-20261217/canonical-map.json \
  --transcripts docs/slate-block06-20261217 \
  --output /tmp/block06-reproduction/aligned \
  --source-sha256 424a490960a3dda2b2ac5a7a977327562db658276114d4aa30cc091c30b5f0f4 \
  --group-evidence docs/slate-block06-20261217/alignment-canonical-context-level27-g0-base.en.json

python docs/slate-block06-20261217/plan_intervals.py \
  --alignment /tmp/block06-reproduction/aligned/alignment.json \
  --boundary-envelopes docs/slate-block06-20261217/boundary-envelopes.json \
  --source-sha256 424a490960a3dda2b2ac5a7a977327562db658276114d4aa30cc091c30b5f0f4 \
  --source-frames 13440000 \
  --source-library-file-id libfile_fde3_f-10409311f2888191919a53257ac376a3_e76b4b11a1a88191b2113517a34693a1 \
  --source-filename 'Block 06 - Level 25-29 - Slates 072-086.mp3' \
  --ending-treatment guarded-fade \
  --ending-review docs/slate-block06-20261217/ending-review.json \
  --output /tmp/block06-reproduction/clip-plan.json

# Run only after the concrete plan/evidence review is accepted.
python docs/slate-block06-20261217/render_media.py \
  --plan /tmp/block06-reproduction/clip-plan.json \
  --source-identity docs/slate-block06-20261217/source-identity.json \
  --source '/absolute/path/Block 06 - Level 25-29 - Slates 072-086.mp3' \
  --alignment /tmp/block06-reproduction/aligned/alignment.json \
  --boundary-envelopes docs/slate-block06-20261217/boundary-envelopes.json \
  --canonical-map docs/slate-block06-20261217/canonical-map.json \
  --campaign frontend/src/pages/story/robotCampaign.json \
  --ending-review docs/slate-block06-20261217/ending-review.json \
  --output /tmp/block06-reproduction/render-candidate-mp3

python docs/slate-block06-20261217/verify_media.py \
  --source-identity docs/slate-block06-20261217/source-identity.json \
  --source '/absolute/path/Block 06 - Level 25-29 - Slates 072-086.mp3' \
  --manifest /tmp/block06-reproduction/render-candidate-mp3/media-manifest.json \
  --alignment /tmp/block06-reproduction/aligned/alignment.json \
  --boundary-envelopes docs/slate-block06-20261217/boundary-envelopes.json \
  --canonical-map docs/slate-block06-20261217/canonical-map.json \
  --updates /tmp/block06-reproduction/render-candidate-mp3/runtime-campaign-updates.json \
  --ending-review docs/slate-block06-20261217/ending-review.json \
  --media-directory /tmp/block06-reproduction/render-candidate-mp3/media \
  --report /tmp/block06-reproduction/render-candidate-mp3/media-verification.json
```

If an encoding fails the unchanged gate, retain its failed report; any bounded
codec comparison or explicit `--wav-slate` rerender uses a fresh output folder.
The source plan and PCM remain unchanged.

## Task boundaries and next checks

This pipeline owns alignment/render/media evidence only. The scope/integration
agent owns raw-span campaign edits, contract/inventory updates and the exact
Block06 scope verifier. The browser agent owns the new full natural playback
checker/workflow. Integration must preserve the opening and all prior 71 Block01–05
clips, the other 134 campaign scenes, every translation/title and gameplay source.
Keep existing inventory150 and original-media contract360 entries unchanged in
count. Fresh technical browser/release evidence is separate from audio evidence;
old failed browser experiments are never accepted as a current result.

All raw differences, proper-name candidates and Slate078 acoustic uncertainty
remain collected for the shared END hearing round. Audio evidence does not itself establish or authorize publication; deployment and provider records are handled separately by the release process.


## Reviewed QA browser isolation

The first candidate CI remains preserved with170/172 playback cases; two WebKit
producer clocks stalled and never emitted ended. Their native cause is unproven.
The reviewed QA-only revision launches one fresh WebKit browser per required scene
exactly once and mirrors the real Admin finish close/unmount lifecycle. Chromium
keeps its three workers in one browser. It records bounded native diagnostics;
all original producer-ended, rate1, no-seek, full fade/return/finish and exact250ms
fade-bound assertions remain byte-identical. See `QA-ISOLATION.md`, the exact
13-file `qa-patch-review.json`, and77controlled lifecycle/fixture/negative guards.
Every172playback case and114localization case must pass freshly from the updated
candidate; the earlier successes and failures are not acceptance for this QA revision.
