import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('./useModalNavigation.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// Exercise the hook through successive commits while React Router's reversal
// of a blocked Back traversal is outstanding. A direct navigate(-1) here would
// leave the game in WebKit. Only the router may replay the original POP.
function modal({ after = null, target = {}, guard = true } = {}) {
  const calls = [], slots = [], effects = [];
  let cursor = 0, layer = 'pause';
  const route = { pathname: '/game', search: '', hash: '' };
  const location = { ...route, state: guard ? { cryptoidModalGuard: true } : null };
  let blocker = {
    state: 'blocked', location: { ...route, state: null, ...target },
    proceed() { calls.push('proceed'); blocker = { state: 'proceeding' }; },
    reset() { calls.push('reset'); blocker = { state: 'unblocked' }; },
  };
  const react = {
    useCallback: fn => fn,
    useRef(value) { return slots[cursor++] ??= { current: value }; },
    useState(value) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = value;
      return [slots[index], next => { slots[index] = next; }];
    },
    useEffect: fn => effects.push(fn),
  };
  const router = {
    useLocation: () => location, useNavigate: () => delta => calls.push(delta),
    useBlocker: () => blocker,
  };
  const document = {
    body: { style: {} }, activeElement: null,
    querySelectorAll: () => [], addEventListener() {}, removeEventListener() {},
  };
  const exports = {};
  vm.runInNewContext(code, {
    exports, document, HTMLElement: class {},
    require(id) {
      if (id === 'react') return react;
      if (id === 'react-router-dom') return router;
      if (id === '../lib/frameScheduler') return { requestGameFrame: () => 1, cancelGameFrame() {} };
      throw Error('Unexpected import: ' + id);
    },
  });
  const render = () => {
    cursor = 0;
    exports.default(layer, () => { calls.push('close'); layer = after; });
    for (const effect of effects.splice(0)) effect();
  };
  render();
  render();
  render();
  return calls;
}

test('Back on the last overlay replays the blocked traversal exactly once via the router', () => {
  assert.deepEqual(modal(), ['close', 'proceed']);
});
test('a nested or busy overlay retains the guard and only closes the top layer', () => {
  for (const after of ['weapons', 'pause']) {
    assert.deepEqual(modal({ after }), ['close', 'reset']);
  }
});
test('closing a dialog cannot replay Back into another route, query, hash, or guarded entry', () => {
  for (const target of [
    { pathname: '/' }, { search: '?other' }, { hash: '#other' }, { state: { cryptoidModalGuard: true } },
  ]) assert.equal(modal({ target }).includes('proceed'), false);
  assert.equal(modal({ guard: false }).includes('proceed'), false);
});
