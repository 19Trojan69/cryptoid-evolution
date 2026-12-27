import assert from 'node:assert/strict';

export const settingsLanguageTarget = '#home-settings-language .language-change';

/** Runs in the page. Read every ancestor through HTML; ARIA dialogs are not a top layer. */
export function inspectAriaSettingsTarget({ arm = false } = {}) {
  const selector = '#home-settings-language .language-change';
  const element = document.querySelector(selector);
  if (!element) return { selector, connected: false };
  const identity = node => node ? { tag: node.tagName, id: node.id, className: String(node.className) } : null;
  const rect = node => {
    const box = node.getBoundingClientRect();
    return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
  };
  const overlay = element.closest('.system-menu-overlay[role="dialog"][aria-modal="true"]');
  const panel = element.closest('.system-menu-panel');
  const ancestors = [];
  for (let node = element; node; node = node.parentElement) {
    const style = getComputedStyle(node), bounds = rect(node);
    ancestors.push({ ...identity(node), bounds, connected: node.isConnected,
      painted: style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0
        && style.contentVisibility !== 'hidden' && !node.hidden,
      inert: node.inert === true, disabled: node.matches(':disabled') || node.getAttribute('aria-disabled') === 'true',
      overflowX: style.overflowX, overflowY: style.overflowY,
      clientLeft: node.clientLeft, clientTop: node.clientTop, clientWidth: node.clientWidth, clientHeight: node.clientHeight,
    });
  }
  const target = rect(element), point = { x: (target.left + target.right) / 2, y: (target.top + target.bottom) / 2 };
  const hit = document.elementFromPoint(point.x, point.y);
  const state = { selector, connected: element.isConnected, hovered: element.matches(':hover'), ariaModal: Boolean(overlay && panel && overlay.contains(panel)),
    nativeModal: Boolean(element.closest('dialog:modal')), target, point,
    viewport: { width: innerWidth, height: innerHeight }, document: { x: scrollX, y: scrollY },
    panel: panel ? { ...identity(panel), bounds: rect(panel), x: panel.scrollLeft, y: panel.scrollTop,
      width: panel.clientWidth, height: panel.clientHeight, contentWidth: panel.scrollWidth, contentHeight: panel.scrollHeight } : null,
    activeElement: identity(document.activeElement), ancestors,
    reachesDocumentElement: ancestors.at(-1)?.tag === 'HTML', hitWithinTarget: hit === element || element.contains(hit), hit: identity(hit),
  };
  if (arm) {
    if (window.localizationAriaPointerCapture) throw Error('ARIA pointer capture already active');
    const events = [], listener = event => events.push({ type: event.type, trusted: event.isTrusted,
      x: event.clientX, y: event.clientY, button: event.button });
    for (const type of ['pointerdown', 'mousedown', 'click']) element.addEventListener(type, listener, { capture: true });
    window.localizationAriaPointerCapture = { element, events, listener };
  }
  return state;
}

export function collectAriaPointerReceipt() {
  const capture = window.localizationAriaPointerCapture;
  if (!capture) throw Error('ARIA pointer capture missing');
  for (const type of ['pointerdown', 'mousedown', 'click']) capture.element.removeEventListener(type, capture.listener, { capture: true });
  delete window.localizationAriaPointerCapture;
  return { events: capture.events, documentAfterClick: { x: scrollX, y: scrollY } };
}

export function armAriaParkingReceipt() {
  const element = document.querySelector('#home-settings-language .language-change');
  if (!element?.isConnected) throw Error('ARIA parking target is missing or disconnected');
  if (window.localizationAriaParkingCapture) throw Error('ARIA parking capture already active');
  const events = [], listener = event => events.push({ type: event.type, trusted: event.isTrusted,
    x: event.clientX, y: event.clientY, insideTarget: event.target === element || element.contains(event.target) });
  document.addEventListener('pointermove', listener, { capture: true });
  window.localizationAriaParkingCapture = { events, listener };
}

export function collectAriaParkingReceipt() {
  const capture = window.localizationAriaParkingCapture;
  if (!capture) throw Error('ARIA parking capture missing');
  document.removeEventListener('pointermove', capture.listener, { capture: true });
  delete window.localizationAriaParkingCapture;
  return { events: capture.events, documentAfterMove: { x: scrollX, y: scrollY } };
}

/** Runs in the page; let the real finite hover transitions finish naturally. */
export async function waitForAriaSettingsTransitions() {
  const selector = '#home-settings-language .language-change';
  const element = document.querySelector(selector);
  if (!element?.isConnected) throw Error('ARIA hover target is missing or disconnected');
  // Flush the actual :hover style before enumerating its CSS transitions.
  element.getBoundingClientRect();
  const pending = () => element.getAnimations().filter(animation => animation.playState !== 'finished'
    && animation.playState !== 'idle' && Number.isFinite(animation.effect?.getComputedTiming().endTime));
  const animations = pending();
  const observed = animations.map(animation => ({ property: animation.transitionProperty ?? null,
    playState: animation.playState, endTime: animation.effect.getComputedTiming().endTime }));
  await Promise.all(animations.map(animation => animation.finished));
  if (!element.isConnected || document.querySelector(selector) !== element) throw Error('ARIA hover target changed while its transitions completed');
  if (pending().length) throw Error('ARIA target still has an unfinished finite transition');
  return { observed, completed: animations.length, unfinished: 0 };
}

const finite = value => typeof value === 'number' && Number.isFinite(value);
const rectangle = value => value && ['left', 'top', 'right', 'bottom', 'width', 'height'].every(key => finite(value[key]))
  && value.width > 0 && value.height > 0 && Math.abs(value.right - value.left - value.width) <= 1
  && Math.abs(value.bottom - value.top - value.height) <= 1;
const position = value => value && finite(value.x) && finite(value.y);

/** Recompute clipping from measurements, including ancestors outside the ARIA overlay. */
export function requireAriaSettingsTarget(state) {
  assert.equal(state?.selector, settingsLanguageTarget, 'The actual settings language button is required');
  assert.equal(state.connected, true, 'ARIA pointer target must be connected');
  assert.equal(state.ariaModal, true, 'ARIA pointer target must belong to the actual settings overlay');
  assert.equal(state.nativeModal, false, 'ARIA settings proof cannot substitute for a native modal');
  assert.ok(rectangle(state.target) && position(state.document), 'Invalid ARIA target or document geometry');
  assert.ok(finite(state.viewport?.width) && state.viewport.width > 0 && finite(state.viewport?.height) && state.viewport.height > 0);
  assert.ok(Array.isArray(state.ancestors) && state.ancestors.length >= 4 && state.reachesDocumentElement === true
    && state.ancestors.at(-1).tag === 'HTML', 'All ARIA target ancestors through HTML must be inspected');
  const clipping = { left: 0, top: 0, right: state.viewport.width, bottom: state.viewport.height };
  for (const [index, ancestor] of state.ancestors.entries()) {
    assert.equal(ancestor.connected, true, 'ARIA target ancestor must be connected');
    assert.equal(ancestor.painted, true, 'ARIA target and all ancestors must be painted');
    assert.equal(ancestor.inert, false, 'ARIA pointer target cannot be inert');
    assert.equal(ancestor.disabled, false, 'ARIA pointer target must be enabled');
    assert.ok(rectangle(ancestor.bounds), 'ARIA ancestor geometry is invalid');
    assert.ok(['clientLeft', 'clientTop', 'clientWidth', 'clientHeight'].every(key => finite(ancestor[key]) && ancestor[key] >= 0));
    if (index === 0) continue;
    if (['hidden', 'clip', 'auto', 'scroll'].includes(ancestor.overflowX)) {
      clipping.left = Math.max(clipping.left, ancestor.bounds.left + ancestor.clientLeft);
      clipping.right = Math.min(clipping.right, ancestor.bounds.left + ancestor.clientLeft + ancestor.clientWidth);
    }
    if (['hidden', 'clip', 'auto', 'scroll'].includes(ancestor.overflowY)) {
      clipping.top = Math.max(clipping.top, ancestor.bounds.top + ancestor.clientTop);
      clipping.bottom = Math.min(clipping.bottom, ancestor.bounds.top + ancestor.clientTop + ancestor.clientHeight);
    }
  }
  assert.ok(state.target.left >= clipping.left - 1 && state.target.right <= clipping.right + 1
    && state.target.top >= clipping.top - 1 && state.target.bottom <= clipping.bottom + 1,
  'ARIA pointer target must fit the viewport and every ancestor clip');
  assert.equal(state.hitWithinTarget, true, `ARIA pointer target is obscured: ${JSON.stringify(state.hit)}`);
  assert.ok(position(state.point) && Math.abs(state.point.x - (state.target.left + state.target.right) / 2) <= 0.5
    && Math.abs(state.point.y - (state.target.top + state.target.bottom) / 2) <= 0.5, 'Invalid ARIA pointer coordinates');
  const panel = state.panel;
  assert.ok(panel && panel.className.split(/\s+/).includes('system-menu-panel') && rectangle(panel.bounds)
    && ['x', 'y', 'width', 'height', 'contentWidth', 'contentHeight'].every(key => finite(panel[key]))
    && panel.width > 0 && panel.height > 0 && panel.contentWidth >= panel.width && panel.contentHeight >= panel.height,
  'Actual settings panel scroll geometry is required');
  return clipping;
}

function requireFixedAriaScroll(previous, current) {
  requireAriaSettingsTarget(previous); requireAriaSettingsTarget(current);
  assert.deepEqual(current.viewport, previous.viewport, 'ARIA pointer preparation must preserve the viewport');
  assert.deepEqual(current.document, previous.document, 'ARIA pointer preparation must preserve document position');
  assert.equal(current.panel.x, previous.panel.x, 'ARIA settings panel must stop scrolling before input');
  assert.equal(current.panel.y, previous.panel.y, 'ARIA settings panel must stop scrolling before input');
}

export function requireStableAriaSettingsTarget(previous, current) {
  requireFixedAriaScroll(previous, current);
  assert.ok(['left', 'top', 'right', 'bottom'].every(key => Math.abs(current.target[key] - previous.target[key]) <= 0.5),
    'ARIA pointer target moved between observations');
}

const outsideTarget = (point, state) => position(point) && point.x > 0 && point.x < state.viewport.width
  && point.y > 0 && point.y < state.viewport.height
  && (point.x < state.target.left || point.x > state.target.right || point.y < state.target.top || point.y > state.target.bottom);

function requireAriaParkingEvidence(parking) {
  assert.equal(parking?.method, 'native-pointer-move', 'Native pointer parking evidence is required');
  requireFixedAriaScroll(parking.before, parking.after);
  assert.deepEqual(parking.after.viewport, parking.before.viewport, 'Parking must preserve the actual viewport');
  for (const state of [parking.before, parking.after]) {
    assert.equal(state.activeElement?.id, 'home-settings-language', 'Parking must preserve production section focus');
    assert.ok(outsideTarget(parking.point, state), 'Parking point must be inside the viewport and outside the actual target');
  }
  assert.equal(parking.after.hovered, false, 'Native pointer parking must clear target hover before measuring stability');
  const events = parking.receipt?.events;
  // WebKit can first report the old hovered position when a newly opened
  // control lies under the pointer. Allow only that initial, geometrically
  // verified exit; after the first outside event, re-entry is forbidden.
  // Every event must still be trusted and the last must reach the destination.
  let exited = false;
  const validParkingMove = event => {
    if (event.type !== 'pointermove' || event.trusted !== true || !position(event)) return false;
    if (event.insideTarget === false) { exited = true; return true; }
    const bounds = parking.before.target;
    return event.insideTarget === true && !exited && parking.before.hovered === true
      && event.x >= bounds.left && event.x <= bounds.right
      && event.y >= bounds.top && event.y <= bounds.bottom;
  };
  assert.ok(Array.isArray(events) && events.length > 0 && events.every(event => event.type === 'pointermove'
    && validParkingMove(event)) && exited && events.at(-1).insideTarget === false
    && Math.abs(events.at(-1).x - parking.point.x) <= 0.5 && Math.abs(events.at(-1).y - parking.point.y) <= 0.5,
  'Trusted native pointer movement must reach the measured parking point outside the target');
  assert.deepEqual(parking.receipt.documentAfterMove, parking.before.document, 'Pointer parking must preserve document position');
}

export function requireAriaSettingsClickEvidence(evidence) {
  assert.equal(evidence?.method, 'native-pointer');
  assert.equal(evidence.implicitScroll, false);
  requireAriaParkingEvidence(evidence.parking);
  requireStableAriaSettingsTarget(evidence.parking.after, evidence.prepared);
  assert.equal(evidence.prepared.hovered, false, 'Initial stability measurements require the parked native pointer');
  assert.equal(evidence.settled.hovered, false, 'The target must stay unhovered while the pointer is parked');
  assert.equal(evidence.prepared?.activeElement?.id, 'home-settings-language', 'Production section scroll/focus completion is required');
  // The original CSS intentionally raises this button 1px on hover. Preserve
  // that effect, then require its own stable observations before pointer down.
  requireFixedAriaScroll(evidence.settled, evidence.hovered);
  for (const [previous, current] of [[evidence.prepared, evidence.settled], [evidence.hovered, evidence.hoverSettled], [evidence.hoverSettled, evidence.armed]])
    requireStableAriaSettingsTarget(previous, current);
  const events = evidence.receipt?.events;
  assert.ok(Array.isArray(events) && events.length === 3 && ['pointerdown', 'mousedown', 'click'].every((type, index) => {
    const event = events[index];
    return event.type === type && event.trusted === true && event.button === 0 && position(event)
      && Math.abs(event.x - evidence.armed.point.x) <= 1 && Math.abs(event.y - evidence.armed.point.y) <= 1;
  }), 'Trusted native pointerdown, mousedown and click must reach the actual ARIA target');
  assert.deepEqual(evidence.receipt.documentAfterClick, evidence.prepared.document,
    'Opening the language picker must preserve the document offset');
}

/** No DOM click, force option, implicit scroll, or relaxation of native-dialog checks. */
export async function nativeAriaSettingsClick(page, { onStep = () => {}, evidence = {} } = {}) {
  Object.assign(evidence, { method: 'native-pointer', implicitScroll: false });
  // A new Settings button can appear beneath the old pointer. With reduced
  // motion its deferred :hover update has no Animation to await. First validate
  // the real control, then move the native pointer outside it before observing.
  evidence.parking = { method: 'native-pointer-move' };
  onStep('park-measure');
  evidence.parking.before = await page.evaluate(inspectAriaSettingsTarget);
  requireAriaSettingsTarget(evidence.parking.before);
  assert.equal(evidence.parking.before.activeElement?.id, 'home-settings-language', 'Production language section must receive focus before pointer preparation');
  const { width, height } = evidence.parking.before.viewport;
  evidence.parking.point = [{ x: 1, y: 1 }, { x: width - 1, y: 1 }, { x: 1, y: height - 1 }, { x: width - 1, y: height - 1 }]
    .find(point => outsideTarget(point, evidence.parking.before));
  assert.ok(evidence.parking.point, 'No inspected viewport corner lies outside the actual target');
  onStep('park-arm', evidence.parking.before);
  await page.evaluate(armAriaParkingReceipt);
  let parkingError;
  try {
    onStep('park-native-move', evidence.parking.before);
    await page.mouse.move(evidence.parking.point.x, evidence.parking.point.y);
  } catch (error) { parkingError = error; }
  try {
    onStep('park-native-receipt', evidence.parking.before);
  } catch (error) { parkingError ??= error; }
  try {
    evidence.parking.receipt = await page.evaluate(collectAriaParkingReceipt);
  } catch (error) {
    if (!parkingError) throw error;
    evidence.parking.receiptError = String(error);
  }
  if (parkingError) throw parkingError;
  onStep('park-settle', evidence.parking.before);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  onStep('finish-initial-transitions');
  evidence.initialTransitions = await page.evaluate(waitForAriaSettingsTransitions);
  onStep('park-settle-transitions', evidence.parking.before);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  onStep('park-measure-settled', evidence.parking.before);
  evidence.parking.after = await page.evaluate(inspectAriaSettingsTarget);
  requireAriaParkingEvidence(evidence.parking);
  onStep('measure');
  evidence.prepared = await page.evaluate(inspectAriaSettingsTarget);
  requireStableAriaSettingsTarget(evidence.parking.after, evidence.prepared);
  assert.equal(evidence.prepared.hovered, false, 'Initial stability measurements require the parked native pointer');
  assert.equal(evidence.prepared.activeElement?.id, 'home-settings-language', 'Production language section must receive focus before pointer preparation');
  onStep('settle', evidence.prepared);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  onStep('measure-settled', evidence.prepared);
  evidence.settled = await page.evaluate(inspectAriaSettingsTarget);
  requireStableAriaSettingsTarget(evidence.prepared, evidence.settled);
  assert.equal(evidence.settled.hovered, false, 'The target must stay unhovered while the pointer is parked');
  onStep('hover', evidence.settled);
  await page.mouse.move(evidence.settled.point.x, evidence.settled.point.y);
  onStep('finish-hover-transitions', evidence.settled);
  evidence.hoverTransitions = await page.evaluate(waitForAriaSettingsTransitions);
  onStep('measure-hover', evidence.settled);
  evidence.hovered = await page.evaluate(inspectAriaSettingsTarget);
  requireFixedAriaScroll(evidence.settled, evidence.hovered);
  onStep('settle-hover', evidence.hovered);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  onStep('measure-hover-settled', evidence.hovered);
  evidence.hoverSettled = await page.evaluate(inspectAriaSettingsTarget);
  requireStableAriaSettingsTarget(evidence.hovered, evidence.hoverSettled);
  onStep('arm', evidence.hoverSettled);
  evidence.armed = await page.evaluate(inspectAriaSettingsTarget, { arm: true });
  let inputError;
  try {
    requireStableAriaSettingsTarget(evidence.hoverSettled, evidence.armed);
    onStep('native-click', evidence.armed);
    await page.mouse.click(evidence.armed.point.x, evidence.armed.point.y);
  } catch (error) { inputError = error; }
  try {
    onStep('native-receipt', evidence.armed);
  } catch (error) { inputError ??= error; }
  try {
    evidence.receipt = await page.evaluate(collectAriaPointerReceipt);
  } catch (error) {
    if (!inputError) throw error;
    evidence.receiptError = String(error);
  }
  if (inputError) throw inputError;
  requireAriaSettingsClickEvidence(evidence);
  onStep('verified', evidence.armed);
  return evidence;
}
