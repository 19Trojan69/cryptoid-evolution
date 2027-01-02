// Reconstruct the controller at 21e0a78a before the existing whole-file
// comparisons. Only these nine literal audio edits may be removed.
const edits = [
  {
    "before": "",
    "after": "      // Another long iOS switch invalidated the tap that began this countdown.\n      // Leave the paused mission in place until the next visible Resume.\n      if (audioReturnCount() !== resumedAudioReturnRef.current) { setWeaponCountdown(null); return; }\n"
  },
  {
    "before": "import { MusicPlayer, takeHandoffGameMusic } from \"./musicPlayback\";\n",
    "after": "import { audioReturnCount, MusicPlayer, recoverMediaSession, takeHandoffGameMusic } from \"./musicPlayback\";\n"
  },
  {
    "before": "",
    "after": "  const resumedAudioReturnRef = useRef(audioReturnCount());\n  const renewPausedMusicRef = useRef<(() => void) | null>(null);\n"
  },
  {
    "before": "    const track = takeHandoffGameMusic() ?? new MusicPlayer(\"/audio/battle-orbit.mp3\", readMusicVolume());\n",
    "after": "    let track = takeHandoffGameMusic() ?? new MusicPlayer(\"/audio/battle-orbit.mp3\", readMusicVolume());\n"
  },
  {
    "before": "",
    "after": "    // Keep the new player in every listener and in the unmount cleanup.\n    // Neither an active briefing nor a completion screen belongs to Resume.\n    renewPausedMusicRef.current = () => {\n      if (storyRef.current || track.currentSource === COMPLETION_MUSIC_SOURCE || track.currentSource.startsWith(\"/story/\")) return;\n      const next = track.freshPausedPlayer();\n      if (!next) return;\n      const previous = track;\n      previous.audio.removeEventListener(\"ended\", finishVictoryMusic);\n      track = musicRef.current = next;\n      track.audio.addEventListener(\"ended\", finishVictoryMusic);\n      previous.close();\n    };\n"
  },
  {
    "before": "",
    "after": "      renewPausedMusicRef.current = null;\n"
  },
  {
    "before": "  const startEffects = useCallback((restartPausedGraph = false) => {\n",
    "after": "  const startEffects = useCallback((restartPausedGraph = false, replacePausedGraph = false) => {\n"
  },
  {
    "before": "    return soundRef.current.start(restartPausedGraph);\n",
    "after": "    return soundRef.current.start(restartPausedGraph, replacePausedGraph);\n"
  },
  {
    "before": "    // Keep both audio players paused until the mission becomes playable again.\n    void startEffects(true).catch(() => {});\n    if (musicEnabled) void musicRef.current?.unlock(true);\n",
    "after": "    // Keep both outputs silent until the mission becomes playable again.\n    const currentReturn = audioReturnCount(true);\n    const renew = currentReturn !== resumedAudioReturnRef.current;\n    if (renew) {\n      resumedAudioReturnRef.current = currentReturn;\n      // Reclaim the session before creating effects, also with music off.\n      if (!ownerAudioDisabled() && (readEffectsVolume() > 0 || (musicEnabled && readMusicVolume() > 0))) recoverMediaSession(true);\n      if (musicEnabled) {\n        try { renewPausedMusicRef.current?.(); } catch { /* Audio must never block Resume. */ }\n      }\n    }\n    void startEffects(true, renew).catch(() => {});\n    if (musicEnabled) void musicRef.current?.unlock(true, renew);\n"
  }
];

export function restoreAudioReturnChanges(source) {
  if (!source.includes('resumedAudioReturnRef')) return source;
  for (const {before, after} of edits) {
    if (source.split(after).length !== 2) throw Error('Expected one exact audio return change');
    source = source.replace(after, () => before);
  }
  return source;
}
