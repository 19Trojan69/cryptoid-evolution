# Block 04 — Slates 042–056, 16 December 2026

Prepared from actually published Testnet commit
`3961700d98f0f28c6dd12f59509ceac9166ca675` on
`codex/story-subtitles-testnet-20261211`.
The supplied recording replaces all fifteen Level 15–19 briefings, boss intros
and boss outros, in the existing order: Irdavoss, Rhazvorn, Kelvash, Othravel and
Zarnvek. All 630 canonical words, 69 existing sentence groups, chapter titles and
eighteen translated caption packs remain unchanged. Only these scenes' audio
URLs and complete playback/caption timings follow the new source. The original
opening, Blocks 01–03, all other scenes and game flows are preserved. The existing
owner-only Admin Story view automatically plays the same scene files individually.

## Original-rate audio and source coverage

The original contains 14,016,000 decoded stereo sampleframes at 48,000 Hz,
exactly 292 seconds. Every source frame is retained exactly once, in order,
across fifteen contiguous intervals. No interval overlap, speed/pitch change,
normalization, dynamic-range compression or voice generation is used. MP3 re-encoding is lossy.
Squared outer fades affect only the music outside the machine-estimated spoken
boundaries, with at least 0.35 seconds between fade and speech. Each clip retains
at least 0.6 seconds before speech and 1.8 seconds after it, with trailing zero
padding when necessary. The final outro retains the entire original 6.14 seconds
after its final aligned word.

`media-manifest.json` records every source interval, fade, zero pad, exact
pre-encode PCM hash, output duration and final MP3 digest. `verify_media.py`
reconstructs these operations against the original source, requires complete
coverage and rate 1, and checks decoded MP3 sample counts, SNR ≥35 dB, word text
and source-sample timing. It makes no listening or pronunciation claim.

The private source recording remains in Library, identified in the manifest.
It is not copied into Git or the public game's assets. Reproduce exports and
verification with the original authorized file:

```sh
python docs/slate-block04-20261216/render_media.py --source '/absolute/path/Block 04 - Level 15-19 - Slates 042-056.mp3'
python docs/slate-block04-20261216/verify_media.py --source '/absolute/path/Block 04 - Level 15-19 - Slates 042-056.mp3' --report /tmp/block04-media-check.json
```

## Text, independent ASR and acoustic estimates

The embedded original lyrics match all 630 canonical words after whitespace
normalization. These metadata confirm the supplied script, not the spoken words.
Independent, prompt-free `small.en` and `base.en` recognition each returned 630
words. Their normalized exact matches to canonical text are 614 and 610,
respectively. Complete raw transcripts and all differences are retained; spelling
of fictional names, possessives, verb endings and orthographic compounds explain
many differences but require listening to establish exact pronunciation.

`model-provenance.json` pins both model revisions and checksums.
`recognize.py` reproduces prompt-free recognition. Audio is converted to 16 kHz
mono only for recognition, avoiding a PyAV19 decoding API incompatibility;
all playable exports retain the original 48 kHz stereo source. Canonical captions
retain their original word strings and sentence grouping. A whole sentence's
word times use one selected independent model, avoiding a zero-length word found
in each raw transcript. Complete selection details are in `alignment-report.json`.

Both models recognized canonical "time stamp" as the single orthographic word
"timestamp". Seven final-phrase word timestamps in Slate 056 therefore use a
separately recorded supplied-token acoustic DTW diagnostic. This constrains the
canonical timing tokens; it cannot prove that supplied words were spoken.
Machine timestamps are estimates rather than sample-exact silence boundaries.
No script was rewritten to agree with automatic recognition.

Specific remaining hearing checks and all lexical differences are recorded in
`hearing-review.json` and `asr-comparison.json`. Optional focused recognition can
add diagnostic evidence without changing the source, canonical script or exports.
Human hearing approval remains open for all clips, alongside the previously
recorded Block 03 findings. Technical/browser playback does not constitute human
listening or physical iPhone/Pi Browser acceptance.

## Required validation and publication

Require all fifteen complete recordings at playbackRate 1, with no seek or media
error, in real StoryBriefing/MusicPlayer playback in Chromium and WebKit, including
full-duration completion, fade and return to the game. Blocks 01–03 playback and
the established strict nineteen-language, three-viewport, two-engine matrix remain
required. Frontend build, TypeScript, localization release gates and backend tests
must pass. Verify every new public MP3 byte-for-byte against the manifest and
recheck the original opening and already-published Block 01–03 media. Record the
final reviewed commit, merged tree and Testnet deployment separately. Mainnet is
outside this release.
