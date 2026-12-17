// Local verification only. Not an application entry point or production build input.
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import StoryBriefing from '/src/pages/story/StoryBriefing';
import { storyScenes, type StoryScene } from '/src/pages/story/storyScenes';
import { MusicPlayer } from '/src/pages/musicPlayback';
import '/src/locales/typography.css';

const scene = new URL(location.href).searchParams.get('scene') as StoryScene;
if (!storyScenes[scene]) throw Error('Unknown requested story scene');
const probe = { scene, events: [] as Record<string, unknown>[], done: false, started: 0, startedWall: 0, captureClosed: false,
  cleanup: { finishObserved: false, observersDetached: false, playerCloseReturned: false, unmountRequested: false, unmountedObserved: false, error: null as string | null } };
Object.assign(window, { slatePlaybackProbe: probe });
let active: MusicPlayer | null = null;
let startedOnce = false;
const detach: (() => void)[] = [];
const observe = (type: string) => {
  if (probe.captureClosed) return;
  const audio = active?.audio;
  probe.events.push({ type, at: performance.now(), wallAt: Date.now(), mediaTime: audio?.currentTime,
    audioClockMs: active?.audioAuditSnapshot.musicClockMs,
    duration: Number.isFinite(audio?.duration) ? audio?.duration : null,
    rate: audio?.playbackRate, ended: audio?.ended, paused: audio?.paused,
    error: audio?.error?.code ?? null });
};
let observedFade = false;
const transitionObserver = new MutationObserver(() => {
  if (!observedFade && document.querySelector('.story-briefing')?.getAttribute('data-phase') === 'leaving') {
    observedFade = true; observe('fade-start');
  }
});
transitionObserver.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-phase'] });
function Fixture() {
  const [preview, setPreview] = useState<{ playback: Promise<boolean> } | null>(null);
  const prepare = useCallback((source: string) => active?.currentSource === source ? active : null, []);
  useEffect(() => {
    if (!preview && probe.cleanup.unmountRequested) {
      probe.cleanup.unmountedObserved = document.querySelector('.story-briefing') === null;
      if (!probe.cleanup.unmountedObserved) probe.cleanup.error ??= 'StoryBriefing remained mounted';
      probe.done = true;
    }
  }, [preview]);
  const finish = () => {
    observe('finish'); probe.cleanup.finishObserved = true;
    probe.captureClosed = true; transitionObserver.disconnect();
    for (const remove of detach.splice(0)) remove();
    probe.cleanup.observersDetached = true;
    try { active?.close(); probe.cleanup.playerCloseReturned = true; }
    catch (error) { probe.cleanup.error = String(error); }
    finally { active = null; probe.cleanup.unmountRequested = true; setPreview(null); }
  };
  const start = () => {
    if (startedOnce) throw Error('A test may start only once');
    startedOnce = true;
    active = new MusicPlayer('/story/' + storyScenes[scene].audio, 0);
    active.audio.loop = false;
    for (const event of ['loadedmetadata', 'playing', 'timeupdate', 'ended', 'ratechange', 'seeked', 'pause', 'error']) {
      const audio = active.audio, listener = () => observe(event);
      audio.addEventListener(event, listener); detach.push(() => audio.removeEventListener(event, listener));
    }
    probe.started = performance.now();
    probe.startedWall = Date.now();
    observe('start');
    // This is the real AdminStoryScenes launch path: a genuine click starts
    // the media request before the actual StoryBriefing component mounts.
    const playback = active.play();
    setPreview({ playback });
  };
  return <main>
    {!preview ? <button type="button" onClick={start}>Start recording verification</button>
      : <StoryBriefing scene={scene} preview={preview} withAudio volume={60}
        prepareAudio={prepare} unlocked={false} onCovered={() => observe('covered')}
        onReturn={() => observe('return')}
        onFinish={finish} />}
  </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
