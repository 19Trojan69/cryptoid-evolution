# Native slate audio factor diagnostic

This diagnostic has no release-acceptance role. The original failed CI artifacts
remain preserved. It changes no product, recording, existing playback checker,
fixture or workflow. Its own workflow filters only this verification folder and
its workflow file. GitHub pull-request path filters evaluate the complete
three-dot PR diff, not merely the latest commit: adding these files toPR226
would still match the older audio paths already present in that PR.

Execution therefore requires an isolated diagnostic PR. Create head branch
`codex/slate-audio-ab-diag-20261217` from c47 and use
`codex/slate-block06-testnet-20261217` at c47 as its PR base. Its complete diff
must contain only these11new diagnostic files and the separately reviewed
single Vercel `new-branch:false` deployment flag. Keep PR226 and its c47 source
unchanged during this comparison. Do not merge the diagnostic PR; archive its
actual results and close it. Any final release correction returns toPR226
separately. The generic localization workflow can still run for the isolated PR.

Five parallel jobs each run the same fixed plan once: two rounds of
`varneth-outro`, `level-10`, `level-24`, in that order. A second planned round is
not an adaptive retry; all six keys are saved with source pins before launch,
and failed observations remain in the result. No case is added or omitted based
on a prior outcome.

| Variant | Fixture and observations | WebKit browser lifetime |
| --- | --- | --- |
| legacy-shared | Exact original EFEB fixture, original native fields, no extra HTTP observers | One browser, sequential fresh contexts |
| cleanup-shared | Original native fields plus genuine Admin finish close/unmount only | One browser, sequential fresh contexts |
| cleanup-fresh | Same minimal cleanup fixture | Fresh browser per planned case |
| rich-shared | Exact c47 rich fixture and HTTP observation setup/finalizer | One browser, sequential fresh contexts |
| rich-fresh | Same exact c47 rich fixture and HTTP observations | Exact c47 host helper, fresh browser per case |

The explicit single-factor comparisons are legacy-shared→cleanup-shared
(cleanup), cleanup-shared→cleanup-fresh (isolation), cleanup-shared→rich-shared
(observation bundle), and rich-shared→rich-fresh (isolation with rich observers).
The rich observation bundle includes multiple native getters and HTTP callbacks;
this five-way result cannot isolate one getter or observer by itself. Each variant
runs on an independent CI runner, so cross-job differences are bounded factor
observations rather than proof of a native cause or identical host scheduling.

Every job uses real Playwright WebKit1.65.2 pins, unchanged launch options,
genuine button clicks, the actual StoryBriefing/MusicPlayer path, original audio
and strict same-origin GET/HEAD routing. There are no seeks, rate changes,
producer mocks, synthesized clocks or product workarounds. The complete original
ended/fade/return/finish, rate1, no-seek, error, monotonic progress and exact250ms
fade-bound predicate block remains byte-identical to EFEB.

An additional diagnostic guard rejects a finite ended duration that differs
from either the complete authored or independently decoded source by more than
0.096seconds (four48k MP3 frames). It does not validate premetadata null values.
Across170 actual successful first-attempt cases the largest absolute native vs
authored deviation was0.046000000000003seconds. `duration-baseline.json` retains
the source report/archive hashes and largest observations. The three originals
decode to26.37,21.54,17.77seconds respectively; source hashes and full decoded
frame counts are fixed in `expected-inputs.json`. This stricter guard prevents a
truncated native duration from qualifying merely by matching its own short EOS.

The legacy fixture is extracted exactly from Git EFEB; rich fixture and rich
HTTP observer source come from Git c47. Minimal cleanup adds only the true
finish close/unmount behavior and stops observation after the final required
finish event so teardown cannot insert undefined-rate events. In rich variants,
request observers detach and settle before the diagnostic snapshot freezes.
Only rich variants install those extra HTTP observers or extra media getters.

The output always labels `diagnosticOnly=true`, `mediaAcceptance=false` and `releaseAcceptance=false`. A successful diagnostic job means only that all six fixed attempt records were collected safely. `mediaChecksPassed` separately records the unchanged strict media predicates; media failures remain raw and do not prevent a completed diagnostic collection.
A result may suggest a factor; it does not prove a native WebKit cause, a product
fix, physical-device behavior or release acceptance. Full fresh172playback and
114localization acceptance remains separate after the bounded factor result.
