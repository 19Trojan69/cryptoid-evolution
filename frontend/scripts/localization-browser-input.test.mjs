import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectNativeDialogTarget, nativeDialogClick, requireNativeDialogTarget } from './localization-browser-input.mjs';

const state = () => ({ modal: true, open: true, visible: true, disabled: false, fullyVisible: true,
  hitWithinTarget: true, point: { x: 50, y: 40 }, documentBefore: { x: 0, y: 0 }, documentAfter: { x: 0, y: 0 } });
test('the native dialog target contract accepts an enabled, painted, unclipped modal hit target', () => {
  assert.doesNotThrow(() => requireNativeDialogTarget(state()));
});
for (const [name, change] of [
  ['ordinary nonmodal container', value => { value.modal = false; }],
  ['closed dialog', value => { value.open = false; }],
  ['unpainted target', value => { value.visible = false; }],
  ['disabled target', value => { value.disabled = true; }],
  ['clipped or offscreen target', value => { value.fullyVisible = false; }],
  ['real intercepting overlay', value => { value.hitWithinTarget = false; value.hit = { tag: 'DIV', className: 'blocking-overlay' }; }],
  ['document scrolling during preparation', value => { value.documentAfter.y = 100; }],
  ['invalid pointer coordinates', value => { value.point.x = NaN; }],
]) test(`native dialog target rejects ${name}`, () => {
  const value = state(); change(value); assert.throws(() => requireNativeDialogTarget(value));
});

function controls(states, events = [{ type: 'click', trusted: true, button: 0, x: 50, y: 40 }],
  documentAfterClick = { x: 0, y: 0 }, documentBeforeNativeClick = { x: 0, y: 0 }) {
  const actions = [];
  const locator = {
    waitFor: async options => { actions.push(['wait', options]); },
    evaluate: async (fn, options) => {
      if (fn === inspectNativeDialogTarget) { actions.push(['inspect', options]); return states.shift(); }
      actions.push(['capture']); return documentBeforeNativeClick;
    },
  };
  const page = {
    evaluate: async fn => fn.toString().includes('localizationNativePointerCapture')
      ? (actions.push(['cleanup']), { events, documentAfterClick }) : actions.push(['frames']),
    mouse: { move: async (x, y) => { actions.push(['move', x, y]); }, click: async (x, y) => { actions.push(['click', x, y]); } },
  };
  return { page, locator, actions };
}
test('native dialog pointer uses a fresh hit test after hover and actual mouse input', async () => {
  const fixture = controls([state(), state(), state()]);
  const result = await nativeDialogClick(fixture.page, fixture.locator);
  assert.equal(result.method, 'native-pointer'); assert.equal(result.implicitPageScrollBeforeClick, false);
  assert.equal(result.postClickDocumentMoved, false);
  assert.deepEqual(fixture.actions.map(([name]) => name), ['wait', 'inspect', 'frames', 'inspect', 'move', 'inspect', 'capture', 'click', 'cleanup']);
  assert.deepEqual(fixture.actions.find(([name]) => name === 'click'), ['click', 50, 40]);
});
test('a modal target obscured before hover never receives a native click', async () => {
  const blocked = { ...state(), hitWithinTarget: false };
  const fixture = controls([state(), blocked]);
  await assert.rejects(nativeDialogClick(fixture.page, fixture.locator), /obscured/);
  assert.equal(fixture.actions.some(([name]) => name === 'click' || name === 'move'), false);
});
test('a genuine overlay appearing after hover still blocks the native click', async () => {
  const fixture = controls([state(), state(), { ...state(), hitWithinTarget: false }]);
  await assert.rejects(nativeDialogClick(fixture.page, fixture.locator), /obscured/);
  assert.equal(fixture.actions.some(([name]) => name === 'click'), false);
});
test('document motion between individually stable dialog snapshots is rejected', async () => {
  const shifted = { ...state(), documentBefore: { x: 0, y: 100 }, documentAfter: { x: 0, y: 100 } };
  for (const states of [[state(), shifted], [state(), state(), shifted]]) {
    const fixture = controls(states);
    await assert.rejects(nativeDialogClick(fixture.page, fixture.locator), /Document must remain|hover must not/);
    assert.equal(fixture.actions.some(([name]) => name === 'click'), false);
  }
});
test('post-click app or focus scrolling is reported separately from the verified pre-click position', async () => {
  const fixture = controls([state(), state(), state()], undefined, { x: 0, y: 100 });
  const result = await nativeDialogClick(fixture.page, fixture.locator);
  assert.equal(result.implicitPageScroll, undefined);
  assert.equal(result.implicitPageScrollBeforeClick, false);
  assert.equal(result.postClickDocumentMoved, true);
  assert.deepEqual(result.documentAfterClick, { x: 0, y: 100 });
  assert.equal(fixture.actions.at(-1)[0], 'cleanup');
});
test('document motion immediately before native pointer input blocks the click and cleans up listeners', async () => {
  const fixture = controls([state(), state(), state()], undefined, { x: 0, y: 100 }, { x: 0, y: 100 });
  await assert.rejects(nativeDialogClick(fixture.page, fixture.locator), /immediately before native pointer/);
  assert.equal(fixture.actions.some(([name]) => name === 'click'), false);
  assert.equal(fixture.actions.at(-1)[0], 'cleanup');
});
test('a pointer event that never reaches the target or an untrusted DOM click is not accepted', async () => {
  for (const events of [[], [{ type: 'click', trusted: false, button: 0 }]]) {
    const fixture = controls([state(), state(), state()], events);
    await assert.rejects(nativeDialogClick(fixture.page, fixture.locator), /actual native pointer/);
    assert.equal(fixture.actions.at(-1)[0], 'cleanup');
  }
});
