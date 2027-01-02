import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { requestGameFrame, cancelGameFrame } from '../../lib/frameScheduler';
import { reportLocalizationFailure, useLocale } from '../../i18n';
import type { MusicPlayer } from '../musicPlayback';
import { createCinematic, type StoryPresentation } from './cinematic.js';
import { documentLanguage } from '../../locales/config';
import { loadStorySubtitles, storyCues, type StorySubtitles } from './storyCaptions';
import { storyScenes, type StoryScene } from './storyScenes';
import { storyCopy } from './storyCopy';
import { storySubtitlesEnabled, setStorySubtitlesEnabled } from './storyPreferences';
import { storyFadeMs } from './storyFades';
import { isValidSceneSubtitles, localizedStoryCrawl } from './storyLocalization';
import { storyFontFamily } from './storyTextLayout.js';
import { localizedStoryHeading, localizedStoryTitle, useStoryTitles } from '../../locales/storyTitles';
import { useCollectionLore } from '../useCollectionLore';
import { bossLore } from '../bossLore';
import './storyBriefing.css';

type Props = {
  scene: StoryScene;
  preview?: { playback?: Promise<boolean>; retryPlayer?: (old: MusicPlayer, directPreview?: boolean) => MusicPlayer | null };
  withAudio: boolean;
  volume: number;
  prepareAudio: (source: string) => MusicPlayer | null;
  unlocked: boolean;
  onCovered?: () => void;
  onReturn: () => void;
  onFinish: () => void;
};
type Phase = 'covering' | 'briefing' | 'leaving' | 'returning';
const fadeStyle = {
  '--story-game-out': `${storyFadeMs.gameOut}ms`,
  '--story-briefing-in': `${storyFadeMs.briefingIn}ms`,
  '--story-briefing-out': `${storyFadeMs.briefingOut}ms`,
  '--story-game-in': `${storyFadeMs.gameIn}ms`,
} as CSSProperties;
const mediaLeadMs = 56;
const firstSampleMs = 24;
// A policy for the iOS listening preview, not a native session timeout.
const previewTapAfterMs = 3000;
const backdrops = ['nebula.webp', 'amber-galaxy.webp', 'ringed-world.webp'];
const backdropKey = 'cryptoid-story-backdrop';
let lastBackdrop: string | undefined;

function chooseAppearance() {
  let previous = lastBackdrop;
  if (previous === undefined) {
    try { previous = sessionStorage.getItem(backdropKey) ?? undefined; } catch { /* Memory alone is enough to vary subsequent briefings. */ }
  }
  const choices = backdrops.filter(name => name !== previous);
  const backdrop = choices[Math.floor(Math.random() * choices.length)];
  lastBackdrop = backdrop;
  try { sessionStorage.setItem(backdropKey, backdrop); } catch { /* In-memory variation still works. */ }
  return { backdrop, variant: backdrops.indexOf(backdrop), seed: Math.floor(Math.random() * 4294967296) };
}

const loadImage = (name: string) => {
  const image = new Image();
  image.src = name.startsWith('/') ? name : '/story/' + name;
  return image.decode().then(() => image);
};

export default function StoryBriefing({ scene, preview, withAudio, volume, prepareAudio, unlocked, onCovered, onReturn, onFinish }: Props) {
  const { locale, t } = useLocale();
  const dialogRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const appearanceRef = useRef<ReturnType<typeof chooseAppearance> | null>(null);
  const coveredRef = useRef(onCovered);
  const returnRef = useRef(onReturn);
  const finishRef = useRef(onFinish);
  const volumeRef = useRef(volume);
  const transitionRef = useRef<{ phase: Phase; startedAt: number } | null>(null);
  const exitRef = useRef<() => void>(() => {});
  const retryAudioRef = useRef<() => void>(() => {});
  const [artReady, setArtReady] = useState(false);
  const initialPhase = preview ? 'briefing' : 'covering';
  const [phase, setPhase] = useState<Phase>(initialPhase);
  const [coverBlend, setCoverBlend] = useState(false);
  const [cueIndex, setCueIndex] = useState(-1);
  const [offerAudioRetry, setOfferAudioRetry] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(storySubtitlesEnabled);
  const [subtitles, setSubtitles] = useState<{ locale: typeof locale; scene: StoryScene; captions: StorySubtitles }>();
  const [subtitleError, setSubtitleError] = useState<string>();
  const [subtitleAttempt, setSubtitleAttempt] = useState(0);
  const [textLayoutVersion, setTextLayoutVersion] = useState(0);
  const [skipLabel, briefingLabel, retryLabel, subtitlesLabel] = storyCopy(locale);
  const definition = storyScenes[scene];
  const titles = useStoryTitles(locale);
  const cardLanguage = useCollectionLore(locale, Boolean(definition.boss));
  const dossier = definition.boss && !cardLanguage.pending && !cardLanguage.failed ? bossLore(definition.boss.id, locale, cardLanguage.lore) : undefined;
  const cues = useMemo(() => storyCues(scene, definition.timing), [scene, definition]);
  const selectedSubtitles = subtitles?.locale === locale && subtitles.scene === scene ? subtitles.captions[scene] : undefined;
  const crawl = useMemo(() => locale === 'en' ? undefined : localizedStoryCrawl(cues, selectedSubtitles, definition.timing), [cues, selectedSubtitles, definition, locale]);
  const presentationRef = useRef<StoryPresentation>({ heading: '' });
  presentationRef.current = {
    heading: localizedStoryHeading(scene, definition.heading, locale, titles.pack),
    language: documentLanguage(locale),
    crawl, textLayoutVersion,
    ...(definition.boss ? { boss: { id: definition.boss.id, name: definition.boss.name,
      label: `${t('Boss')} ${new Intl.NumberFormat(documentLanguage(locale), { minimumIntegerDigits: 2, useGrouping: false }).format(definition.boss.id)}`.toLocaleUpperCase(documentLanguage(locale)),
      subtitle: dossier?.title.toLocaleUpperCase(documentLanguage(locale)) ?? '' } } : {}),
  };
  const translation = selectedSubtitles?.[cueIndex];
  // Original audio remains unchanged; both the crawl and DOM captions use the selected locale.
  const caption = translation ?? (locale === 'en' ? cues[cueIndex]?.text : undefined);
  const subtitleKey = `${locale}/${scene}`;

  useEffect(() => {
    coveredRef.current = onCovered;
    returnRef.current = onReturn;
    finishRef.current = onFinish;
    volumeRef.current = volume;
  }, [onCovered, onReturn, onFinish, volume]);
  useEffect(() => { dialogRef.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    let active = true;
    void document.fonts.load(`600 20px ${storyFontFamily(documentLanguage(locale))}`)
      .then(() => { if (active) setTextLayoutVersion(value => value + 1); })
      .catch(() => { /* The platform font fallback still preserves the selected text. */ });
    return () => { active = false; };
  }, [locale]);

  useEffect(() => {
    if (locale === 'en') return;
    let active = true;
    void loadStorySubtitles(locale).then(captions => {
      if (!active) return;
      if (!isValidSceneSubtitles(captions, scene, cues.length)) throw new Error('Story subtitles unavailable');
      setSubtitles({ locale, scene, captions });
      setSubtitleError(undefined);
    }).catch(() => {
      if (!active) return;
      setSubtitleError(subtitleKey);
      reportLocalizationFailure(locale, `story-subtitles/${scene}`, 'missing');
    });
    return () => { active = false; };
  }, [locale, scene, cues.length, subtitleKey, subtitleAttempt]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const source = '/story/' + definition.audio;
    const story = definition.timing;
    const boss = definition.boss;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = () => media.matches || document.documentElement.dataset.motion === 'reduced';
    const transition = transitionRef.current ??= { phase: initialPhase, startedAt: performance.now() };
    const enterPhase = (next: Phase, now: number) => {
      transition.phase = next;
      transition.startedAt = now;
      setPhase(next);
    };
    let cinematic: ReturnType<typeof createCinematic> | undefined;
    let disposed = false, finished = false, coverBlended = false, frame = 0, lastCue = -1;
    let silentMs = 0, silentStart = performance.now();
    let visualMs = 0, lastVisualAt = silentStart;
    let player: MusicPlayer | null = null;
    let previewPlayback = preview?.playback;
    let followsAudio = false, playPending = false, playGeneration = 0, suspended = false;
    const iosPreview = preview && withAudio && typeof navigator !== 'undefined'
      && /iPhone|iPad|iPod/.test(navigator.userAgent);
    let hiddenAt = 0;
    let awaitingPreviewTap = false;
    let renderStart: number | undefined;
    let lastAudioMs = 0, lastAdvanceAt = silentStart;
    let audioPositionMs = 0, audioPositionAt = silentStart, audioClockStarted = false;
    let audioLevel = 0, exitVolume = 0;
    let retriedFrozenStart = false;
    let outputStalledAt: number | undefined;

    const mediaDurationMs = () => {
      const duration = player?.audio.duration;
      return typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration * 1000 : undefined;
    };
    const completionDurationMs = () => {
      const duration = mediaDurationMs();
      if (duration !== undefined) return duration;
      const finalPosition = player?.audio.currentTime;
      return player?.audio.ended && typeof finalPosition === 'number' && Number.isFinite(finalPosition) && finalPosition > 0
        ? finalPosition * 1000 : story.duration * 1000;
    };
    const position = (now: number) => {
      if (suspended || awaitingPreviewTap) return silentMs;
      const elapsed = silentMs + Math.max(0, now - silentStart);
      if (!followsAudio || !player) return elapsed;
      const mediaMs = player.audio.currentTime * 1000;
      // A seek or the first decoded sample is not sustained playback.
      // Keep the tap position if the native player never actually starts.
      if (player.directPreview && !audioClockStarted && !player.audio.ended &&
        (player.audio.seeking || !player.playing || !(mediaMs >= silentMs + 80))) return silentMs;
      // Some hosts leave play() pending after native playback has begun.
      // Real source progress (or producer EOS) must not wait on that promise.
      if (!audioClockStarted && ((player.playing && Number.isFinite(mediaMs) && mediaMs > silentMs) || player.audio.ended)) audioClockStarted = true;
      const delta = audioClockStarted ? Math.max(0, now - audioPositionAt) : 0;
      audioPositionAt = now;
      // Web Audio can report decoded buffers about a second ahead of rendered
      // output. Source time is an upper bound, never permission to speed up.
      // Preserve the existing small allowance between coarse media samples;
      // the independent active-time ceiling still forbids any catch-up speed.
      let upper = player.audio.ended ? completionDurationMs() : mediaMs + (player.directPreview ? 0 : mediaLeadMs);
      // In an iOS preview, the media clock can run for the whole stall
      // detection window without the Web Audio output rendering a sample.
      // Never commit that unrendered interval to the next retry's seek.
      if (renderStart !== undefined && !player.audio.ended) {
        const rendered = (player.renderTime ?? renderStart) - renderStart;
        upper = Math.min(upper, silentMs + Math.max(0, rendered * 1000));
      }
      if (Number.isFinite(upper)) audioPositionMs = Math.max(audioPositionMs, Math.min(audioPositionMs + delta, upper));
      return audioPositionMs;
    };
    const setAudioLevel = (level: number, timeConstant?: number) => {
      if (player?.currentSource !== source || Math.abs(audioLevel - level) < .25) return;
      try { player.setVolume(level, timeConstant); audioLevel = level; } catch { /* The host may manage volume itself. */ }
    };
    const pauseAudio = () => {
      ++playGeneration;
      playPending = false;
      if (player?.currentSource === source) player.pause();
    };
    const showCaptions = () => {
      cinematic?.dispose(); cinematic = undefined;
      resizeObserver?.disconnect();
      canvas.width = canvas.height = 0;
      if (!disposed) setArtReady(false);
    };
    const paint = (ms: number) => {
      try { cinematic?.draw(ms / 1000, reduced(), unlocked); } catch { showCaptions(); }
    };
    const resize = () => {
      if (!cinematic) return;
      const { width, height } = canvas.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.25);
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (canvas.width === w && canvas.height === h) return;
      try {
        canvas.width = w; canvas.height = h;
        cinematic.resize(w, h, ratio);
        const fadeElapsed = transition.phase === 'leaving' ? Math.max(0, performance.now() - transition.startedAt) : 0;
        paint(visualMs + fadeElapsed);
      } catch { showCaptions(); }
    };
    const tick = (now: number) => {
      frame = 0;
      if (disposed || finished || suspended || document.hidden || (awaitingPreviewTap && transition.phase === 'briefing')) return;
      const elapsed = Math.max(0, now - transition.startedAt);
      if (transition.phase === 'covering') {
        if ((reduced() && !withAudio) || elapsed >= storyFadeMs.gameOut) {
          enterPhase('briefing', now);
          coveredRef.current?.();
          silentStart = lastVisualAt = now;
          play(now);
        } else {
          if (!coverBlended && !reduced() && elapsed >= storyFadeMs.gameOut - storyFadeMs.briefingLead) {
            coverBlended = true;
            setCoverBlend(true);
          }
          schedule();
        }
        return;
      }
      if (transition.phase === 'leaving') {
        const progress = Math.min(1, elapsed / storyFadeMs.briefingOut);
        setAudioLevel(exitVolume * (1 - progress) ** 2);
        if (progress >= 1) revealGame(now);
        else {
          paint(visualMs + elapsed);
          schedule();
        }
        return;
      }
      if (transition.phase === 'returning') {
        if (reduced() || elapsed >= storyFadeMs.gameIn) complete();
        else schedule();
        return;
      }
      const ms = position(now);
      if (followsAudio) {
        // Give a confirmed output stall one same-graph recovery, even when
        // media time advances. Offer the existing manual retry if it persists.
        if (player?.currentSource === source && player.outputStalled()) {
          outputStalledAt ??= now;
          if (now - outputStalledAt >= 1200) { continueSilently(); return; }
        } else outputStalledAt = undefined;
        const reportedMs = (player?.audio.currentTime ?? NaN) * 1000;
        if (player?.playing && Number.isFinite(reportedMs) && reportedMs !== lastAudioMs) { lastAudioMs = reportedMs; lastAdvanceAt = now; }
        else if (!player?.audio.ended && now - lastAdvanceAt >= (preview && playPending ? 8000 : 3200)) { continueSilently(); return; }
        // WebKit can stick at 22.33 ms on the first sample. Account for
        // normal visual interpolation without mistaking it for media progress.
        // Nudge only a confirmed, frozen cold start, once, on the same element.
        // Never seek or extend the existing silent fallback deadline.
        if (!retriedFrozenStart && !playPending && player?.playing && player.currentSource === source
          && !player.audio.ended && !player.audio.error && reportedMs > 0 && reportedMs <= firstSampleMs
          && ms <= reportedMs + mediaLeadMs && silentMs === 0 && now - lastAdvanceAt >= 1200) {
          retriedFrozenStart = true;
          pauseAudio();
          // Only observed progress can confirm recovery. A rejected request,
          // another pause or a source switch cannot take over a later scene.
          void player.play().catch(() => {});
        }
        setAudioLevel(volumeRef.current);
      }
      // Producer EOS can precede the queued output tail. Keep its full normal-
      // speed duration before starting the scene fade or retiring the player.
      const narrationRunning = followsAudio && player?.currentSource === source && !player.audio.ended;
      const durationMs = followsAudio ? completionDurationMs() : story.duration * 1000;
      if (ms >= durationMs && !narrationRunning) { exit(); return; }
      const seconds = ms / 1000;
      const cue = cues.findIndex(line => seconds >= line.start && seconds < line.end);
      if (cue !== lastCue) { lastCue = cue; setCueIndex(cue); }
      // Keep text monotonic at at most one source second per active second;
      // neither decoder read-ahead nor recovery may create a catch-up burst.
      visualMs = Math.max(visualMs, Math.min(ms, visualMs + Math.max(0, now - lastVisualAt)));
      lastVisualAt = now;
      paint(visualMs);
      schedule();
    };
    const schedule = () => { if (!frame && !suspended && !document.hidden && !disposed && !finished) frame = requestGameFrame(tick); };
    const stop = () => { cancelGameFrame(frame); frame = 0; };
    const complete = () => {
      if (finished || disposed) return;
      finished = true; stop(); finishRef.current();
    };
    const revealGame = (now: number) => {
      pauseAudio();
      enterPhase('returning', now);
      returnRef.current();
      if (reduced()) complete();
      else schedule();
    };
    const exit = () => {
      if (disposed || finished || transition.phase === 'leaving' || transition.phase === 'returning') return;
      const now = performance.now();
      if (playPending && !player?.playing) pauseAudio();
      exitVolume = audioLevel;
      if (reduced() && (!player?.playing || exitVolume === 0)) revealGame(now);
      else {
        enterPhase('leaving', now);
        schedule();
      }
    };
    const holdPreview = () => {
      // Keep Skip usable, but do not consume narration while waiting for a tap.
      awaitingPreviewTap = true;
      stop();
      setOfferAudioRetry(true);
    };
    const continueSilently = () => {
      if (disposed || suspended || document.hidden || transition.phase !== 'briefing') return;
      const now = performance.now();
      silentMs = position(now);
      silentStart = now;
      followsAudio = false;
      pauseAudio();
      if (iosPreview) { holdPreview(); return; }
      setOfferAudioRetry(withAudio);
      schedule();
    };
    const play = (now: number, fromGesture = false) => {
      if (awaitingPreviewTap && !fromGesture) return;
      schedule();
      if (!withAudio || suspended || document.hidden || disposed || finished || transition.phase !== 'briefing'
        || playPending || (followsAudio && player?.playing)) return;
      if (awaitingPreviewTap) {
        awaitingPreviewTap = false;
        silentStart = lastVisualAt = now;
        // A preview hidden before the first render still owns a paused player.
        if (preview?.retryPlayer && !player) player = prepareAudio(source);
      }
      // Only a user-requested retry of a failed preview may replace the
      // output. Keep the silent clock, discard stale media events and start
      // the replacement inside this same tap. Never replace a live mission.
      if (fromGesture && preview?.retryPlayer && player && !followsAudio) {
        const old = player;
        old.audio.removeEventListener('ended', ended);
        old.audio.removeEventListener('error', audioError);
        let next: MusicPlayer | null = null;
        try { next = preview.retryPlayer(old, iosPreview); } catch { /* Leave a failed retry available. */ }
        if (!next && iosPreview) { holdPreview(); return; }
        player = next ?? old;
        player.audio.addEventListener('ended', ended);
        player.audio.addEventListener('error', audioError);
      }
      if (!player) {
        player = prepareAudio(source);
        player?.audio.addEventListener('ended', ended);
        player?.audio.addEventListener('error', audioError);
      }
      if (!player) { continueSilently(); return; }
      silentMs = position(now);
      outputStalledAt = undefined;
      silentStart = lastAdvanceAt = now;
      lastAudioMs = silentMs;
      audioPositionMs = silentMs; audioPositionAt = now; audioClockStarted = false;
      followsAudio = true;
      playPending = true;
      const generation = ++playGeneration;
      const played = (ok: boolean) => {
        if (generation !== playGeneration || disposed || transition.phase !== 'briefing') return;
        playPending = false;
        if (ok) {
          if (!audioClockStarted && !iosPreview) { audioClockStarted = true; audioPositionAt = lastAdvanceAt = performance.now(); }
          setOfferAudioRetry(false);
        }
        else continueSilently();
      };
      try {
        if (player.directPreview) {
          // Set the level before play(), still in the tap. The previous
          // player's cached gain does not describe this replacement.
          player.setVolume(volumeRef.current);
          audioLevel = volumeRef.current;
        } else setAudioLevel(0);
        if (player.audio.error) player.audio.load();
        player.audio.defaultPlaybackRate = 1;
        player.audio.playbackRate = 1;
        if (silentMs > 0) player.audio.currentTime = silentMs / 1000;
        if (fromGesture) void player.unlock(true);
        const playback = previewPlayback ?? player.play();
        renderStart = iosPreview ? player.renderTime : undefined;
        previewPlayback = undefined;
        // Native playback can advance while rendering is stalled. Start the
        // gain envelope on the audio clock as soon as play lifts pause mute.
        // Four time constants reach 98% of the requested level in 240 ms.
        if (generation === playGeneration && !suspended && !disposed) setAudioLevel(volumeRef.current, .06);
        void playback.then(played, () => played(false));
      } catch { played(false); }
    };
    const suspend = () => {
      if (suspended) return;
      if (iosPreview) hiddenAt = Date.now();
      if (transition.phase === 'briefing') silentMs = position(performance.now());
      // A preview can be hidden between its initiating tap and the first
      // render. Pause the tapped player and discard its stale play promise.
      if (!player && previewPlayback) {
        previewPlayback = undefined;
        prepareAudio(source)?.pause();
      }
      suspended = true;
      followsAudio = false;
      stop();
      pauseAudio();
    };
    const visibility = () => {
      if (document.hidden) { suspend(); return; }
      const now = performance.now();
      if (suspended) {
        suspended = false;
        silentStart = lastVisualAt = now;
        // WebKit can advance both clocks silently after a long app switch.
        // Use wall time across sleep. The existing tap handler replaces the
        // paused preview player and seeks to the saved caption in that gesture.
        if (iosPreview && transition.phase === 'briefing' && Date.now() - hiddenAt >= previewTapAfterMs) {
          holdPreview();
          return;
        }
      }
      if (transition.phase === 'briefing') play(now);
      else schedule();
    };
    const ended = () => {
      if (!followsAudio || player?.currentSource !== source || !player.audio.ended || transition.phase !== 'briefing') return;
      const now = performance.now(), ms = position(now), duration = mediaDurationMs();
      if (duration === undefined && preview && ms < story.duration * 1000 - 250) continueSilently();
      else if (ms >= completionDurationMs()) exit();
      else schedule();
    };
    const audioError = () => { if (player?.currentSource === source && player.audio.error) continueSilently(); };
    const resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(resize);
    exitRef.current = exit;
    retryAudioRef.current = () => play(performance.now(), true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', visibility);
    window.addEventListener('focus', visibility);
    canvas.addEventListener('contextlost', showCaptions);
    const prepare = async () => {
      const appearance = appearanceRef.current ??= chooseAppearance();
      try {
        const backdrop = loadImage(appearance.backdrop);
        const [nebula, outline, ship] = await Promise.all([
          appearance.variant === 0 ? backdrop : backdrop.catch(() => loadImage(backdrops[0])),
          boss ? loadImage(boss.outline) : undefined,
          boss && unlocked ? loadImage(boss.ship) : undefined,
          document.fonts.load('600 20px Barlow'),
        ]);
        if (disposed || transition.phase === 'leaving' || transition.phase === 'returning') return;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        canvas.width = 0;
        cinematic = createCinematic(context, { nebula, outline, ship, muzzles: boss?.muzzles }, story, (width, height) => {
          const surface = document.createElement('canvas');
          surface.width = width; surface.height = height;
          return surface;
        }, appearance, () => presentationRef.current);
        resize();
        if (cinematic) { resizeObserver?.observe(canvas); setArtReady(true); }
      } catch { if (!disposed && transition.phase !== 'leaving' && transition.phase !== 'returning') showCaptions(); }
    };
    if (transition.phase === 'covering' || transition.phase === 'briefing') void prepare();
    if (preview && !document.hidden) play(silentStart);
    else visibility();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', visibility);
      window.removeEventListener('focus', visibility);
      canvas.removeEventListener('contextlost', showCaptions);
      player?.audio.removeEventListener('ended', ended);
      player?.audio.removeEventListener('error', audioError);
      stop(); resizeObserver?.disconnect();
      pauseAudio();
      cinematic?.dispose();
      canvas.width = canvas.height = 0;
    };
  }, [definition, cues, initialPhase, preview, withAudio, unlocked, prepareAudio]);

  return <section ref={dialogRef} className="story-briefing" role="dialog" aria-modal="true" tabIndex={-1} aria-label={localizedStoryTitle(scene, locale, titles.pack) ?? briefingLabel}
    data-phase={phase} data-overlap={phase === 'covering' && coverBlend ? true : undefined} style={fadeStyle}
    onKeyDown={event => { if (event.key === 'Escape') exitRef.current(); }}>
    <div className="story-briefing-content">
      <div className="story-briefing-frame" data-ready={artReady || undefined}>
        <canvas ref={canvasRef} aria-hidden="true" lang={documentLanguage(locale)} data-crawl-language={documentLanguage(locale)} />
        {caption && <p className={!artReady ? 'story-briefing-caption' : showSubtitles ? 'story-briefing-subtitle' : 'story-briefing-transcript'}
          data-translated={Boolean(translation) || undefined}
          lang={translation ? documentLanguage(locale) : 'en'}>{caption}</p>}
      </div>
      {(subtitleError === subtitleKey || titles.failed || cardLanguage.failed) && <div className="story-briefing-subtitle-error" role="alert" lang={documentLanguage(locale)}>
        <p>{t('Content unavailable. Please retry.')}</p>
        <button type="button" onClick={() => {
          if (subtitleError === subtitleKey) { setSubtitleError(undefined); setSubtitleAttempt(attempt => attempt + 1); }
          if (titles.failed) titles.retry();
          if (cardLanguage.failed) cardLanguage.retry();
        }}>{t('Retry')}</button>
      </div>}
      <div className="story-briefing-actions">
        <button className="story-briefing-subtitles" type="button" aria-label={subtitlesLabel} title={subtitlesLabel}
          aria-pressed={showSubtitles} disabled={phase !== 'briefing'} onClick={() => {
            setStorySubtitlesEnabled(!showSubtitles); setShowSubtitles(!showSubtitles);
          }}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="1.5" y="4" width="21" height="16" rx="2" />
            <path d="M10 9.4a3.5 3.5 0 1 0 0 5.2M19 9.4a3.5 3.5 0 1 0 0 5.2" />
          </svg></button>
        {withAudio && offerAudioRetry && phase === 'briefing' &&
          <button className="story-briefing-audio" type="button" onClick={() => retryAudioRef.current()}>{retryLabel}</button>}
        <button className="story-briefing-skip" type="button" disabled={phase !== 'briefing'} onClick={() => exitRef.current()}>{skipLabel}</button>
      </div>
    </div>
  </section>;
}
