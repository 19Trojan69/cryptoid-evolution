# Block08 QA preparation — Slates102–116, Level35–39

Baseline: d764aea60164b3414105241f92e0c487645b96dd. Parameter-only derivation of the released Block07 native acceptance checker. The15 scenes retain all634 canonical word strings and72 groups. Source audio, timing and media receipts are prepared independently; this directory currently claims no playback or hearing acceptance.

Fixture and fixed policy are byte-identical. Native EOS/rate1/no-seek/error/monotonic-time/fade/return/finish predicates and host source-duration guard are unchanged. The tolerance remains4608 samples, Chromium three workers, WebKit one shared sequential browser, zero adaptive retries. All21 prior workflow/fixture/checker files are hash-pinned unchanged.

After actual media integration, run the new decoder on all116 actual candidate recordings, then require30 new natural audio cases and202 fresh prior cases from the same candidate. Independently require the existing114 locale/profile cases with57 complete native Chromium traces and original screenshot evidence. No previous result counts as fresh Block08 evidence.

No physical-device test, personal hearing or publication acceptance is claimed by QA preparation.
