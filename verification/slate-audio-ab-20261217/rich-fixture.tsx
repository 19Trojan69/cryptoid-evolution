// Local verification only. Not an application entry point or production build input.
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import StoryBriefing from '/src/pages/story/StoryBriefing';
import { storyScenes, type StoryScene } from '/src/pages/story/storyScenes';
import { MusicPlayer } from '/src/pages/musicPlayback';
import '/src/locales/typography.css';

const scene = new URL(location.href).searchParams.get('scene') as StoryScene;
if (!storyScenes[scene]) throw Error('Unknown requested story scene');
const probe = { scene, events: [] as Record<string, unknown>[], done: false, started: 0, startedWall: 0,
  eventLimit: 2048, eventOverflow: false, captureClosed: false,
  cleanup: { finishObserved: false, observersDetached: false, playerCloseReturned: false,
    unmountRequested: false, unmountedObserved: false, error: null as string | null,
    lateObservationAttempts: 0 } };
Object.assign(window, { slatePlaybackProbe: probe });
let active: MusicPlayer | null = null;
let startedOnce = false;
const ranges = (value: TimeRanges) => ({ length: value.length, truncated: value.length > 8,
  values: Array.from({ length: Math.min(value.length, 8) }, (_, i) => [value.start(i), value.end(i)]) });
const observe = (type: string, details: Record<string, unknown> = {}) => {
  if (probe.captureClosed) { probe.cleanup.lateObservationAttempts++; return; }
  const player = active;
  if (!player) throw Error('An accepted observation requires its real active MusicPlayer');
  if (probe.events.length >= probe.eventLimit) { probe.eventOverflow = true; return; }
  const audio = player.audio, audit = player.audioAuditSnapshot;
  probe.events.push({ type, at: performance.now(), wallAt: Date.now(), mediaTime: audio.currentTime,
    audioClockMs: audit.musicClockMs, audioContextState: audit.musicState,
    duration: Number.isFinite(audio.duration) ? audio.duration : null,
    rate: audio.playbackRate, ended: audio.ended, paused: audio.paused, error: audio.error?.code ?? null,
    readyState: audio.readyState, networkState: audio.networkState,
    buffered: ranges(audio.buffered), seekable: ranges(audio.seekable), played: ranges(audio.played),
    visibilityState: document.visibilityState, focused: document.hasFocus(),
    currentSrc: audio.currentSrc, muted: audio.muted, volume: audio.volume, ...details });
};
let observedFade = false;
const transitionObserver = new MutationObserver(() => {
  if (!observedFade && document.querySelector('.story-briefing')?.getAttribute('data-phase') === 'leaving') {
    observedFade = true; observe('fade-start');
  }
});
const detach: (() => void)[] = [];
function Fixture() {
  const [preview, setPreview] = useState<{ playback: Promise<boolean> } | null>(null);
  const prepare = useCallback((source: string) => active?.currentSource === source ? active : null, []);
  useEffect(() => {
    if (!preview && probe.cleanup.unmountRequested) {
      probe.cleanup.unmountedObserved = document.querySelector('.story-briefing') === null;
      if (!probe.cleanup.unmountedObserved) probe.cleanup.error ??= 'StoryBriefing remained mounted after finish';
      probe.done = true;
    }
  }, [preview]);
  const finish = () => {
    observe('finish');
    probe.cleanup.finishObserved = true;
    // Preserve every observation through the real finish callback. Teardown
    // resets the native element, so it is recorded separately from acceptance.
    probe.captureClosed = true;
    transitionObserver.disconnect();
    for (const remove of detach.splice(0)) remove();
    probe.cleanup.observersDetached = true;
    const player = active;
    try { player?.close(); probe.cleanup.playerCloseReturned = true; }
    catch (error) { probe.cleanup.error = String(error); }
    finally {
      active = null;
      probe.cleanup.unmountRequested = true;
      setPreview(null);
    }
  };
  const start = () => {
    if (startedOnce) throw Error('A test may start only once');
    startedOnce = true;
    active = new MusicPlayer('/story/' + storyScenes[scene].audio, 0);
    active.audio.loop = false;
    for (const event of ['loadedmetadata', 'playing', 'timeupdate', 'ended', 'ratechange', 'seeked', 'pause', 'error',
      'loadstart', 'loadeddata', 'canplay', 'canplaythrough', 'waiting', 'stalled', 'suspend', 'abort', 'emptied']) {
      const listener = () => observe(event);
      active.audio.addEventListener(event, listener);
      const audio = active.audio;
      detach.push(() => audio.removeEventListener(event, listener));
    }
    for (const [target, event] of [[document, 'visibilitychange'], [window, 'focus'], [window, 'blur'],
      [window, 'pageshow'], [window, 'pagehide']] as const) {
      const listener = () => observe('native-' + event);
      target.addEventListener(event, listener);
      detach.push(() => target.removeEventListener(event, listener));
    }
    transitionObserver.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-phase'] });
    probe.started = performance.now();
    probe.startedWall = Date.now();
    observe('start');
    // Same Admin path: the genuine click starts the native producer before mount.
    const playback = active.play();
    void playback.then(ok => observe('play-promise-fulfilled', { resolvedValue: ok }),
      error => observe('play-promise-rejected', { rejection: String(error).slice(0, 2048) }));
    setPreview({ playback });
  };
  return <main>
    {!preview ? <button type="button" onClick={start}>Start recording verification</button>
      : <StoryBriefing scene={scene} preview={preview} withAudio volume={60}
        prepareAudio={prepare} unlocked={false} onCovered={() => observe('covered')}
        onReturn={() => observe('return')} onFinish={finish} />}
  </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
