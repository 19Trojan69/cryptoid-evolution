# Historical richer/fresh QA revision — superseded

This file preserves the c47 QA proposal and its controlled checks. It is not the
current qualification mode. See QA-MINIMAL-OBSERVERS.md for the selected minimal
cleanup-shared revision; no current report may infer per-case fresh launches
from this historical document.

# Proposed QA browser isolation and genuine finish cleanup

This reviewed QA revision changes six playback checkers, their six fixtures and one
shared QA host helper. It changes no product source, recording or gameplay.
The baseline is candidate efeb6f147bad3b38d58d9ae40f9a4d573ba890d2; the published
Block05 source remains5d65092392545d81e30ce1c19df6f59dfe7c4b3a.

The original Block01/Block05 failures are retained under block06-work/ci. Both
observed a frozen native HTMLMediaElement clock while the Web Audio rendering
clock advanced; the existing product stall escape then continued silently.
There was no producer ended event, so the existing checker correctly failed.
Their native cause is unproven. This proposal is a bounded QA isolation and
cleanup mitigation, not a physical-device or product-stall fix.

For WebKit, every required scene receives one fresh real native browser launch,
one real case invocation and one awaited browser close. No case is retried or
skipped after a failed prior case. Failed launch, case, context cleanup or
browser cleanup remains a failed report. Native disconnect is observed after
close. Chromium retains one shared browser and three workers, with the same
pinned browser versions and launch options. Host receipts report actual native
API requests/fulfillments and versions; they never substitute for media progress.

Fixtures now match the real Admin finish lifecycle: observe the final finish
callback with the still-live player, detach the acceptance observers, call the
real MusicPlayer.close, clear the reference and unmount StoryBriefing. A React
commit effect observes that the briefing DOM is gone before setting done.
MusicPlayer.close returning is recorded honestly as a synchronous method return;
it does not claim its internal asynchronous AudioContext.close has fulfilled.
The awaited native browser/context closes separately retire the host.

All pre-finish media events remain in the original acceptance stream, including
any error/rate/seek event. Teardown events cannot produce undefined-rate records
or reset source time in that stream. The once-only start guard remains set after
player cleanup. Late play promises are recorded as post-capture attempts without
adding accepted media events.

Native observations add readyState, networkState, buffered/seekable/played ranges,
AudioContext state and rendering clock, media state, visibility/focus, native
media/page events and play-promise settlement. At most2048 media observations,
256 request lifecycle records and64 pending request-size observations are kept.
Overflow rejects qualification. Request listeners detach before awaiting their
now-stable size tasks; evidence freezes before host teardown and explicitly labels
that capture window. It does not claim to observe later teardown traffic.

The original predicate source from mandatory ended/fade/return/finish through
entry.passed=true is byte-identical in all six proposed checkers, SHA-256
be3e130e7a560f703319428ffaf3faea01973bea1692dae839bec0a85851a65c.
The real producer must still end, playback rate stays1, seeks and media errors
fail, time updates must advance monotonically, and the exact250ms normal-time
fade bound and DOM callback order remain unchanged. Every one of172 cumulative
playback cases and114 localization matrix cases must pass freshly from the new
candidate. Earlier successful or failed runs do not accept these new QA bytes.

qa-patch-review.json freezes the13 source hashes and prior baselines. Block06's
prior-harness field now explicitly identifies the reviewed QA revision; only the
five workflow files retain the unchanged-byte claim. All six reports bind their
fixture/checker/workflow and the shared host-helper hashes. The original producer
and recording hashes remain independently checked by the release process.

Controlled validation commands:

```sh
node --test docs/slate-block06-20261217/qa-tests/*.test.mjs
```

These controlled host, actual acceptance-snippet and transformed-fixture tests
prove guard behavior only. They do not establish fresh native playback, visual
acceptance or a specific WebKit cause. The exact reviewed13-file freeze has been applied locally. Controlled tests pass77/77, with zero skips. No fresh native CI or release acceptance is claimed by that local result; provider publication is separate.
