import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectAriaSettingsTarget, nativeAriaSettingsClick, requireAriaSettingsClickEvidence, requireAriaSettingsTarget,
  requireStableAriaSettingsTarget } from './localization-browser-aria-input.mjs';
import { openProductionLanguagePicker, closeProductionLanguageSettings, productionLanguageSectionFocused,
  requireProductionLanguageRoute } from './localization-browser-language-route.mjs';

const box = (left = 0, top = 0, width = 500, height = 900) => ({ left, top, right: left + width, bottom: top + height, width, height });
async function withDom(run) {
  const names = ['document', 'window', 'scrollX', 'scrollY', 'innerWidth', 'innerHeight', 'getComputedStyle', 'requestAnimationFrame'];
  const saved = names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  const nodes = [];
  function node(tag, id, className, bounds = box()) {
    const item = { tagName: tag, id, className, bounds, isConnected: true, inert: false, hidden: false, disabled: false,
      parentElement: nodes.at(-1) ?? null, clientLeft: 0, clientTop: 0, clientWidth: bounds.width, clientHeight: bounds.height,
      scrollLeft: 0, scrollTop: 0, scrollWidth: bounds.width, scrollHeight: bounds.height,
      style: { display: 'block', visibility: 'visible', opacity: '1', contentVisibility: 'visible', overflowX: 'visible', overflowY: 'visible' },
      listeners: new Map(), getBoundingClientRect() { return this.bounds; }, getAnimations() { return []; }, matches() { return this.disabled; },
      getAttribute() { return null; }, addEventListener(type, listener) { this.listeners.set(type, listener); },
      removeEventListener(type) { this.listeners.delete(type); },
      contains(other) { for (let n = other; n; n = n.parentElement) if (n === this) return true; return false; },
      closest(selector) {
        for (let n = this; n; n = n.parentElement) {
          if (selector.startsWith('.system-menu-overlay') && n.className === 'system-menu-overlay') return n;
          if (selector === '.system-menu-panel' && n.className === 'system-menu-panel') return n;
        }
        return null;
      },
    };
    nodes.push(item); return item;
  }
  const html = node('HTML', '', ''), body = node('BODY', '', ''), app = node('MAIN', '', 'landing-shell');
  const overlay = node('DIV', '', 'system-menu-overlay'), panel = node('SECTION', '', 'system-menu-panel');
  const section = node('DIV', 'home-settings-language', ''), button = node('BUTTON', '', 'language-trigger language-change', box(30, 60, 180, 48));
  const document = { activeElement: section, documentElement: html, querySelector: () => button,
    getElementById: id => id === section.id ? section : null, elementFromPoint: () => button };
  Object.assign(globalThis, { document, window: {}, scrollX: 0, scrollY: 0, innerWidth: 500, innerHeight: 900,
    getComputedStyle: n => n.style, requestAnimationFrame: callback => { callback(); return 1; } });
  const actions = [];
  const page = { evaluate: async (fn, arg) => fn(arg), mouse: {
    move: async (x, y) => { actions.push(['move', x, y]); },
    click: async (x, y) => {
      actions.push(['mouse-click', x, y]);
      for (const type of ['pointerdown', 'mousedown', 'click']) button.listeners.get(type)?.({ type, isTrusted: true, button: 0, clientX: x, clientY: y });
    },
  } };
  try { return await run({ html, body, app, overlay, panel, section, button, document, page, actions }); }
  finally { for (const [name, descriptor] of saved) if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name]; }
}

test('actual ARIA inspection includes clipping ancestors outside the overlay through HTML', async () => withDom(({ app }) => {
  assert.doesNotThrow(() => requireAriaSettingsTarget(inspectAriaSettingsTarget()));
  app.style.overflowY = 'hidden'; app.clientHeight = 80;
  const state = inspectAriaSettingsTarget();
  assert.equal(state.ancestors.at(-1).tag, 'HTML');
  assert.throws(() => requireAriaSettingsTarget(state), /every ancestor clip/);
}));
for (const [name, mutate, pattern] of [
  ['missing target', f => { f.document.querySelector = () => null; }, /connected/],
  ['disconnected target', f => { f.button.isConnected = false; }, /connected/],
  ['hidden outer ancestor', f => { f.app.style.display = 'none'; }, /painted/],
  ['transparent target', f => { f.button.style.opacity = '0'; }, /painted/],
  ['inert outer ancestor', f => { f.body.inert = true; }, /inert/],
  ['disabled target', f => { f.button.disabled = true; }, /enabled/],
  ['covered target', f => { f.document.elementFromPoint = () => f.overlay; }, /obscured/],
  ['offscreen target', f => { f.button.bounds = box(-20, 60, 180, 48); }, /every ancestor clip/],
  ['uncompleted section focus', f => { f.document.activeElement = f.body; }, /section must receive focus/],
]) test(`ARIA pointer rejects ${name} before input`, async () => withDom(async fixture => {
  mutate(fixture);
  await assert.rejects(nativeAriaSettingsClick(fixture.page), pattern);
  assert.equal(fixture.actions.length, 0);
}));

test('native ARIA input requires trusted events and preserves every document/panel offset', async () => withDom(async ({ page, actions, button }) => {
  const steps = [];
  const evidence = await nativeAriaSettingsClick(page, { onStep: name => steps.push(name) });
  requireAriaSettingsClickEvidence(evidence);
  assert.deepEqual(actions, [['move', 120, 84], ['mouse-click', 120, 84]]);
  assert.ok(steps.indexOf('native-click') < steps.indexOf('native-receipt'));
  assert.equal(button.listeners.size, 0);
  assert.equal(window.localizationAriaPointerCapture, undefined);
}));

test('the existing 1px hover effect is preserved, then measured stable before pointer down', async () => withDom(async ({ page, button }) => {
  const move = page.mouse.move;
  page.mouse.move = async (...args) => { await move(...args); button.bounds = box(30, 59, 180, 48); };
  const evidence = await nativeAriaSettingsClick(page);
  assert.equal(evidence.prepared.target.top, 60);
  assert.equal(evidence.armed.target.top, 59);
  requireAriaSettingsClickEvidence(evidence);
}));

test('a hover transition already active when Settings opens finishes before the first stability observation', async () => withDom(async ({ page, button, actions }) => {
  let release, began;
  const finishing = new Promise(resolve => { release = resolve; });
  const waiting = new Promise(resolve => { began = resolve; });
  const animation = { transitionProperty: 'transform', playState: 'running',
    effect: { getComputedTiming: () => ({ endTime: 160 }) },
    get finished() { began(); return finishing; },
    finish() { assert.fail('Initial hover must finish naturally'); },
    cancel() { assert.fail('Initial hover must not be cancelled'); },
  };
  button.getAnimations = () => [animation];
  const steps = [];
  const pending = nativeAriaSettingsClick(page, { onStep: name => steps.push(name) });
  await waiting;
  assert.equal(steps.includes('measure'), false);
  assert.deepEqual(actions, []);
  button.bounds = box(30, 59, 180, 48);
  animation.playState = 'finished'; release();
  const evidence = await pending;
  assert.equal(evidence.prepared.target.top, 59);
  assert.equal(evidence.settled.target.top, 59);
  assert.deepEqual(evidence.initialTransitions, {
    observed: [{ property: 'transform', playState: 'running', endTime: 160 }], completed: 1, unfinished: 0,
  });
  assert.deepEqual(actions, [['move', 120, 83], ['mouse-click', 120, 83]]);
  requireAriaSettingsClickEvidence(evidence);
}));

test('an in-progress finite hover transition must finish before either stable post-hover observation or click', async () => withDom(async ({ page, button, actions }) => {
  let release, began;
  const finishing = new Promise(resolve => { release = resolve; });
  const waiting = new Promise(resolve => { began = resolve; });
  const animation = { transitionProperty: 'transform', playState: 'running',
    effect: { getComputedTiming: () => ({ endTime: 160 }) },
    get finished() { began(); return finishing; },
    finish() { assert.fail('The harness must not fast-forward production transitions'); },
    cancel() { assert.fail('The harness must not cancel production transitions'); },
  };
  const move = page.mouse.move;
  page.mouse.move = async (...args) => {
    await move(...args); button.bounds = box(30, 59.8, 180, 48); button.getAnimations = () => [animation];
  };
  const steps = [];
  const pending = nativeAriaSettingsClick(page, { onStep: name => steps.push(name) });
  await waiting;
  assert.equal(actions.some(([name]) => name === 'mouse-click'), false);
  assert.equal(steps.includes('measure-hover'), false, 'An intermediate transition frame is not stable-position evidence');
  button.bounds = box(30, 59, 180, 48); animation.playState = 'finished'; release();
  const evidence = await pending;
  assert.equal(evidence.hovered.target.top, 59);
  assert.equal(evidence.hoverSettled.target.top, 59);
  assert.deepEqual(evidence.hoverTransitions, { observed: [{ property: 'transform', playState: 'running', endTime: 160 }], completed: 1, unfinished: 0 });
  assert.deepEqual(actions.at(-1), ['mouse-click', 120, 83]);
}));

test('a cancelled or still-running finite hover transition cannot authorize a pointer click', async () => withDom(async ({ page, button, actions }) => {
  const animation = { playState: 'running', effect: { getComputedTiming: () => ({ endTime: 160 }) },
    get finished() { return Promise.reject(Error('transition cancelled')); } };
  button.getAnimations = () => [animation];
  await assert.rejects(nativeAriaSettingsClick(page), /transition cancelled/);
  Object.defineProperty(animation, 'finished', { get: () => Promise.resolve() });
  await assert.rejects(nativeAriaSettingsClick(page), /unfinished finite transition/);
  assert.equal(actions.some(([name]) => name === 'mouse-click'), false);
}));

for (const [name, mutate, pattern] of [
  ['moving target', f => { f.button.bounds = box(30, 65, 180, 48); }, /moved/],
  ['document moved', () => { globalThis.scrollY = 10; }, /document position/],
  ['panel moved', f => { f.panel.scrollTop = 10; }, /panel must stop/],
  ['overlay appeared', f => { f.document.elementFromPoint = () => f.overlay; }, /obscured/],
]) test(`late ${name} rejects the click and removes event listeners`, async () => withDom(async fixture => {
  await assert.rejects(nativeAriaSettingsClick(fixture.page, { onStep: name => { if (name === 'arm') mutate(fixture); } }), pattern);
  assert.equal(fixture.actions.some(([type]) => type === 'mouse-click'), false);
  assert.equal(fixture.button.listeners.size, 0);
}));

for (const [name, events] of [
  ['absent', []], ['untrusted', ['pointerdown', 'mousedown', 'click'].map(type => ({ type, isTrusted: false }))],
  ['click only', [{ type: 'click', isTrusted: true }]],
]) test(`${name} pointer receipts cannot pass`, async () => withDom(async ({ page, button }) => {
  page.mouse.click = async (x, y) => { for (const event of events) button.listeners.get(event.type)?.({ ...event, button: 0, clientX: x, clientY: y }); };
  await assert.rejects(nativeAriaSettingsClick(page), /Trusted native/);
  assert.equal(button.listeners.size, 0);
}));

test('stored geometry cannot be replaced by a passing clipping or stability flag', async () => withDom(async ({ page }) => {
  const evidence = await nativeAriaSettingsClick(page);
  const bad = structuredClone(evidence);
  bad.armed.ancestors[2].overflowY = 'hidden'; bad.armed.ancestors[2].clientHeight = 80;
  bad.fullyVisible = true;
  assert.throws(() => requireAriaSettingsClickEvidence(bad), /every ancestor clip/);
  const shifted = structuredClone(evidence.armed); shifted.target = box(31, 60, 180, 48); shifted.point.x++;
  assert.throws(() => requireStableAriaSettingsTarget(evidence.armed, shifted), /moved/);
}));

test('the complete real-control route awaits the production focus callback, opens the picker and closes settings', async () => withDom(async fixture => {
  const { page, actions, section, body, document } = fixture;
  let expanded = false, paused = false, pickerOpen = false;
  page.locator = selector => ({
    first() { return this; },
    async click() {
      actions.push(['control-click', selector]);
      if (selector === '.quick-access-trigger') paused = true;
      else if (selector.includes('category-trigger')) expanded = true;
      else if (selector === '#quick-access-settings > button') document.activeElement = body;
      else if (selector === '.system-menu-panel > .close-button') paused = false;
      else assert.fail(`Unexpected control click: ${selector}`);
    },
    async waitFor(options) {
      if (selector === 'dialog.language-picker[open]') assert.equal(pickerOpen, options?.state !== 'detached');
      if (selector === '.system-menu-overlay') assert.equal(paused, false);
    },
    async getAttribute(name) { return name === 'aria-expanded' ? String(expanded) : String(paused); },
  });
  page.waitForFunction = async fn => {
    assert.equal(fn, productionLanguageSectionFocused);
    assert.equal(fn(), false, 'Visibility alone is not section readiness');
    document.activeElement = section;
    assert.equal(fn(), true);
  };
  const click = page.mouse.click;
  page.mouse.click = async (...args) => { await click(...args); pickerOpen = true; };
  const route = await openProductionLanguagePicker(page);
  assert.equal(pickerOpen, true);
  pickerOpen = false; // The existing native-dialog choice is verified separately.
  route.closed = await closeProductionLanguageSettings(page);
  requireProductionLanguageRoute(route);
  assert.equal(actions.filter(([type]) => type === 'mouse-click').length, 1);
  assert.equal(actions.some(([type, selector]) => type === 'control-click' && selector.includes('.language-change')), false);
  const reordered = structuredClone(route); reordered.steps.reverse();
  assert.throws(() => requireProductionLanguageRoute(reordered), /missing or reordered/);
}));
