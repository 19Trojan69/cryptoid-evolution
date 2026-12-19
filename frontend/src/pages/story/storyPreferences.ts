const key = 'cryptoid-story-briefings';
const subtitleKey = 'cryptoid-story-subtitles';
let disabledForSession = false;
let subtitlesForSession: boolean | undefined;

export function storyBriefingsEnabled() {
  try { return localStorage.getItem(key) !== 'off' && !disabledForSession; }
  catch { return !disabledForSession; }
}

export function setStoryBriefingsEnabled(enabled: boolean) {
  disabledForSession = !enabled;
  try { localStorage.setItem(key, enabled ? 'on' : 'off'); }
  catch { /* The preference still works for this session. */ }
}

export function storySubtitlesEnabled() {
  if (subtitlesForSession !== undefined) return subtitlesForSession;
  try { return localStorage.getItem(subtitleKey) === 'on'; }
  catch { return false; }
}

export function setStorySubtitlesEnabled(enabled: boolean) {
  subtitlesForSession = enabled;
  try { localStorage.setItem(subtitleKey, enabled ? 'on' : 'off'); }
  catch { /* The preference still works for this session. */ }
}
