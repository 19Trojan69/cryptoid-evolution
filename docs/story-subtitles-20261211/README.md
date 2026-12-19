# Optional story subtitles — 11 December 2026

Localized gold story text is already displayed in the cinematic. The repeated lower caption now defaults off. Players can enable it with the CC control during any story scene or through Control Center → Display → Subtitles. The choice is stored locally and retained for the session when storage cannot be written.

The same timed, localized caption remains available to screen readers. If artwork cannot load or the canvas context is lost, a readable central caption is shown regardless of the optional subtitle setting. English now supports the same optional captions. Toggling does not restart the cinematic or narration. The control's accessible label is localized in all 19 supported languages.

## Source boundaries

- Mainnet candidate starts at the verified live commit `c780c79a26df75fa714b2bdb6b2ccc0cd2d0dfc2`.
- Testnet candidate starts at the verified live commit `fb3e7140fa2cd8bf1712456b0511bf9eebeb8f24`.
- Both candidates contain the same narrow UI change while retaining their own environment-specific configuration and localization revision hashes.
- Automatic deployment is disabled for both candidate branches. Public deployment awaits explicit release authorization.

## Validation

- Mainnet: all configured frontend build stages passed, with 1,186 passing tests, TypeScript and Vite. The local build was resumed from the failed test group after providing the missing backend dependencies; the final Vite stage used the local executable explicitly. No application fix was required for that setup failure.
- Testnet: the complete `npm run build` passed with 1,160 passing tests, TypeScript and Vite.
- Mainnet localization suite: 568 passing tests; Testnet: 565. Both 19-language release gates passed.
- Changed-file ESLint and `git diff --check` passed for both candidates.

- Story component tests cover default hidden subtitles, both English/German toggles, saved preference, unchanged narration/crawl and readable artwork/context-loss fallback.
- Browser checks use the actual components at 390 × 844 in Chromium and WebKit for German, English, Thai, Simplified Chinese and Vietnamese. Each passed default-off, toggle, reload persistence, settings integration, no horizontal overflow and no uncaught page errors. See [browser-results.json](browser-results.json).
- A separate footer layout check covered all 19 languages at 320 × 568 with CC, audio-retry and skip controls visible: no horizontal overflow and all touch targets at least 44 × 44.
- Direct preference checks cover default off, reload persistence and storage-write failure.
- Screenshots below show local WebKit rendering of the real story component; they are not physical iPhone/Pi Browser evidence.

![Default: lower subtitles hidden](default-off.png)

![Optional lower subtitles enabled](enabled.png)
