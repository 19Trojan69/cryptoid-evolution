# Block 11 audio preparation

The six clips cover levels 49–50, slates 144–149. The canonical source contains 363 words in 46 sentence groups. The final outro contains 125 words in 16 groups.

The original `Block 11 - Level 49-50 - Slates 144-149.mp3` is 3,940,569 bytes (SHA-256 `9211327ce50e6e4ac068e584bf13673952685e2a403e412b78e4b4532ab367a6`). Its complete decoded audio is 8,793,600 stereo frames at 48 kHz, or 183.2 seconds. Local and native decoding produced the same float32 PCM SHA-256 `d3bedd9a8ef9974cc7a5d05bc79c2cd5686f96ab7f90361327816e827cc7095f`. The signal inspection retained the entire source, including its low, nonzero ending.

The two original recognitions used fixed cached base.en and small.en revisions without prompts, hotwords, VAD, downloads or installation. Each recognizer ran once. Their complete original transcripts and logs remain unchanged. One whole-source alignment selected original independent timings for all 46 groups: 41 from small.en and five from base.en. No canonical-assisted timing, timestamp interpolation, retiming or additional recognition was used.

The source interval plan covers every original frame once, in order, at 1× speed. All 719 positive original recognition intervals and four zero-duration entries remain represented in the evidence. The six clips meet a minimum 350 ms guard between positive raw speech intervals and fading. Silence appended after a source cut contributes to the output tail length; it does not enlarge the source interval's fade guard.

One render and one separate verification completed successfully under command `cmd_9bd66eca99ec404f99c33c3cc99b`, with no rerender or codec fallback. The six MP3s are 48 kHz stereo at 320 kbit/s. The lowest measured signal-to-noise ratio is 46.030845 dB, above the unchanged 35 dB requirement. The verifier checked all 363 runtime words, all 46 sentence groups, encoded lengths, source reconstruction, fades and original recognition guards.

| Slate | Clip | Output duration | Source interval |
| --- | --- | ---: | ---: |
| 144 | level-49-briefing.mp3 | 21.86 s | 0–21.02 s |
| 145 | level-49-intro.mp3 | 24.06 s | 21.02–44.22 s |
| 146 | level-49-outro.mp3 | 22.74 s | 44.22–66.05 s |
| 147 | level-50-briefing.mp3 | 24.57 s | 66.05–90.31 s |
| 148 | level-50-intro.mp3 | 26.75 s | 90.31–116.47 s |
| 149 | level-50-outro.mp3 | 66.73 s | 116.47–183.2 s |

The final outro retains the complete source ending. Its last original positive recognition interval ends at 175.99 s; the 600 ms squared fade starts at 182.6 s, leaving 6.61 s between that interval and the fade.

The original pre-render independent review remains byte-exact because the render execution pins it. A separate correction clarifies that its original fade-out guard summary had included appended silence. The correct minimum source fade guard is 350 ms and still passes. Both receipts are retained; neither the interval plan nor the actual render inputs changed.

Personal listening remains open. There are 17 unique hearing hints represented by 22 recognition evidence rows, including five positions where both models differ from the canonical word. These observations are not confirmed spoken errors. Text metadata, recognition and numerical verification do not establish a personal listening or physical-device approval.

Exact media identities are in `rendered/media-manifest.json`; all checks are in `rendered/media-verification.json`. Complete actual commands and original logs are in `audio/render-verification-execution.json`, `audio/render-original.log` and `audio/verify-original.log`.

