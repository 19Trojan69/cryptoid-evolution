import { musicGain } from "./musicPreferences.ts";
import { ownerAudioDisabled, noteAudioEvent, captureAudioAuditEvents, audioClockMs } from './ownerAudioAudit.ts';
import { AudioClockRecovery } from './audioClockRecovery.ts';

const closeContext = (context: AudioContext | null) => {
  const auditEvent = captureAudioAuditEvents();
  if (context) auditEvent('music-close-request');
  try { void context?.close().then(() => auditEvent('music-close-ok')).catch(() => auditEvent('music-close-failed')); }
  catch { auditEvent('music-close-failed'); /* A retired audio host cannot interrupt cleanup. */ }
};

// A web view interruption can outlive the player that was on screen.
// Never start any audio from a lifecycle event. Only ask for a media
// session on the next visible, user-activated playback request on iOS.
type MediaSessionHost = { type: string };
let requestedSession: MediaSessionHost | undefined;
let sessionRecoveryPending = false;
// Both routes share the same iOS session. A game tap may have already
// reclaimed the session by the time the home player is mounted.
let hiddenSince: number | null = null;
let longReturns = 0;
// Some web views briefly report visible during an interruption. Keep short
// hidden slices together until the next real interaction with this page.
let pendingHiddenMs = 0;
const hideAudio = () => {
  sessionRecoveryPending = true;
  if (typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent)) hiddenSince ??= Date.now();
};
const showAudio = () => {
  if (hiddenSince === null || typeof document === 'undefined' || document.hidden || document.visibilityState === 'hidden') return;
  pendingHiddenMs += Math.max(0, Date.now() - hiddenSince);
  if (pendingHiddenMs >= 3000) {
    longReturns++;
    pendingHiddenMs = 0;
  }
  hiddenSince = null;
};
const endInterruption = () => {
  if (typeof document === 'undefined' || document.hidden || document.visibilityState === 'hidden') return;
  // An embedded browser may never send the matching pageshow.
  showAudio();
  pendingHiddenMs = 0;
};
export const audioReturnCount = (resumeTap = false) => {
  if (resumeTap) endInterruption();
  return longReturns;
};
if (typeof window !== 'undefined') {
  window.addEventListener?.('pagehide', hideAudio);
  window.addEventListener?.('pageshow', showAudio);
  window.addEventListener?.('focus', showAudio);
}
if (typeof document !== 'undefined') {
  document.addEventListener?.('visibilitychange', () => {
    if (document.hidden || document.visibilityState === 'hidden') hideAudio();
    else showAudio();
  });
  document.addEventListener?.('pointerdown', endInterruption, true);
  document.addEventListener?.('keydown', endInterruption, true);
}

export function recoverMediaSession(resumeTap = false) {
  if (!sessionRecoveryPending) return;
  try {
    if (typeof navigator === 'undefined' || typeof document === 'undefined'
      || document.hidden || document.visibilityState === 'hidden'
      || !/iPhone|iPad|iPod/.test(navigator.userAgent)) return;
    // The Pi web view may not expose userActivation. Only the visible
    // Resume handler can vouch for a tap when this API is absent.
    if (!(navigator.userActivation?.isActive ?? resumeTap)) return;
    const session = (navigator as Navigator & { audioSession?: MediaSessionHost }).audioSession;
    // The preference can survive another interruption even when the output
    // doesn't. Renew only our own prior request. Leave host-selected modes alone.
    if (session && session === requestedSession && session.type === 'playback') session.type = 'auto';
    if (session?.type === 'auto') {
      session.type = 'playback';
      requestedSession = session;
    } else requestedSession = undefined;
    sessionRecoveryPending = false;
  } catch { /* Optional host API. Keep the normal Web Audio path available. */ }
}

// A GainNode controls music on iOS, where HTMLMediaElement.volume can be ignored.
export class MusicPlayer {
  readonly audio: HTMLAudioElement;
  readonly directPreview: boolean;
  private readonly createdAtReturn = longReturns;
  private stalledHome = false;
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private graphReady = false;
  private metadataListener: (() => void) | null = null;
  private volume: number;
  private source: string;
  private closed = false;
  private wantsPlayback = false;
  private clockHealth = new AudioClockRecovery();
  private pauseMuted = false;
  private playRequest: Promise<boolean> | null = null;
  private playbackEpoch = 0;
  private priming: { position: number } | null = null;
  private endProgress: { position: number; atMs: number } | null = null;

  constructor(src: string, volume: number, options?: { directPreview: boolean }) {
    this.audio = new Audio(src);
    this.directPreview = options?.directPreview === true && src.startsWith('/story/');
    this.source = src;
    this.audio.loop = true;
    this.audio.preload = "auto";
    this.volume = volume;
    // Fallback for browsers without Web Audio.
    this.setElementGain(musicGain(volume));
  }

  // After a long iOS background interval, route only home music straight
  // to the media element. A later handoff to the game still uses its mixer.
  private get directHome() { return this.createdAtReturn > 0 && this.source === '/audio/light-the-void.mp3'; }
  get homeNeedsRenewal() { return this.source === '/audio/light-the-void.mp3' && (this.createdAtReturn !== longReturns || this.stalledHome); }

  // Sample only from the existing home status timer. A native element can
  // report playing forever at the same decoded sample after an interruption.
  checkHomeProgress(now: number) {
    if (!this.directHome || this.homeNeedsRenewal) return;
    if (!this.playing || this.audio.ended || this.volume <= 0 || this.audio.seeking ||
        this.audio.readyState < 2 || document.hidden) { this.endProgress = null; return; }
    if (!this.waitingForEnd(now, 3200)) {
      this.stalledHome = true;
      this.pause();
    }
  }

  freshPausedPlayer() {
    if (this.closed || !this.audio.paused || ownerAudioDisabled()) return null;
    let next: MusicPlayer | undefined;
    try {
      next = new MusicPlayer(this.source, this.volume);
      next.audio.loop = this.audio.loop;
      next.pause();
      const position = this.audio.currentTime;
      if (!this.audio.ended && Number.isFinite(position) && position > 0) next.audio.currentTime = position;
      return next;
    } catch {
      next?.close();
      return null;
    }
  }

  private setElementGain(gain: number) {
    if (!this.directPreview && !this.directHome) { this.audio.volume = gain; return; }
    // On fixed-volume iPhone media hosts the device controls loudness.
    // Pause and zero volume must still be silent.
    this.audio.muted = gain === 0;
    try { this.audio.volume = gain; } catch { /* Hardware volume only. */ }
  }

  private prepare() {
    // A media element bound once to a broken Web Audio graph cannot be
    // detached. A manual preview retry owns a fresh, never-bound element.
    if (this.directPreview || this.directHome) return true;
    if (this.graphReady || typeof AudioContext === "undefined") return true;
    if (!this.context) {
      try { this.context = new AudioContext(); }
      catch { return true; /* No media binding: the original HTML fallback is safe. */ }
    }
    const context = this.context;
    let source = this.mediaSource;
    let gain = this.gain;
    try {
      // Allocate/configure the gain before the irreversible media binding.
      // A bound element cannot fall back to HTML output from a closed graph.
      gain ??= context.createGain();
      gain.gain.value = this.pauseMuted ? 0 : musicGain(this.volume);
      source ??= context.createMediaElementSource(this.audio);
      source.connect(gain).connect(context.destination);
      this.gain = gain;
      this.mediaSource = source;
      // The media element is part of this Web Audio graph. Its own volume
      // would otherwise attenuate the signal a second time.
      this.audio.volume = 1;
      this.graphReady = true;
      return true;
    } catch {
      try { source?.disconnect(); } catch { /* Partially initialized graph. */ }
      try { gain?.disconnect(); } catch { /* Partially initialized graph. */ }
      // Keep the same context/nodes so a later gesture can reconnect them
      // without rebinding or replacing the existing unlocked media element.
      this.mediaSource = source;
      this.gain = gain;
      this.audio.pause();
      return false;
    }
  }

  private clearMetadataListener() {
    if (!this.metadataListener) return;
    this.audio.removeEventListener("loadedmetadata", this.metadataListener);
    this.metadataListener = null;
  }

  get currentSource() { return this.source; }
  get renderTime() { return this.context?.currentTime; }
  get playing() { return !this.closed && !this.priming && !this.audio.paused && (!this.context || (this.graphReady && this.context.state === "running")); }
  // The narration's existing frame loop can see a moving HTML clock even
  // when Web Audio has stopped rendering. No separate polling loop.
  outputStalled() {
    const context = this.context;
    if (!context || !this.wantsPlayback || !this.playing || this.audio.ended) return false;
    const wasFrozen = this.clockHealth.frozen;
    this.clockHealth.observe(context);
    if (!wasFrozen && this.clockHealth.frozen) void this.clockHealth.resume(context).catch(() => {});
    return this.clockHealth.frozen;
  }
  // The caller supplies active simulation time, so a menu/background pause
  // never consumes the grace period. A host can report playing forever while
  // media time is frozen; that must not hold a completed game transition open.
  waitingForEnd(activeMs: number, timeoutMs = 2000) {
    if (!this.playing || this.audio.ended) { this.endProgress = null; return false; }
    const position = this.audio.currentTime;
    if (!Number.isFinite(position) || !Number.isFinite(activeMs)) return false;
    if (!this.endProgress) this.endProgress = { position, atMs: activeMs };
    else if (activeMs < this.endProgress.atMs || position !== this.endProgress.position) {
      this.endProgress.position = position; this.endProgress.atMs = activeMs;
    }
    return activeMs - this.endProgress.atMs < timeoutMs;
  }
  get audioAuditSnapshot() {
    const musicTrack = this.source === '/audio/battle-orbit.mp3' ? 'normal' : this.source === '/audio/dreadnought-duel.mp3' ? 'boss'
      : this.source === '/audio/boss-victory-v2.mp3' ? 'victory' : 'other';
    return { musicState: this.context?.state ?? 'none', musicClockMs: audioClockMs(this.context),
      musicMediaMs: Math.round(this.audio.currentTime * 1000), musicVolume: this.volume,
      musicGain: this.gain?.gain.value ?? this.audio.volume, musicPaused: this.audio.paused,
      musicEnded: this.audio.ended, musicMuted: this.audio.muted, musicTrack };
  }

  // Switching sources on the unlocked media element retains its iOS playback permission
  // and the existing AudioContext/GainNode. A new Audio() here would need a fresh gesture.
  setSource(src: string, resumeAt = 0) {
    if (this.closed || this.source === src) return;
    this.priming = null;
    noteAudioEvent('music-source-switch');
    this.playbackEpoch++; this.playRequest = null;
    this.endProgress = null;
    this.clearMetadataListener();
    this.audio.pause();
    if (this.directHome) this.audio.muted = false;
    this.source = src;
    this.audio.src = src;
    this.audio.load();
    if (resumeAt > 0) {
      const loaded = () => {
        if (this.metadataListener !== loaded) return;
        this.clearMetadataListener();
        if (!this.closed && this.source === src) this.audio.currentTime = Math.min(resumeAt, this.audio.duration || resumeAt);
      };
      this.metadataListener = loaded;
      this.audio.addEventListener("loadedmetadata", loaded, { once: true });
    }
  }

  setVolume(percent: number, timeConstant = .015) {
    this.volume = percent;
    if (this.context && this.gain) {
      this.audio.volume = 1;
      this.gain.gain.setTargetAtTime(this.pauseMuted ? 0 : musicGain(percent), this.context.currentTime, timeConstant);
    } else {
      this.setElementGain(this.pauseMuted ? 0 : musicGain(percent));
    }
  }

  prime(): Promise<boolean> {
    if (ownerAudioDisabled()) { noteAudioEvent('music-blocked'); return Promise.resolve(false); }
    if (this.closed) return Promise.resolve(false);
    // The Admin launch awaits a server request before mounting the game. Load
    // this same media element and unlock its graph while the click is active;
    // neither operation starts the soundtrack during that request.
    try { this.audio.load(); } catch { return Promise.resolve(false); }
    return this.unlock();
  }

  private finishPrime(attempt = this.priming) {
    if (!attempt || attempt !== this.priming) return;
    this.priming = null;
    this.audio.pause();
    try { this.audio.currentTime = attempt.position; } catch { /* Metadata may still be loading. */ }
  }

  private get missionTrack() {
    return this.source.startsWith('/audio/') && this.source !== '/audio/level-complete.mp3'
      && this.source !== '/audio/light-the-void.mp3';
  }

  private playElement() {
    // WebKit can leave the element muted even while its connected analyser
    // reports samples. For enabled game music the mixer owns the output gain.
    if (this.gain && this.missionTrack && this.volume > 0) this.audio.muted = false;
    return this.audio.play();
  }

  // A new element needs its own activation. A running AudioContext alone
  // doesn't grant permission for the first play() after the countdown.
  private primePausedTrack() {
    if (this.priming || !this.pauseMuted || !this.audio.paused || !this.gain || this.volume <= 0 || !this.missionTrack) return;
    const attempt = this.priming = { position: this.audio.currentTime };
    const finish = () => this.finishPrime(attempt);
    try {
      this.gain.gain.value = 0;
      // Start inside the tap, behind the silent gain. No asynchronous
      // completion can pause a later playback, source or replacement.
      void this.playElement().then(finish, finish);
    } catch { finish(); }
  }

  async unlock(restartPausedGraph = false, primeMission = false): Promise<boolean> {
    const auditEvent = captureAudioAuditEvents();
    if (ownerAudioDisabled()) { noteAudioEvent('music-blocked'); return false; }
    auditEvent('music-unlock-request');
    if (this.closed) return false;
    try {
      if (this.volume > 0 || this.source.startsWith('/story/')) recoverMediaSession();
      if (!this.prepare()) { auditEvent('music-unlock-failed'); return false; }
      if (this.context) {
        const resume = this.clockHealth.resume(this.context, restartPausedGraph && this.audio.paused);
        if (primeMission && restartPausedGraph) this.primePausedTrack();
        await resume;
      }
      const ready = !this.closed && (!this.context || this.context.state === "running");
      auditEvent(ready ? 'music-unlock-ok' : 'music-unlock-failed');
      return ready;
    } catch {
      auditEvent('music-unlock-failed');
      return false;
    }
  }

  play(): Promise<boolean> {
    this.finishPrime();
    if (this.context && this.clockHealth.blocked) this.clockHealth.observe(this.context);
    // A later genuine gesture must still retry an initial autoplay request.
    // Coalesce only the diagnosed/pending frozen-graph recovery path.
    if (this.playRequest && !this.audio.paused && this.clockHealth.blocked && !this.clockHealth.returnPending) return this.playRequest;
    const request = this.beginPlay();
    this.playRequest = request;
    void request.then(() => { if (this.playRequest === request) this.playRequest = null; });
    return request;
  }

  private async beginPlay(): Promise<boolean> {
    const auditEvent = captureAudioAuditEvents();
    let resume: Promise<boolean> | undefined;
    try {
      if (ownerAudioDisabled()) { this.pause(); noteAudioEvent('music-blocked'); return false; }
      auditEvent('music-play-request');
      if (this.closed) return false;
      const epoch = this.playbackEpoch;
      this.wantsPlayback = true;
      if (this.volume > 0 || this.source.startsWith('/story/')) recoverMediaSession();
      if (!this.prepare()) { auditEvent('music-play-failed'); return false; }
      if (this.pauseMuted) {
        this.pauseMuted = false;
        if (this.gain) this.gain.gain.value = musicGain(this.volume);
        else this.setElementGain(musicGain(this.volume));
      }
      // Start both while still inside the user gesture on mobile Safari.
      if (this.context) resume = this.clockHealth.resume(this.context);
      const playback = this.audio.paused ? this.playElement() : Promise.resolve();
      await Promise.all([resume, playback]);
      // A pending play may resolve after mute, pause, route change or a track switch.
      if (this.closed || !this.wantsPlayback) { this.audio.pause(); return false; }
      if (epoch !== this.playbackEpoch) return false;
      const playing = this.playing;
      auditEvent(playing ? 'music-play-ok' : 'music-play-failed');
      return playing;
    } catch {
      // A synchronous media failure can precede Promise.all attaching its
      // handlers. Do not wait for a suspended graph before allowing a retry.
      void resume?.catch(() => {});
      auditEvent('music-play-failed');
      return false;
    }
  }

  pause() {
    this.finishPrime();
    // A replacement player shares the page's audio session. After a confirmed
    // clock stall, let the next visible playback gesture renew it once.
    if (this.wantsPlayback && this.clockHealth.frozen && requestedSession) sessionRecoveryPending = true;
    this.playbackEpoch++; this.playRequest = null;
    this.endProgress = null;
    this.wantsPlayback = false; this.audio.pause(); this.clockHealth.pause();
    // Also silence the existing graph while a native play() promise is pending.
    // Unlocking during the countdown must not restore this gain until play().
    this.pauseMuted = true;
    if (this.gain) {
      this.gain.gain.cancelScheduledValues?.(this.context!.currentTime);
      this.gain.gain.value = 0;
    } else this.setElementGain(0);
  }

  close() {
    if (this.closed) return;
    this.priming = null;
    this.closed = true;
    this.graphReady = false;
    this.endProgress = null;
    this.playbackEpoch++; this.playRequest = null;
    this.clockHealth.reset();
    this.wantsPlayback = false;
    this.clearMetadataListener();
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    try { this.mediaSource?.disconnect(); } catch { /* Host already disconnected. */ }
    try { this.gain?.disconnect(); } catch { /* Host already disconnected. */ }
    closeContext(this.context);
    this.context = null;
    this.gain = null;
    this.mediaSource = null;
  }
}

// Preserve the media element and its unlocked AudioContext across the route
// transition. Mobile Safari may reject a brand-new player's autoplay.
let primedGameMusic: MusicPlayer | null = null;
export const primeGameMusic = (volume: number) => {
  if (ownerAudioDisabled()) { noteAudioEvent('music-blocked'); return null; }
  try {
    const player = primedGameMusic ?? new MusicPlayer('/audio/battle-orbit.mp3', volume);
    primedGameMusic = player;
    player.setVolume(volume);
    void player.prime();
    return player;
  } catch {
    // An unavailable audio host must not prevent the existing game request.
    cancelPrimedGameMusic(primedGameMusic);
    return null;
  }
};
export const cancelPrimedGameMusic = (player: MusicPlayer | null) => {
  if (!player || primedGameMusic !== player) return;
  primedGameMusic = null;
  player.close();
};
export const handoffGameMusic = (player: MusicPlayer) => {
  if (primedGameMusic && primedGameMusic !== player) primedGameMusic.close();
  primedGameMusic = player;
  player.setSource("/audio/battle-orbit.mp3");
  void player.play();
};
export const takeHandoffGameMusic = () => {
  const player = primedGameMusic;
  primedGameMusic = null;
  return player;
};

