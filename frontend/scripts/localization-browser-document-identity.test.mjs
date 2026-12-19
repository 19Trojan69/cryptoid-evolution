import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { measureBrowserLayout, settleNativeLayoutFrames, captureLayoutDocument, observeNativeLayoutFrame,
  measureLayoutDom, settleLayoutFonts, layoutFailureEvidence } from './localization-browser-layout.mjs';
import { BrowserHostTimeout, withBrowserHostDeadline } from './localization-browser-lifecycle.mjs';

// Controlled object references/context lifetime, never native browser acceptance.
function controlledPage({ fontReady = Promise.resolve(), disposeFailure, beforeEvaluation } = {}) {
  const callbacks = [], waiters = [], handles = [], evaluations = [];
  const makeDocument = () => ({ visibilityState: 'visible', hidden: false, hasFocus: () => true,
    fonts: { ready: fontReady }, getAnimations: () => [], querySelector: () => null, querySelectorAll: () => [],
    body: { textContent: 'Fixture', querySelectorAll: () => [] }, documentElement: { scrollWidth: 400, lang: 'en' } });
  const clock = { timeOrigin: 1000 };
  const environment = { document: makeDocument(), performance: clock, innerWidth: 400, innerHeight: 800,
    getComputedStyle: () => ({ fontFamily: 'fixture' }), requestAnimationFrame(callback) {
      callbacks.push(callback); waiters.shift()?.(); return callbacks.length;
    } };
  const context = vm.createContext(environment);
  let contextId = 1, acquisitions = 0, disposals = 0;
  const page = {
    async bringToFront() {},
    async evaluateHandle(fn) {
      assert.equal(fn, captureLayoutDocument); acquisitions++;
      const handle = { value: vm.runInContext(`(${fn.toString()})()`, context), contextId, disposed: false,
        async dispose() { disposals++; if (disposeFailure) throw disposeFailure; handle.disposed = true; } };
      handles.push(handle); return handle;
    },
    async evaluate(fn, handle) {
      beforeEvaluation?.(fn, handle, api);
      evaluations.push({ fn, handle });
      if (handle?.disposed) throw Error('JSHandle is disposed!');
      if (handle && handle.contextId !== contextId) throw Error('JSHandles can be evaluated only in the context they were created!');
      return vm.runInContext(`(${fn.toString()})`, context)(handle?.value);
    },
  };
  const api = { page, clock, handles, evaluations,
    get acquisitions() { return acquisitions; }, get disposals() { return disposals; },
    replaceDocument({ navigation = false } = {}) { environment.document = makeDocument(); if (navigation) contextId++; },
    pending: () => callbacks.length,
    requested: () => callbacks.length ? Promise.resolve() : new Promise(resolve => waiters.push(resolve)),
    deliver(timestamp) { assert.ok(callbacks.length); callbacks.shift()(timestamp); },
  };
  return api;
}

test('one plain wrapper covers fonts, transitions, every callback and final measurement in the current page context', async () => {
  const host = controlledPage(), evidence = {};
  const pending = measureBrowserLayout(host.page, { evidence });
  await host.requested(); host.deliver(100);
  await host.requested(); host.clock.timeOrigin = 1001; host.deliver(100);
  await host.requested(); host.clock.timeOrigin = 1002; host.deliver(116);
  const measured = await pending;
  assert.equal(host.acquisitions, 1); assert.equal(host.disposals, 1);
  assert.equal(host.handles[0].value.document !== undefined, true);
  assert.ok(host.evaluations.filter(item => item.handle).every(item => item.handle === host.handles[0]));
  assert.equal(host.evaluations[0].fn, settleLayoutFonts);
  assert.equal(host.evaluations.at(-1).fn, measureLayoutDom);
  assert.deepEqual(evidence.nativeFrameAttempts.map(item => item.disposition), ['qualified', 'same-timestamp', 'qualified']);
  assert.deepEqual(evidence.nativeFrameAttempts.map(item => item.frame.timeOrigin), [1000, 1001, 1002]);
  assert.deepEqual(evidence.nativeFrameAttempts.map(item => item.frame.before.timeOrigin), [1000, 1000, 1001]);
  assert.deepEqual(evidence.nativeFrameAttempts.map(item => item.timeOriginObservation), [
    { changedDuringCallback: false, changedSinceFirstQualified: false },
    { changedDuringCallback: true, changedSinceFirstQualified: true },
    { changedDuringCallback: true, changedSinceFirstQualified: true },
  ]);
  for (const attempt of evidence.nativeFrameAttempts) {
    assert.equal(attempt.frame.before.sameDocument, true); assert.equal(attempt.frame.sameDocument, true);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(measured.nativeFrameSettlement.documentIdentity)), {
    method: 'retained-document-reference/current-page-context', acquired: true, disposeRequested: true, disposed: true,
    fonts: { before: true, after: true }, transitions: { before: true, after: true },
  });
  assert.equal(measured.documentIdentity.sameDocumentBefore, true);
  assert.equal(measured.documentIdentity.sameDocumentAfter, true);
});

for (const timestamp of [100, 116]) test(`same numeric origin cannot hide actual Document replacement at callback ${timestamp}`, async () => {
  const host = controlledPage(), evidence = {};
  const pending = measureBrowserLayout(host.page, { evidence });
  const rejected = assert.rejects(pending, /same retained document/);
  await host.requested(); host.deliver(100);
  await host.requested(); host.replaceDocument(); host.deliver(timestamp);
  await rejected;
  assert.equal(host.acquisitions, 1); assert.equal(host.disposals, 1);
  const attempt = evidence.nativeFrameAttempts[1];
  assert.equal(attempt.frame.before.sameDocument, true); assert.equal(attempt.frame.sameDocument, false);
  assert.equal(attempt.frame.timeOrigin, 1000); assert.equal(evidence.sameTimestampCallbacks.length, 0);
  assert.equal(host.evaluations.some(item => item.fn === measureLayoutDom), false);
});

for (const mode of ['navigation', 'disposed', 'wrong-context', 'identity']) test(`a ${mode} before the next request fails closed without reacquisition`, async () => {
  const host = controlledPage(), evidence = {};
  const pending = measureBrowserLayout(host.page, { evidence });
  const rejected = assert.rejects(pending, /context|disposed|retained document/);
  await host.requested(); host.deliver(100);
  // The continuation is queued after this host turn, before the next request.
  if (mode === 'disposed') host.handles[0].disposed = true;
  else if (mode === 'wrong-context') host.handles[0].contextId = -1;
  else host.replaceDocument({ navigation: mode === 'navigation' });
  await rejected;
  assert.equal(host.pending(), 0); assert.equal(host.acquisitions, 1); assert.equal(host.disposals, 1);
  assert.equal(evidence.nativeFrames.length, 1);
  assert.equal(host.evaluations.some(item => item.fn === measureLayoutDom), false);
});

test('Document replacement while fonts are pending fails before transitions or any native request', async () => {
  let release;
  const host = controlledPage({ fontReady: new Promise(resolve => { release = resolve; }) }), evidence = {};
  const pending = measureBrowserLayout(host.page, { evidence });
  const rejected = assert.rejects(pending, /fonts changed the retained document/);
  await Promise.resolve(); await Promise.resolve();
  host.replaceDocument(); release(); await rejected;
  assert.equal(host.pending(), 0); assert.equal(host.acquisitions, 1); assert.equal(host.disposals, 1);
  assert.equal(evidence.nativeFrames.length, 0); assert.equal(evidence.layoutPhases.at(-1).phase, 'settle-fonts');
});

test('final DOM measurement cannot switch to a new Document after two valid native callbacks', async () => {
  const host = controlledPage({ beforeEvaluation(fn, _handle, api) { if (fn === measureLayoutDom) api.replaceDocument(); } });
  const pending = measureBrowserLayout(host.page);
  const rejected = assert.rejects(pending, /measurement requires the retained document/);
  await host.requested(); host.deliver(100); await host.requested(); host.deliver(116); await rejected;
  assert.equal(host.acquisitions, 1); assert.equal(host.disposals, 1);
});

test('a disposal failure cannot replace the original identity error and its bounded observations', async () => {
  const secondary = new Error('secondary disposal failure'), host = controlledPage({ disposeFailure: secondary });
  const pending = measureBrowserLayout(host.page);
  let original;
  const rejected = pending.catch(error => { original = error; });
  await host.requested(); host.replaceDocument(); host.deliver(100); await rejected;
  assert.match(original.message, /same retained document/); assert.notEqual(original, secondary);
  const saved = layoutFailureEvidence(original);
  assert.equal(saved.nativeFrameAttempts[0].frame.before.sameDocument, true);
  assert.equal(saved.nativeFrameAttempts[0].frame.sameDocument, false);
  assert.equal(saved.nativeFrameAttempts[0].frame.timeOrigin, 1000);
  assert.equal(saved.documentIdentity.disposed, false);
  assert.equal(saved.documentIdentity.disposeError, 'Error: secondary disposal failure');
});

test('a disposal failure after valid clocks prevents a successful settlement', async () => {
  const failure = new Error('dispose failed'), host = controlledPage({ disposeFailure: failure });
  const pending = settleNativeLayoutFrames(host.page);
  const rejected = assert.rejects(pending, error => error === failure);
  await host.requested(); host.deliver(100); await host.requested(); host.deliver(116); await rejected;
  assert.equal(host.acquisitions, 1); assert.equal(host.disposals, 1);
});

for (const invalid of [NaN, Infinity]) test(`nonfinite origin ${invalid} before a request cannot schedule a callback`, async () => {
  const host = controlledPage(); host.clock.timeOrigin = invalid;
  await assert.rejects(measureBrowserLayout(host.page), /time origin must be finite/);
  assert.equal(host.pending(), 0); assert.equal(host.acquisitions, 1); assert.equal(host.disposals, 1);
  assert.equal(host.evaluations.some(item => item.fn === measureLayoutDom), false);
});

test('nonfinite origin delivered by a real callback is rejected and retained as tagged raw evidence', async () => {
  const host = controlledPage(); let failure;
  const pending = measureBrowserLayout(host.page).catch(error => { failure = error; });
  await host.requested(); host.clock.timeOrigin = NaN; host.deliver(100); await pending;
  assert.match(failure.message, /time origin must be finite/);
  const saved = layoutFailureEvidence(failure), frame = saved.nativeFrameAttempts[0].frame;
  assert.equal(frame.before.timeOrigin, 1000); assert.equal(frame.before.sameDocument, true); assert.equal(frame.sameDocument, true);
  assert.deepEqual(frame.timeOrigin, { type: 'non-finite-number', value: 'NaN' });
  assert.equal(saved.nativeFrames.length, 0); assert.equal(host.disposals, 1);
});

test('the complete maximum-attempt trace and measurement failure fit the explicit 68-phase/64KiB bounds', async () => {
  const host = controlledPage({ beforeEvaluation(fn) { if (fn === measureLayoutDom) throw Error('Final geometry unavailable'); } });
  let failure;
  const pending = measureBrowserLayout(host.page).catch(error => { failure = error; });
  for (let index = 0; index < 32; index++) {
    await host.requested(); host.clock.timeOrigin = 1000 + index; host.deliver(index === 31 ? 116 : 100);
  }
  await pending; assert.match(failure.message, /Final geometry unavailable/);
  const saved = layoutFailureEvidence(failure);
  assert.equal(saved.layoutPhases.length, 68); assert.equal(saved.layoutPhases.at(-1).phase, 'measurement');
  assert.equal(saved.nativeFrameAttempts.length, 32); assert.equal(saved.sameTimestampCallbacks.length, 30);
  assert.equal(saved.truncated, false); assert.equal(saved.documentIdentity.disposed, true);
  assert.equal(saved.nativeFrameAttempts[31].frame.timeOrigin, 1031);
  assert.ok(saved.nativeFrameAttempts.every(item => item.frame.before.sameDocument === true && item.frame.sameDocument === true));
  assert.ok(new TextEncoder().encode(JSON.stringify(saved)).byteLength <= 65536);
});

test('a blocked handle acquisition remains subject to the existing host deadline without scheduling frames', async () => {
  const host = controlledPage(), evidence = {};
  host.page.evaluateHandle = () => new Promise(() => {});
  await assert.rejects(withBrowserHostDeadline(() => measureBrowserLayout(host.page, { evidence }), 25,
    'Controlled retained-document acquisition'), BrowserHostTimeout);
  assert.equal(evidence.layoutPhases.at(-1).phase, 'settle-document');
  assert.equal(evidence.documentIdentity.acquired, false); assert.equal(host.evaluations.length, 0); assert.equal(host.pending(), 0);
});

test('blocked handle disposal cannot turn valid clocks into a completed measurement outside the host deadline', async () => {
  const host = controlledPage(), evidence = {};
  const pending = withBrowserHostDeadline(() => measureBrowserLayout(host.page, { evidence }), 25, 'Controlled Document disposal');
  const rejected = assert.rejects(pending, BrowserHostTimeout);
  await host.requested(); host.handles[0].dispose = () => new Promise(() => {}); host.deliver(100);
  await host.requested(); host.deliver(116); await rejected;
  assert.equal(evidence.documentIdentity.disposeRequested, true); assert.equal(evidence.documentIdentity.disposed, false);
  assert.equal(evidence.layoutCompletedAt, undefined);
});
