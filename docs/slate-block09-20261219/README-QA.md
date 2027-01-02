# Block09 QA preparation — Slates117–131, Level40–44

Baseline: 31c992425f5c1ce611bdd04b65f4b33f04cc1b5e. Parameter-only derivation of the released Block08 native acceptance checker. The15 scenes retain all634 canonical word strings and70 groups. Source audio, timing and media receipts are prepared independently; this directory currently claims no playback or hearing acceptance.

Fixture and fixed policy are byte-identical. Native EOS/rate1/no-seek/error/monotonic-time/fade/return/finish predicates and host source-duration guard are unchanged. The tolerance remains4608 samples, Chromium three workers, WebKit one shared sequential browser, zero adaptive retries. All24 prior workflow/fixture/checker files are hash-pinned unchanged.

After actual media integration, run the new decoder on all131 actual candidate recordings, then require30 new natural audio cases and232 fresh prior cases from the same candidate. Independently require the existing114 locale/profile cases with57 complete native Chromium traces and original screenshot evidence. No previous result counts as fresh Block09 evidence.

No physical-device test, personal hearing or publication acceptance is claimed by QA preparation.
