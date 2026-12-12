# Isolated startup-clock diagnosis

This runner does not replace or relax the mandatory 22-case recording gate. It collects five seconds of real startup observations from the unchanged Drelvorn MP3, actual MusicPlayer and native Audio.

The 32 cases combine reused/fresh WebKit processes, catch-all Playwright request interception on/off, and eight playback paths: actual StoryBriefing preview, actual MusicPlayer, native MP3 Audio, MusicPlayer preloaded through canplay before the gesture, native PCM WAV, a temporary CBR MP3 without Xing, native AAC/M4A, and actual MusicPlayer with AAC/M4A. Derived codec files are created in temporary storage by ffmpeg at normal speed and never replace product recordings.

The browser records performance.now, Date.now, media time, AudioContext time/state/output timestamp/latencies, native events, ready/buffered state, errors, and rates at 50 ms intervals. Request events retain Range, response status, Content-Range and relevant lengths. Unintercepted cases use only loopback fixture/media URLs, enforced by the local page's content policy; no account or API mutation is involved.

No seeks, playback-rate adjustment, time scaling or clock replacement is performed. Collection success means observations were obtained, not that complete recordings passed acceptance. The parent branch remains unpublished unless its original 22-case gate independently passes.
