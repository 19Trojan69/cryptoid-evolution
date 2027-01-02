# Block 02 — Slates 012–026, 15 December 2026

Prepared from the actually published Testnet source
`aaea5a9486b05980e31090be53f52fd7d8add450`. Mainnet is outside this import.

The supplied `Block 02 - Level 5-9 - Slates 012-026.mp3` is mapped to the fifteen
existing Level 5–9 story handoffs: briefing, boss introduction and outro for
Zeraveth, Orvask, Keldrava, Veshkorn and Neravoss, in that order. The existing
668 source words and 97 caption groups already match the supplied script.
Their text, all eighteen target-language caption packs, chapter titles and the
campaign opening are unchanged. Only the fifteen active audio URLs, complete
durations and word timestamps change. The existing owner-only Admin story view
uses these same recordings and the real game player automatically.

## Media and timing

The complete original stereo recording contains 15,513,600 decoded sample
frames at 48 kHz. Each exported file retains one contiguous original interval
at exactly rate 1. No time stretching, pitch adjustment, normalization,
compressor or synthetic voice is applied. Squared outer fades occur outside
the separately aligned speech, with at least 0.30 seconds between a fade and
the first or last aligned spoken word. Short exports receive trailing digital
silence so every ending has at least 1.80 seconds after its final word.

At the narrow Level 8 briefing → Veshkorn handoff, the independently estimated
speech gap is only 0.62 seconds. Its central 0.52 seconds of original music is
retained in both exports, with 50 ms guards to the neighboring speech. This
allows two speech-safe fades without trimming, repeating or accelerating a
spoken word. Every original source frame is retained at least once; aligned
speech is retained exactly once. The last outro retains the complete 13.24
seconds of original music following its final words.

`media-manifest.json` records every source interval, padding sample, fade,
complete output length, source identity and exact pre-encode PCM hash.
`media-verification.json` independently reconstructs the transform and checks
the lossy MP3 output by exact sample count, byte hashes and SNR ≥35 dB. The
measured minimum is 42.142599 dB. This is not a lossless MP3 claim. All fifteen
active media bindings have individual updated byte reviews; the unchanged
original-media gate still requires all 150 audio and 210 raster files.

Reproduce the media verification using the original saved attachment:

```sh
python docs/slate-block02-20261215/verify_media.py \
  --source '/absolute/path/to/Block 02 - Level 5-9 - Slates 012-026.mp3' \
  --report /tmp/block02-check.json
```

The original uploaded MP3 is identified by its saved-file ID and SHA-256; it
is not duplicated into the repository or public assets. Versioned export URLs
prevent older cached narration from being substituted.

## Independent recognition and acceptance limits

`transcript-small.en.json`, `transcript-base.en.json` and focused independent
decodes preserve machine observations without a full-script prompt.
`alignment.json` maps all 668 canonical tokens to those observations;
`asr-provenance.json` records model revisions and options. Proper-name spelling,
homophones and decoder errors remain documented in `asr-comparison.json`.
Focused recognition corroborates the final invoice and medics sentences.
An early raw forced-alignment attempt was rejected because it assigned music
and silence to edge words; it is not used for the accepted timestamps.

Ten existing caption-group boundaries have adjacent ASR word estimates rather
than the old synthetic half-second separation. The timing test retains that
half-second rule for every untouched recording; for this import it requires
non-overlap and exact agreement with the recorded source alignment instead.
No pauses or word timestamps are fabricated to satisfy the previous pacing.
ASR timestamps are estimates, not sample-exact speech/silence segmentation.

The new browser gate requires all fifteen complete recordings in Chromium and
WebKit: 30 actual-component cases, no seeks, rate exactly 1, no media errors,
and no transition fade before the complete duration within the existing
250 ms bound. The separate Block 01 and all-19-language gates remain intact.
Technical media, browser and localization checks do not constitute a personal
listening approval or physical iPhone/Pi Browser acceptance.
