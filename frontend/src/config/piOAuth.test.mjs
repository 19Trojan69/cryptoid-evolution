import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import ts from 'typescript';
const origin = 'https://www.cryptoid-evolution.app';
const settings = { VITE_PI_OAUTH_CLIENT_ID: 'configured-portal-client', VITE_PI_OAUTH_ORIGIN: origin, VITE_PI_OAUTH_NETWORK: 'mainnet' };
const load = (path, imports = {}, globals = {}, environment = {}) => {
  const exports = {};
  const source = readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('import.meta.env', JSON.stringify(environment));
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require: name => { assert.ok(name in imports, `Unmapped ${name}`); return imports[name]; }, URL, Uint8Array, crypto: webcrypto, ...globals });
  return exports;
};
const oauth = load('./piOAuth.ts');
const store = () => { const values = new Map(); return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }; };
const flush = async () => { for (let n = 0; n < 30; n++) await Promise.resolve(); };

test('OAuth requires actual portal configuration bound to exact origin and network', () => {
  assert.equal(oauth.resolvePiOAuthConfiguration(origin, 'mainnet', {}), null);
  const config = oauth.resolvePiOAuthConfiguration(origin, 'mainnet', settings);
  assert.equal(config.redirectUri, `${origin}/signin/callback`);
  assert.equal(oauth.resolvePiOAuthConfiguration('https://cryptoid-evolution-testnet.vercel.app', 'testnet', settings), null);
  assert.equal(oauth.resolvePiOAuthConfiguration(origin, 'testnet', settings), null);
  for (const invalid of [`${origin}/`, `${origin}/signin/callback`, 'https://attacker.example', 'javascript:alert(1)', 'https://user:pass@www.cryptoid-evolution.app']) {
    assert.equal(oauth.resolvePiOAuthConfiguration(origin, 'mainnet', { ...settings, VITE_PI_OAUTH_ORIGIN: invalid }), null);
  }
  const testnet = 'https://cryptoid-evolution-testnet.vercel.app';
  assert.ok(oauth.resolvePiOAuthConfiguration(testnet, 'testnet', { ...settings, VITE_PI_OAUTH_NETWORK: 'testnet', VITE_PI_OAUTH_ORIGIN: testnet }));
});

test('OAuth return routes reject absolute, encoded, query and protocol-relative targets', () => {
  for (const safe of ['/', '/admin', '/game', '/galaxy']) assert.equal(oauth.safePiReturnPath(safe), safe);
  for (const value of ['//attacker.example', 'https://attacker.example', '/admin?next=//attacker.example', '/%2f%2fattacker.example', '/admin#x', '/signin/callback', '/shop', undefined]) {
    assert.equal(oauth.safePiReturnPath(value), '/');
  }
});

test('OAuth transaction validates state, age, origin, network and return route', () => {
  const storage = store(), state = oauth.beginPiAuthAttempt(storage), config = oauth.resolvePiOAuthConfiguration(origin, 'mainnet', settings);
  oauth.storePiOAuthTransaction(storage, config, state, '/admin', 1000);
  const raw = storage.getItem(oauth.PI_OAUTH_STATE_KEY);
  assert.ok(oauth.validatePiOAuthTransaction(raw, state, config, state, 1001));
  for (const change of [{ state: '0'.repeat(64) }, { network: 'testnet' }, { origin: 'https://attacker.example' }, { redirectUri: 'https://attacker.example/signin/callback' }, { returnTo: '//attacker.example' }, { createdAt: 1002 }]) {
    assert.equal(oauth.validatePiOAuthTransaction(JSON.stringify({ ...JSON.parse(raw), ...change }), state, config, state, 1001), null);
  }
  assert.equal(oauth.validatePiOAuthTransaction(raw, state, config, 'different-attempt', 1001), null);
  assert.equal(oauth.validatePiOAuthTransaction(raw, state, config, state, 1000 + oauth.PI_OAUTH_MAX_AGE_MS + 1), null);
});

function callbackHost({ error, token = 'oauth-token', invalidState = false, configured = true, post } = {}) {
  const sessionStorage = store(), localStorage = store(), states = [], navigations = [], posts = [];
  const state = oauth.beginPiAuthAttempt(sessionStorage);
  const config = oauth.resolvePiOAuthConfiguration(origin, 'mainnet', settings);
  oauth.storePiOAuthTransaction(sessionStorage, config, state, '/admin');
  const params = new URLSearchParams({ state: invalidState ? '0'.repeat(64) : state, ...(error ? { error } : { access_token: token }) });
  let effect;
  const componentOauth = load('./piOAuth.ts', {}, {}, configured ? settings : {});
  const { default: Component } = load('../pages/PiSignInCallback.tsx', {
    react: { useState: initial => { const i = states.length; states.push(initial); return [initial, value => { states[i] = value; }]; }, useEffect: fn => { effect = fn; } },
    'react/jsx-runtime': { jsx() {}, jsxs() {} },
    '../lib/axiosClient': { PI_ACCESS_TOKEN_KEY: 'token', axiosClient: { post: async (path, body, options) => { posts.push({ path, body, options }); return post ? post() : { data: { user: { uid: 'verified-user' } } }; } } },
    '../config/piOAuth': componentOauth,
    './shipFleet': { ADMIN_MODE_KEY: 'admin', shipSaveNetwork: 'mainnet' },
    '../i18n': { useLocale: () => ({ t: value => value }) },
  }, { sessionStorage, localStorage, URLSearchParams, AbortController, history: { replaceState() {} }, window: { location: { origin, pathname: '/signin/callback', hash: `#${params}`, replace: path => navigations.push(path) } } });
  Component();
  return { sessionStorage, localStorage, states, navigations, posts, start: () => effect(), state };
}

test('OAuth callback consumes the transaction once and commits only server-verified credentials', async () => {
  const h = callbackHost(); const cleanup = h.start();
  assert.equal(h.posts.length, 0);
  await flush();
  assert.equal(h.posts.length, 1);
  assert.equal(h.sessionStorage.getItem('token'), 'oauth-token');
  assert.equal(h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY), null);
  assert.deepEqual(h.navigations, ['/admin']);
  cleanup(); h.start(); await flush();
  assert.equal(h.posts.length, 1, 'replayed callback cannot contact backend');
});

test('invalid state, missing config and cancelled OAuth preserve existing credentials and never call server', async () => {
  for (const options of [{ invalidState: true }, { configured: false }, { error: 'access_denied' }, { error: 'expired' }, { token: 'invalid token' }]) {
    const h = callbackHost(options); h.sessionStorage.setItem('token', 'newer-session'); h.start(); await flush();
    assert.equal(h.posts.length, 0);
    assert.equal(h.sessionStorage.getItem('token'), 'newer-session');
    assert.equal(h.states[0], 'error');
    assert.deepEqual(h.navigations, []);
  }
});

test('retired callback responses cannot replace or clear a newer account token', async () => {
  for (const reject of [false, true]) {
    let resolve, fail;
    const request = new Promise((done, failed) => { resolve = done; fail = failed; });
    const h = callbackHost({ post: () => request }); const cleanup = h.start(); await flush();
    assert.equal(h.posts.length, 1);
    cleanup(); h.sessionStorage.setItem('token', 'new-account-token');
    if (reject) fail(new Error('private server error')); else resolve({ data: { user: { uid: 'old-account' } } });
    await flush();
    assert.equal(h.sessionStorage.getItem('token'), 'new-account-token');
    assert.equal(h.localStorage.getItem('cryptoid_pi_session'), null);
    assert.deepEqual(h.navigations, []);
    assert.equal(h.posts[0].options.signal.aborted, true);
  }
});

test('callback rejects a superseded attempt while mounted and survives StrictMode setup replay', async () => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const stale = callbackHost({ post: () => pending }); stale.start(); await flush();
  oauth.beginPiAuthAttempt(stale.sessionStorage); stale.sessionStorage.setItem('token', 'new-account-token');
  resolve({ data: { user: { uid: 'old' } } }); await flush();
  assert.equal(stale.sessionStorage.getItem('token'), 'new-account-token'); assert.deepEqual(stale.navigations, []);
  const strict = callbackHost(); const firstCleanup = strict.start(); firstCleanup(); strict.start(); await flush();
  assert.equal(strict.posts.length, 1); assert.deepEqual(strict.navigations, ['/admin']);
});

function guideHost({ configured = true, network = 'mainnet', seeded = true } = {}) {
  const sessionStorage = store(), localStorage = store(), states = [], refs = [], calls = [], navigations = [], events = new Map();
  let stateIndex = 0, refIndex = 0;
  let mounted = false;
  const state = oauth.beginPiAuthAttempt(sessionStorage);
  if (seeded) oauth.storePiOAuthTransaction(sessionStorage, oauth.resolvePiOAuthConfiguration(origin, 'mainnet', settings), state, '/admin');
  sessionStorage.setItem('cryptoid_pi_access_token', 'existing-token');
  localStorage.setItem('cryptoid_guest_save_mainnet', 'retained-save');
  const react = {
    useRef: value => refs[refIndex++] ??= { current: value },
    useEffect: fn => { if (!mounted) fn(); },
    useState: initial => {
      const i = stateIndex++;
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], value => { states[i] = value; }];
    },
  };
  const jsx = (type, props) => ({ type, props });
  const { default: Component } = load('../pages/PiBrowserSignIn.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '../config/piOAuth': load('./piOAuth.ts', {}, {}, configured ? settings : {}),
    '../i18n': { useLocale: () => ({ t: value => value }) },
    './shipFleet': { shipSaveNetwork: network },
  }, { sessionStorage, localStorage, window: { Pi: { signIn: options => calls.push(options) }, location: { origin, replace: path => navigations.push(path) }, addEventListener: (name, fn) => events.set(name, fn), removeEventListener: name => events.delete(name) } });
  const render = () => { stateIndex = refIndex = 0; const tree = Component(); mounted = true; return tree; };
  const buttons = tree => {
    if (!tree || typeof tree !== 'object') return [];
    if (Array.isArray(tree)) return tree.flatMap(buttons);
    return [...(tree.type === 'button' ? [tree.props] : []), ...buttons(tree.props?.children)];
  };
  const controls = () => {
    const all = buttons(render());
    return { proceed: all.find(b => b.className.includes('button-primary')), back: all.find(b => b.className === 'text-button') };
  };
  return { state, sessionStorage, localStorage, calls, navigations, controls, restore: () => events.get('pageshow')({ persisted: true }) };
}

test('Mainnet guide waits for explicit continuation and retains the original OAuth state and expiry', () => {
  const h = guideHost(), { proceed } = h.controls();
  const original = h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY);
  assert.equal(h.calls.length, 0, 'showing the guide must not launch OAuth');
  proceed.onClick(); proceed.onClick();
  assert.equal(h.calls.length, 1, 'even two immediate clicks launch only one attempt');
  assert.equal(h.calls[0].clientId, settings.VITE_PI_OAUTH_CLIENT_ID);
  assert.equal(h.calls[0].redirectUri, `${origin}/signin/callback`);
  assert.equal(h.calls[0].state, h.state);
  assert.deepEqual(Array.from(h.calls[0].scopes), ['username', 'wallet_address']);
  assert.equal(h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY), original);
  assert.equal(h.sessionStorage.getItem('cryptoid_pi_access_token'), 'existing-token');
});

test('guide rejects missing, unconfigured, wrong-network, expired and superseded attempts', () => {
  for (const options of [{ seeded: false }, { configured: false }, { network: 'testnet' }]) {
    const h = guideHost(options);
    assert.equal(h.controls().proceed, undefined);
    assert.equal(h.calls.length, 0);
  }
  for (const changed of ['expired', 'superseded']) {
    const h = guideHost(), { proceed, back } = h.controls();
    if (changed === 'expired') {
      const transaction = JSON.parse(h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY));
      h.sessionStorage.setItem(oauth.PI_OAUTH_STATE_KEY, JSON.stringify({ ...transaction, createdAt: 0 }));
    } else {
      const next = oauth.beginPiAuthAttempt(h.sessionStorage);
      oauth.storePiOAuthTransaction(h.sessionStorage, oauth.resolvePiOAuthConfiguration(origin, 'mainnet', settings), next, '/galaxy');
    }
    const newer = h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY);
    proceed.onClick(); back.onClick();
    assert.equal(h.calls.length, 0);
    assert.equal(h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY), newer, 'an old guide cannot remove another or expired attempt');
    assert.equal(h.sessionStorage.getItem('cryptoid_pi_access_token'), 'existing-token');
    assert.deepEqual(h.navigations, ['/admin']);
  }
});

test('guide cancellation clears only its transaction and returns locally without changing account or progress', () => {
  const h = guideHost(); h.controls().back.onClick();
  assert.equal(h.calls.length, 0);
  assert.equal(h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY), null);
  assert.equal(h.sessionStorage.getItem('cryptoid_pi_access_token'), 'existing-token');
  assert.equal(h.localStorage.getItem('cryptoid_guest_save_mainnet'), 'retained-save');
  assert.deepEqual(h.navigations, ['/admin']);
});

test('a guide restored by browser Back can retry or cancel without renewing its transaction', () => {
  for (const action of ['retry', 'cancel']) {
    const h = guideHost(), original = h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY);
    h.controls().proceed.onClick();
    assert.equal(h.controls().proceed.disabled, true);
    h.restore();
    const controls = h.controls();
    assert.equal(controls.proceed.disabled, false);
    assert.equal(h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY), original);
    if (action === 'retry') {
      controls.proceed.onClick();
      assert.equal(h.calls.length, 2);
      assert.equal(h.calls[1].state, h.state);
    } else {
      controls.back.onClick();
      assert.equal(h.sessionStorage.getItem(oauth.PI_OAUTH_STATE_KEY), null);
      assert.deepEqual(h.navigations, ['/admin']);
    }
  }
});
