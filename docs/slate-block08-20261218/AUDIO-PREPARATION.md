# Block08 – Audio preparation and machine verification

Source: Block08, Slates102–116, Levels35–39;634unchanged canonical words across72groups.

The source is278.8s at48kHz stereo. All13,382,400 decoded source frames are retained at least once; all aligned speech intervals exactly once. Six music-only overlaps total78,720frames (1.64s). Outputs use original playback rate1, contiguous source intervals, squared outer fades outside conservative both-model word envelopes, and zero padding. No tempo, pitch, gain normalization, compression, replacement voice, or resynthesis occurs.

15/15 independent reconstruction/media gates passed. Minimum measured MP3SNR43.514585dB exceeds the unchanged35dB gate. Every output decodes to its planned frame count. Source metadata, supplied user text and runtime canonical text match634words/72groups; this does not prove actual spoken equality.

The initial alignment blocked Slate111 because small.en assigned its opening A zero duration and base.en missed queue. A fresh prompt-free12s crop independently recognized the actual A at163.30–163.32s. Only that same-model word entry changed in a clearly marked composite transcript; original full-source transcripts remain unchanged. The historical containing-segment metadata remains unchanged and is not used for word alignment or clipping. The fresh base.en crop independently recognizes the entire11word sentence. No interpolation was used. `tools/refine_zero_duration_a.py` reproduces the exact derived transcript bytes.

Both models conservatively place final speech no later than272.42s. The complete original ending through278.8s remains retained. Its final600ms squared fade starts5.78s after that model endpoint; measured tail evidence is source-bound.

All68 non-exact mapping entries from both models remain open in hearing-flags.json;12canonical token positions are non-exact in both models. These are hearing-review hints, not confirmed spoken errors. The original failed group diagnostic remains preserved alongside the successful final alignment. No personal hearing, word-for-word listening, physical-device, browser, deployment or publication approval is claimed by these audio artifacts.

Final artifacts: rendered/media-manifest.json, rendered/runtime-campaign-updates.json, rendered/media-verification.json and15files in rendered/media/. The manifest binds source, canonical map, alignment, envelope, ending, exact encoded hashes and expected PCM hashes. Audio source/model caches/decoded PCM are private intermediates and must not enter Git.
