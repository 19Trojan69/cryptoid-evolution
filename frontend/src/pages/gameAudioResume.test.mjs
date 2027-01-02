import {weaponResumeStepMs} from './weaponReloadTiming.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Execute the real UI handlers, preserving the distinction between the gesture
// and subsequent account requests/countdown timers. No device audio is claimed.
const source = fs.readFileSync(new URL('./GamePage.tsx', import.meta.url), 'utf8');
const file = ts.createSourceFile('GamePage.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const variables = new Map();
let savedResume, windowLifecycle, countdownEffect;
function visit(node) {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) variables.set(node.name.text, node.initializer);
  if (ts.isCallExpression(node) && node.expression.getText(file) === 'useEffect') {
    const effect = node.arguments[0];
    if (effect?.getText(file).includes('window.addEventListener("blur"')) windowLifecycle = effect;
    if (effect?.getText(file).includes('if (weaponCountdown === null) return;')) countdownEffect = effect;
  }
  if (ts.isJsxAttribute(node) && node.name.getText(file) === 'onClick' && node.initializer && ts.isJsxExpression(node.initializer)) {
    const expression = node.initializer.expression;
    if (expression && (expression.getText(file).includes('saveChoiceRef.current = "resume"') || expression.getText(file) === 'resumeSavedMission')) savedResume = expression;
  }
  ts.forEachChild(node, visit);
}
visit(file);
function evaluate(node, context) {
  assert.ok(node, 'actual GamePage callback exists');
  const js = ts.transpileModule('(' + node.getText(file) + ')', { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  return vm.runInNewContext(js, context);
}
function host(musicEnabled = true) {
  const events = [];
  let gesture = false;
  const pending = new Promise(() => {});
  const attempt = kind => {
    assert.equal(gesture, true, kind + ' resumes within the original user gesture');
    events.push(kind);
    return pending;
  };
  const context = {
    document: { visibilityState: 'visible' },
    weaponResumeStepMs, weaponMenuOpen:false, weaponShopPaymentBusy:false, technicalPause:false,
    stateRef:{current:{weaponSource:'standard',paidWeaponMs:0,pickupWeaponMs:0}},
    setWeaponCountdownStep:value=>assert.equal(value,1000),
    bossSummaryRef: { current: null },
    musicEnabled,
    audioReturnCount: () => 0, resumedAudioReturnRef: { current: 0 },
    ownerAudioDisabled: () => false, readEffectsVolume: () => 35, readMusicVolume: () => 50,
    recoverMediaSession: explicit => { assert.equal(explicit, true); return attempt('session'); },
    renewPausedMusicRef: {current: () => attempt('new track')},
    startEffects: (restart, renew) => { assert.equal(restart, true); return attempt(renew ? 'new effects' : 'effects'); },
    musicRef: { current: { unlock: (restart, prime) => {
      assert.equal(restart, true);
      assert.equal(prime, events.includes('new track'));
      return attempt('music');
    } } },
    clearControls: () => events.push('controls'),
    setTechnicalPause: value => assert.equal(value, false),
    setWeaponMenuOpen: value => assert.equal(value, false),
    setWeaponCountdown: value => events.push('countdown:' + value),
    saveChoiceRef: { current: null },
    setResumeOffer: value => assert.equal(value, null),
    activateLoadout: () => { events.push('account-request'); return pending; },
  };
  if (variables.has('unlockAudioForResume')) context.unlockAudioForResume = evaluate(variables.get('unlockAudioForResume'), context);
  if (variables.has('resumeSavedMission')) context.resumeSavedMission = evaluate(variables.get('resumeSavedMission'), context);
  return { context, events, tap: handler => { gesture = true; try { handler(); } finally { gesture = false; } } };
}

test('paused mission unlocks effects and music within Resume before its delayed countdown', () => {
  const h = host();
  h.tap(evaluate(variables.get('resumeWeaponSelection'), h.context));
  assert.deepEqual(h.events, ['effects', 'music', 'controls', 'countdown:3']);
});

test('only the first visible Resume of each long return replaces both outputs before the countdown', () => {
  const h = host();
  let generation = 1;
  h.context.audioReturnCount = () => generation;
  const resume = evaluate(variables.get('resumeWeaponSelection'), h.context);
  for (generation = 1; generation <= 3; generation++) {
    h.context.document.visibilityState = 'hidden';
    h.tap(resume);
    assert.deepEqual(h.events.splice(0), ['controls', 'countdown:3']);
    h.context.document.visibilityState = 'visible';
    h.tap(resume);
    assert.deepEqual(h.events.splice(0), ['session', 'new track', 'new effects', 'music', 'controls', 'countdown:3']);
    h.tap(resume);
    assert.deepEqual(h.events.splice(0), ['effects', 'music', 'controls', 'countdown:3']);
  }
});

test('effects can renew the iPhone session independently of disabled music', () => {
  const h = host(false);
  h.context.audioReturnCount = () => 1;
  h.tap(evaluate(variables.get('resumeWeaponSelection'), h.context));
  assert.deepEqual(h.events, ['session', 'new effects', 'controls', 'countdown:3']);
});

test('a pending Pi purchase keeps the mission paused', () => {
  const h = host();
  h.context.weaponShopPaymentBusy = true;
  h.tap(evaluate(variables.get('resumeWeaponSelection'), h.context));
  assert.deepEqual(h.events, []);
});

test('saved-account Resume unlocks audio before waiting for the account request', () => {
  const h = host();
  h.tap(evaluate(savedResume, h.context));
  assert.equal(h.context.saveChoiceRef.current, 'resume');
  assert.deepEqual(h.events, ['effects', 'music', 'account-request']);
});

test('resuming respects disabled music and never waits for a pending audio promise', () => {
  const h = host(false);
  h.tap(evaluate(variables.get('resumeWeaponSelection'), h.context));
  assert.deepEqual(h.events, ['effects', 'controls', 'countdown:3']);
});

test('a hidden page does not unlock audio from a stale Resume callback', () => {
  const h = host();
  h.context.document.visibilityState = 'hidden';
  h.tap(evaluate(variables.get('resumeWeaponSelection'), h.context));
  assert.deepEqual(h.events, ['controls', 'countdown:3']);
});

test('an effects-host rejection cannot cancel Resume or become an unhandled rejection', async () => {
  const h = host();
  h.context.startEffects = () => Promise.reject(new Error('audio host unavailable'));
  h.tap(evaluate(variables.get('resumeWeaponSelection'), h.context));
  assert.deepEqual(h.events, ['music', 'controls', 'countdown:3']);
  await new Promise(resolve => setImmediate(resolve));
});

test('the actual armed menu Resume halves its steps after the original audio gesture',()=>{
 const h=host();let step;
 Object.assign(h.context,{weaponMenuOpen:true,stateRef:{current:{weaponSource:'paid',paidWeaponMs:45000}},setWeaponCountdownStep:value=>{step=value;}});
 h.tap(evaluate(variables.get('resumeWeaponSelection'),h.context));
 assert.equal(step,500);assert.deepEqual(h.events,['effects','music','controls','countdown:3']);
});
test('a genuine technical pause keeps full Resume steps even when a timed weapon is selected',()=>{
 const h=host();Object.assign(h.context,{technicalPause:true,weaponMenuOpen:true,stateRef:{current:{weaponSource:'paid',paidWeaponMs:45000}}});
 h.tap(evaluate(variables.get('resumeWeaponSelection'),h.context));
 assert.deepEqual(h.events,['effects','music','controls','countdown:3']);
});

test('losing focus only clears controls, while going into the background still pauses and saves', async () => {
  const h = host();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const state = { status: 'playing', effects: [] };
  Object.assign(h.context, {
    window, document, stateRef: { current: state }, storyRef: { current: null }, backgroundHiddenAtRef: { current: 0 },
    lastFrameRef: { current: 0 }, slowFramesRef: { current: 0 },
    soundRef: { current: { setPaused: paused => h.events.push('sound:' + paused) } },
    musicRef: { current: { pause: () => h.events.push('music paused') } },
    saveCombatRef: { current: async () => h.events.push('save') },
    setGame: game => h.events.push(game.status),
  });
  const dispose = evaluate(windowLifecycle, h.context)();
  window.dispatchEvent(new Event('blur'));
  assert.deepEqual(h.events, ['controls']);
  assert.equal(state.status, 'playing');

  document.visibilityState = 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(h.events, ['controls', 'save', 'sound:true', 'music paused', 'paused', 'controls']);
  document.visibilityState = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(state.status, 'paused');

  dispose();
  window.dispatchEvent(new Event('blur'));
  assert.equal(h.events.length, 6);
});

test('the game effects callback forwards a confirmed long return to the existing sound engine', async () => {
  const calls = [];
  const start = variables.get('startEffects').arguments[0];
  const callback = evaluate(start, { soundRef: { current: { start: (...args) => calls.push(args) } } });
  callback(true, true);
  callback();
  assert.deepEqual(calls, [[true, true], [false, false]]);
});

test('the actual home toggle retries a stranded player without disabling music or accepting stale playback results', async () => {
  const source = fs.readFileSync(new URL('./Shop.tsx', import.meta.url), 'utf8');
  const shop = ts.createSourceFile('Shop.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const vars = new Map();
  function find(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) vars.set(node.name.text, node.initializer);
    ts.forEachChild(node, find);
  }
  find(shop);
  const callback = (name, env) => {
    const node = vars.get(name);
    const code = ts.transpileModule('(' + node.getText(shop) + ')', {compilerOptions: {target: ts.ScriptTarget.ES2022}}).outputText;
    return vm.runInNewContext(code, env);
  };
  const events = [];
  const pending = Promise.withResolvers();
  const next = { play: async () => { events.push('playing'); return true; } };
  const old = { playing: true, homeNeedsRenewal: false, play: () => pending.promise,
    pause: () => events.push('pause'), close: () => events.push('retire'), freshPausedPlayer: () => next };
  const env = {
    useCallback: fn => fn, document: { hidden: false }, readMusicVolume: () => 50,
    homeMusicRef: { current: old }, musicEnabledRef: { current: true }, musicHandedOffRef: { current: false },
    musicNeedsTap: false, setMusicNeedsTap: on => events.push(on ? 'tap' : 'ok'),
  };
  env.startHomeMusic = callback('startHomeMusic', env);
  const toggle = callback('toggleHomeMusic', env);
  env.startHomeMusic();
  old.homeNeedsRenewal = true;
  env.startHomeMusic();
  assert.deepEqual(events.splice(0), ['pause', 'tap']);
  toggle();
  pending.resolve(false);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events.splice(0), ['pause', 'retire', 'playing', 'ok']);
  assert.equal(env.homeMusicRef.current, next);
  assert.equal(env.musicEnabledRef.current, true);
  env.musicHandedOffRef.current = true;
  env.startHomeMusic(true);
  env.musicHandedOffRef.current = false;
  env.document.hidden = true;
  env.startHomeMusic(true);
  env.document.hidden = false;
  env.musicEnabledRef.current = false;
  env.startHomeMusic(true);
  env.musicEnabledRef.current = true;
  env.readMusicVolume = () => 0;
  env.startHomeMusic(true);
  assert.deepEqual(events, []);
});

test('a second long iPhone switch even at countdown 1 waits for another tap before play', () => {
  const h = host();
  let step;
  const state = {status: 'paused', weaponSource: 'standard'};
  Object.assign(h.context, {
    window: {setInterval(fn) { step = fn; }, clearInterval() {}},
    audioReturnCount: () => 2, resumedAudioReturnRef: {current: 1},
    stateRef: {current: state}, lastFrameRef: {current: 10}, setGame: () => {},
    weaponCountdown: 1, weaponCountdownStep: 1000,
  });
  const cleanup = evaluate(countdownEffect, h.context)();
  step();
  assert.equal(state.status, 'paused');
  assert.deepEqual(h.events.splice(0), ['countdown:null']);
  h.tap(evaluate(variables.get('resumeWeaponSelection'), h.context));
  assert.deepEqual(h.events.splice(0), ['session', 'new track', 'new effects', 'music', 'controls', 'countdown:3']);
  step();
  assert.equal(state.status, 'playing');
  cleanup();
});

test('the nine Resume edits leave the full historical game controller pinned', async () => {
  const { assertPublishedRuntimePreserved } = await import('../../scripts/historicalRuntime.mjs');
  const check = candidate => assertPublishedRuntimePreserved('GamePage.tsx', candidate);
  check(source);
  const changed = source.replace('startEffects(true, renew)', 'startEffects(true, false)');
  assert.notEqual(changed, source);
  assert.throws(() => check(changed), /exact audio return change/);
  const bypass = source.replace('audioReturnCount() !== resumedAudioReturnRef.current', 'false');
  assert.throws(() => check(bypass), /exact audio return change/);
  const other = source.replace('setWeaponCountdown(3)', 'setWeaponCountdown(1)');
  assert.notEqual(other, source);
  assert.throws(() => check(other));
});
