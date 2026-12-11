import assert from 'node:assert/strict';

/** Runs synchronously in the page; no per-step ElementHandle or renderer timer. */
export function readMarkedScroll({ id, top }) {
  if (typeof id !== 'string' || !/^scroll-\d+$/.test(id)) throw Error('Invalid marked scroll target');
  if (top !== undefined && (!Number.isFinite(top) || top < 0)) throw Error(`Invalid scroll offset for ${id}`);
  const node = document.querySelector(`[data-localization-scroll="${id}"]`);
  if (!node || !node.isConnected) throw Error(`Marked scroll target ${id} is missing or disconnected`);
  if (top !== undefined) node.scrollTop = top;
  if (!node.isConnected) throw Error(`Marked scroll target ${id} disconnected during scrolling`);
  return { id: node.getAttribute('data-localization-scroll'), elementId: node.id, tag: node.tagName,
    className: String(node.className), document: node === document.scrollingElement,
    insideDialog: Boolean(node.closest('dialog[open]')), connected: node.isConnected,
    scrollTop: node.scrollTop, clientHeight: node.clientHeight, scrollHeight: node.scrollHeight,
    clientWidth: node.clientWidth, scrollWidth: node.scrollWidth };
}

export function requireScrollReadback(value, { id, top } = {}) {
  assert.ok(value && value.connected === true && value.id === id, `${id}: connected marked target required`);
  assert.ok(typeof value.tag === 'string' && value.tag.length > 0 && typeof value.className === 'string'
    && typeof value.elementId === 'string' && typeof value.document === 'boolean' && typeof value.insideDialog === 'boolean',
  `${id}: scroll target identity is incomplete`);
  for (const field of ['scrollTop', 'clientHeight', 'scrollHeight', 'clientWidth', 'scrollWidth'])
    assert.ok(Number.isFinite(value[field]), `${id}: non-finite ${field}`);
  assert.ok(value.clientHeight > 0 && value.clientWidth > 0 && value.scrollHeight >= value.clientHeight
    && value.scrollWidth >= value.clientWidth, `${id}: invalid scroll dimensions`);
  const maximum = value.scrollHeight - value.clientHeight;
  assert.ok(value.scrollTop >= -1 && value.scrollTop <= maximum + 1, `${id}: scroll offset is outside the observed range`);
  if (top !== undefined) {
    assert.ok(Number.isFinite(top) && top >= 0 && top <= maximum + 1, `${id}: requested position is outside the observed range`);
    // Permit subpixel rounding, but never accept silent clamping as coverage
    // of a requested viewport that the browser did not actually reach.
    assert.ok(Math.abs(value.scrollTop - top) <= 1,
      `${id}: requested scroll ${top}, observed ${value.scrollTop} (maximum ${maximum})`);
  }
  return value;
}

export function scrollScanPositions(height, maximum) {
  assert.ok(Number.isFinite(height) && height > 0 && Number.isFinite(maximum) && maximum >= 0, 'Invalid scroll scan dimensions');
  const positions = [];
  // Keep the existing interval and final-endpoint algorithm exactly.
  for (let top = 0; top < maximum; top += Math.max(100, Math.floor(height * .8))) positions.push(top);
  positions.push(maximum);
  return positions;
}

/** Recompute complete coverage from observed positions, never from a pass flag alone. */
export function requireCompletedScrollScan(evidence) {
  assert.ok(evidence && typeof evidence === 'object', 'Scroll scan evidence is missing');
  const id = evidence.measured?.id;
  assert.ok(typeof id === 'string' && /^scroll-\d+$/.test(id), 'Scroll scan target identity is missing');
  assert.equal(evidence.id, id, 'Scroll scan identity differs from its observed target');
  const initial = requireScrollReadback(evidence.initial, { id });
  const measured = requireScrollReadback(evidence.measured, { id });
  const identity = value => [value.id, value.elementId, value.tag, value.className, value.document, value.insideDialog];
  assert.deepEqual(identity(initial), identity(measured), `${id}: scroll target identity changed`);
  assert.ok(Number.isFinite(evidence.height) && evidence.height > 0 && evidence.height === measured.clientHeight,
    `${id}: observed scan height is missing or changed`);
  const maximum = measured.scrollHeight - measured.clientHeight;
  assert.equal(evidence.maximum, maximum, `${id}: observed scroll endpoint differs from the plan`);
  const positions = scrollScanPositions(evidence.height, maximum);
  assert.deepEqual(evidence.positions, positions, `${id}: scan positions omit, duplicate or change an original interval`);
  assert.ok(Array.isArray(evidence.samples) && evidence.samples.length === positions.length,
    `${id}: every planned position needs one observed sample`);
  const dimensions = value => [value.clientHeight, value.scrollHeight, value.clientWidth, value.scrollWidth];
  for (const [index, top] of positions.entries()) {
    const sample = evidence.samples[index];
    assert.ok(sample && sample.index === index && sample.requestedTop === top,
      `${id}: sample index or requested position differs from the plan`);
    const readback = requireScrollReadback(sample.readback, { id, top });
    assert.deepEqual(identity(readback), identity(measured), `${id}: sample belongs to a different scroll target`);
    assert.deepEqual(dimensions(readback), dimensions(measured), `${id}: scroll dimensions changed during coverage`);
    assert.deepEqual(dimensions(sample), dimensions(readback), `${id}: sample dimensions differ from actual readback`);
    assert.equal(sample.actualTop, readback.scrollTop, `${id}: sample offset differs from actual readback`);
    assert.equal(sample.layoutChecked, true, `${id}: planned position lacks a completed layout inspection`);
  }
  assert.equal(evidence.bottomCaptured, true, `${id}: bottom capture did not complete`);
  const reset = requireScrollReadback(evidence.reset, { id, top: 0 });
  assert.deepEqual(identity(reset), identity(measured), `${id}: reset belongs to a different scroll target`);
  assert.deepEqual(dimensions(reset), dimensions(measured), `${id}: scroll dimensions changed before reset`);
  assert.equal(evidence.completed, true, `${id}: scroll scan did not complete`);
  return evidence;
}

/** Inspect every existing viewport interval, retaining native scroll-into-view. */
export async function scanMarkedScrollArea({ page, area, evidence, onStep, inspect, captureBottom, observe, moveScroll }) {
  assert.ok(moveScroll === undefined || typeof moveScroll === 'function', 'Invalid native scroll method');
  const step = (operation, index = null, top = null) => onStep({ operation, index, top });
  const move = async (top, reset = false, index = null) => {
    if (moveScroll) return requireScrollReadback(await moveScroll({ page, area, top, evidence, reset,
      onPhase: operation => step(operation, index, top) }), { id: area.id, top });
    const actual = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id, top }), { id: area.id, top });
    return actual;
  };
  step('read-area');
  const initial = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id }), area);
  Object.assign(evidence, { id: area.id, height: area.height, initial, samples: [], bottomCaptured: false, completed: false });
  if (!initial.document && !initial.insideDialog) {
    step('scroll-into-view');
    await page.locator(`[data-localization-scroll="${area.id}"]`).scrollIntoViewIfNeeded();
  }
  step('measure-range');
  const measured = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id }), area);
  const maximum = measured.scrollHeight - measured.clientHeight;
  const positions = scrollScanPositions(area.height, maximum);
  Object.assign(evidence, { measured, maximum, positions });
  for (const [index, top] of positions.entries()) {
    step('set-scroll', index, top);
    const actual = await move(top, false, index);
    const sample = { index, requestedTop: top, actualTop: actual.scrollTop, readback: actual,
      clientHeight: actual.clientHeight, scrollHeight: actual.scrollHeight,
      clientWidth: actual.clientWidth, scrollWidth: actual.scrollWidth, layoutChecked: false };
    evidence.samples.push(sample);
    step('layout', index, top);
    await inspect(index, top);
    sample.layoutChecked = true;
    if (observe) { step('observe', index, top); await observe(); }
  }
  step('capture-bottom', positions.length - 1, maximum);
  await captureBottom();
  evidence.bottomCaptured = true;
  step('reset-scroll', null, 0);
  evidence.reset = await move(0, true);
  evidence.completed = true;
  try { requireCompletedScrollScan(evidence); }
  catch (error) { evidence.completed = false; throw error; }
}
