# Block 03 — Slates 027–041, 15 December 2026

Prepared from actually published Testnet source `23b8c172849e67ef2f22dd46e1bb130d9bbbcd1d`.
The supplied Block 03 recording replaces all three existing Level 10–14 handoffs
for Thalverik, Skorveth, Azhrel, Dornavik and Velkrath. All 629 canonical words,
71 existing groups, chapter titles and eighteen translated caption packs remain
unchanged. Audio URLs, complete durations and aligned word times follow the new
recording. The original opening, Blocks 01/02 and all other scenes are preserved.
The existing owner-only Admin story view automatically plays these same files.

## Complete media and original pacing

The complete source has 13,305,600 decoded stereo sample frames at 48 kHz.
Each output retains a contiguous original interval at rate 1, with no tempo,
pitch, normalization, compressor or voice-generation operation. Every original
source frame is retained at least once; the measured music-only overlap is
0 frames. Squared fades stay at least 0.30 seconds outside the estimated
speech edges. Each export has at least 0.5 seconds before speech and 1.8 seconds
after it, adding trailing digital silence where necessary. The last outro keeps
all 5.360 seconds of original source after its final aligned word.

`media-manifest.json` binds all cuts, padding, fades, complete output lengths,
source identity and pre-encode PCM hashes. `media-verification.json` reconstructs
the exact transform, checks every canonical word/sample timestamp, requires full
ordered source coverage, and compares decoded MP3 sample counts and SNR ≥35 dB.
All fifteen clips pass; minimum measured SNR is 37.404855 dB. MP3 output is
lossy and is not represented as lossless. New versioned URLs prevent old cached
robot/recorded narration from serving as these replacements.

The original uploaded MP3 remains the saved attachment identified in the manifest;
it is not copied into the repository or public game assets. Reproduce the check:

```sh
python docs/slate-block03-20261215/verify_media.py \
  --source '/absolute/path/to/Block 03 - Level 10-14 - Slates 027-041.mp3' \
  --report /tmp/block03-media-check.json
```

## Speech evidence and remaining hearing review

Independent recognition, focused checks, source-alignment estimates and their
limitations are retained alongside this report. Canonical script and embedded
lyrics match after whitespace normalization. Proper-name and phonetic recognition
differences are evidence for the shared final hearing review; canonical text and
source audio are not silently rewritten to match an automatic recognizer.
Word timestamps are estimates, not sample-exact silence or pronunciation proof.
Any supplied-token acoustic alignment is marked separately from independent ASR.

## Required acceptance

All fifteen complete recordings must pass real StoryBriefing/MusicPlayer playback
in Chromium and WebKit (30 cases). Keep rate 1, no seeks, no media errors, and the
existing 250 ms lower bound on transition-fade start after the full duration.
Blocks 01/02 playback and the strict nineteen-language, three-viewport,
two-engine matrix remain required. Original matrix attempts stopped inside
Chromium's native animation-frame wait, at different Galaxy scroll positions and
languages, including an explicitly visible foreground frame request. Their original
reports and native traces are retained separately.
The layout verifier now explicitly foregrounds a visible page before each native
frame request. Two qualifying callbacks with strictly increasing native timestamps
remain required before the original DOM measurements. Equal-clock deliveries are
retained separately and never count as another frame; a finite 32-callback budget
fails if a later native clock cannot be observed. No timer can
stand in for a frame; all font, glyph, scroll, negative-control and host-deadline
gates remain in force. This is a targeted verification change, not a claim that
the native browser's scheduling cause has been established. Standard Galaxy
diagnostics retain host phases, process samples, pending calls and failure records.
Heavy native CDP stack tracing is now explicit opt-in through
`CRYPTOID_BROWSER_GALAXY_TRACE=1`, keeping nonessential instrumentation out of the
standard acceptance run. This is a controlled comparison, not proof that tracing
caused the earlier stalls. Common product and audio corrections remain for the
final agreed round.

An intermediate runner also failed before browser tests because its unrelated
Microsoft Ubuntu 24.04 package feed returned HTTP 403 during dependency setup.
CI preparation disables only that unused feed on the ephemeral runner, preserving
Ubuntu sources, pinned browsers, fonts and fatal installation errors. The complete
browser and media checks still have to pass on the final reviewed source.
Technical checks do not constitute personal listening approval or physical
iPhone/Pi Browser acceptance. Publication is recorded separately.
