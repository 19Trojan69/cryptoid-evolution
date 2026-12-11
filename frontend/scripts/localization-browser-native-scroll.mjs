import assert from 'node:assert/strict';
import { readMarkedScroll, requireScrollReadback, requireCompletedScrollScan } from './localization-browser-scroll.mjs';

/** Bind every native input receipt to the independently validated scan and reset. */
export function requireNativeWheelEvidence(evidence) {
  requireCompletedScrollScan(evidence);
  assert.equal(evidence.view, 'galaxy', 'Native Galaxy input evidence belongs to a different view');
  assert.equal(evidence.measured.className, 'galaxy-scroll');
  assert.equal(evidence.measured.document, false);
  const wheel = evidence.nativeWheel;
  assert.ok(wheel && typeof wheel === 'object', 'Native wheel input evidence is missing');
  assert.equal(wheel.method, 'Playwright native mouse wheel');
  assert.equal(wheel.touchGestureVerified, false, 'Mouse wheel evidence cannot claim a touch gesture');
  const positions = [...evidence.positions, 0];
  assert.ok(Array.isArray(wheel.samples) && wheel.samples.length === positions.length,
    'Exactly one native input receipt is required per planned position and reset');
  let previousTop = evidence.measured.scrollTop;
  for (const [index, top] of positions.entries()) {
    const sample = wheel.samples[index], reset = index === positions.length - 1;
    assert.ok(sample && typeof sample === 'object', 'Native input receipt is missing');
    assert.equal(sample.requestedTop, top, 'Native input receipt differs from its planned position');
    assert.equal(sample.reset, reset, 'Native reset receipt is missing or misplaced');
    assert.equal(sample.inputDispatched, true, 'Native input was not dispatched');
    assert.equal(sample.readbackChecked, true, 'Native input lacks a validated actual readback');
    for (const field of ['requestedTop', 'initialTop', 'deltaY', 'actualTop'])
      assert.ok(Number.isFinite(sample[field]), `Native input ${field} is not finite`);
    requireScrollReadback({ ...evidence.measured, scrollTop: sample.initialTop }, { id: evidence.id });
    assert.ok(Math.abs(sample.initialTop - previousTop) <= 1, 'Native input offset chain is discontinuous');
    assert.equal(sample.deltaY, top - sample.initialTop, 'Native input delta differs from the observed target distance');
    const actual = reset ? evidence.reset : evidence.samples[index].readback;
    requireScrollReadback(actual, { id: evidence.id, top });
    assert.ok(Math.abs(sample.actualTop - top) <= 1
      && Math.abs(sample.actualTop - actual.scrollTop) <= 1,
    'Native input receipt does not match its validated scan readback');
    const hit = sample.hitPoint;
    assert.ok(hit && Number.isFinite(hit.x) && Number.isFinite(hit.y) && hit.x >= 0 && hit.y >= 0
      && hit.unobscured === true && hit.hitWithinTarget === true && hit.targetConnected === true,
    'Native input lacks an observed connected unobscured target hit');
    previousTop = actual.scrollTop;
  }
  return evidence;
}

// Native browser input for the actual Galaxy container; no synchronous DOM setter.
export async function scrollMarkedGalaxyWithWheel({ page, area, top, evidence, reset = false, onPhase = () => {} }) {
  onPhase('native-wheel-read-before');
  const before = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id }), { id: area.id });
  assert.ok(Number.isFinite(top) && top >= 0 && top <= before.scrollHeight - before.clientHeight + 1,
    'Native wheel target must remain inside the actual scroll range');
  assert.equal(before.className, 'galaxy-scroll');
  assert.equal(before.document, false);
  evidence.nativeWheel ??= { method: 'Playwright native mouse wheel', touchGestureVerified: false, samples: [] };
  const sample = { requestedTop: top, initialTop: before.scrollTop, deltaY: top - before.scrollTop,
    reset, inputDispatched: false, actualTop: null, readbackChecked: false };
  evidence.nativeWheel.samples.push(sample);
  onPhase('native-wheel-hit-target');
  sample.hitPoint = await page.evaluate(({ id }) => {
    const node = document.querySelector('[data-localization-scroll="' + id + '"]');
    if (!node || !node.isConnected || node.className !== 'galaxy-scroll') throw Error('Native wheel target is missing or changed');
    const box = node.getBoundingClientRect();
    const left = Math.max(0, box.left + node.clientLeft), top = Math.max(0, box.top + node.clientTop);
    const right = Math.min(innerWidth, box.left + node.clientLeft + node.clientWidth);
    const bottom = Math.min(innerHeight, box.top + node.clientTop + node.clientHeight);
    if (right - left <= 2 || bottom - top <= 2) throw Error('Native wheel target is not in the viewport');
    const x = left + Math.min(12, (right - left) / 2), y = (top + bottom) / 2;
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit !== node && !node.contains(hit)) throw Error('Native wheel target is obscured');
    return { x, y, unobscured: true, hitWithinTarget: true, targetConnected: node.isConnected };
  }, { id: area.id });
  onPhase('native-wheel-move-pointer');
  await page.mouse.move(sample.hitPoint.x, sample.hitPoint.y);
  onPhase('native-wheel-input');
  await page.mouse.wheel(0, sample.deltaY);
  sample.inputDispatched = true;
  onPhase('native-wheel-wait-scroll');
  await page.waitForFunction(({ id, top }) => {
    const node = document.querySelector('[data-localization-scroll="' + id + '"]');
    if (!node || !node.isConnected || node.className !== 'galaxy-scroll') throw Error('Native wheel target disconnected or changed');
    if (!Number.isFinite(node.scrollTop)) throw Error('Native wheel scroll offset is not finite');
    return Math.abs(node.scrollTop - top) <= 1;
  }, { id: area.id, top }, { timeout: 5000 });
  onPhase('native-wheel-readback');
  const actual = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id }), { id: area.id, top });
  assert.equal(actual.className, 'galaxy-scroll');
  assert.equal(actual.document, false);
  sample.actualTop = actual.scrollTop; sample.readbackChecked = true;
  return actual;
}
