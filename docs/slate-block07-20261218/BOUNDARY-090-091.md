# Independent boundary refinement for Slates090/091

This is a source-bound technical boundary decision, not personal hearing approval.
Source SHA256: `5c3182ad419f69c7f686172f2fc7734f9af3d79cffe6e43051f0d6e51a796ac2`.

The two original full recognizers disagree at Dravosk's first words. Base estimated
`Contact` at79.94–80.66s; small initially supplied a zero-duration onset at80.76s.
The exact original full transcripts remain separately retained outside this product
commit. Their hashes and the precisely changed records are in
`derived-refined-transcripts/refinement-provenance.json`.

A fresh independent73.5–85.5s crop used no expected text, prompt or hotwords. The
actual crop outputs are retained in `boundary-090-091-crop.json`: base estimates
`Contact` at80.16–80.64s, small at80.48–80.76s. The complete two-word group is
selected from the fresh small result in the accepted alignment; no individual
word boundary is interpolated.

The sensitive full-source Silero VAD estimate at threshold0.15 starts at80.512s.
The conservative speech guard subtracts the package's400ms default padding
allowance and one32ms VAD-frame uncertainty:

`min(80.16, 80.48, 80.512 - 0.400 - 0.032) = 80.080 seconds`.

The source-bound VAD outputs, predeclared thresholds0.15/0.3/0.5 and actual ONNX
model hash remain in `boundary-090-091-vad.json`. VAD and ASR estimates do not
establish sample-exact silence or the spoken wording.

`refined-planning-receipt.json` binds the accepted alignment, sample plan,
conservative boundary envelope, ending decision and refinement provenance.
`tools/derive_boundary_refinement.py` reproduces the narrow replacement from the
separately retained original transcripts and these actual crop/VAD records. The
manifest binds the resulting alignment by SHA256
`7da2ca328ec402ba03daed117ef8ed7190250e3c53de1ab1e63855a3978be5c7`.

The original renderer/verifier retains its unchanged speech-clearance, minimum
fade, source coverage, rate1, full-output-frame and35dB SNR gates. All15 outputs
passed those independent media checks. This narrow decision does not accept
browser playback, translation fluency, physical devices or personal hearing.
