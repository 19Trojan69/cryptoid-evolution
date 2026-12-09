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

/** Inspect every existing viewport interval, retaining native scroll-into-view. */
export async function scanMarkedScrollArea({ page, area, evidence, onStep, inspect, captureBottom, observe }) {
  const step = (operation, index = null, top = null) => onStep({ operation, index, top });
  step('read-area');
  const initial = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id }), area);
  Object.assign(evidence, { initial, samples: [], completed: false });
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
    const actual = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id, top }), { id: area.id, top });
    const sample = { index, requestedTop: top, actualTop: actual.scrollTop,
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
  step('reset-scroll', null, 0);
  evidence.reset = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id, top: 0 }), { id: area.id, top: 0 });
  evidence.completed = true;
}
