import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { MusicPlayer } from './musicPlayback.ts';
import { GameAudio } from './gameAudio.ts';

// Keep native calls synchronous within the gesture. A later rejected resume
// must still have a handler if the next native call has already thrown.
// node:test fails the case on an unhandled rejection. Leave its listeners intact.
function audioHost(t) {
  const calls = [];
  const resume = Promise.withResolvers();
  class Context {
    currentTime = 0;
    state = 'suspended';
    sampleRate = 48000;
    destination = {};
    createGain() { return { gain: { value: 1 }, connect: out => out, disconnect() {} }; }
    createMediaElementSource() { return { connect: out => out, disconnect() {} }; }
    resume() { calls.push('resume'); return resume.promise; }
    close() { return Promise.resolve(); }
  }
  class Media {
    paused = true;
    play() { calls.push('play'); this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    load() {}
    removeAttribute() {}
  }
  for (const [key, value] of Object.entries({ AudioContext: Context, Audio: Media })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  return { calls, resume, Context };
}

test('a synchronous media failure does not orphan a rejected music resume', async t => {
  const { calls, resume } = audioHost(t);
  const player = new MusicPlayer('/test.mp3', 50);
  t.after(() => player.close());
  player.audio.play = () => { calls.push('play'); throw new Error('media unavailable'); };
  const attempt = player.play();
  assert.deepEqual(calls, ['resume', 'play']);
  resume.reject(new Error('music context interrupted'));
  assert.equal(await attempt, false);
  await nextTurn();
});

test('a synchronous buffer failure does not orphan a rejected effects resume', async t => {
  const { calls, resume, Context } = audioHost(t);
  Context.prototype.createBuffer = () => { calls.push('buffer'); throw new Error('buffer unavailable'); };
  const effects = new GameAudio();
  t.after(() => effects.close());
  const attempt = effects.start();
  assert.deepEqual(calls, ['resume', 'buffer']);
  resume.reject(new Error('effects context interrupted'));
  assert.equal(await attempt, false);
  await nextTurn();
});

test('a failed music preparation and cleanup resolves false and allows a fresh gesture', async t => {
  const { calls, resume, Context } = audioHost(t);
  const player = new MusicPlayer('/test.mp3', 50);
  t.after(() => player.close());
  const bind = Context.prototype.createMediaElementSource;
  Context.prototype.createMediaElementSource = function () {
    Context.prototype.createMediaElementSource = bind;
    calls.push('bind');
    throw new Error('media binding interrupted');
  };
  player.audio.pause = () => {
    delete player.audio.pause;
    calls.push('pause');
    throw new Error('media cleanup interrupted');
  };
  assert.equal(await player.play(), false);
  assert.deepEqual(calls, ['bind', 'pause']);
  await nextTurn();
  Context.prototype.resume = function () { this.state = 'running'; return resume.promise; };
  resume.resolve();
  assert.equal(await player.play(), true);
});

test('ordinary rejected autoplay and context promises are both handled', async t => {
  const { calls, resume } = audioHost(t);
  const player = new MusicPlayer('/test.mp3', 50);
  t.after(() => player.close());
  player.audio.play = () => { calls.push('play'); return Promise.reject(new Error('autoplay denied')); };
  const attempt = player.play();
  assert.deepEqual(calls, ['resume', 'play']);
  resume.reject(new Error('context denied'));
  assert.equal(await attempt, false);
  await nextTurn();
});

test('iPhone recovers the default session only on a visible playback gesture after interruption', async t => {
  const { calls, resume, Context } = audioHost(t);
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const doc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'navigator', old); else delete globalThis.navigator;
    if (doc) Object.defineProperty(globalThis, 'document', doc); else delete globalThis.document;
  });
  const session = { type: 'auto' };
  const host = { userAgent: 'iPhone', userActivation: { isActive: true }, audioSession: session };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: host });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: Object.assign(new EventTarget(), { hidden: false }) });
  const { MusicPlayer } = await import('./musicPlayback.ts?interruption');
  const interrupt = () => {
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    document.hidden = false;
  };
  Context.prototype.resume = async function () {
    calls.push(session.type);
    this.state = 'running';
  };
  resume.resolve();
  async function check(src, volume, expected) {
    calls.length = 0;
    const player = new MusicPlayer(src, volume);
    try {
      assert.equal(await player.play(), true);
      assert.deepEqual(calls, [expected, 'play']);
    } finally { player.close(); }
  }
  await check('/story/briefing.mp3', 0, 'auto');
  interrupt();
  assert.equal(session.type, 'auto');
  await check('/story/briefing.mp3', 0, 'playback');
  session.type = 'auto';
  interrupt();
  await check('/audio/home.mp3', 50, 'playback');
  interrupt();
  session.type = 'play-and-record';
  await check('/story/briefing.mp3', 0, 'play-and-record');
  session.type = 'auto';
  interrupt();
  await check('/audio/home.mp3', 0, 'auto');
  host.userActivation.isActive = false;
  await check('/audio/home.mp3', 50, 'auto');
  host.userActivation.isActive = true;
  document.hidden = true;
  await check('/audio/home.mp3', 50, 'auto');
  document.hidden = false;
  host.userAgent = 'Chromium on Linux';
  await check('/audio/home.mp3', 50, 'auto');
  host.userAgent = 'iPhone';
  Object.defineProperty(host, 'audioSession', { get() { throw Error('unsupported WebView'); } });
  await check('/audio/home.mp3', 50, 'auto');
});

test('repeat iPhone returns reclaim only our playback session, including a stalled preview retry', async t => {
  const { calls, Context } = audioHost(t);
  const writes = [];
  let mode = 'auto';
  const session = {
    get type() { return mode; },
    set type(value) { mode = value; writes.push(value); },
  };
  const page = Object.assign(new EventTarget(), { hidden: false });
  const activation = { isActive: true };
  const host = { userAgent: 'iPhone', userActivation: activation, audioSession: session };
  for (const [key, value] of Object.entries({ navigator: host, document: page, window: new EventTarget() })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  Context.prototype.resume = async function () { this.state = 'running'; };
  Context.prototype.suspend = async function () { this.state = 'suspended'; };
  const { MusicPlayer } = await import('./musicPlayback.ts?repeat-interruption');
  const preview = () => new MusicPlayer('/story/briefing.mp3', 0);
  const interrupt = () => {
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    page.hidden = false;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  const first = preview();
  assert.equal(await first.play(), true);
  first.pause();
  interrupt();
  first.close();
  assert.deepEqual(writes, []);
  const second = preview();
  assert.equal(await second.play(), true);
  assert.deepEqual(writes.splice(0), ['playback']);

  // Resuming an interrupted preview without a gesture must not change the session.
  activation.isActive = false;
  second.pause();
  interrupt();
  assert.equal(await second.play(), true);
  second.pause();
  interrupt();
  second.close();
  assert.deepEqual(writes, []);
  assert.equal(calls.length, 3);

  activation.isActive = true;
  const third = preview();
  assert.equal(await third.play(), true);
  assert.deepEqual(writes.splice(0), ['auto', 'playback']);
  assert.equal(calls.length, 4);
  // A new element may still advance over a frozen rendering clock.
  for (now = 0; now <= 3300; now += 300) {
    third.audio.currentTime = now / 1000;
    assert.equal(third.outputStalled(), now >= 2000);
  }
  third.pause();
  third.close();
  assert.deepEqual(writes, []);
  const retry = preview();
  assert.equal(await retry.unlock(true), true);
  assert.equal(await retry.play(), true);
  assert.deepEqual(writes.splice(0), ['auto', 'playback']);
  assert.equal(calls.length, 5);
  retry.pause();
  assert.equal(await retry.play(), true);
  retry.close();
  assert.deepEqual(writes, []);

  // A different session that already uses playback belongs to the host.
  interrupt();
  host.audioSession = {
    get type() { return 'playback'; },
    set type(value) { writes.push(value); },
  };
  const other = preview();
  assert.equal(await other.play(), true);
  other.close();
  assert.deepEqual(writes, []);
});

test('long iPhone returns survive game-to-home navigation, duplicate lifecycle events and a second interruption', async t => {
  const { calls, Context } = audioHost(t);
  const page = Object.assign(new EventTarget(), { hidden: false, visibilityState: 'visible' });
  const host = { userAgent: 'iPhone', userActivation: { isActive: true }, audioSession: { type: 'auto' } };
  for (const [key, value] of Object.entries({ navigator: host, document: page, window: new EventTarget() })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  let now = 10000;
  t.mock.method(Date, 'now', () => now);
  Context.prototype.resume = async function () { calls.push('resume'); this.state = 'running'; };
  const m = await import('./musicPlayback.ts?mission-and-home');
  const cycle = ms => {
    page.hidden = true;
    page.visibilityState = 'hidden';
    page.dispatchEvent(new Event('visibilitychange'));
    now += ms - 100;
    window.dispatchEvent(new Event('pagehide'));
    now += 100;
    window.dispatchEvent(new Event('pageshow'));
    page.hidden = false;
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pageshow'));
  };
  const game = new m.MusicPlayer('/audio/battle-orbit.mp3', 40);
  await game.play();
  game.audio.currentTime = 17.45;
  game.audio.loop = false;
  assert.equal(game.freshPausedPlayer(), null);
  game.pause();
  cycle(2999);
  assert.equal(m.audioReturnCount(), 0);
  cycle(30000);
  assert.equal(m.audioReturnCount(), 1);
  m.recoverMediaSession();
  assert.equal(host.audioSession.type, 'playback');
  const resumed = game.freshPausedPlayer();
  game.close();
  calls.length = 0;
  assert.equal(await resumed.unlock(true), true);
  assert.equal(resumed.audio.paused, true);
  assert.equal(resumed.audio.currentTime, 17.45);
  assert.equal(resumed.audio.loop, false);
  assert.deepEqual(calls, ['resume']);
  assert.equal(await resumed.play(), true);
  resumed.close();

  // A new route has no old player and no outstanding session request.
  const home = new m.MusicPlayer('/audio/light-the-void.mp3', 50);
  calls.length = 0;
  assert.equal(await home.play(), true);
  assert.deepEqual(calls, ['play']);
  assert.equal(home.renderTime, undefined);
  assert.equal(home.audio.muted, false);
  home.setVolume(0);
  assert.equal(home.audio.muted, true);
  home.setVolume(50);
  home.audio.currentTime = 6.25;
  home.pause();
  cycle(3000);
  assert.equal(m.audioReturnCount(), 2);
  assert.equal(home.homeNeedsRenewal, true);
  const next = home.freshPausedPlayer();
  home.close();
  assert.equal(next.homeNeedsRenewal, false);
  assert.equal(next.audio.currentTime, 6.25);
  assert.equal(next.audio.muted, true);
  assert.equal(await next.play(), true);
  assert.equal(next.audio.muted, false);
  assert.equal(next.renderTime, undefined);
  next.audio.readyState = 4;
  next.checkHomeProgress(0);
  next.checkHomeProgress(3100);
  assert.equal(next.homeNeedsRenewal, false);
  next.audio.currentTime += 1;
  next.checkHomeProgress(3200);
  next.checkHomeProgress(6300);
  assert.equal(next.playing, true);
  next.checkHomeProgress(6400);
  assert.equal(next.homeNeedsRenewal, true);
  assert.equal(next.playing, false);
  const recovered = next.freshPausedPlayer();
  next.close();
  assert.equal(recovered.audio.currentTime, 7.25);
  assert.equal(await recovered.play(), true);
  assert.equal(recovered.homeNeedsRenewal, false);
  recovered.setVolume(0);
  recovered.checkHomeProgress(6500);
  recovered.checkHomeProgress(10600);
  assert.equal(recovered.homeNeedsRenewal, false);
  m.handoffGameMusic(recovered);
  assert.equal(m.takeHandoffGameMusic(), recovered);
  assert.equal(recovered.renderTime, 0);
  assert.equal(recovered.audio.muted, false);
  recovered.close();
  host.userAgent = 'Chromium on Linux';
  cycle(60000);
  assert.equal(m.audioReturnCount(), 2);
});

test('one visible Resume after several interrupted pages recovers even without userActivation', async t => {
  const page = Object.assign(new EventTarget(), { hidden: false, visibilityState: 'visible' });
  const host = { userAgent: 'iPhone', audioSession: {type: 'auto'} };
  for (const [key, value] of Object.entries({ navigator: host, document: page, window: new EventTarget() })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  let now = 100;
  t.mock.method(Date, 'now', () => now);
  const m = await import('./musicPlayback.ts?other-app-navigation');
  const step = (ms, lastEvent) => {
    window.dispatchEvent(new Event('pagehide'));
    now += ms;
    if (lastEvent) window.dispatchEvent(new Event(lastEvent));
  };
  step(1900, 'pageshow');
  page.dispatchEvent(new Event('pointerdown'));
  step(1800, 'focus');
  assert.equal(m.audioReturnCount(), 0, 'unrelated quick switches stay separate');
  step(1500, 'pageshow');
  assert.equal(m.audioReturnCount(), 1);
  m.recoverMediaSession();
  assert.equal(host.audioSession.type, 'auto', 'return events do not guess an activation');
  m.recoverMediaSession(true);
  assert.equal(host.audioSession.type, 'playback');
  step(4500, null);
  assert.equal(m.audioReturnCount(true), 2, 'Resume covers a missing pageshow');
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(m.audioReturnCount(), 2);
  host.userActivation = { isActive: false };
  host.audioSession.type = 'auto';
  m.recoverMediaSession(true);
  assert.equal(host.audioSession.type, 'auto', 'do not override an explicit inactive state');
});

test('a gesture-gated replacement gets its own inaudible request before the countdown', async t => {
  const { Context } = audioHost(t);
  Context.prototype.resume = async function () { this.state = 'running'; };
  const old = new MusicPlayer('/audio/battle-orbit.mp3', 40);
  old.audio.currentTime = 17.45;
  old.pause();
  const next = old.freshPausedPlayer();
  old.close();
  next.audio.muted = true;
  let gesture = true, permitted = false;
  const calls = [];
  next.audio.play = () => {
    calls.push([gesture, next.audioAuditSnapshot.musicGain, next.audio.muted]);
    if (gesture) permitted = true;
    if (!permitted) return Promise.reject(Error('tap required on each new media element'));
    next.audio.paused = false;
    next.audio.currentTime += .06;
    return Promise.resolve();
  };
  const promise = next.unlock(true, true);
  gesture = false;
  assert.equal(next.playing, false);
  assert.equal(await promise, true);
  assert.equal(next.audio.paused, true);
  assert.equal(next.audio.currentTime, 17.45);
  assert.equal(await next.play(), true);
  assert.deepEqual(calls, [[true, 0, false], [false, .4, false]]);
  next.close();
});

test('only enabled mission music clears an inherited element mute when starting the mixer', async t => {
  const { Context } = audioHost(t);
  Context.prototype.resume = async function () { this.state = 'running'; };
  for (const [source, volume, expectedMute] of [
    ['/audio/battle-orbit.mp3', 50, false], ['/audio/dreadnought-duel.mp3', 25, false],
    ['/audio/battle-orbit.mp3', 0, true], ['/story/preview.mp3', 50, true],
    ['/audio/light-the-void.mp3', 50, true], ['/audio/level-complete.mp3', 50, true],
  ]) {
    const track = new MusicPlayer(source, volume);
    track.audio.muted = true;
    assert.equal(await track.play(), true);
    assert.equal(track.audio.muted, expectedMute, source);
    assert.equal(track.audioAuditSnapshot.musicGain, volume / 100);
    track.close();
  }
});

test('a late or failed silent start cannot pause a running mission or move its position', async t => {
  const {Context} = audioHost(t);
  Context.prototype.resume = async function () { this.state = 'running'; };
  for (const response of ['rejected','late','throw']) {
    const music = new MusicPlayer('/audio/battle-orbit.mp3', 50);
    music.pause(); music.audio.currentTime = 42;
    const pending = Promise.withResolvers();
    let count = 0;
    music.audio.play = () => {
      if (++count === 1) {
        if (response === 'throw') throw Error('unavailable');
        if (response === 'rejected') return Promise.reject(Error('interrupted'));
        music.audio.paused = false;
        return pending.promise;
      }
      music.audio.paused = false;
      return Promise.resolve();
    };
    await music.unlock(true, true);
    assert.equal(await music.play(), true);
    music.audio.currentTime = 43;
    pending.resolve();
    await nextTurn();
    assert.equal(music.playing, true);
    assert.equal(music.audio.currentTime, 43);
    music.close();
  }
});

test('effects start their render clock on Resume with one silent frame and no game voice', async t => {
  const { Context } = audioHost(t);
  let inTap = false;
  const frames = [];
  Context.prototype.resume = async function () { this.state = 'running'; };
  Context.prototype.createBuffer = function (channels, size) {
    return { length:size, samples:new Float32Array(size), copyToChannel() {} };
  };
  Context.prototype.createBufferSource = function () {
    return {connect() {},disconnect() {},start() {
      frames.push([inTap,this.buffer.length,this.buffer.samples[0]]);
      this.onended?.();
    }};
  };
  const effects = new GameAudio();
  effects.setPaused(true);
  effects.setEffectsVolume(35);
  inTap = true;
  const request = effects.start(true, true);
  inTap = false;
  assert.equal(await request, true);
  effects.play('laser');
  assert.equal(effects.activeVoiceCount, 0);
  assert.deepEqual(frames, [[true,1,0]]);
  effects.setEffectsVolume(0);
  await effects.start(true, true);
  assert.equal(frames.length, 1);
  effects.close();
});
