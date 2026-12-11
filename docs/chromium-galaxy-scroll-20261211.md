# Chromium Galaxy scroll investigation — 11 December 2026

This preparation builds on PR #216 head `81655ed1d5e4257623525fe37030bd7b2259bb6e`.
Its original Actions merge `701f04ee6fce77c142575b52d9950e97961ecce5` has the
same full source tree `e17f480551d247c48507ce518b44cef76d042e9b`.

## Established failure and limits

Run `48577602403` stalled on Slovak Galaxy scroll positions 41040 (portrait,
sample index 72) and 41520 (landscape, index 173). The direct scroll/readback
request never returned. Raw Chromium traces retain an open native ScrollLayer
scope on `.galaxy-scroll`, with respectively 72/173 preceding completed native
scrolls. The last layout measurements took 31/32 ms. The existing 180-second
locale deadline terminated the browser. Translation failure, OOM and the exact
native lock/caller are not established.

## First controlled reproduction

Draft PR #217 source `61162c5f06d94d7bada472bb6e6ef32374257a4c`, investigation
run `48760302390`, used pinned Playwright 1.65.2 and Chromium 159.0.8154.6.
All six isolated Slovak-only experiments passed with original CSS, fonts,
media, complete original scan positions and unchanged 180-second locale limit.

| Profile | Baseline | Trace observer off | Separate write/readback |
| --- | ---: | ---: | ---: |
| Portrait | 44.717 s | 38.937 s | 51.752 s |
| Landscape | 57.652 s | 54.486 s | 57.484 s |

Every source-restoration check passed. These are diagnostic smoke cases,
not a complete release matrix and not proof of a fix. The original failure
did not reproduce in the isolated language. A second comparison uses the
full original 19-language order, including a trace-without-stack variant.

## Implemented evidence safeguards

- Native trace summaries identify retained open/complete scroll scopes by
  thread, frame and actual node, without asserting a JS/C++ blocking cause.
- Every completed scan must include all recomputed original intervals,
  actual offset/dimension/identity observations, each layout check, bottom
  capture and zero reset. Aggregate reports reject missing or partial scans.
- An actual Galaxy negative control clips original headings in the middle and
  final spatial sectors (sector 5 and sector 1 in the reversed rendered order),
  requires the unchanged layout detector to report real glyph clipping, and
  restores the exact style and scroll position. Positive observations must
  remain clean before and after each temporary mutation.
- Admin diagnostic regressions cover aborted/late responses during sign-in,
  offline state and stale offers. No authentication runtime change is needed.
- Reports retain actual Node, Playwright and browser versions.

Production game/translation/SDK/payment/database code, CSS, fonts and media
are unchanged. Candidate branches explicitly disable Vercel auto-deployment.
Mainnet and Testnet require separate source-bound complete 114-case matrices.
No public deployment, wallet action or real account mutation is performed.

## Publication prerequisites

The native Chromium cause/fix is open until controlled evidence establishes it.
All required build, backend, localization and six-profile browser gates must
pass on the final candidate. PR #216 additionally needs a real owner Pi Browser
sign-in check, documented separately from simulated Pi responses. Its original
401-only handling, owner/Mainnet restrictions and fresh-read/no-polling-sign-in
behavior remain mandatory. Preserve the actual current Mainnet READY deployment
as rollback and verify the exact final SHA/aliases after any later authorized
publication. Testnet must not receive the Mainnet-only Admin patch.

## Full-order controls and correction of the new test

At investigation source `34e03ca0d09dbe0261b960a2cde4e28a26df8f61`, the full
order reproduced native stalls in several languages: portrait English with
tracing off at 41040; portrait French without stack tracing at 41040; landscape
German in the separate setter at 41040. Further failures occurred at other
offsets and once during animation-frame settlement. Neither removing tracing
nor splitting the setter/readback is therefore an established fix.

The new clipping control initially assumed ascending sector order. Production
actually renders 10 down to 1, so its spatial final target is sector 1, not 10.
The control now records and validates actual DOM order while retaining its
strict final-depth requirement. Failed control evidence is checkpointed before
native visibility waits. Browser checkVisibility capability is recorded, but
absence of that API is not the observed WebKit issue: archived successful
WebKit reports demonstrate the API is present and used.

The next controlled comparison adds native wheel scrolling at exactly the same
planned positions and retains every offset/readback/layout/bottom/reset check.
Bounded optional renderer stack observations and the exact pinned browser build
are retained solely for investigation. No native fix is claimed until actual
comparison and complete release gates support it.
