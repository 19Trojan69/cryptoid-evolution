const key = 'cryptoid-story-briefings';
const subtitleKey = 'cryptoid-story-subtitles';
let briefingsForSession: boolean | undefined;
let subtitlesForSession: boolean | undefined;

export function storyBriefingsEnabled() {
  if (briefingsForSession !== undefined) return briefingsForSession;
  try { return localStorage.getItem(key) !== 'off'; }
  catch { return true; }
}

export function setStoryBriefingsEnabled(enabled: boolean) {
  briefingsForSession = enabled;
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
