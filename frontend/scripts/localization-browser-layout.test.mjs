import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { measureLayoutDom, measureBrowserLayout, readLayoutVisibility, observeNativeLayoutFrame,
  settleNativeLayoutFrames, nativeLayoutCallbackBudget, captureLayoutDocument, settleLayoutFonts, finishFiniteLayoutTransitions } from './localization-browser-layout.mjs';
import { BrowserHostTimeout, withBrowserHostDeadline } from './localization-browser-lifecycle.mjs';

const visible = () => ({ visibilityState: 'visible', hidden: false, hasFocus: true });
const receipt = timestamp => ({ before: { ...visible(), sameDocument: true, timeOrigin: 1000 }, timestamp, timeOrigin: 1000, sameDocument: true, ...visible() });
const fixtureHandle = () => ({ async dispose() {} });
const settlementPhases = ['settle-document', 'settle-fonts', 'settle-finite-transitions', 'settle-foreground-1',
  'settle-animation-frame-1', 'settle-foreground-2', 'settle-animation-frame-2', 'measurement', 'complete'];

function readyPage(measured = { issues: [], visibleTextElements: 3 }) {
  let frame = 0;
  const calls = [];
  return {
    calls,
    async bringToFront() { calls.push('foreground'); },
    async evaluateHandle() { return fixtureHandle(); },
    async evaluate(fn) {
      calls.push(fn);
      if (fn === settleLayoutFonts || fn === finishFiniteLayoutTransitions) return { before: true, after: true };
      if (fn === readLayoutVisibility) return visible();
      if (fn === observeNativeLayoutFrame) return receipt(++frame * 16);
      if (fn === measureLayoutDom) { measured.documentIdentity = { sameDocumentBefore: true, sameDocumentAfter: true }; return measured; }
      return undefined;
    },
  };
}

/** Controlled callback delivery only; this is not a native compositor acceptance. */
function frameHost() {
  const state = visible(), callbacks = [], waiters = [];
  const clock = { timeOrigin: 1000 };
  const document = { get visibilityState() { return state.visibilityState; },
    get hidden() { return state.hidden; }, hasFocus: () => state.hasFocus };
  const observe = vm.runInNewContext(`(${observeNativeLayoutFrame.toString()})`, {
    document, performance: clock,
    requestAnimationFrame(callback) {
      callbacks.push(callback); waiters.shift()?.(); return callbacks.length;
    },
  });
  return {
    state, clock,
    document, observe: async (held = { document }) => observe(held),
    pending: () => callbacks.length,
    requested: () => callbacks.length ? Promise.resolve() : new Promise(resolve => waiters.push(resolve)),
    deliver(timestamp) { assert.ok(callbacks.length, 'A callback must be requested first'); callbacks.shift()(timestamp); },
  };
}

function isolatedCandidate(candidate, calls) {
  const body = { textContent: 'Fixture text', querySelectorAll: () => [candidate] };
  const document = { body, documentElement: { scrollWidth: 844, lang: 'en' }, querySelectorAll: () => [] };
  const result = vm.runInNewContext(`(${measureLayoutDom.toString()})({ document })`, {
    document, innerWidth: 844, innerHeight: 390,
    getComputedStyle(node) {
      if (node === body) return { fontFamily: 'fixture-font' };
      calls.push('style');
      return { display: 'block', visibility: 'visible' };
    },
  });
  return JSON.parse(JSON.stringify(result));
}

test('native auto-skipped visibility rejects a candidate before any geometry or style measurement', () => {
  const calls = [];
  const result = isolatedCandidate({
    checkVisibility(options) {
      calls.push('visibility');
      assert.deepEqual(JSON.parse(JSON.stringify(options)), {
        contentVisibilityAuto: true, checkOpacity: true, checkVisibilityCSS: true,
      });
      return false;
    },
    getBoundingClientRect() { assert.fail('Geometry must not wake a skipped descendant'); },
  }, calls);
  assert.deepEqual(calls, ['visibility']);
  assert.deepEqual(result.visibilityPreflight, { tested: 1, rejected: 1, geometryCandidates: 0 });
  assert.equal(result.visibleTextElements, 0);
  assert.deepEqual(result.issues, []);
});

test('native visible and legacy candidates still reach the original geometry checks', () => {
  for (const native of [true, false]) {
    const calls = [];
    const candidate = {
      ...(native ? { checkVisibility() { calls.push('visibility'); return true; } } : {}),
      getBoundingClientRect() { calls.push('geometry'); return { width: 0, height: 0 }; },
    };
    const result = isolatedCandidate(candidate, calls);
    assert.deepEqual(calls, native ? ['visibility', 'geometry', 'style'] : ['geometry', 'style']);
    assert.equal(result.visibilityPreflight.geometryCandidates, 1);
    assert.equal(result.visibilityPreflight.rejected, 0);
  }
});

test('a failing native visibility probe remains a measurement failure', () => {
  assert.throws(() => isolatedCandidate({
    checkVisibility() { throw Error('native visibility unavailable'); },
    getBoundingClientRect() { assert.fail('Failure cannot fall through to geometry'); },
  }, []), /native visibility unavailable/);
});

test('font, finite-transition, frame, and measurement phases retain independent completed timestamps', async () => {
  const evidence = {}, phases = [];
  const expected = { issues: [], visibleTextElements: 3 };
  const page = readyPage(expected);
  assert.equal(await measureBrowserLayout(page, { evidence, onPhase: phase => phases.push(phase) }), expected);
  assert.deepEqual(phases, settlementPhases);
  assert.equal(page.calls.length, 7);
  assert.equal(page.calls.at(-1), measureLayoutDom);
  assert.deepEqual(page.calls.slice(2, -1), [readLayoutVisibility, observeNativeLayoutFrame,
    readLayoutVisibility, observeNativeLayoutFrame]);
  assert.deepEqual(evidence.foreground, [visible(), visible()]);
  assert.deepEqual(evidence.nativeFrames, [receipt(16), receipt(32)]);
  assert.deepEqual(expected.nativeFrameSettlement, { foreground: evidence.foreground, frames: evidence.nativeFrames,
    sameTimestampCallbacks: [], attempts: evidence.nativeFrameAttempts, callbackBudget: 32, documentIdentity: evidence.documentIdentity });
  assert.deepEqual(evidence.nativeFrameAttempts.map(attempt => attempt.disposition), ['qualified', 'qualified']);
  assert.ok(Number.isFinite(Date.parse(evidence.layoutStartedAt)));
  assert.ok(Number.isFinite(Date.parse(evidence.layoutCompletedAt)));
  assert.ok(evidence.layoutElapsedMs >= 0);
  for (const phase of evidence.layoutPhases) {
    assert.ok(Number.isFinite(Date.parse(phase.startedAt)));
    assert.ok(Number.isFinite(Date.parse(phase.completedAt)));
    assert.ok(phase.elapsedMs >= 0);
    assert.equal(phase.failedAt, undefined);
  }
});

test('an unresolved finite-transition call exposes its phase before failure and cannot claim later coverage', async () => {
  const evidence = {}, phases = [];
  let release, announce, call = 0;
  const pending = new Promise((_, reject) => { release = reject; });
  const reached = new Promise(resolve => { announce = resolve; });
  const run = measureBrowserLayout({ async evaluateHandle() { return fixtureHandle(); }, evaluate: async () => {
    call++;
    return call === 2 ? pending : { before: true, after: true };
  } }, { evidence, onPhase: phase => {
    phases.push(phase);
    if (phase === 'settle-finite-transitions') announce();
  } });
  await reached;
  assert.equal(evidence.layoutPhases.length, 3);
  assert.ok(evidence.layoutPhases[0].completedAt);
  assert.equal(evidence.layoutPhases[2].completedAt, undefined);
  assert.equal(evidence.layoutCompletedAt, undefined);
  release(Error('renderer call closed'));
  await assert.rejects(run, /renderer call closed/);
  assert.equal(call, 2);
  assert.deepEqual(phases, ['settle-document', 'settle-fonts', 'settle-finite-transitions']);
  assert.equal(evidence.layoutCompletedAt, undefined);
  assert.ok(evidence.layoutFailedAt);
  assert.ok(evidence.layoutPhases[2].failedAt);
});

test('the exact DOM measurement failure retains all prior settlement timings', async () => {
  const evidence = {}, phases = [];
  const page = readyPage();
  const originalEvaluate = page.evaluate;
  page.evaluate = async fn => {
    if (fn === measureLayoutDom) throw Error('geometry call failed');
    return originalEvaluate.call(page, fn);
  };
  await assert.rejects(measureBrowserLayout(page, { evidence, onPhase: phase => phases.push(phase) }), /geometry call failed/);
  assert.deepEqual(phases, settlementPhases.slice(0, -1));
  assert.equal(evidence.layoutCompletedAt, undefined);
  assert.ok(evidence.layoutFailedAt);
  assert.ok(evidence.layoutPhases.slice(0, -1).every(phase => phase.completedAt));
  assert.equal(evidence.layoutPhases.at(-1).completedAt, undefined);
  assert.ok(evidence.layoutPhases.at(-1).failedAt);
});

test('one browser evaluation requests one real callback without nesting a successor', async () => {
  const host = frameHost();
  const pending = host.observe();
  assert.equal(host.pending(), 1);
  host.deliver(16);
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), receipt(16));
  assert.equal(host.pending(), 0);
});

test('two native receipts are host-separated and both precede DOM measurement', async () => {
  const host = frameHost(), page = readyPage(), evidence = {};
  const originalEvaluate = page.evaluate;
  page.evaluate = async fn => fn === observeNativeLayoutFrame ? host.observe() : originalEvaluate.call(page, fn);
  const pending = measureBrowserLayout(page, { evidence });
  await host.requested();
  assert.equal(page.calls.includes(measureLayoutDom), false);
  assert.equal(evidence.nativeFrameAttempts.length, 1);
  assert.deepEqual(evidence.nativeFrameAttempts[0].foreground, visible());
  host.deliver(16);
  await host.requested();
  assert.equal(page.calls.includes(measureLayoutDom), false);
  assert.equal(evidence.nativeFrameAttempts.length, 2);
  assert.equal(evidence.foreground.length, 1);
  assert.equal(evidence.nativeFrames.length, 1);
  host.deliver(32);
  await pending;
  assert.equal(page.calls.filter(call => call === 'foreground').length, 0);
  assert.equal(page.calls.filter(call => call === measureLayoutDom).length, 1);
  assert.equal(evidence.nativeFrames.length, 2);
});

test('real callbacks 100, 100, 116 qualify exactly two increasing frames and retain the ignored receipt', async () => {
  const host = frameHost(), page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
  page.evaluate = async fn => fn === observeNativeLayoutFrame ? host.observe() : originalEvaluate.call(page, fn);
  const pending = measureBrowserLayout(page, { evidence });
  for (const timestamp of [100, 100]) {
    await host.requested(); host.deliver(timestamp);
  }
  await host.requested();
  assert.equal(page.calls.includes(measureLayoutDom), false);
  assert.equal(evidence.nativeFrames.length, 1);
  assert.equal(evidence.foreground.length, 1);
  assert.equal(evidence.sameTimestampCallbacks.length, 1);
  host.deliver(116);
  const measured = await pending, settled = measured.nativeFrameSettlement;
  assert.deepEqual(settled.frames.map(frame => frame.timestamp), [100, 116]);
  assert.equal(settled.foreground.length, 2);
  assert.deepEqual(settled.sameTimestampCallbacks.map(item => [item.index, item.frame.timestamp]), [[2, 100]]);
  assert.deepEqual(settled.attempts.map(attempt => attempt.disposition), ['qualified', 'same-timestamp', 'qualified']);
  assert.equal(settled.attempts.length, 3);
  assert.equal(page.calls.filter(call => call === 'foreground').length, 0);
  assert.equal(page.calls.filter(call => call === measureLayoutDom).length, 1);
});

test('identical real callback clocks exhaust the fixed budget without claiming DOM measurement', async () => {
  assert.equal(nativeLayoutCallbackBudget, 32);
  const host = frameHost(), page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
  page.evaluate = async fn => fn === observeNativeLayoutFrame ? host.observe() : originalEvaluate.call(page, fn);
  const pending = measureBrowserLayout(page, { evidence });
  const rejected = assert.rejects(pending, /native callback budget exhausted/);
  for (let index = 0; index < nativeLayoutCallbackBudget; index++) {
    await host.requested(); host.deliver(100);
  }
  await rejected;
  assert.equal(evidence.nativeFrameAttempts.length, 32);
  assert.equal(evidence.sameTimestampCallbacks.length, 31);
  assert.equal(evidence.nativeFrames.length, 1);
  assert.equal(evidence.foreground.length, 1);
  assert.equal(page.calls.includes(measureLayoutDom), false);
  assert.equal(evidence.layoutCompletedAt, undefined);
  assert.ok(evidence.layoutFailedAt);
});

test('a missing callback after an equal-clock receipt still reaches the unchanged host deadline', async () => {
  const page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
  let count = 0;
  page.evaluate = async fn => {
    if (fn === observeNativeLayoutFrame) return ++count <= 2 ? receipt(100) : new Promise(() => {});
    return originalEvaluate.call(page, fn);
  };
  await assert.rejects(withBrowserHostDeadline(() => measureBrowserLayout(page, { evidence }), 25,
    'Controlled missing callback after duplicate'), BrowserHostTimeout);
  assert.equal(evidence.nativeFrames.length, 1);
  assert.equal(evidence.sameTimestampCallbacks.length, 1);
  assert.equal(evidence.nativeFrameAttempts.length, 3);
  assert.equal(evidence.nativeFrameAttempts[2].disposition, 'pending');
  assert.equal(evidence.layoutPhases.at(-1).phase, 'settle-animation-frame-3');
  assert.equal(page.calls.includes(measureLayoutDom), false);
});

for (const invalid of [{ timestamp: 99 }, { timestamp: NaN }, { sameDocument: false, timeOrigin: 2000 },
  { timeOrigin: NaN }, { hidden: true }, { before: { ...visible(), hidden: true } }]) {
  test(`duplicate-clock qualification never bypasses invalid native evidence: ${JSON.stringify(invalid)}`, async () => {
    const page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
    let count = 0;
    page.evaluate = async fn => {
      if (fn === observeNativeLayoutFrame) return ++count === 1 ? receipt(100) : { ...receipt(100), ...invalid };
      return originalEvaluate.call(page, fn);
    };
    await assert.rejects(measureBrowserLayout(page, { evidence }), /Layout/);
    assert.equal(evidence.nativeFrames.length, 1);
    assert.equal(evidence.sameTimestampCallbacks.length, 0);
    assert.equal(evidence.nativeFrameAttempts.length, 2);
    assert.equal(page.calls.includes(measureLayoutDom), false);
  });
}

test('a failed foreground activation cannot fall through to frames or DOM measurement', async () => {
  const page = readyPage(), evidence = {}, originalEvaluate = page.evaluate;
  page.evaluate = async fn => fn === readLayoutVisibility ? { ...visible(), hasFocus: false } : originalEvaluate.call(page, fn);
  page.bringToFront = async () => { throw Error('activation failed'); };
  await assert.rejects(measureBrowserLayout(page, { evidence }), /activation failed/);
  assert.equal(evidence.nativeFrameAttempts[0].activationNeeded, true);
  assert.equal(evidence.nativeFrameAttempts[0].activationRequested, true);
  assert.equal(evidence.nativeFrameAttempts[0].activationPerformed, false);
  assert.equal(page.calls.includes(observeNativeLayoutFrame), false);
  assert.equal(page.calls.includes(measureLayoutDom), false);
  assert.equal(evidence.layoutPhases.at(-1).phase, 'settle-foreground-1');
  assert.ok(evidence.layoutPhases.at(-1).failedAt);
});

for (const invalid of [{ visibilityState: 'hidden', hidden: true }, { visibilityState: 'visible', hidden: true },
  { visibilityState: 'prerender', hidden: false }, { hasFocus: undefined }]) {
  test(`invalid observed foreground blocks native frames: ${JSON.stringify(invalid)}`, async () => {
    const page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
    page.evaluate = async fn => fn === readLayoutVisibility ? { ...visible(), ...invalid } : originalEvaluate.call(page, fn);
    await assert.rejects(measureBrowserLayout(page, { evidence }), /observed document visibility/);
    assert.equal(page.calls.includes(observeNativeLayoutFrame), false);
    assert.equal(page.calls.includes(measureLayoutDom), false);
    assert.deepEqual(evidence.foreground, []);
    assert.deepEqual(evidence.nativeFrameAttempts[0].foreground, { ...visible(), ...invalid });
  });
}

test('visibility is rechecked before the second native request', async () => {
  const page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
  let checks = 0, frames = 0;
  page.evaluate = async fn => {
    if (fn === readLayoutVisibility && ++checks >= 2) return { ...visible(), hidden: true };
    if (fn === observeNativeLayoutFrame) frames++;
    return originalEvaluate.call(page, fn);
  };
  await assert.rejects(measureBrowserLayout(page, { evidence }), /observed document visibility/);
  assert.equal(frames, 1);
  assert.equal(page.calls.includes(measureLayoutDom), false);
  assert.equal(evidence.layoutPhases.at(-1).phase, 'settle-foreground-2');
});

test('a document hidden before the in-page request cannot schedule a native callback', async () => {
  const host = frameHost(); host.state.hidden = true; host.state.visibilityState = 'hidden';
  await assert.rejects(host.observe(), /requires a visible document/);
  assert.equal(host.pending(), 0);
});

test('visibility lost at native callback delivery fails before DOM measurement', async () => {
  const host = frameHost(), page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
  page.evaluate = async fn => fn === observeNativeLayoutFrame ? host.observe() : originalEvaluate.call(page, fn);
  const pending = measureBrowserLayout(page, { evidence });
  const rejected = assert.rejects(pending, /observed document visibility/);
  await host.requested(); host.state.hidden = true; host.state.visibilityState = 'hidden'; host.deliver(16);
  await rejected;
  assert.equal(page.calls.includes(measureLayoutDom), false);
  assert.equal(evidence.nativeFrames.length, 0);
  assert.equal(evidence.nativeFrameAttempts[0].frame.hidden, true);
});

for (const missing of [1, 2]) test(`a missing native callback ${missing} remains subject to the existing host deadline`, async () => {
  const page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
  let requested = 0;
  page.evaluate = async fn => {
    if (fn === observeNativeLayoutFrame && ++requested === missing) return new Promise(() => {});
    return originalEvaluate.call(page, fn);
  };
  await assert.rejects(withBrowserHostDeadline(() => measureBrowserLayout(page, { evidence }), 25,
    'Controlled native frame'), BrowserHostTimeout);
  assert.equal(page.calls.includes(measureLayoutDom), false);
  assert.equal(evidence.layoutCompletedAt, undefined);
  assert.equal(evidence.nativeFrames.length, missing - 1);
  assert.equal(evidence.layoutPhases.at(-1).phase, `settle-animation-frame-${missing}`);
  assert.equal(evidence.layoutPhases.at(-1).completedAt, undefined);
});

for (const invalid of [{ timestamp: NaN }, { timestamp: 8 }, { timeOrigin: NaN },
  { sameDocument: false, timeOrigin: 2000 }, { before: { ...visible(), hidden: true } }, { hidden: true }]) {
  test(`invalid second native receipt cannot establish layout readiness: ${JSON.stringify(invalid)}`, async () => {
    const page = readyPage(), originalEvaluate = page.evaluate, evidence = {};
    let frame = 0;
    page.evaluate = async fn => {
      if (fn === observeNativeLayoutFrame) return ++frame === 1 ? receipt(16) : { ...receipt(32), ...invalid };
      return originalEvaluate.call(page, fn);
    };
    await assert.rejects(measureBrowserLayout(page, { evidence }), /Layout/);
    assert.equal(page.calls.includes(measureLayoutDom), false);
    assert.equal(evidence.nativeFrames.length, 1);
    assert.equal(evidence.nativeFrameAttempts.length, 2);
    assert.equal(evidence.layoutCompletedAt, undefined);
  });
}

test('ordinary settlement and measured layout share the same strict frame-pair helper', () => {
  const source = readFileSync(new URL('./localization-browser.mjs', import.meta.url), 'utf8');
  assert.match(source, /import \{ measureBrowserLayout, settleNativeLayoutFrames \} from '\.\/localization-browser-layout\.mjs'/);
  const ordinary = source.slice(source.indexOf('async function settle(page)'), source.indexOf('async function layout(page'));
  assert.doesNotMatch(ordinary, /document\.fonts|animation\.finish/);
  assert.match(settleLayoutFonts.toString(), /await document\.fonts\.ready/);
  assert.match(finishFiniteLayoutTransitions.toString(), /animation\.finish\(\)/);
  assert.match(ordinary, /return settleNativeLayoutFrames\(page\)/);
  assert.doesNotMatch(ordinary, /requestAnimationFrame|waitForTimeout|\.screenshot\s*\(/);
  assert.equal(typeof settleNativeLayoutFrames, 'function');
});


test('an already foreground page still waits for two genuine callback deliveries with zero activation', async () => {
  const host = frameHost(), evidence = {};
  let reads = 0, activations = 0;
  const page = {
    async bringToFront() { activations++; assert.fail('An observed foreground page must not be reactivated'); },
    async evaluateHandle() { return fixtureHandle(); },
    async evaluate(fn) {
      if (fn === settleLayoutFonts || fn === finishFiniteLayoutTransitions) return { before: true, after: true };
      if (fn === readLayoutVisibility) { reads++; return visible(); }
      assert.equal(fn, observeNativeLayoutFrame); return host.observe();
    },
  };
  const pending = settleNativeLayoutFrames(page, { evidence });
  await host.requested(); assert.equal(reads, 1); assert.equal(evidence.nativeFrames.length, 0);
  host.deliver(16);
  await host.requested(); assert.equal(reads, 2); assert.equal(evidence.nativeFrames.length, 1);
  host.deliver(32); await pending;
  assert.equal(activations, 0); assert.deepEqual(evidence.nativeFrames.map(frame => frame.timestamp), [16, 32]);
  for (const attempt of evidence.nativeFrameAttempts) {
    assert.deepEqual(attempt.initialForeground, visible()); assert.deepEqual(attempt.foreground, visible());
    assert.equal(attempt.activationNeeded, false); assert.equal(attempt.activationRequested, false);
    assert.equal(attempt.activationPerformed, false);
  }
});

for (const initial of [{ visibilityState: 'hidden', hidden: true, hasFocus: false }, { ...visible(), hasFocus: false }]) {
  test(`hidden or blurred state triggers real activation and a fresh successful reread: ${JSON.stringify(initial)}`, async () => {
    const evidence = {}, calls = []; let state = initial, frame = 0;
    const page = {
      async bringToFront() { calls.push('activate'); state = visible(); },
      async evaluateHandle() { return fixtureHandle(); },
    async evaluate(fn) {
      if (fn === settleLayoutFonts || fn === finishFiniteLayoutTransitions) return { before: true, after: true };
        if (fn === readLayoutVisibility) { calls.push('visibility'); return { ...state }; }
        assert.equal(fn, observeNativeLayoutFrame); calls.push('frame'); return receipt(++frame * 16);
      },
    };
    await settleNativeLayoutFrames(page, { evidence });
    assert.deepEqual(calls, ['visibility', 'activate', 'visibility', 'frame', 'visibility', 'frame']);
    assert.deepEqual(evidence.nativeFrameAttempts[0].initialForeground, initial);
    assert.deepEqual(evidence.nativeFrameAttempts[0].foreground, visible());
    assert.equal(evidence.nativeFrameAttempts[0].activationNeeded, true);
    assert.equal(evidence.nativeFrameAttempts[0].activationRequested, true);
    assert.equal(evidence.nativeFrameAttempts[0].activationPerformed, true);
    assert.equal(evidence.nativeFrameAttempts[1].activationNeeded, false);
    assert.equal(evidence.nativeFrameAttempts[1].activationPerformed, false);
    assert.equal(evidence.nativeFrames.length, 2);
  });
}

for (const failedRead of [1, 2]) test(`visibility read failure ${failedRead} cannot reach native callbacks`, async () => {
  const evidence = {}; let reads = 0, activations = 0, frames = 0;
  const page = {
    async bringToFront() { activations++; },
    async evaluateHandle() { return fixtureHandle(); },
    async evaluate(fn) {
      if (fn === settleLayoutFonts || fn === finishFiniteLayoutTransitions) return { before: true, after: true };
      if (fn === readLayoutVisibility) {
        if (++reads === failedRead) throw Error('visibility read failed');
        return { ...visible(), hasFocus: false };
      }
      if (fn === observeNativeLayoutFrame) frames++;
    },
  };
  await assert.rejects(settleNativeLayoutFrames(page, { evidence }), /visibility read failed/);
  assert.equal(frames, 0); assert.equal(evidence.nativeFrames.length, 0);
  assert.equal(activations, failedRead - 1);
  assert.equal(evidence.nativeFrameAttempts[0].activationPerformed, failedRead === 2);
});


// Failure-evidence controls retain original failure semantics with actual Document identity.
import * as failureEvidenceFs from 'node:fs';
import failureEvidenceVm from 'node:vm';
import { measureBrowserLayout as failureEvidenceMeasureBrowserLayout, measureLayoutDom as failureEvidenceMeasureLayoutDom,
  observeNativeLayoutFrame as failureEvidenceObserveNativeLayoutFrame, readLayoutVisibility as failureEvidenceReadLayoutVisibility,
  layoutFailureEvidence as failureEvidenceRead, layoutFailureEvidenceByteLimit as failureEvidenceByteLimit } from './localization-browser-layout.mjs';

// Controlled host values only: these tests do not execute a native browser.
const failureEvidenceVisible = () => ({ visibilityState: 'visible', hidden: false, hasFocus: true });
const failureEvidenceReceipt = (timestamp, timeOrigin = 1000, sameDocument = true) => ({ before: { ...failureEvidenceVisible(), timeOrigin, sameDocument: true }, timestamp, timeOrigin, sameDocument, ...failureEvidenceVisible() });
function failureEvidencePageFor(frames, { failMeasurement, beforeSecond } = {}) {
  let index = 0;
  const page = { measured: false, activations: 0, async bringToFront() { page.activations++; },
    async evaluateHandle() { return fixtureHandle(); },
    async evaluate(fn) {
      if (fn === settleLayoutFonts || fn === finishFiniteLayoutTransitions) return { before: true, after: true };
      if (fn === failureEvidenceReadLayoutVisibility) return failureEvidenceVisible();
      if (fn === failureEvidenceObserveNativeLayoutFrame) {
        if (index === 1) beforeSecond?.();
        return frames[index++];
      }
      if (fn === failureEvidenceMeasureLayoutDom) {
        page.measured = true;
        if (failMeasurement) throw failMeasurement;
        return { issues: [], visibleTextElements: 3, documentIdentity: { sameDocumentBefore: true, sameDocumentAfter: true } };
      }
    } };
  return page;
}
async function failureEvidenceRejected(run) {
  let error;
  try { await run(); } catch (caught) { error = caught; }
  assert.notEqual(error, undefined, 'The original gate must fail');
  return error;
}

test('layout failure evidence: omitted evidence retains both exact raw origins while actual Document identity still rejects before DOM measurement', async () => {
  const first = 1797495673141.4, second = 1797495673141.5;
  const page = failureEvidencePageFor([failureEvidenceReceipt(100, first), failureEvidenceReceipt(116, second, false)]);
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(page));
  assert.equal(error.message, 'Layout animation frames must belong to the same retained document');
  assert.equal(page.measured, false); assert.equal(page.activations, 0);
  const saved = failureEvidenceRead(error);
  assert.equal(saved, error.layoutEvidence);
  assert.equal(Object.getOwnPropertyDescriptor(error, 'layoutEvidence').enumerable, false);
  assert.equal(saved.nativeFrames.length, 1);
  assert.deepEqual(saved.nativeFrameAttempts.map(a => a.frame.timeOrigin), [first, second]);
  assert.deepEqual(saved.nativeFrameAttempts.map(a => a.disposition), ['qualified', 'pending']);
  assert.equal(saved.nativeFrameAttempts[1].initialForeground.hasFocus, true);
  assert.equal(saved.nativeFrameAttempts[1].foreground.hidden, false);
  assert.equal(saved.nativeFrameAttempts[1].frame.before.visibilityState, 'visible');
  assert.equal(saved.layoutPhases.at(-1).phase, 'settle-animation-frame-2');
  assert.ok(saved.layoutFailedAt); assert.equal(saved.layoutCompletedAt, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(saved)).nativeFrameAttempts.map(a => a.frame.timeOrigin), [first, second]);
});

test('layout failure evidence: failure metadata is a snapshot rather than a live alias to the caller evidence', async () => {
  const evidence = {}, frames = [failureEvidenceReceipt(100), failureEvidenceReceipt(116, 2000, false)];
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor(frames), { evidence }));
  const saved = failureEvidenceRead(error);
  frames[1].timeOrigin = 9000; evidence.nativeFrameAttempts[0].disposition = 'mutated'; evidence.layoutPhases.length = 0;
  assert.equal(saved.nativeFrameAttempts[1].frame.timeOrigin, 2000);
  assert.equal(saved.nativeFrameAttempts[0].disposition, 'qualified');
  assert.ok(saved.layoutPhases.length > 0);
});

test('layout failure evidence: frozen original Error retains WeakMap evidence and is rethrown by exact identity', async () => {
  const original = Object.freeze(new Error('original geometry failure'));
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32)], { failMeasurement: original })));
  assert.equal(error, original); assert.equal(error.layoutEvidence, undefined);
  assert.equal(failureEvidenceRead(error).nativeFrames.length, 2);
});

test('layout failure evidence: attachment descriptor failure cannot replace the original proxy Error or its captured evidence', async () => {
  const original = new Proxy(new Error('original proxy error'), {
    getOwnPropertyDescriptor() { throw new Error('metadata attachment failed'); },
  });
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32)], { failMeasurement: original })));
  assert.equal(error, original); assert.equal(failureEvidenceRead(error).nativeFrames.length, 2);
});

test('layout failure evidence: an Error attachment trap cannot introduce a cycle or change retained clocks before throwing', async () => {
  let attachmentAttempted = false;
  const original = new Proxy(new Error('original attachment-trap failure'), {
    defineProperty(target, key, descriptor) {
      if (key !== 'layoutEvidence') return Reflect.defineProperty(target, key, descriptor);
      attachmentAttempted = true;
      assert.equal(Reflect.defineProperty(descriptor.value, 'self', { value: descriptor.value }), false);
      assert.equal(Reflect.defineProperty(descriptor.value.nativeFrames[0], 'timeOrigin', { value: 9000 }), false);
      throw new Error('metadata attachment trap failed');
    },
  });
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32)], { failMeasurement: original })));
  assert.equal(error, original); assert.equal(attachmentAttempted, true);
  const saved = failureEvidenceRead(error);
  assert.equal(saved.self, undefined); assert.equal(saved.nativeFrames[0].timeOrigin, 1000);
  assert.equal(Object.isFrozen(saved), true); assert.equal(Object.isFrozen(saved.nativeFrameAttempts), true);
  assert.equal(Object.isFrozen(saved.nativeFrameAttempts[0].frame.before), true);
  assert.doesNotThrow(() => JSON.stringify(saved));
});

test('layout failure evidence: snapshot capture failure cannot replace the unchanged same-document error', async () => {
  const evidence = {};
  const page = failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32, 2000, false)], { beforeSecond() {
    evidence.nativeFrameAttempts = new Proxy(evidence.nativeFrameAttempts, {
      getOwnPropertyDescriptor() { throw new Error('metadata capture failed'); },
    });
  } });
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(page, { evidence }));
  assert.equal(error.message, 'Layout animation frames must belong to the same retained document');
  assert.equal(failureEvidenceRead(error), undefined); assert.equal(page.measured, false);
});

test('layout failure evidence: unprintable original object and primitive throws retain their identity', async () => {
  const original = { toString() { throw new Error('metadata formatting failed'); } };
  const objectError = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32)], { failMeasurement: original })));
  assert.equal(objectError, original);
  assert.equal(failureEvidenceRead(original).layoutPhases.at(-1).error, 'Original error could not be formatted');
  const primitive = 'original primitive failure';
  const primitiveError = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32)], { failMeasurement: primitive })));
  assert.equal(primitiveError, primitive); assert.equal(failureEvidenceRead(primitiveError), undefined);
});

test('layout failure evidence: snapshot never invokes unrelated getters/toJSON and cannot retain cycles', async () => {
  let called = 0;
  const second = failureEvidenceReceipt(32, 2000, false); second.self = second; second.before = second;
  Object.defineProperty(second, 'toJSON', { get() { called++; throw new Error('must not execute'); } });
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor([failureEvidenceReceipt(16), second])));
  const saved = failureEvidenceRead(error);
  assert.equal(error.message, 'Layout animation frames must belong to the same retained document');
  assert.equal(called, 0); assert.doesNotThrow(() => JSON.stringify(saved));
  assert.equal(saved.nativeFrameAttempts[1].frame.timeOrigin, 2000);
  assert.equal(saved.nativeFrameAttempts[1].frame.self, undefined);
});

test('layout failure evidence: diagnostic strings/arrays and final UTF-8 evidence payload stay bounded', async () => {
  const evidence = {}, original = new Error('original bounded failure');
  const page = failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32)]);
  const evaluate = page.evaluate;
  page.evaluate = async fn => {
    if (fn === failureEvidenceMeasureLayoutDom) {
      evidence.layoutPhases.push(...Array.from({ length: 500 }, () => ({ phase: 'x'.repeat(10000), error: 'y'.repeat(10000) })));
      evidence.nativeFrameAttempts.push(...Array.from({ length: 500 }, () => ({ index: 3, disposition: 'qualified', frame: failureEvidenceReceipt(48) })));
      throw original;
    }
    return evaluate(fn);
  };
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(page, { evidence }));
  assert.equal(error, original);
  const saved = failureEvidenceRead(error);
  assert.equal(saved.truncated, true); assert.equal(saved.layoutPhases.length, 68); assert.equal(saved.nativeFrameAttempts.length, 32);
  assert.ok(saved.layoutPhases.every(p => (!p.phase || p.phase.length <= 256) && (!p.error || p.error.length <= 256)));
  assert.ok(new TextEncoder().encode(JSON.stringify(saved)).byteLength <= failureEvidenceByteLimit);
});

for (const [invalid, message] of [
  [{ timestamp: 99 }, /timestamps must not decrease/],
  [{ timestamp: NaN }, /timestamp must be finite/],
  [{ sameDocument: false, timeOrigin: 2000 }, /same retained document/],
  [{ timeOrigin: NaN }, /time origin must be finite/],
  [{ hidden: true }, /observed document visibility/],
  [{ before: { ...failureEvidenceVisible(), hidden: true } }, /observed document visibility/],
]) test(`layout failure evidence: negative native evidence still fails unchanged: ${JSON.stringify(invalid)}`, async () => {
  const page = failureEvidencePageFor([failureEvidenceReceipt(100), { ...failureEvidenceReceipt(116), ...invalid }]);
  const error = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(page));
  assert.match(error.message, message); assert.equal(page.measured, false);
  const saved = failureEvidenceRead(error);
  assert.equal(saved.nativeFrames.length, 1); assert.equal(saved.nativeFrameAttempts.length, 2);
  if (Number.isNaN(invalid.timestamp))
    assert.deepEqual(saved.nativeFrameAttempts[1].frame.timestamp, { type: 'non-finite-number', value: 'NaN' });
  if (Number.isNaN(invalid.timeOrigin))
    assert.deepEqual(saved.nativeFrameAttempts[1].frame.timeOrigin, { type: 'non-finite-number', value: 'NaN' });
});

function failureEvidenceActualOnFailure(entry, report, saved) {
  const text = failureEvidenceFs.readFileSync(new URL('./localization-browser.mjs', import.meta.url), 'utf8');
  const start = text.indexOf('    onFailure: (error, evidence) => {');
  const end = text.indexOf('\n    run: async scope => {', start);
  assert.ok(start > 0 && end > start);
  const arrow = text.slice(start, end).trim().replace(/^onFailure: /, '').replace(/,$/, '');
  return failureEvidenceVm.runInNewContext(`(${arrow})`, {
    activeLocaleDiagnostic: undefined, name: 'locale', entry, report, layoutFailureEvidence: failureEvidenceRead,
    save() { saved.push(JSON.parse(JSON.stringify(report))); }, console: { error() {} },
  });
}

test('layout failure evidence: actual harness onFailure saves bounded raw pair on the failure and entry before later diagnostic errors', async () => {
  const first = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32, 2000, false)])));
  const entry = { locale: 'zh', profile: 'portrait' }, report = { mode: 'full', errors: [], passed: true }, saved = [];
  const fail = failureEvidenceActualOnFailure(entry, report, saved);
  fail(first, { kind: 'case-error', phase: 'legal-terms/desktop-keyboard-end', error: String(first) });
  assert.equal(report.passed, false); assert.equal(entry.passed, false);
  assert.deepEqual(report.errors[0].layoutEvidence.nativeFrameAttempts.map(a => a.frame.timeOrigin), [1000, 2000]);
  assert.equal(entry.layoutFailureEvidence, failureEvidenceRead(first));
  assert.deepEqual(saved[0].errors[0].layoutEvidence.nativeFrameAttempts.map(a => a.frame.timeOrigin), [1000, 2000]);
  const second = await failureEvidenceRejected(() => failureEvidenceMeasureBrowserLayout(failureEvidencePageFor([failureEvidenceReceipt(16), failureEvidenceReceipt(32, 3000, false)])));
  fail(second, { kind: 'diagnostic-error', phase: 'diagnostic-capture', error: String(second) });
  assert.equal(entry.layoutFailureEvidence, failureEvidenceRead(first));
  assert.equal(report.errors[1].layoutEvidence.nativeFrameAttempts[1].frame.timeOrigin, 3000);
});

test('layout failure evidence: actual harness does not read hostile layoutEvidence accessors or need a locale entry', () => {
  let read = 0; const original = new Error('unattached original failure');
  Object.defineProperty(original, 'layoutEvidence', { get() { read++; throw new Error('metadata must not replace original'); } });
  const report = { mode: 'full', errors: [] }, saved = [], fail = failureEvidenceActualOnFailure(null, report, saved);
  assert.doesNotThrow(() => fail(original, { kind: 'case-error', error: String(original) }));
  assert.equal(read, 0); assert.equal(report.errors[0].layoutEvidence, undefined);
  assert.equal(report.errors[0].error, 'Error: unattached original failure'); assert.equal(saved.length, 1);
});
