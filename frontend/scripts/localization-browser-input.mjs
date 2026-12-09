import assert from 'node:assert/strict';

/** Runs in the page. Never scroll the document or invoke DOM click(). */
export function inspectNativeDialogTarget(element, { scroll = false } = {}) {
  const dialog = element.closest('dialog[open]');
  const rect = node => {
    const box = node.getBoundingClientRect();
    return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
  };
  const documentBefore = { x: scrollX, y: scrollY }, scrolled = [];
  if (!dialog || !dialog.matches(':modal')) return { modal: false, documentBefore, documentAfter: documentBefore };
  if (scroll) {
    // Playwright scrollIntoViewIfNeeded can change WebKit's modal hit target
    // even when its bounds do not move. Move only actual inner scroll ranges.
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent), bounds = rect(parent), target = rect(element);
      const before = { x: parent.scrollLeft, y: parent.scrollTop };
      for (const [axis, overflow, start, end, first, last, maximum] of [
        ['x', style.overflowX, Math.max(0, bounds.left + parent.clientLeft),
          Math.min(innerWidth, bounds.left + parent.clientLeft + parent.clientWidth), target.left, target.right,
          parent.scrollWidth - parent.clientWidth],
        ['y', style.overflowY, Math.max(0, bounds.top + parent.clientTop),
          Math.min(innerHeight, bounds.top + parent.clientTop + parent.clientHeight), target.top, target.bottom,
          parent.scrollHeight - parent.clientHeight],
      ]) {
        if (!['auto', 'scroll'].includes(overflow) || maximum <= 1 || end <= start
          || first >= start - 1 && last <= end + 1) continue;
        const offset = (first + last - start - end) / 2;
        const current = axis === 'x' ? parent.scrollLeft : parent.scrollTop;
        parent.scrollTo({ [axis === 'x' ? 'left' : 'top']: Math.max(0, Math.min(maximum, current + offset)), behavior: 'instant' });
      }
      if (before.x !== parent.scrollLeft || before.y !== parent.scrollTop)
        scrolled.push({ tag: parent.tagName, className: String(parent.className), before, after: { x: parent.scrollLeft, y: parent.scrollTop } });
      if (parent === dialog) break;
    }
  }
  const target = rect(element), clipping = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  let visible = element.isConnected && target.width > 0 && target.height > 0;
  for (let parent = element; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent), bounds = rect(parent);
    visible &&= style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0 && !parent.inert;
    if (parent !== element) {
      if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX)) {
        clipping.left = Math.max(clipping.left, bounds.left + parent.clientLeft);
        clipping.right = Math.min(clipping.right, bounds.left + parent.clientLeft + parent.clientWidth);
      }
      if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowY)) {
        clipping.top = Math.max(clipping.top, bounds.top + parent.clientTop);
        clipping.bottom = Math.min(clipping.bottom, bounds.top + parent.clientTop + parent.clientHeight);
      }
    }
    // A showModal dialog is in the top layer, outside document ancestor clipping.
    if (parent === dialog) break;
  }
  const point = { x: (target.left + target.right) / 2, y: (target.top + target.bottom) / 2 };
  const hit = document.elementFromPoint(point.x, point.y);
  return { modal: dialog.matches(':modal'), open: dialog.open, visible,
    disabled: element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true',
    fullyVisible: target.left >= clipping.left - 1 && target.right <= clipping.right + 1
      && target.top >= clipping.top - 1 && target.bottom <= clipping.bottom + 1,
    hitWithinTarget: hit === element || element.contains(hit), point, target, clipping, scrolled,
    hit: hit ? { tag: hit.tagName, className: String(hit.className) } : null,
    documentBefore, documentAfter: { x: scrollX, y: scrollY } };
}

export function requireNativeDialogTarget(state) {
  assert.equal(state.modal, true, 'Pointer target must be in an actual modal dialog');
  assert.equal(state.open, true, 'Pointer dialog must be open');
  assert.equal(state.visible, true, 'Pointer target must be painted');
  assert.equal(state.disabled, false, 'Pointer target must be enabled');
  assert.equal(state.fullyVisible, true, 'Pointer target must fit the viewport and every native dialog clip');
  assert.equal(state.hitWithinTarget, true, `Pointer target is obscured: ${JSON.stringify(state.hit)}`);
  assert.deepEqual(state.documentAfter, state.documentBefore, 'Only inner dialog scroll ranges may move');
  assert.ok(Number.isFinite(state.point?.x) && Number.isFinite(state.point?.y));
}

/** Real native pointer input, with no force click, DOM click, or implicit scroll. */
export async function nativeDialogClick(page, locator) {
  await locator.waitFor({ state: 'visible' });
  const prepared = await locator.evaluate(inspectNativeDialogTarget, { scroll: true });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const before = await locator.evaluate(inspectNativeDialogTarget);
  requireNativeDialogTarget(before);
  assert.deepEqual(prepared.documentAfter, prepared.documentBefore, 'Dialog preparation must not scroll the document');
  assert.deepEqual(before.documentBefore, prepared.documentBefore, 'Document must remain at its initial position between dialog measurements');
  await page.mouse.move(before.point.x, before.point.y);
  const fresh = await locator.evaluate(inspectNativeDialogTarget);
  requireNativeDialogTarget(fresh);
  assert.deepEqual(fresh.documentBefore, prepared.documentBefore, 'Pointer hover must not scroll the document');
  const documentBeforeNativeClick = await locator.evaluate(element => {
    const events = [], listener = event => events.push({ type: event.type, trusted: event.isTrusted,
      x: event.clientX, y: event.clientY, button: event.button });
    for (const type of ['pointerdown', 'mousedown', 'click']) element.addEventListener(type, listener, { capture: true });
    window.localizationNativePointerCapture = { element, events, listener };
    return { x: scrollX, y: scrollY };
  });
  let captured;
  try {
    assert.deepEqual(documentBeforeNativeClick, prepared.documentBefore, 'Document position must remain fixed immediately before native pointer input');
    await page.mouse.click(fresh.point.x, fresh.point.y);
  }
  finally {
    captured = await page.evaluate(() => {
      const capture = window.localizationNativePointerCapture;
      for (const type of ['pointerdown', 'mousedown', 'click']) capture.element.removeEventListener(type, capture.listener, { capture: true });
      delete window.localizationNativePointerCapture;
      return { events: capture.events, documentAfterClick: { x: scrollX, y: scrollY } };
    });
  }
  const { events, documentAfterClick } = captured;
  // Closing a modal may legitimately restore focus or change the app view.
  // Record that resulting document position separately from our pre-click proof.
  const postClickDocumentMoved = documentAfterClick.x !== prepared.documentBefore.x
    || documentAfterClick.y !== prepared.documentBefore.y;
  assert.ok(events.some(event => event.type === 'click' && event.trusted && event.button === 0),
    'The actual native pointer click must reach the inspected dialog target');
  return { method: 'native-pointer', implicitPageScrollBeforeClick: false, prepared, before, fresh,
    documentBeforeNativeClick, documentAfterClick, postClickDocumentMoved, events };
}
