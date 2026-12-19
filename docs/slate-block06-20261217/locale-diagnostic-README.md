# Whole-locale Chromium diagnostic coverage

The failed Croatian portrait case reached Admin scene scrolling after its Galaxy-only observer had finished and discarded its trace 25.402 seconds earlier. The retained first native frame was valid; the second stayed pending until the unchanged 180-second host deadline closed the browser. This does not identify the native cause.

The existing bounded host observer now owns the complete original Chromium locale operation, beginning before its first layout and finishing after all locale and standalone-document checks. Only this owner defers native tracing termination after a five-second pending-phase hint; host checkpoints continue. The 8 MiB continuous trace buffer, command/flush/storage bounds, successful-trace discard and actual-failure capture remain.

All original two-increasing-native-frame, 32-callback, retained actual-Document, visibility, font, input, locale, surface and 180-second lifecycle guards stay unchanged. Coverage timestamps are host diagnostics and never qualify a native frame. Original failures propagate immediately even if diagnostic cleanup is blocked or later rejects.

`locale-diagnostic-revision.json` and `locale-diagnostic-review.json` pin the five source/test files. The 28 passing host tests exercise ownership, early-slow-phase coverage, discard/capture and nonblocking failure behavior; they are not a native-browser reproduction. `locale-diagnostic-contract.json` defines the 57 Chromium locale-scope receipts expected from a fresh source-bound CI run. A continuous bounded buffer does not retain every event of a whole locale. No callback-stall fix, 114-case acceptance or device claim is made here.
