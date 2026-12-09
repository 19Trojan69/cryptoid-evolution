import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { inspectStandaloneViewport, requireStandaloneViewportEvidence, requireStandaloneReachability } from './localization-browser-wrapper-scope.mjs';

const evidence = () => ({ page: 'galaxy-layout-check.html', pathname: '/galaxy-layout-check.html', kind: 'galaxy',
  visibleOuterTextNodes: 0, viewport: { width: 390, height: 844 },
  frame: { id: 'galaxy-check', count: 1, syntheticMarker: 'cryptoid-empty-read-only', bodyChildElements: 0, bodyText: '', visible: true,
    bounds: { left: 35, top: -16, right: 355, bottom: 828, width: 320, height: 844 },
    visibleBounds: { left: 35, top: 0, right: 355, bottom: 828, width: 320, height: 828 } } });

test('only the explicitly observed empty synthetic frame satisfies a textless wrapper endpoint', () => {
  assert.equal(requireStandaloneViewportEvidence(evidence(), 0).scope, 'declared-empty-synthetic-frame-only');
  assert.equal(requireStandaloneViewportEvidence(evidence(), 1).scope, 'actual-wrapper-content');
  const pre = evidence(); pre.visibleOuterTextNodes = 1;
  assert.equal(requireStandaloneViewportEvidence(pre, 0).scope, 'actual-wrapper-content');
});
for (const [name, mutation] of [
  ['ordinary application page', state => { state.pathname = '/'; }],
  ['wrong wrapper kind', state => { state.kind = 'mobile'; }],
  ['unknown iframe', state => { state.frame.id = 'unverified'; }],
  ['additional iframe', state => { state.frame.count = 2; }],
  ['missing synthetic marker', state => { state.frame.syntheticMarker = null; }],
  ['actual embedded DOM', state => { state.frame.bodyChildElements = 1; }],
  ['actual embedded text', state => { state.frame.bodyText = 'Real game content'; }],
  ['hidden iframe', state => { state.frame.visible = false; }],
  ['offscreen iframe despite claimed visibility', state => { state.frame.bounds.top = 900; state.frame.bounds.bottom = 1744; }],
  ['missing viewport geometry', state => { delete state.viewport; }],
  ['missing actual visible clip intersection', state => { delete state.frame.visibleBounds; }],
]) test(`textless scope rejects ${name}`, () => { const state = evidence(); mutation(state); assert.throws(() => requireStandaloneViewportEvidence(state, 0)); });

test('the actual DOM inspector rejects an iframe fully cut off by a zero-height clip ancestor', () => {
  const observed = (height, clippedText = false) => {
    const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
    const body = { parentElement: null, clientLeft: 0, clientTop: 0, clientWidth: 390, clientHeight: 844,
      style: { overflowX: 'visible', overflowY: 'visible' }, getBoundingClientRect: () => box(0, 0, 390, 844) };
    const clip = { parentElement: body, clientLeft: 0, clientTop: 0, clientWidth: 390, clientHeight: height,
      style: { overflowX: 'hidden', overflowY: 'hidden' }, getBoundingClientRect: () => box(0, 0, 390, height) };
    const frame = { id: 'galaxy-check', parentElement: clip, style: {}, getBoundingClientRect: () => box(35, -16, 320, 844),
      contentDocument: { documentElement: { dataset: { localizationSyntheticFrame: 'cryptoid-empty-read-only' } }, body: { childElementCount: 0, textContent: '' } } };
    const textBox = { parentElement: body, clientLeft: 0, clientTop: 0, clientWidth: 120, clientHeight: 0,
      style: { overflowX: 'hidden', overflowY: 'hidden' }, getBoundingClientRect: () => box(10, 10, 120, 0), closest: () => null };
    const textNode = { textContent: 'Clipped in its own text element', parentElement: textBox };
    return vm.runInNewContext('(' + inspectStandaloneViewport.toString() + ')("galaxy")', {
      document: { body, documentElement: { dataset: { layoutCheck: 'galaxy' } },
        querySelectorAll: selector => selector === 'iframe' ? [frame] : [],
        createTreeWalker: () => { let read = false; return { nextNode: () => { if (read || !clippedText) return null; read = true; return textNode; } }; },
        createRange: () => ({ selectNodeContents: () => {}, getClientRects: () => [box(10, 10, 100, 16)] }),
        getElementById: () => frame, scrollingElement: { scrollTop: 100, clientHeight: 844, scrollHeight: 944 } },
      innerWidth: 390, innerHeight: 844, location: { pathname: '/galaxy-layout-check.html' }, NodeFilter: { SHOW_TEXT: 4 },
      getComputedStyle: node => ({ display: 'block', visibility: 'visible', opacity: '1', ...node.style }),
    });
  };
  const hidden = observed(0); assert.equal(hidden.frame.visible, false); assert.equal(hidden.frame.visibleBounds.height, 0);
  assert.throws(() => requireStandaloneViewportEvidence(hidden, 0));
  const partial = observed(300); assert.equal(partial.frame.visibleBounds.height, 300);
  assert.equal(requireStandaloneViewportEvidence(partial, 0).scope, 'declared-empty-synthetic-frame-only');
  assert.equal(observed(300, true).visibleOuterTextNodes, 0, 'The text element itself is a required clipping ancestor');
});

const samples = () => [{ localizedNodes: [{ index: 0, source: 'Original', text: 'Translated', kind: 'dom-text', rangeCount: 2,
  visibleRanges: [0], visibilityScope: 'actual-dom-glyph-ranges' }], controls: [{ index: 0, id: 'size', tag: 'SELECT', reachable: true }] },
{ localizedNodes: [{ index: 0, source: 'Original', text: 'Translated', kind: 'dom-text', rangeCount: 2,
  visibleRanges: [1], visibilityScope: 'actual-dom-glyph-ranges' }], controls: [{ index: 0, id: 'size', tag: 'SELECT', reachable: false }] }];
test('wrapper text may be reached in separate real scroll intervals', () => {
  const result = requireStandaloneReachability(samples());
  assert.equal(result.texts[0].reachable, true); assert.equal(result.controls[0].reachable, true);
  assert.equal(result.embeddedGameContentVerified, false); assert.equal(result.nativeOptionPopupVisualClaimed, false);
});
test('missing required glyph interval remains a failure', () => { const value = samples(); value[1].localizedNodes[0].visibleRanges = []; assert.throws(() => requireStandaloneReachability(value)); });
test('changed text cannot stand in for the required original localized display', () => { const value = samples(); value[1].localizedNodes[0].text = 'Replacement'; assert.throws(() => requireStandaloneReachability(value)); });
test('unreachable actual control remains a failure', () => { const value = samples(); value[0].controls[0].reachable = false; assert.throws(() => requireStandaloneReachability(value)); });
