# Block06 recognition and acoustic alignment evidence

All processing uses the verified original Block06 source SHA-256 `424a490960a3dda2b2ac5a7a977327562db658276114d4aa30cc091c30b5f0f4`, 280.0 s, 48 kHz stereo. Canonical text remains the existing repository sequence: 655 words / 71 groups / 15 scenes. Raw recognition is evidence and never replaces canonical text.

| Evidence | Actual input and settings | Interpretation |
|---|---|---|
| `transcript-small.en.json`, `transcript-base.en.json` | Full original source; separate official pinned models; English, beam 5, temperature 0, CPU int8 / 4 threads, word timestamps, VAD disabled, previous recognized text enabled | Two prompt-free recognitions,654 raw words each; no zero-duration words/adjacent overlaps. Canonical text, prompts and hotwords absent. |
| `transcript-focused-*-no-previous.json` (small/base/medium) | Continuous original source 100.8–135.6 s, exact global source offset 4,838,400 frames; previous recognized text disabled | Three supplemental prompt-free results, all retained. Each merges the canonical tow/bay phrase into a homophone; none supplies the needed separate independent boundaries. |
| `alignment-canonical-level27-g0-*.json` (small/base) | Real source 118.4–121.3 s features and supplied canonical group; official CT2 Whisper.align, native DTW paths/probabilities retained | Canonical-assisted diagnostics. First word absorbs window lead, so these are not the selected group onset. |
| `alignment-canonical-context-level27-g0-*.json` (small/base) | Real source 112.6–127.2 s features and canonical previous/target/next groups | Canonical-assisted acoustic estimates with target internally anchored. Base native tow 120.34–120.52 s/bay 120.52–120.76 s are the selected two-word fallback evidence. |

Selected base context evidence SHA-256:`23e56daf45960a8dbd75c4a5b13d6e0d2e12a191277ee6f46bda01c9c5072ffb`. The pipeline selects the complete eight-word group from the anchored base canonical-assisted acoustic alignment. Label every word in this group canonicalTextProvided=true, independentRecognition=false, arbitraryInterpolation=false. These eight timestamps are machine estimates from actual acoustic features and supplied canonical tokens. The other 70 groups (647 canonical tokens) retain independent ASR-derived timestamps. The final canonical alignment report records actual selections. The acoustic estimates have 20 ms model resolution; base/small split boundaries span 120.50–120.62 s. No duration interpolation, arbitrary split or heuristic boundary trimming is used.

`acoustic-features-{bare,context}.npz` contain the exact unpadded log-Mel and padded encoder inputs. Their raw array hashes reproduce every corresponding model-align artifact's hashes. These feature arrays were reconstituted without another model run; byte-exact checks against the actual recorded inputs passed. Native token-time paths and token probabilities are stored directly in the four alignment JSON files. Original source MP3, model weights, venv and caches are excluded.

The full-source raw last-word estimates end at 275.38 / 275.30 s, leaving 4.62 / 4.70 s of original source. This establishes neither silence nor audibility. Keep the original tail. Pronunciation/hearing and physical-device/browser acceptance remain open.

## Provenance and reproduction

`source-identity.json`, `source-canonical-metadata-check.json`, exact `canonical-map.json`, `model-provenance.json`, provider revision API responses, `toolchain-provenance.json`, pinned `requirements.lock.txt`, and the pip artifact report retain identity/version/hash evidence. `scripts-used/` preserves the exact scripts; the two bare/context acoustic script hashes match their actual artifacts. Logs retain successful and unresolved diagnostics, including harmless native runtime VFS socket warnings.

The scripts expect models and model-provenance.json beside the script, deliberately in a separate private work directory. To reproduce, prepare that directory, install the locked requirements only in its venv, copy the scripts plus model-provenance.json there, and use download_pinned_models.py to fetch only required original-provider model revisions into its models directory. This downloader validates recorded SHA-256/size and provider LFS/Git blob hashes. Supply the separately materialized original source; do not add the source or weights to the repository or proof ZIP.

Example setup (choose an absolute private ASR_WORK path and original SOURCE path):

```bash
python3 -m venv "$ASR_WORK/.venv"
"$ASR_WORK/.venv/bin/python" -m pip install -r requirements.lock.txt
cp recognize.py recognize_window.py align_canonical_group.py model-provenance.json "$ASR_WORK/"
python3 download_pinned_models.py --provenance model-provenance.json --model-root "$ASR_WORK/models"
```

Full-source recognitions:

```bash
"$ASR_WORK/.venv/bin/python" "$ASR_WORK/recognize.py" --source "$SOURCE" --source-sha256 424a490960a3dda2b2ac5a7a977327562db658276114d4aa30cc091c30b5f0f4 --model small.en --output "$ASR_WORK/transcript-small.en.json"
"$ASR_WORK/.venv/bin/python" "$ASR_WORK/recognize.py" --source "$SOURCE" --source-sha256 424a490960a3dda2b2ac5a7a977327562db658276114d4aa30cc091c30b5f0f4 --model base.en --output "$ASR_WORK/transcript-base.en.json"
```

For each small.en/base.en/medium.en focused recognition, use recognize_window.py with `--start-source-sample 4838400` `--end-source-sample 6508800`. Its JSON retains unchanged local model output plus exact offset-adjusted global positions. For acoustic context reproduction, use align_canonical_group.py with `--canonical-map canonical-map.json` `--scene level-27` `--group-index 0` `--context-before-groups 1` `--context-after-groups 1` `--start-source-sample 5404800` `--end-source-sample 6105600` and the chosen small.en/base.en model. The archived bare script uses samples 5683200–5822400 with no context flags.

Reproduction can vary with hardware, numeric libraries or native threading; retain new raw results rather than claiming byte-identical new inference. The manifest verifies the recorded evidence itself.
