import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidateRoot = path.resolve(here, '../../..');
const repository = path.resolve(process.env.QA_ISOLATION_REPOSITORY ||
  (existsSync(path.join(candidateRoot, 'frontend/package.json')) ? candidateRoot : path.join(candidateRoot, 'cryptoid-block06')));
const privateProposal = path.resolve(here, '../proposed');
const proposal = path.resolve(process.env.QA_ISOLATION_PROPOSAL ||
  (existsSync(privateProposal) ? privateProposal : repository));
const vite = await import(pathToFileURL(path.join(repository, 'frontend/node_modules/vite/dist/node/index.js')));

async function fixtureFiles(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await fixtureFiles(filename));
    else if (entry.name === 'browser-fixture.tsx' && /slate-block0[1-6]-/.test(filename)) files.push(filename);
  }
  return files.sort();
}

function descendants(node, matches = []) {
  if (Array.isArray(node)) for (const child of node) descendants(child, matches);
  else if (node && typeof node === 'object') {
    matches.push(node);
    descendants(node.props?.children, matches);
  }
  return matches;
}

/** Execute the actual compiled fixture with controlled, non-browser hosts. */
async function loadFixture(filename, options = {}) {
  const trace = [];
  const observers = [];
  const players = [];
  const clock = { now: 0 };
  const hooks = [];
  const effects = [];
  const pendingEffects = [];
  let hookIndex = 0, inputRoot, outputRoot;
  const targetDocument = new EventTarget();
  const targetWindow = new EventTarget();
  const frame = { getAttribute: key => key === 'data-phase' ? 'leaving' : null };
  const StoryBriefing = function StoryBriefing() {};
  function evaluateRoot() {
    hookIndex = 0;
    outputRoot = typeof inputRoot?.type === 'function' ? inputRoot.type(inputRoot.props) : inputRoot;
    for (const effect of pendingEffects.splice(0)) effects.push(effect());
  }
  const root = {
    render(node) { inputRoot = node; evaluateRoot(); trace.push('render'); },
    unmount() { outputRoot = null; for (const cleanup of effects) cleanup?.(); trace.push('unmount-root'); },
  };
  const React = {
    useState(initial) {
      const index = hookIndex++;
      if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial;
      return [hooks[index], value => {
        hooks[index] = typeof value === 'function' ? value(hooks[index]) : value;
        evaluateRoot();
        trace.push('state-render');
      }];
    },
    useCallback: fn => fn,
    useRef: value => ({ current: value }),
    useEffect(fn) { pendingEffects.push(fn); },
  };
  class FakeMusicPlayer {
    constructor(source, volume) {
      this.source = source;
      this.currentSource = source;
      this.volume = volume;
      this.audio = Object.assign(new EventTarget(), {
        currentTime: 0, duration: 10, playbackRate: 1, defaultPlaybackRate: 1,
        ended: false, paused: true, error: null, readyState: 4, networkState: 1,
        currentSrc: source, src: source, loop: true, muted: false, volume: 1,
        buffered: { length: 1, start: () => 0, end: () => 10 },
        seekable: { length: 1, start: () => 0, end: () => 10 },
        played: { length: 1, start: () => 0, end: () => 10 },
      });
      this.audio.play = () => this.play();
      this.audio.pause = () => { this.audio.paused = true; this.audio.dispatchEvent(new Event('pause')); };
      this.audio.load = () => this.audio.dispatchEvent(new Event('emptied'));
      this.closeCount = 0;
      players.push(this);
    }
    get audioAuditSnapshot() {
      return { musicState: 'running', musicClockMs: clock.now, musicMediaMs: this.audio.currentTime * 1000,
        musicVolume: this.volume, musicGain: 1, musicPaused: this.audio.paused, musicEnded: this.audio.ended };
    }
    play() { this.audio.paused = false; trace.push('play'); return options.playback || Promise.resolve(true); }
    close() {
      trace.push('close-player');
      this.closeCount++;
      if (options.closeError) throw options.closeError;
      // Real teardown can emit pause/emptied and mutate media fields. Those
      // must occur only after fixture observers are detached.
      this.audio.paused = true;
      this.audio.playbackRate = undefined;
      this.audio.duration = NaN;
      for (const type of ['pause', 'emptied', 'timeupdate']) this.audio.dispatchEvent(new Event(type));
    }
  }
  class FakeMutationObserver {
    constructor(callback) { this.callback = callback; this.connected = false; observers.push(this); }
    observe() { this.connected = true; trace.push('observer-attached'); }
    disconnect() { this.connected = false; trace.push('observer-detached'); }
  }
  const document = Object.assign(targetDocument, {
    body: {}, visibilityState: 'visible', hidden: false,
    hasFocus: () => true,
    getElementById: () => ({}),
    querySelector: () => descendants(outputRoot).some(node => node.type === StoryBriefing) ? frame : null,
  });
  const window = Object.assign(targetWindow, { document });
  const jsx = (type, props) => ({ type, props: props || {} });
  const require = name => {
    if (name === 'react') return React;
    if (name === 'react-dom/client') return { createRoot: () => root };
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: Symbol.for('fragment') };
    if (name.endsWith('/story/StoryBriefing')) return { __esModule: true, default: StoryBriefing };
    if (name.endsWith('/story/storyScenes')) return { storyScenes: { fixture: { audio: 'fixture.mp3' } } };
    if (name.endsWith('/musicPlayback')) return { MusicPlayer: FakeMusicPlayer };
    if (name.endsWith('.css')) return {};
    throw Error(`Unmocked fixture dependency: ${name}`);
  };
  const transformed = await vite.transformWithEsbuild(await fs.readFile(filename, 'utf8'), filename,
    { loader: 'tsx', jsx: 'automatic', format: 'cjs', target: 'es2022' });
  const sandbox = { require, exports: {}, module: { exports: {} }, window, document,
    location: { href: 'http://fixture.invalid/?scene=fixture' }, URL, Event, EventTarget,
    MutationObserver: FakeMutationObserver, performance: { now: () => clock.now }, Date,
    console, Promise, queueMicrotask, setTimeout, clearTimeout };
  vm.runInNewContext(transformed.code, sandbox, { filename });
  const elements = () => descendants(outputRoot);
  const fixture = { trace, observers, players, clock, window, document, elements, StoryBriefing, transformed };
  fixture.start = async () => {
    const button = elements().find(node => node.type === 'button');
    assert.ok(button, 'Actual fixture must expose its genuine-click start control');
    button.props.onClick();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(players.length, 1);
    return elements().find(node => node.type === StoryBriefing);
  };
  return fixture;
}

async function finishPlayback(host, briefing) {
  const player = host.players[0];
  for (let i = 1; i <= 11; i++) {
    host.clock.now = i * 800;
    player.audio.currentTime = i * .8;
    player.audio.dispatchEvent(new Event('timeupdate'));
  }
  host.clock.now = 10_000;
  player.audio.currentTime = 10;
  player.audio.ended = true;
  player.audio.dispatchEvent(new Event('ended'));
  host.clock.now = 10_001;
  for (const observer of host.observers) if (observer.connected) observer.callback([]);
  host.clock.now = 10_800;
  briefing.props.onReturn();
  assert.equal(player.closeCount, 0, 'Return observation cannot retire the retained player');
  host.clock.now = 11_800;
  briefing.props.onFinish();
  await Promise.resolve();
  await Promise.resolve();
}

async function cleanupGate(filename, probe) {
  const checker = filename.replace('browser-fixture.tsx', 'verify_browser_playback.mjs');
  const source = await fs.readFile(checker, 'utf8');
  const start = source.indexOf('            entry.nativeProbe =');
  const end = source.indexOf('            assert.ok(ended && fade && finish && returning', start);
  assert.ok(start >= 0 && end > start, 'Actual fixture-cleanup qualification block must exist');
  const entry = {};
  Function('assert', 'probe', 'entry', 'nativeRequestOverflow', source.slice(start, end))(
    assert, probe, entry, false);
  return entry;
}

const files = await fixtureFiles(path.join(proposal, 'docs'));
test('Exactly six actual Block01–06 fixtures are covered', () => {
  assert.equal(files.length, 6);
  assert.deepEqual(files.map(file => file.match(/slate-block(0[1-6])-/)[1]).sort(), ['01','02','03','04','05','06']);
});

for (const filename of files) {
  test(`${path.relative(proposal, filename)} transforms and retires only after final observations`, async () => {
    const host = await loadFixture(filename);
    const briefing = await host.start();
    assert.ok(briefing, 'Actual StoryBriefing must mount after one genuine click');
    const player = host.players[0];
    const probe = host.window.slatePlaybackProbe;
    assert.ok(probe && Array.isArray(probe.events));
    assert.equal(player.closeCount, 0);
    const initialCount = probe.events.length;
    await finishPlayback(host, briefing);
    assert.equal(player.closeCount, 1, 'Admin finish must close the same player exactly once');
    assert.equal(host.elements().filter(node => node.type === host.StoryBriefing).length, 0,
      'Admin finish must unmount StoryBriefing');
    assert.equal(probe.done, true);
    assert.equal(probe.cleanup.finishObserved, true);
    assert.equal(probe.cleanup.observersDetached, true);
    assert.equal(probe.cleanup.playerCloseReturned, true);
    assert.equal(probe.cleanup.unmountRequested, true);
    assert.equal(probe.cleanup.unmountedObserved, true);
    assert.equal(probe.cleanup.error, null);
    assert.ok(probe.events.length > initialCount + 10);
    const types = probe.events.map(event => event.type);
    const finishIndex = types.lastIndexOf('finish');
    assert.ok(finishIndex >= 0, 'Final required finish observation must be retained');
    assert.equal(types.indexOf('ended') < types.indexOf('fade-start'), true);
    assert.equal(types.indexOf('fade-start') < types.indexOf('return'), true);
    assert.equal(types.indexOf('return') < finishIndex, true);
    assert.ok(probe.events.every(event => event.rate === 1), 'Teardown cannot append undefined-rate events');
    assert.ok(host.observers.every(observer => !observer.connected), 'Mutation observer must be detached');
    const recorded = probe.events.length;
    player.audio.dispatchEvent(new Event('timeupdate'));
    for (const observer of host.observers) observer.callback([]);
    assert.equal(probe.events.length, recorded, 'Detached media/DOM observers cannot mutate final evidence');
    assert.ok(host.trace.indexOf('observer-detached') < host.trace.indexOf('close-player'),
      'Observer detachment must precede player teardown');
    await cleanupGate(filename, probe);
  });
  test(`${path.relative(proposal, filename)} records close failure and its actual checker rejects cleanup`, async () => {
    const host = await loadFixture(filename, { closeError: Error('native fixture close failed') });
    const briefing = await host.start();
    await finishPlayback(host, briefing);
    const probe = host.window.slatePlaybackProbe;
    assert.equal(probe.done, true, 'Failed cleanup must remain reportable instead of hanging the host');
    assert.equal(probe.cleanup.playerCloseReturned, false);
    assert.equal(probe.cleanup.unmountRequested, true);
    assert.equal(probe.cleanup.unmountedObserved, true);
    assert.match(probe.cleanup.error, /native fixture close failed/);
    assert.equal(host.players[0].closeCount, 1);
    assert.ok(probe.events.every(event => event.rate === 1));
    await assert.rejects(cleanupGate(filename, probe), /cleanup must succeed/);
  });
  test(`${path.relative(proposal, filename)} late native play settlement cannot append cleanup observations`, async () => {
    let settle;
    const playback = new Promise(resolve => { settle = resolve; });
    const host = await loadFixture(filename, { playback });
    const briefing = await host.start();
    await finishPlayback(host, briefing);
    const probe = host.window.slatePlaybackProbe;
    const before = probe.events.length;
    assert.equal(probe.cleanup.error, null);
    assert.equal(probe.cleanup.lateObservationAttempts, 0);
    settle(true);
    await Promise.resolve(); await Promise.resolve();
    assert.equal(probe.events.length, before, 'Late promise resolution must not mutate accepted event evidence');
    assert.equal(probe.cleanup.lateObservationAttempts, 1);
    assert.ok(probe.events.every(event => event.rate === 1));
    assert.equal(probe.cleanup.unmountedObserved, true);
    assert.equal(host.players[0].closeCount, 1);
  });
  test(`${path.relative(proposal, filename)} bounded native-event overflow remains a rejected report`, async () => {
    const host = await loadFixture(filename);
    const briefing = await host.start();
    const probe = host.window.slatePlaybackProbe;
    for (let index = 0; index < probe.eventLimit + 10; index++) {
      host.players[0].audio.dispatchEvent(new Event('timeupdate'));
    }
    assert.equal(probe.events.length, probe.eventLimit);
    assert.equal(probe.eventOverflow, true);
    await finishPlayback(host, briefing);
    assert.equal(probe.events.length, probe.eventLimit, 'Overflow cannot grow an unbounded observation list');
    assert.equal(probe.done, true);
    await assert.rejects(cleanupGate(filename, probe), /observations may be dropped/);
  });
}
