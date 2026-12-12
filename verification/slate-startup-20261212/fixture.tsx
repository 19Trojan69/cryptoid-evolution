// Diagnostic only: observes real clocks; never seeks or changes playback rate.
import { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MusicPlayer } from '/src/pages/musicPlayback';
import StoryBriefing from '/src/pages/story/StoryBriefing';
import { storyScenes } from '/src/pages/story/storyScenes';
const parameters = new URL(location.href).searchParams;
const mode = parameters.get('mode')!;
const source = parameters.get('source')!;
const probe = { mode, source, started: 0, startedWall: 0, done: false, events: [] as Record<string, unknown>[] };
Object.assign(window, { startupClockProbe: probe });
let player: MusicPlayer | undefined;
let audio: HTMLAudioElement;
const snapshot = (type: string) => {
  const context = (player as unknown as { context?: AudioContext })?.context;
  const output = context?.getOutputTimestamp?.();
  const firstRange = audio?.buffered.length ? [audio.buffered.start(0), audio.buffered.end(0)] : [];
  probe.events.push({ type, at: performance.now(), wallAt: Date.now(), media: audio?.currentTime,
    duration: Number.isFinite(audio?.duration) ? audio.duration : null, paused: audio?.paused,
    rate: audio?.playbackRate, defaultRate: audio?.defaultPlaybackRate, ended: audio?.ended,
    readyState: audio?.readyState, networkState: audio?.networkState, firstRange,
    contextTime: context?.currentTime ?? null, contextState: context?.state ?? null,
    baseLatency: context?.baseLatency ?? null, outputLatency: context?.outputLatency ?? null,
    outputContextTime: output?.contextTime ?? null, outputPerformanceTime: output?.performanceTime ?? null,
    error: audio?.error?.code ?? null });
};
function prepare() {
  if (audio) return;
  if (['music', 'story', 'preload', 'music-aac'].includes(mode)) {
    player = new MusicPlayer(source, 60);
    audio = player.audio;
  } else audio = new Audio(source);
  audio.loop = false;
  audio.preload = 'auto';
  for (const event of ['loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough',
    'play', 'playing', 'timeupdate', 'ratechange', 'seeked', 'waiting', 'stalled', 'pause', 'ended', 'error']) {
    audio.addEventListener(event, () => snapshot(event));
  }
  snapshot('prepared');
}
if (mode === 'preload') prepare();
function Fixture() {
  const [preview, setPreview] = useState<{ playback: Promise<boolean> }>();
  const prepareAudio = useCallback((name: string) => player?.currentSource === name ? player : null, []);
  const start = () => {
    prepare();
    probe.started = performance.now(); probe.startedWall = Date.now(); snapshot('start');
    const playback = player ? player.play() : audio.play().then(() => true);
    if (mode === 'story') setPreview({ playback });
    else void playback.then(ok => snapshot(ok ? 'play-resolved' : 'play-denied'), () => snapshot('play-rejected'));
    const sampling = setInterval(() => snapshot('sample'), 50);
    setTimeout(() => {
      clearInterval(sampling); snapshot('observation-end');
      if (player) player.pause(); else audio.pause();
      probe.done = true;
    }, 5000);
  };
  return <main><button type="button" onClick={start}>Start startup-clock control</button>
    {preview && <StoryBriefing scene="drelvorn" preview={preview} withAudio volume={60}
      prepareAudio={prepareAudio} unlocked={false} onReturn={() => snapshot('story-return')}
      onFinish={() => snapshot('story-finish')} />}
    <output>{storyScenes.drelvorn.chapterTitle}</output>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
