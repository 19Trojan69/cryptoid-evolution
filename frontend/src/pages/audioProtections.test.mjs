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
