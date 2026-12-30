// Observe the actual rendering clock, not just AudioContext.state. Some hosts
// report "running" after interruption while currentTime never advances.
// Background signals only arm recovery. The caller still decides when the
// graph may run (e.g. after tapping Resume, never by showing a paused game).
const activationEvents = ['pointerup', 'touchend', 'keydown'] as const;
export class AudioClockRecovery {
  private context: AudioContext | null = null;
  private clock = 0;
  private lastAt = 0;
  private unchangedSince = 0;
  private observed = false;
  private stalled = false;
  private attempted = false;
  private resumeRequested = false;
  private pending: Promise<boolean> | null = null;
  private generation = 0;
  stalls = 0;
  recoveries = 0;

  private interrupted = false;
  private activationClock: number | null = null;
  private readonly interrupt = () => {
    this.interrupted = true;
    this.pause();
  };
  private readonly visibility = () => {
    if (document.hidden || document.visibilityState === 'hidden') this.interrupt();
  };
  private readonly activate = () => {
    const context = this.context, clock = this.activationClock;
    if (!context || clock === null || document.hidden || document.visibilityState === 'hidden') return;
    this.disarm();
    if (context.state === 'closed' || (context.state === 'running' && context.currentTime > clock)) return;
    // The automatic call may still be pending. Retry in this input callback,
    // without waiting for it, playing media or scheduling any new effects.
    void this.resume(context, true).catch(() => {});
  };
  private disarm() {
    if (this.activationClock === null) return;
    this.activationClock = null;
    for (const type of activationEvents) document.removeEventListener(type, this.activate, { capture: true });
  }
  get returnPending() { return this.interrupted; }
  get frozen() { return this.stalled; }

  observe(context: AudioContext) {
    const now = performance.now(), clock = context.currentTime;
    if (this.context !== context) {
      this.reset(); this.context = context;
      if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', this.visibility);
      if (typeof window !== 'undefined') window.addEventListener?.('pagehide', this.interrupt);
    }
    const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
    if (!Number.isFinite(clock) || !visible || context.state !== 'running') {
      this.observed = false;
      return !this.stalled && !this.pending;
    }
    if (this.observed && clock > this.clock) {
      this.disarm();
      this.stalled = false; this.attempted = false; this.unchangedSince = now;
      // Native rendering progress proves recovery even if an old host promise
      // never settles. No later native operation is chained to that promise.
      this.pending = null;
    } else if (!this.observed || now - this.lastAt > 1000 || clock < this.clock) {
      // A pause/background gap is not evidence of a frozen foreground clock.
      this.unchangedSince = now;
    } else if (!this.stalled && now - this.unchangedSince >= 2000) {
      this.stalled = true; this.stalls++;
    }
    this.observed = true; this.clock = clock; this.lastAt = now;
    return !this.stalled && !this.pending;
  }

  resume(context: AudioContext, restartPausedGraph = false): Promise<boolean> {
    this.observe(context);
    if (restartPausedGraph) this.disarm();
    if (this.interrupted && typeof document !== 'undefined' && !document.hidden && document.visibilityState !== 'hidden') {
      this.interrupted = false;
      if (!restartPausedGraph && typeof document.addEventListener === 'function') {
        // Only a graph actually requested again may retry on the next tap.
        // Clock progress, pause, close or another interruption cancels it.
        this.activationClock = context.currentTime;
        for (const type of activationEvents) document.addEventListener(type, this.activate, true);
      }
      restartPausedGraph = true;
    }
    // Automatic repair is bounded to one attempt, but an explicit Resume is a
    // new activation opportunity. Retire its stale promise without chaining
    // native work to it; keep the frozen-queue guard until the clock advances.
    if (restartPausedGraph && (this.pending || this.attempted)) {
      this.generation++; this.pending = null; this.attempted = false;
    }
    if (this.pending) return this.pending;
    // A fresh/never-rendered graph needs its native resume in the actual click,
    // even if the host already claims running. Suspending it first can consume
    // that click and leave its rendering clock at zero throughout the mission.
    // A rendered interrupted/suspended graph can also resume as running with
    // a frozen clock. Use the same ordered cycle in this explicit gesture.
    const restart = restartPausedGraph && context.currentTime > 0 && context.state !== 'closed';
    const freshRestart = restartPausedGraph && context.currentTime === 0;
    if ((!this.stalled || freshRestart) && !restart) {
      if (context.state === 'running' && this.resumeRequested && !restartPausedGraph) return Promise.resolve(true);
      this.resumeRequested = true;
      if (this.stalled) {
        this.attempted = true; this.recoveries++;
        const generation = this.generation;
        try {
          const pending = context.resume().then(() => generation === this.generation && context.state === 'running')
            .catch(() => false).finally(() => {
              if (generation === this.generation && this.pending === pending) this.pending = null;
            });
          this.pending = pending;
          return pending;
        } catch { return Promise.resolve(false); }
      }
      return context.resume().then(() => context.state === 'running');
    }
    if ((this.stalled && this.attempted) || typeof context.suspend !== 'function') return Promise.resolve(false);
    this.attempted = true;
    this.recoveries++;
    const generation = this.generation;
    // Resume on the same unlocked graph. One attempt per frozen-clock episode;
    // a pending/rejected host cannot trigger a growing chain of recovery work.
    try {
      // Queue both native operations now, in order. Waiting for suspend's
      // promise would move resume outside the Resume gesture (or skip it
      // entirely when the native suspend promise never settles).
      const suspension = context.suspend();
      this.resumeRequested = true;
      let resumption: Promise<void>;
      try { resumption = context.resume(); }
      catch (error) { resumption = Promise.reject(error); }
      const pending = Promise.all([suspension, resumption]).then(() =>
        generation === this.generation && context.state === 'running'
      ).catch(() => false).finally(() => {
        if (generation === this.generation && this.pending === pending) this.pending = null;
      });
      this.pending = pending;
      return pending;
    } catch { return Promise.resolve(false); }
  }

  // Do not clear a known stall just because a menu paused playback.
  pause() { this.observed = false; this.disarm(); }
  get blocked() { return this.stalled || this.pending !== null; }
  reset() {
    this.disarm(); this.interrupted = false;
    if (this.context) {
      if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', this.visibility);
      if (typeof window !== 'undefined') window.removeEventListener?.('pagehide', this.interrupt);
    }
    this.generation++; this.context = null; this.observed = false;
    this.stalled = false; this.attempted = false; this.pending = null; this.resumeRequested = false;
  }
}
