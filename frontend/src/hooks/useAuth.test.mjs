import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import ts from 'typescript';

const releasedSource = readFileSync(new URL('../../scripts/fixtures/useAuth-0ec94cf.ts.txt', import.meta.url), 'utf8');
assert.equal(createHash('sha256').update(releasedSource).digest('hex'), 'e07c190f2bc21d2bfb5bcfb0e4338aeb5923fb9f9af24e27408151c77fffebf8');

const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const storage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
};
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const authResult = token => ({ accessToken: token, user: { uid: 'auth-test', username: 'auth-test' } });

// Run the actual hook and deadline helper with an isolated SDK, API and clock.
// No Pi account, real session or network writes are used in these regressions.
function harness(authenticate, restore, options = {}) {
  const states = [], refs = [], effects = [], timers = new Map(), posts = [], accessUpdates = [], navigations = [];
  let stateIndex = 0, refIndex = 0, nextTimer = 0, mounted = false;
  const setTimeout = (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; };
  const clearTimeout = id => timers.delete(id);
  const localStorage = storage(), sessionStorage = storage();
  const user = { uid: 'auth-test', username: 'auth-test', roles: [] };
  const axiosClient = {
    get: async (url, config) => options.get ? options.get(url, config) : restore ?? { data: { user, canAdmin: false, adminMode: false } },
    post: async (url, body) => { posts.push({ url, body }); return options.post ? options.post(url, body) : { data: { user, canAdmin: false, adminMode: false } }; },
  };
  const react = {
    useCallback: fn => fn,
    useRef: value => refs[refIndex++] ??= { current: value },
    useState: initial => { const i = stateIndex++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = value; }]; },
    useEffect: fn => { if (!mounted) effects.push(fn); },
  };
  const globals = {
    setTimeout, clearTimeout, localStorage, sessionStorage, crypto: webcrypto, URL, performance: { now: options.now ?? (() => 0) },
    navigator: { userAgent: options.userAgent ?? 'Mozilla PiBrowser Android Tablet' },
    window: { Pi: { authenticate, ...options.sdk }, setTimeout, clearTimeout, location: { pathname: '/', origin: 'https://cryptoid-evolution.vercel.app', hostname: 'cryptoid-evolution.vercel.app', assign: url => navigations.push(url) } },
    console: { error() {} },
  };
  function module(file, imports) {
    const exports = {};
    const source = (options.released && file === './useAuth.ts' ? releasedSource : readFileSync(new URL(file, import.meta.url), 'utf8')).replaceAll('import.meta.env', JSON.stringify(options.oauthSettings ?? {}));
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInNewContext(code, { exports, require: name => { assert.ok(name in imports, `Unmapped import: ${name}`); return imports[name]; }, ...globals });
    return exports;
  }
  const timeout = module('../lib/piAuthTimeout.ts', {});
  const oauth = module('../config/piOAuth.ts', {});
  const { useAuth } = module('./useAuth.ts', {
    react,
    '../lib/axiosClient': { axiosClient, PI_ACCESS_TOKEN_KEY: 'token' },
    '../pages/shipFleet': { ADMIN_MODE_KEY: 'admin-mode', shipSaveNetwork: options.network ?? 'mainnet' },
    '../config/piOAuth': { ...oauth, PI_OAUTH_ORIGIN: 'https://cryptoid-evolution-testnet.vercel.app' },
    '../lib/piAuthTimeout': timeout,
    '../lib/ownerLifecycle': { updateOwnerLifecycleAccess: value => accessUpdates.push(value) },
    axios: { default: { isAxiosError: error => error?.isAxiosError === true } },
  });
  const render = () => { stateIndex = refIndex = 0; const auth = useAuth(options.authOptions); mounted = true; return auth; };
  render();
  let cleanups = [];
  return { render, boot: () => { cleanups = effects.map(fn => fn()); }, unmount: () => { cleanups.forEach(fn => fn?.()); cleanups = []; }, timers, posts, accessUpdates, navigations, localStorage, sessionStorage,
    timeout: () => { const pending = [...timers.values()].find(timer => timer.delay === 60_000); assert.ok(pending, 'Authentication has a bounded deadline'); pending.fn(); } };
}

test('a stalled Pi Browser no longer holds the startup and retry controls forever', async () => {
  const h = harness(() => new Promise(() => {}));
  h.boot(); await flush();
  assert.equal(h.render().isLoading, true);
  assert.equal(h.render().authReady, false);
  h.timeout(); await flush();
  const auth = h.render();
  assert.equal(auth.isLoading, false);
  assert.equal(auth.authReady, true);
  assert.equal(auth.isAuthenticated, false);
  assert.equal(auth.authError, 'Could not sign in with Pi. Please retry.');
  assert.equal(h.posts.length, 0);
  assert.equal(h.timers.size, 0);
});

test('late native replies are ignored and a new attempt can sign in normally', async () => {
  const first = deferred(); let attempts = 0;
  const h = harness(() => ++attempts === 1 ? first.promise : Promise.resolve(authResult('new-token')));
  h.boot(); await flush(); h.timeout(); await flush();
  first.resolve(authResult('old-token')); await flush();
  assert.equal(h.posts.length, 0);
  await h.render().signIn();
  assert.equal(h.posts.length, 1);
  assert.equal(h.posts[0].body.authResult.accessToken, 'new-token');
  assert.equal(h.render().user.username, 'auth-test');
  assert.equal(h.render().authError, '');
  assert.equal(h.timers.size, 0);
});

test('SDK rejection unlocks manual sign-in without writing an invalid session', async () => {
  const h = harness(async () => { throw new Error('Native sign-in unavailable'); });
  h.boot(); await flush();
  assert.equal(h.render().authReady, true);
  assert.equal(h.render().isLoading, false);
  assert.equal(h.sessionStorage.getItem('token'), null);
  assert.equal(h.posts.length, 0);
  assert.equal(h.timers.size, 0);
});

test('an existing Web App session is restored without replacing it with native authentication', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; throw new Error('Should not use SDK'); });
  h.localStorage.setItem('cryptoid_pi_session', '1');
  h.boot(); await flush();
  assert.equal(calls, 0);
  assert.equal(h.render().user.username, 'auth-test');
  assert.equal(h.render().authReady, true);
  assert.equal(h.posts.length, 0);
});

test('game entry can start as a guest without a second native sign-in, and explicit sign-in still works', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; return authResult('explicit-token'); }, undefined, { authOptions: { autoSignIn: false } });
  h.boot(); await flush();
  assert.equal(h.render().authReady, true);
  assert.equal(h.render().isAuthenticated, false);
  assert.equal(h.render().authError, '');
  assert.equal(calls, 0);
  await h.render().signIn();
  assert.equal(calls, 1);
  assert.equal(h.render().isAuthenticated, true);
});

test('game entry verifies existing sessions and waits for explicit reauthentication if expired', async () => {
  let calls = 0;
  const authenticate = async () => { calls++; return authResult('explicit-token'); };
  const authOptions = { autoSignIn: false };
  const valid = harness(authenticate, undefined, { authOptions });
  valid.sessionStorage.setItem('token', 'valid-token');
  valid.boot(); await flush();
  assert.equal(valid.render().isAuthenticated, true);
  assert.equal(valid.sessionStorage.getItem('token'), 'valid-token');
  const expired = harness(authenticate, undefined, { authOptions, get: async () => {
    throw Object.assign(new Error('Expired'), { isAxiosError: true, response: { status: 401 } });
  } });
  expired.sessionStorage.setItem('token', 'expired-token');
  expired.sessionStorage.setItem('admin-mode', '1');
  expired.boot(); await flush();
  assert.equal(expired.render().authReady, true);
  assert.equal(expired.render().isAuthenticated, false);
  assert.equal(expired.render().authError, 'Pi session expired. Sign in again.');
  assert.equal(expired.sessionStorage.getItem('token'), null);
  assert.equal(expired.sessionStorage.getItem('admin-mode'), null);
  assert.equal(calls, 0);
});

test('a native sign-in response from an unmounted route cannot replace the current token or session', async () => {
  const sdk = deferred(), h = harness(() => sdk.promise);
  h.boot(); await flush();
  assert.equal(h.render().isLoading, true);
  h.unmount();
  h.sessionStorage.setItem('token', 'current-route-token');
  sdk.resolve(authResult('retired-route-token')); await flush();
  assert.equal(h.posts.length, 0, 'a retired native result must never reach /user/signin');
  assert.equal(h.sessionStorage.getItem('token'), 'current-route-token');
  assert.deepEqual(h.accessUpdates, []);
  assert.equal(h.timers.size, 0);
});

test('an old failed sign-in request cannot clear credentials belonging to a later route', async () => {
  let reject;
  const reply = new Promise((resolve, fail) => { reject = fail; });
  const h = harness(async () => authResult('retired-route-token'), undefined, { post: () => reply });
  h.boot(); await flush(); assert.equal(h.posts.length, 1);
  h.unmount(); h.sessionStorage.setItem('token', 'current-route-token');
  reject(new Error('Isolated old response failed')); await flush();
  assert.equal(h.sessionStorage.getItem('token'), 'current-route-token');
  assert.deepEqual(h.accessUpdates, []);
});

test('an old successful sign-in response cannot change the new route admin/session flags', async () => {
  const reply = deferred();
  const h = harness(async () => authResult('retired-route-token'), undefined, { post: () => reply.promise });
  h.boot(); await flush(); assert.equal(h.posts.length, 1);
  h.unmount(); h.sessionStorage.setItem('admin-mode', '1'); h.sessionStorage.setItem('token', 'current-route-token');
  reply.resolve({ data: { user: { uid: 'retired-user' }, canAdmin: false, adminMode: false } }); await flush();
  assert.equal(h.sessionStorage.getItem('admin-mode'), '1');
  assert.equal(h.sessionStorage.getItem('token'), 'current-route-token');
  assert.equal(h.localStorage.getItem('cryptoid_pi_session'), null);
  assert.deepEqual(h.accessUpdates, []);
});

test('late host detection from a retired manual attempt cannot navigate the current document', async () => {
  const host = deferred();
  const h = harness(async () => authResult('unused'), undefined, {
    userAgent: 'External browser', sdk: { getPiHostAppInfo: () => host.promise },
  });
  h.boot(); const manual = h.render().signIn(); await flush();
  h.unmount(); host.resolve({ hostApp: 'web' }); await manual; await flush();
  assert.deepEqual(h.navigations, []);
  assert.equal(h.posts.length, 0);
  assert.equal(h.sessionStorage.getItem('token'), null);
});

test('StrictMode startup setup cleanup setup produces only one current native authentication', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; return authResult('current-token'); });
  h.boot(); h.unmount(); h.boot(); await flush();
  assert.equal(calls, 1);
  assert.equal(h.posts.length, 1);
  assert.equal(h.render().isAuthenticated, true);
  assert.equal(h.render().isLoading, false);
  assert.equal(h.timers.size, 0);
});

test('current native authentication retains the original permissions and incomplete-payment replay', async () => {
  const payment = { identifier: 'isolated-incomplete-payment' }; let scopes;
  const h = harness(async (requested, incomplete) => {
    scopes = requested; await incomplete(payment); return authResult('current-token');
  });
  h.boot(); await flush();
  assert.deepEqual(Array.from(scopes), ['username', 'payments', 'wallet_address']);
  assert.deepEqual(h.posts.map(p => p.url), ['/user/signin', '/payments/incomplete']);
  assert.deepEqual(h.posts[1].body.payment, payment);
  assert.equal(h.render().isAuthenticated, true);
  assert.equal(h.sessionStorage.getItem('token'), 'current-token');
});

test('the pinned released hook reproduces all four retired-attempt counterexamples', async () => {
  const sdk = deferred(), native = harness(() => sdk.promise, undefined, { released: true });
  native.boot(); await flush(); native.unmount(); native.sessionStorage.setItem('token', 'current-route-token');
  sdk.resolve(authResult('retired-route-token')); await flush();
  assert.equal(native.posts.length, 1);
  assert.equal(native.sessionStorage.getItem('token'), 'retired-route-token');

  let reject;
  const failedReply = new Promise((resolve, fail) => { reject = fail; });
  const failed = harness(async () => authResult('retired-route-token'), undefined, { released: true, post: () => failedReply });
  failed.boot(); await flush(); failed.unmount(); failed.sessionStorage.setItem('token', 'current-route-token');
  reject(new Error('Isolated failure')); await flush();
  assert.equal(failed.sessionStorage.getItem('token'), null);

  const successReply = deferred();
  const success = harness(async () => authResult('retired-route-token'), undefined, { released: true, post: () => successReply.promise });
  success.boot(); await flush(); success.unmount(); success.sessionStorage.setItem('admin-mode', '1');
  successReply.resolve({ data: { user: {}, canAdmin: false, adminMode: false } }); await flush();
  assert.equal(success.sessionStorage.getItem('admin-mode'), null);

  const host = deferred();
  const redirect = harness(async () => authResult('unused'), undefined, { released: true,
    userAgent: 'External browser', sdk: { getPiHostAppInfo: () => host.promise } });
  redirect.boot(); const manual = redirect.render().signIn(); await flush(); redirect.unmount();
  host.resolve({ hostApp: 'web' }); await manual; await flush();
  assert.equal(redirect.navigations.length, 1);
});

test('ordinary production browser login stays on its origin and explains missing portal configuration', async () => {
  const h = harness(async () => authResult('unused'), undefined, { userAgent: 'Ordinary browser', authOptions: { autoSignIn: false } });
  h.boot(); await flush(); await h.render().signIn();
  assert.deepEqual(h.navigations, []); assert.equal(h.posts.length, 0);
  assert.equal(h.render().authError, 'Browser sign-in is not configured for this environment. Open this page in Pi Browser to sign in.');
});

test('configured OAuth requests use this environment callback and persist a bounded state transaction', async () => {
  const attempts = [];
  const h = harness(async () => authResult('unused'), undefined, { userAgent: 'Ordinary browser', authOptions: { autoSignIn: false },
    oauthSettings: { VITE_PI_OAUTH_CLIENT_ID: 'portal-configured-client', VITE_PI_OAUTH_ORIGIN: 'https://cryptoid-evolution.vercel.app', VITE_PI_OAUTH_NETWORK: 'mainnet' },
    sdk: { signIn: options => attempts.push(options) } });
  h.boot(); await flush(); await h.render().signIn();
  assert.equal(attempts.length, 1); assert.equal(attempts[0].redirectUri, 'https://cryptoid-evolution.vercel.app/signin/callback');
  assert.equal(attempts[0].clientId, 'portal-configured-client');
  const stored = JSON.parse(h.sessionStorage.getItem('cryptoid_pi_oauth_state_v2'));
  assert.equal(stored.network, 'mainnet'); assert.equal(stored.state, attempts[0].state); assert.equal(stored.returnTo, '/');
  assert.deepEqual(h.navigations, []); assert.equal(h.posts.length, 0);
});

test('signout retires a pending native sign-in without touching guest progress or stored purchases', async () => {
  const sdk = deferred(), h = harness(() => sdk.promise);
  h.localStorage.setItem('cryptoid_guest_save_mainnet', 'guest-progress');
  h.localStorage.setItem('cryptoid_owned_ship_skins_mainnet', 'existing-purchases');
  h.boot(); await flush(); await h.render().signOut();
  sdk.resolve(authResult('retired-token')); await flush();
  assert.equal(h.posts.length, 0); assert.equal(h.render().isAuthenticated, false);
  assert.equal(h.localStorage.getItem('cryptoid_guest_save_mainnet'), 'guest-progress');
  assert.equal(h.localStorage.getItem('cryptoid_owned_ship_skins_mainnet'), 'existing-purchases');
});

test('a full local store does not turn a verified Pi tab session into a guest', async () => {
  const h = harness(async () => authResult('synthetic'));
  h.localStorage.setItem = () => { throw Error('full'); };
  h.boot(); await flush();
  assert.equal(h.render().isAuthenticated, true);
  assert.equal(h.sessionStorage.getItem('token'), 'synthetic');
  assert.equal(h.render().authError, '');
  assert.equal(h.posts.length, 1);
});

test('a blocked hint read cannot bypass verification of an existing tab or cookie', async () => {
  for (const token of [null, 'synthetic']) {
    let calls = 0;
    const h = harness(async () => { throw Error('unexpected SDK'); }, undefined, {
      authOptions: { autoSignIn: false },
      get: async path => { assert.equal(path, '/user/me'); calls++; return { data: { user: { uid: 'pilot' } } }; },
    });
    h.localStorage.getItem = () => { throw Error('blocked'); };
    if (token) h.sessionStorage.setItem('token', token);
    h.boot(); await flush();
    assert.equal(h.render().user.uid, 'pilot');
    assert.equal(calls, 1);
  }
});

const sessionFailure = (code, response) => Object.assign(new Error('isolated read failure'), { isAxiosError: true, code, response });
const restoredSession = { data: { user: { uid: 'pilot', username: 'pilot', roles: [] }, canAdmin: true, adminMode: false } };

test('a late Testnet host check cannot replay an explicit Pi sign-in from the shop link', async () => {
  for (const cancelled of [false, true]) {
    let queries = 0, calls = 0;
    const startup = deferred();
    const h = harness(async () => {
      calls++;
      if (cancelled) throw new Error('cancelled by user');
      return authResult('explicit');
    }, undefined, {
      network: 'testnet', userAgent: 'generic',
      sdk: { getPiHostAppInfo: async () => ++queries === 1 ? startup.promise : { hostApp: 'pi-browser' } },
    });
    h.boot();
    // Shop invokes signIn for ?pi_signin=1 before the startup probe resolves.
    await h.render().signIn();
    assert.equal(queries, 2);
    startup.resolve({ hostApp: 'pi-browser' }); await flush();
    assert.equal(calls, 1);
    assert.equal(h.posts.length, cancelled ? 0 : 1);
    assert.equal(h.render().isAuthenticated, !cancelled);
    assert.equal(h.render().authReady, true);
    assert.equal(h.timers.size, 0);
  }
});

test('a first 401 on Testnet still allows one normal automatic Pi login after clearing the old token', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; return authResult('new-token'); }, undefined, {
    network: 'testnet', get: async () => { throw sessionFailure('ERR_BAD_REQUEST', { status: 401 }); },
  });
  h.sessionStorage.setItem('token', 'expired');
  h.boot(); await flush();
  assert.equal(calls, 1);
  assert.equal(h.posts.length, 1);
  assert.equal(h.sessionStorage.getItem('token'), 'new-token');
  assert.equal(h.render().isAuthenticated, true);
});

test('Testnet startup shares the 20 s verification deadline and recovers by reading the same session once', async () => {
  for (const [failure, elapsed] of [
    [sessionFailure('ECONNABORTED'), 10_000],
    [sessionFailure('ETIMEDOUT'), 10_507.2],
    [sessionFailure('ERR_NETWORK'), 850],
    ...[502, 503, 504].map(status => [sessionFailure('ERR_BAD_RESPONSE', { status }), 450]),
  ]) {
    const reads = [];
    let sdk = 0, clock = 0;
    const h = harness(() => { sdk++; }, undefined, {
      network: 'testnet', now: () => clock,
      get: async (url, config) => {
        reads.push([url, config.timeout]);
        if (reads.length === 1) { clock = elapsed; throw failure; }
        return restoredSession;
      },
    });
    h.localStorage.setItem('cryptoid_pi_session', '1');
    h.boot(); await flush();
    assert.deepEqual(reads, [['/user/me', 10_000], ['/user/me', Math.floor(20_000 - elapsed)]]);
    assert.equal(h.render().authReady, true);
    assert.equal(h.render().authError, '');
    assert.equal(h.render().user.uid, 'pilot');
    assert.equal(h.render().canAdmin, true);
    assert.deepEqual(h.accessUpdates, [true]);
    assert.equal(sdk, 0); assert.equal(h.posts.length, 0);
  }
});

test('a session retry never loops, repeats a denial, bypasses a retry-after header or replays Pi sign-in', async () => {
  for (const [network, first, second] of [
    ['mainnet', sessionFailure('ECONNABORTED')],
    ['testnet', sessionFailure('ERR_CANCELED')],
    ['testnet', sessionFailure('ERR_BAD_RESPONSE', { status: 503, headers: { 'retry-after': '60' } })],
    ...[400, 403, 410, 429, 500].map(status => ['testnet', sessionFailure('ERR_BAD_REQUEST', { status })]),
    ['testnet', sessionFailure('ERR_NETWORK'), sessionFailure('ETIMEDOUT')],
    ['testnet', sessionFailure('ERR_NETWORK'), sessionFailure('ERR_BAD_REQUEST', { status: 401 })],
    ['testnet', { data: { canAdmin: true } }],
  ]) {
    let calls = 0, sdk = 0;
    const h = harness(() => { sdk++; }, undefined, { network, get: async () => {
      const result = calls++ === 0 ? first : second;
      if (result instanceof Error) throw result;
      return result;
    } });
    h.sessionStorage.setItem('token', 'synthetic');
    h.boot(); await flush();
    const expired = second?.response?.status === 401;
    assert.equal(h.render().authReady, true);
    assert.equal(h.render().authError, expired ? 'Pi session expired. Sign in again.' : 'Could not verify the Pi session. Please retry.');
    assert.equal(h.sessionStorage.getItem('token'), expired ? null : 'synthetic');
    assert.equal(h.render().canAdmin, false); assert.equal(h.render().isAuthenticated, false);
    assert.equal(calls, second ? 2 : 1);
    assert.equal(sdk, 0); assert.equal(h.posts.length, 0);
  }
});

test('no startup retry after deadline, unmount, a newer token or a new sign-in attempt', async () => {
  for (const reason of ['deadline', 'unmount', 'token', 'attempt']) {
    let calls = 0, clock = 0;
    const h = harness(() => {}, undefined, {
      network: 'testnet', now: () => clock,
      get: async () => { calls++; throw sessionFailure('ERR_NETWORK'); },
    });
    h.sessionStorage.setItem('token', 'first');
    h.boot();
    if (reason === 'deadline') clock = 20_000;
    if (reason === 'unmount') h.unmount();
    if (reason === 'token') h.sessionStorage.setItem('token', 'second');
    if (reason === 'attempt') h.sessionStorage.setItem('cryptoid_pi_auth_attempt_v1', 'new');
    await flush();
    assert.equal(calls, 1); assert.equal(h.posts.length, 0);
    assert.deepEqual(h.accessUpdates, reason === 'deadline' ? [false] : []);
    assert.equal(h.render().authError, reason === 'deadline' ? 'Could not verify the Pi session. Please retry.' : '');
  }
});

test('a delayed retry cannot overwrite a newer tab session or grant owner access', async () => {
  let calls = 0;
  const reply = deferred();
  const h = harness(() => {}, undefined, { network: 'testnet', get: async () => {
    if (++calls === 1) throw sessionFailure('ERR_NETWORK');
    return reply.promise;
  } });
  h.sessionStorage.setItem('token', 'first'); h.boot(); await flush();
  assert.equal(calls, 2); assert.equal(h.render().authReady, false);
  h.sessionStorage.setItem('token', 'other');
  reply.resolve(restoredSession); await flush();
  assert.equal(h.render().user, null); assert.equal(h.render().canAdmin, false);
  assert.deepEqual(h.accessUpdates, []); assert.equal(h.posts.length, 0);
  assert.equal(h.sessionStorage.getItem('token'), 'other');
});

test('Testnet resumes each distinct open payment once and checks any UID against the verified session', async () => {
  const h = harness(async (_, found) => {
    for (const p of [
      { identifier: 'one', user_uid: 'verified' }, { identifier: 'one', user_uid: 'verified' },
      { identifier: 'other', user_uid: 'auth-test' }, { identifier: 'two' }, { identifier: '  ' }, { identifier: 'bad id' }, { identifier: 'x'.repeat(101) }, {},
    ]) await found(p);
    return authResult('synthetic');
  }, undefined, { network: 'testnet', authOptions: { autoSignIn: false }, post: async () => ({ data: { user: { uid: 'verified' }, canAdmin: false, adminMode: false } }) });
  h.boot(); await h.render().signIn();
  assert.equal(h.render().isAuthenticated, true);
  assert.deepEqual(h.posts.map(p => p.url), ['/user/signin', '/payments/incomplete', '/payments/incomplete']);
  assert.deepEqual(h.posts.slice(1).map(p => p.body.payment.identifier), ['one', 'two']);
});

test('Testnet drops cancelled, timed-out, rejected and late discoveries before the next login', async () => {
  for (const reason of ['cancel', 'timeout', '503']) {
    let calls = 0, old;
    const h = harness(async (_, found) => {
      if (++calls === 1) {
        old = found;
        await found({ identifier: 'abandoned' });
        await found({ identifier: 'repeated' });
        if (reason === 'cancel') throw new Error('cancelled');
        if (reason === 'timeout') return new Promise(() => {});
      } else {
        await old({ identifier: 'late' });
        await found({ identifier: 'repeated' });
      }
      return authResult('synthetic');
    }, undefined, { network: 'testnet', post: async () => {
      if (calls === 1) throw sessionFailure('ERR_BAD_RESPONSE', { status: 503 });
      return restoredSession;
    } });
    h.boot(); await flush();
    if (reason === 'timeout') { h.timeout(); await flush(); }
    assert.equal(h.render().isAuthenticated, false);
    assert.equal(h.posts.length, reason === '503' ? 1 : 0);
    await h.render().signIn();
    assert.equal(calls, 2);
    assert.deepEqual(h.posts.filter(p => p.url === '/payments/incomplete').map(p => p.body.payment.identifier), ['repeated']);
    assert.equal(h.render().isAuthenticated, true);
  }
});

test('Testnet ignores a replaced session during sign-in or between two pending confirmations', async () => {
  for (const pending of ['/user/signin', '/payments/incomplete']) {
    const reply = deferred();
    const h = harness(async (_, found) => {
      await found({ identifier: 'first' }); await found({ identifier: 'second' });
      return authResult('synthetic');
    }, undefined, { network: 'testnet', post: async url => url === pending ? reply.promise : restoredSession });
    h.boot(); await flush();
    assert.equal(h.posts.at(-1).url, pending);
    h.sessionStorage.setItem('token', 'replacement');
    reply.resolve(restoredSession); await flush();
    assert.equal(h.sessionStorage.getItem('token'), 'replacement');
    assert.equal(h.posts.length, pending === '/user/signin' ? 1 : 2);
    if (pending === '/user/signin') {
      assert.equal(h.render().isAuthenticated, false);
      assert.deepEqual(h.accessUpdates, []);
    }
  }
});

test('Testnet reports an unconfirmed sign-out and keeps the session until an explicit retry succeeds', async () => {
  for (const token of [null, 'isolated']) {
    const reads = [];
    let offline = true;
    const h = harness(async () => { throw Error('unexpected SDK'); }, undefined, {
      network: 'testnet', authOptions: { autoSignIn: false },
      get: async path => {
        reads.push(path);
        if (path === '/user/signout' && offline) throw sessionFailure('ERR_NETWORK');
        return restoredSession;
      },
    });
    if (token) h.sessionStorage.setItem('token', token);
    else h.localStorage.setItem('cryptoid_pi_session', '1');
    h.boot(); await flush();
    assert.equal(h.render().isAuthenticated, true);
    await h.render().signOut();
    assert.equal(h.render().isLoading, false);
    assert.equal(h.render().isAuthenticated, true);
    assert.equal(h.sessionStorage.getItem('token'), token);
    assert.equal(h.render().authError, 'Could not verify the Pi session. Please retry.');
    offline = false;
    await h.render().signOut();
    assert.equal(h.render().isAuthenticated, false);
    assert.equal(h.render().authError, '');
    assert.equal(h.sessionStorage.getItem('token'), null);
    assert.equal(h.localStorage.getItem('cryptoid_pi_session'), null);
    assert.deepEqual(reads, ['/user/me', '/user/signout', '/user/signout']);
  }
});

test('a late Testnet sign-out failure cannot change a newer sign-in', async () => {
  const request = deferred();
  const h = harness(async () => authResult('new-token'), undefined, {
    network: 'testnet', authOptions: { autoSignIn: false },
    get: path => path === '/user/signout' ? request.promise : Promise.resolve(restoredSession),
  });
  h.sessionStorage.setItem('token', 'previous');
  h.boot(); await flush();
  const retiring = h.render().signOut();
  await h.render().signIn();
  request.resolve(Promise.reject(sessionFailure('ERR_NETWORK')));
  await retiring;
  assert.equal(h.render().isAuthenticated, true);
  assert.equal(h.sessionStorage.getItem('token'), 'new-token');
  assert.equal(h.render().authError, '');
});
