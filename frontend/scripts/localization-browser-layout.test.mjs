import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { measureLayoutDom, measureBrowserLayout } from './localization-browser-layout.mjs';

function isolatedCandidate(candidate, calls) {
  const body = { textContent: 'Fixture text', querySelectorAll: () => [candidate] };
  const document = { body, documentElement: { scrollWidth: 844, lang: 'en' }, querySelectorAll: () => [] };
  const result = vm.runInNewContext(`(${measureLayoutDom.toString()})()`, {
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
  const evidence = {}, phases = [], calls = [];
  const expected = { issues: [], visibleTextElements: 3 };
  const page = { evaluate: async fn => {
    calls.push(fn);
    return fn === measureLayoutDom ? expected : undefined;
  } };
  assert.equal(await measureBrowserLayout(page, { evidence, onPhase: phase => phases.push(phase) }), expected);
  assert.deepEqual(phases, ['settle-fonts', 'settle-finite-transitions', 'settle-animation-frames', 'measurement', 'complete']);
  assert.equal(calls.length, 4);
  assert.equal(calls.at(-1), measureLayoutDom);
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
  const run = measureBrowserLayout({ evaluate: async () => {
    call++;
    return call === 2 ? pending : undefined;
  } }, { evidence, onPhase: phase => {
    phases.push(phase);
    if (phase === 'settle-finite-transitions') announce();
  } });
  await reached;
  assert.equal(evidence.layoutPhases.length, 2);
  assert.ok(evidence.layoutPhases[0].completedAt);
  assert.equal(evidence.layoutPhases[1].completedAt, undefined);
  assert.equal(evidence.layoutCompletedAt, undefined);
  release(Error('renderer call closed'));
  await assert.rejects(run, /renderer call closed/);
  assert.equal(call, 2);
  assert.deepEqual(phases, ['settle-fonts', 'settle-finite-transitions']);
  assert.equal(evidence.layoutCompletedAt, undefined);
  assert.ok(evidence.layoutFailedAt);
  assert.ok(evidence.layoutPhases[1].failedAt);
});

test('the exact DOM measurement failure retains all prior settlement timings', async () => {
  const evidence = {}, phases = [];
  const page = { evaluate: async fn => {
    if (fn === measureLayoutDom) throw Error('geometry call failed');
  } };
  await assert.rejects(measureBrowserLayout(page, { evidence, onPhase: phase => phases.push(phase) }), /geometry call failed/);
  assert.deepEqual(phases, ['settle-fonts', 'settle-finite-transitions', 'settle-animation-frames', 'measurement']);
  assert.equal(evidence.layoutCompletedAt, undefined);
  assert.ok(evidence.layoutFailedAt);
  assert.ok(evidence.layoutPhases.slice(0, 3).every(phase => phase.completedAt));
  assert.equal(evidence.layoutPhases[3].completedAt, undefined);
  assert.ok(evidence.layoutPhases[3].failedAt);
});
