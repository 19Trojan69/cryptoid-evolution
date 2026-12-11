import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { scrollMarkedGalaxyWithWheel, requireNativeWheelEvidence } from './localization-browser-native-scroll.mjs';
import { readMarkedScroll, scrollScanPositions, scanMarkedScrollArea } from './localization-browser-scroll.mjs';

// These model tests serialize the actual page functions and exercise input and
// evidence contracts. They do not claim a real browser or a native-device pass;
// the complete browser matrix supplies that separate proof.
function fixture(options = {}) {
  const width = options.width ?? 390, height = options.height ?? 713;
  const contentHeight = options.contentHeight ?? 49493;
  let offset = options.initialTop ?? 0, reads = 0;
  const calls = { reads: [], points: [], moves: [], wheels: [], waits: [], phases: [] };
  const node = {
    id: '', tagName: 'DIV', className: options.className ?? 'galaxy-scroll',
    isConnected: !options.disconnected, clientHeight: height, scrollHeight: contentHeight,
    clientWidth: width, scrollWidth: width, clientLeft: 0, clientTop: 0,
    getAttribute: () => options.marker ?? 'scroll-13', closest: () => null,
    get scrollTop() { return options.nonFiniteOffset ? NaN : offset; },
    set scrollTop(_value) { assert.fail('Native input must never assign the DOM scrollTop setter'); },
    getBoundingClientRect: () => options.bounds ?? { left: 0, top: 131, right: width, bottom: 131 + height, width, height },
    contains: hit => hit === node || hit === child,
  };
  const child = { parentElement: node };
  const document = {
    scrollingElement: options.document ? node : {},
    querySelector(selector) {
      assert.equal(selector, '[data-localization-scroll="scroll-13"]');
      return options.missing ? null : node;
    },
    elementFromPoint(x, y) {
      calls.points.push({ x, y });
      return options.noHit ? null : options.obscured ? {} : options.childHit ? child : node;
    },
  };
  const evaluate = (fn, argument) => vm.runInNewContext('(' + fn.toString() + ')', {
    document, innerWidth: options.viewportWidth ?? width, innerHeight: options.viewportHeight ?? 131 + height,
  })(argument);
  const page = {
    async evaluate(fn, argument) {
      if (fn === readMarkedScroll) {
        reads++; calls.reads.push({ ...argument });
        const actual = evaluate(fn, argument);
        return reads % 2 === 0 && options.readbackChange ? { ...actual, ...options.readbackChange(actual) } : actual;
      }
      return evaluate(fn, argument);
    },
    locator(selector) {
      assert.equal(selector, '[data-localization-scroll="scroll-13"]');
      return { scrollIntoViewIfNeeded: async () => {} };
    },
    mouse: {
      async move(x, y) { calls.moves.push({ x, y }); },
      async wheel(x, deltaY) {
        assert.equal(x, 0); assert.ok(Number.isFinite(deltaY));
        calls.wheels.push({ x, deltaY });
        if (options.inputError) throw options.inputError;
        offset = Math.min(contentHeight - height, options.clampAt ?? Infinity, Math.max(0, offset + deltaY));
        options.afterInput?.(node);
      },
    },
    async waitForFunction(fn, argument, settings) {
      calls.waits.push({ argument, settings });
      assert.equal(settings.timeout, 5000, 'The observed offset has a bounded wait beneath the unchanged host deadline');
      if (options.waitError) throw options.waitError;
      assert.ok(evaluate(fn, argument), 'Native wheel target not reached (model)');
    },
  };
  const area = { id: 'scroll-13', className: 'galaxy-scroll', height };
  const evidence = {};
  const run = (top, extra = {}) => scrollMarkedGalaxyWithWheel({ page, area, top, evidence,
    onPhase: phase => calls.phases.push(phase), ...extra });
  return { node, area, evidence, calls, run, page, offset: () => offset };
}

for (const dimensions of [
  { name: 'portrait', width: 390, height: 713, contentHeight: 49493, count: 87 },
  { name: 'landscape', width: 844, height: 300, contentHeight: 49397, count: 206 },
]) test(`${dimensions.name}: all original planned positions and reset dispatch exactly one native request each`, async () => {
  const f = fixture(dimensions), maximum = dimensions.contentHeight - dimensions.height;
  const positions = scrollScanPositions(dimensions.height, maximum), inspected = [];
  assert.equal(positions.length, dimensions.count);
  for (const top of positions) {
    const actual = await f.run(top);
    assert.ok(Math.abs(actual.scrollTop - top) <= 1);
    assert.equal(actual.clientHeight, dimensions.height); assert.equal(actual.scrollHeight, dimensions.contentHeight);
    inspected.push(top);
  }
  assert.deepEqual(inspected, positions);
  assert.equal(f.offset(), maximum, 'The exact final endpoint is reached');
  const reset = await f.run(0, { reset: true });
  assert.equal(reset.scrollTop, 0); assert.equal(f.offset(), 0);
  assert.equal(f.calls.wheels.length, positions.length + 1);
  assert.equal(f.calls.moves.length, positions.length + 1);
  assert.equal(f.calls.waits.length, positions.length + 1);
  assert.equal(f.calls.reads.length, 2 * (positions.length + 1));
  assert.ok(f.calls.reads.every(argument => !Object.hasOwn(argument, 'top')), 'Page-side reads never receive a setter argument');
  const receipt = f.evidence.nativeWheel;
  assert.equal(receipt.method, 'Playwright native mouse wheel'); assert.equal(receipt.touchGestureVerified, false);
  assert.deepEqual(receipt.samples.map(sample => sample.requestedTop), [...positions, 0]);
  assert.ok(receipt.samples.every(sample => sample.inputDispatched && sample.readbackChecked
    && sample.hitPoint.unobscured && sample.hitPoint.hitWithinTarget && sample.hitPoint.targetConnected));
  assert.ok(receipt.samples.slice(0, -1).every(sample => sample.reset === false));
  assert.equal(receipt.samples.at(-1).reset, true);
});

test('native input targets a visible descendant and records the observed delta rather than assigning an offset', async () => {
  const f = fixture({ initialTop: 1000, childHit: true });
  await f.run(1570);
  assert.deepEqual(f.calls.wheels, [{ x: 0, deltaY: 570 }]);
  assert.deepEqual(f.calls.phases, ['native-wheel-read-before', 'native-wheel-hit-target',
    'native-wheel-move-pointer', 'native-wheel-input', 'native-wheel-wait-scroll', 'native-wheel-readback']);
  assert.equal(f.evidence.nativeWheel.samples[0].initialTop, 1000);
  assert.equal(f.evidence.nativeWheel.samples[0].actualTop, 1570);
});

test('missing, disconnected and changed scroll targets fail before input', async () => {
  for (const options of [{ missing: true }, { disconnected: true }, { marker: 'scroll-99' },
    { className: 'different-scroller' }, { document: true }, { nonFiniteOffset: true }]) {
    const f = fixture(options);
    await assert.rejects(f.run(570));
    assert.equal(f.calls.wheels.length, 0);
  }
});

test('invalid and out-of-range requested positions never dispatch native input', async () => {
  for (const top of [-1, NaN, Infinity, '570', 100000]) {
    const f = fixture(); await assert.rejects(f.run(top), /Native wheel target/);
    assert.equal(f.calls.wheels.length, 0);
  }
});

test('obscured, missing-hit and offscreen targets fail without a fallback or a wheel retry', async () => {
  for (const options of [{ obscured: true }, { noHit: true },
    { bounds: { left: -1000, top: 131, right: -610, bottom: 844, width: 390, height: 713 } },
    { bounds: { left: 0, top: 1000, right: 390, bottom: 1713, width: 390, height: 713 } },
  ]) {
    const f = fixture(options);
    await assert.rejects(f.run(570), /obscured|not in the viewport/);
    assert.equal(f.calls.wheels.length, 0); assert.equal(f.calls.moves.length, 0);
    assert.equal(f.evidence.nativeWheel.samples[0].inputDispatched, false);
    assert.equal(f.evidence.nativeWheel.samples[0].readbackChecked, false);
  }
});

test('unreached or clamped input is a failed observation, never an alternate DOM scroll or success receipt', async () => {
  const f = fixture({ clampAt: 100 });
  await assert.rejects(f.run(570), /Native wheel target not reached/);
  assert.equal(f.calls.wheels.length, 1); assert.equal(f.calls.waits.length, 1);
  assert.equal(f.evidence.nativeWheel.samples[0].inputDispatched, true);
  assert.equal(f.evidence.nativeWheel.samples[0].readbackChecked, false);
  assert.equal(f.evidence.nativeWheel.samples[0].actualTop, null);
});

test('target disconnect or identity change during native input cannot pass the wait', async () => {
  for (const afterInput of [node => { node.isConnected = false; }, node => { node.className = 'replacement'; }]) {
    const f = fixture({ afterInput });
    await assert.rejects(f.run(570), /disconnected or changed/);
    assert.equal(f.calls.wheels.length, 1);
    assert.equal(f.evidence.nativeWheel.samples[0].readbackChecked, false);
  }
});

test('the final actual readback must still match position, marked identity, dimensions and Galaxy/document scope', async () => {
  for (const readbackChange of [actual => ({ scrollTop: actual.scrollTop + 4 }),
    () => ({ id: 'scroll-99' }), () => ({ connected: false }), () => ({ clientHeight: 0 }),
    () => ({ className: 'replacement' }), () => ({ document: true }),
  ]) {
    const f = fixture({ readbackChange });
    await assert.rejects(f.run(570));
    assert.equal(f.calls.wheels.length, 1);
    assert.equal(f.evidence.nativeWheel.samples[0].readbackChecked, false);
  }
});

test('input and bounded-wait failures preserve the original error without retries', async () => {
  for (const stage of ['inputError', 'waitError']) {
    const original = Error(`Controlled ${stage}`), f = fixture({ [stage]: original });
    await assert.rejects(f.run(570), error => error === original);
    assert.equal(f.calls.wheels.length, 1);
    assert.equal(f.evidence.nativeWheel.samples[0].readbackChecked, false);
    assert.equal(f.evidence.nativeWheel.samples[0].inputDispatched, stage === 'waitError');
  }
});

test('a caller may omit the diagnostic phase callback without changing native input', async () => {
  const f = fixture();
  const actual = await scrollMarkedGalaxyWithWheel({ page: f.page, area: f.area, top: 570, evidence: f.evidence });
  assert.equal(actual.scrollTop, 570); assert.equal(f.calls.wheels.length, 1);
});

async function completeEvidence() {
  const f = fixture({ width: 844, height: 300, contentHeight: 1000, initialTop: 100 });
  f.evidence.view = 'galaxy';
  await scanMarkedScrollArea({ page: f.page, area: f.area, evidence: f.evidence,
    onStep: () => {}, moveScroll: scrollMarkedGalaxyWithWheel,
    inspect: async (_index, top) => assert.equal(f.offset(), top),
    captureBottom: async () => assert.equal(f.offset(), 700),
  });
  return JSON.parse(JSON.stringify(f.evidence));
}

test('complete native input evidence is bound to every independently observed scan sample and reset', async () => {
  const evidence = await completeEvidence();
  assert.equal(requireNativeWheelEvidence(evidence), evidence);
  assert.deepEqual(evidence.nativeWheel.samples.map(sample => sample.requestedTop), [...evidence.positions, 0]);
  assert.equal(evidence.nativeWheel.samples[0].initialTop, evidence.measured.scrollTop);
});

test('missing or extra native requests cannot pass as one input per position and reset', async () => {
  for (const mutate of [e => { delete e.nativeWheel; }, e => { e.nativeWheel.samples.splice(1, 1); },
    e => { e.nativeWheel.samples.push(structuredClone(e.nativeWheel.samples[0])); },
    e => { e.nativeWheel.samples.pop(); },
  ]) {
    const evidence = await completeEvidence(); mutate(evidence);
    assert.throws(() => requireNativeWheelEvidence(evidence), /missing|Exactly one/);
  }
});

test('false input/hit flags and a skipped or misplaced reset remain explicit failures', async () => {
  for (const mutate of [
    e => { e.nativeWheel.samples[0].inputDispatched = false; },
    e => { e.nativeWheel.samples[0].readbackChecked = false; },
    e => { e.nativeWheel.samples[0].hitPoint.unobscured = false; },
    e => { e.nativeWheel.samples[0].hitPoint.hitWithinTarget = false; },
    e => { e.nativeWheel.samples[0].hitPoint.targetConnected = false; },
    e => { e.nativeWheel.samples[0].hitPoint.x = NaN; },
    e => { e.nativeWheel.samples[0].hitPoint.y = -1; },
    e => { e.nativeWheel.samples[0].reset = true; },
    e => { e.nativeWheel.samples.at(-1).reset = false; },
    e => { e.nativeWheel.touchGestureVerified = true; },
    e => { e.nativeWheel.method = 'direct DOM scroll'; },
  ]) {
    const evidence = await completeEvidence(); mutate(evidence);
    assert.throws(() => requireNativeWheelEvidence(evidence));
  }
});

test('wrong deltas, offset discontinuities and clamped native receipts cannot borrow successful scan evidence', async () => {
  for (const mutate of [
    e => { e.nativeWheel.samples[0].deltaY += 1; },
    e => { e.nativeWheel.samples[0].initialTop += 5; e.nativeWheel.samples[0].deltaY -= 5; },
    e => { e.nativeWheel.samples[1].initialTop += 5; e.nativeWheel.samples[1].deltaY -= 5; },
    e => { e.nativeWheel.samples[1].actualTop -= 5; },
    e => { e.nativeWheel.samples[0].actualTop = null; },
    e => { e.nativeWheel.samples[0].requestedTop += 5; },
    e => { e.nativeWheel.samples.at(-1).actualTop = 5; },
  ]) {
    const evidence = await completeEvidence(); mutate(evidence);
    assert.throws(() => requireNativeWheelEvidence(evidence));
  }
});

test('native receipt validation requires the actual completed Galaxy scan, including its end capture and reset', async () => {
  for (const mutate of [
    e => { e.view = 'legal-terms'; },
    e => { e.completed = false; },
    e => { e.samples[1].layoutChecked = false; },
    e => { e.bottomCaptured = false; },
    e => { delete e.reset; },
  ]) {
    const evidence = await completeEvidence(); mutate(evidence);
    assert.throws(() => requireNativeWheelEvidence(evidence));
  }
});
