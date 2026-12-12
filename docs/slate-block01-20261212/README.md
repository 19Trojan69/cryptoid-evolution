# Block 01 — Slates 001–011, 12 December 2026

Prepared from the verified Testnet source `ce510be79a711f82f27c9f1a7cfc82b1abce420c`.

The uploaded Suno recording is split into the eleven original Level 1–4 story handoffs. The campaign opening is unchanged. The upload's embedded lyrics contain the same 560 words and 80 sentence groups as these scenes; the owner supplied and confirmed this exact script in chat on 12 December 2026. All original decoded source samples are retained once, in order, at 48 kHz stereo. No tempo, pitch, dynamic-range compressor or normalization filter is applied. Outer squared gain fades are restricted to the aligned non-speech margins; additional trailing silence preserves a quiet ending. Source lead/tail and all fades are recorded sample by sample in `media-manifest.json`. New versioned URLs prevent stale cached narration.

The source MP3 remains the user's original attachment, identified by its SHA-256 and saved-file ID in the manifest. It is not duplicated into public game assets. Reproduce the independent media check with:

```sh
python docs/slate-block01-20261212/verify_media.py --source '/absolute/path/to/Block 01 - Level 1-4 - Slates 001-011.mp3' --report /tmp/block01-check.json
```

`media-verification.json` records actual decoded output lengths, complete source coverage, reconstruction hashes and bounded MP3 codec error. Exact PCM equality applies to the documented transform before encoding; final MP3 is lossy. The complete audio remains at original speed. The runtime additionally waits for healthy narration's actual ended event, rather than fading it at an outdated text duration. Manual Skip and blocked/stalled playback recovery remain covered by tests.

## Spoken-text evidence and owner-confirmed script

This model could not perceive the audio returned by the listening tool. No human or model listening acceptance is claimed. Automatic Whisper small.en, base.en and medium.en recognition was compared with the supplied embedded lyrics. Proper-name spelling and some homophones differ in recognition; the owner has explicitly supplied the canonical script in chat, including both phrases listed below.

Two noteworthy recognition differences are recorded transparently:

- Around 01:30, the models recognize “The convoy” whereas the embedded script says “That convoy”. Both refer to the same convoy; the stored supplied script has not silently been rewritten.
- Around 04:31, unbiased recognition repeatedly gives “One station still has an answer” whereas the embedded script says “One station still hasn’t answered”. A prompt containing the supplied script makes small.en emit the latter, with low confidence on “hasn’t”; that prompted output is not independent confirmation.

The owner resolved the wording by supplying the full eleven-scene script on 12 December 2026: retain “That convoy” and “One station still hasn’t answered” exactly. `owner-confirmed-script.txt` records that canonical text. Automatic branch deployment remains disabled; the authorized Testnet release follows the actual browser check. Mainnet is outside this import's scope.

The ASR JSON files preserve machine evidence separately from metadata equality. `alignment.json` records the chosen source timestamps; short collapsed display-token intervals were bounded without altering source samples. Sentence groups and translations stay mapped one to one. The eighteen target-language packs are reviewed for semantic errors in these eleven scenes only; changes outside them are excluded.

## Validation

- Actual media verification: eleven clips pass; all 14,112,000 original stereo sample frames retained exactly once. Minimum measured SNR 40.35 dB. Minimum speech lead 0.69 s and tail 1.8 s. Fades stay outside aligned speech.
- Original media gate: 360/360 files verified; no exclusions or gate weakening.
- Runtime regressions cover longer healthy recordings, known/unknown duration, normal playback speed, resume, natural end and stalled recovery.
- Final production frontend build after 341 scoped subtitle corrections: 1,166 tests passed, zero failed, TypeScript, Vite and all 19 language gates passed. Source text hashes are unchanged; exactly 341 reviewed target hashes changed.
- Local browser playback was blocked because both required Playwright engines are absent and the official download failed. The reproducible 22-case browser verifier is delivered with a dedicated CI workflow; actual CI results are required before browser acceptance. A Linux browser check is not physical iPhone/Pi Browser or human audio-quality acceptance.
