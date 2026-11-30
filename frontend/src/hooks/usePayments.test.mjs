import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

// Runs the actual hook. Only React scheduling, Pi's host bridge and transport
// are local substitutes; no account, wallet or live payment is contacted.
const source = readFileSync(new URL('./usePayments.ts', import.meta.url), 'utf8');
const code = transformSync(source.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, ''), { loader: 'ts' }).code;
function paymentHost({ denyRead = false, denyWrite = false, denyRemove = false, stored = '', omitAccountId = false } = {}) {
  const values = new Map([['cryptoid_pi_access_token', 'isolated-token'], ['cryptoid_payment_diagnostic', stored]]);
  const states = [], requests = [], payments = [], effects = [], scope = { denyRead, denyWrite, denyRemove };
  let stateIndex = 0;
  const env = {
    useState(initial) { const i = stateIndex++; states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], value => { states[i] = value; }]; },
    useRef: current => ({ current }), useCallback: fn => fn, useEffect: fn => effects.push(fn),
    PI_AUTH_ATTEMPT_KEY: "cryptoid_pi_auth_attempt_v1",
    PI_ACCESS_TOKEN_KEY: 'cryptoid_pi_access_token',
    sessionStorage: {
      getItem(key) { if (key === 'cryptoid_payment_diagnostic' && scope.denyRead) throw new DOMException('private-read', 'SecurityError'); return values.get(key) ?? null; },
      setItem(key, value) { if (key === 'cryptoid_payment_diagnostic' && scope.denyWrite) throw new DOMException('private-write', 'QuotaExceededError'); values.set(key, value); },
      removeItem(key) { if (key === 'cryptoid_payment_diagnostic' && scope.denyRemove) throw new DOMException('private-remove', 'SecurityError'); values.delete(key); },
    },
    axiosClient: { async get(path) {
      requests.push({ path });
      return { data: { user: { uid: 'isolated-user' } } };
    }, async post(path, body) {
      requests.push({ path, body });
      if (env.rejectPath === path) throw { response: { status: 503, data: { error: 'isolated_unavailable' } } };
      return { data: { approved: true, completed: true } };
    } },
    window: { Pi: {
      async authenticate() { return { accessToken: 'isolated-token', user: { uid: 'isolated-user' } }; },
      async createPayment(order, callbacks) {
        payments.push({ order, callbacks });
        if (env.mode === 'sdk-error') callbacks.onError(new Error('isolated-sdk-error'));
        if (env.mode === 'approve') await callbacks.onReadyForServerApproval('isolated-payment');
        if (env.mode === 'complete') await callbacks.onReadyForServerCompletion('isolated-payment', 'isolated-txid');
      },
    } },
  };
  const factory = new Function('env', 'with (env) {\n' + code + '\nreturn usePayments; }')(env);
  const api = factory({ isAuthenticated: true, accountId: omitAccountId ? undefined : 'isolated-user', network: 'testnet', onRequireAuth() { throw Error('unexpected login'); } });
  const cleanups = effects.map(fn => fn());
  return { env, api, states, values, payments, requests, scope, unmount: () => cleanups.forEach(fn => fn?.()),
    get loading() { return states[0]; }, get diagnostic() { return states[3]; },
    order: confirmed => api.orderProduct('Isolated Test-Pi', 0.01, { productId: 'weapon_twin', quantity: 1, weaponModel: 2 }, confirmed),
  };
}

test('unavailable optional diagnostic storage does not prevent the purchase hook from mounting', () => {
  const f = paymentHost({ denyRead: true });
  assert.equal(f.loading, false); assert.equal(f.diagnostic, '');
});

test('quota failure while recording an approval error releases busy state and allows an explicit retry', async () => {
  const f = paymentHost({ denyWrite: true });
  f.env.mode = 'approve'; f.env.rejectPath = '/payments/approve';
  await assert.doesNotReject(f.order());
  assert.equal(f.loading, false); assert.match(f.diagnostic, /^Approval: isolated_unavailable/);
  assert.equal(f.payments.length, 1);
  f.env.mode = 'complete'; f.env.rejectPath = undefined;
  let confirmed = 0;
  await f.order(() => { confirmed++; });
  assert.equal(f.loading, false); assert.equal(f.diagnostic, ''); assert.equal(confirmed, 1);
  assert.equal(f.payments.length, 2, 'only the explicit second click starts another order');
});

test('a denied diagnostic removal cannot stop checkout or its successful confirmation', async () => {
  const f = paymentHost({ denyRemove: true, stored: 'previous-error' }); f.env.mode = 'complete';
  let confirmed = 0;
  await assert.doesNotReject(f.order(() => { confirmed++; }));
  assert.equal(f.loading, false); assert.equal(f.diagnostic, ''); assert.equal(confirmed, 1);
  assert.equal(f.payments.length, 1);
  assert.deepEqual(f.requests.map(r => r.path), ['/payments/complete']);
});

test('SDK failures use the current in-memory diagnostic even when a stale persisted message cannot be removed', async () => {
  const f = paymentHost({ denyRead: true, denyWrite: true, denyRemove: true, stored: 'stale-private-message' });
  f.env.mode = 'sdk-error';
  await assert.doesNotReject(f.order());
  assert.equal(f.loading, false); assert.match(f.diagnostic, /^Pi SDK: isolated-sdk-error/);
  assert.equal(f.payments.length, 1);
});

test('a later SDK error preserves the specific approval failure without requiring a successful storage write', async () => {
  const f = paymentHost({ denyWrite: true }); f.env.mode = 'approve'; f.env.rejectPath = '/payments/approve';
  await assert.doesNotReject(f.order());
  const diagnostic = f.diagnostic;
  f.payments[0].callbacks.onError(new Error('less-specific-sdk-error'));
  assert.equal(f.loading, false); assert.equal(f.diagnostic, diagnostic);
});

test('healthy checkout keeps the existing metadata, confirmation request and single callback', async () => {
  const f = paymentHost(); f.env.mode = 'complete'; let confirmed = 0;
  await f.order(() => { confirmed++; });
  assert.deepEqual(f.payments[0].order, { amount: 0.01, memo: 'Isolated Test-Pi', metadata: { productId: 'weapon_twin', quantity: 1, weaponModel: 2 } });
  assert.deepEqual(f.requests, [{ path: '/payments/complete', body: { paymentId: 'isolated-payment', txid: 'isolated-txid' } }]);
  assert.equal(confirmed, 1); assert.equal(f.loading, false);
});

test('SDK account changes cannot replace mission credentials or open checkout', async () => {
  const f = paymentHost();
  f.env.window.Pi.authenticate = async () => ({ accessToken: 'different-account-token', user: { uid: 'different-user' } });
  await f.order();
  assert.equal(f.values.get('cryptoid_pi_access_token'), 'isolated-token');
  assert.equal(f.payments.length, 0); assert.equal(f.requests.length, 0);
  assert.match(f.diagnostic, /payment_account_mismatch/); assert.equal(f.loading, false);
});

test('a stale native authentication after signout or unmount cannot create payments', async () => {
  for (const retire of ['signout', 'unmount', 'network-account']) {
    const f = paymentHost(); let resolve;
    f.env.window.Pi.authenticate = () => new Promise(done => { resolve = done; });
    const request = f.order();
    if (retire === 'unmount') f.unmount();
    else if (retire === 'signout') f.values.set('cryptoid_pi_auth_attempt_v1', 'new-signout-attempt');
    else f.values.set('cryptoid_pi_access_token', 'different-network-account-token');
    resolve({ accessToken: 'isolated-token', user: { uid: 'isolated-user' } }); await request;
    assert.equal(f.payments.length, 0); assert.equal(f.requests.length, 0);
  }
});

test('delayed callbacks cannot contact API or claim a purchase after account switch', async () => {
  const f = paymentHost(); let confirmed = 0;
  await f.order(() => { confirmed++; });
  f.values.set('cryptoid_pi_access_token', 'new-account-token');
  const callback = f.payments[0].callbacks;
  await callback.onReadyForServerApproval('old-payment');
  await callback.onReadyForServerCompletion('old-payment', 'old-txid');
  await callback.onCancel('old-payment');
  assert.equal(f.requests.length, 0); assert.equal(confirmed, 0);
});

test('simultaneous repeated completion calls confirm the same payment only once', async () => {
  const f = paymentHost(); let confirmed = 0, resolve;
  await f.order(() => { confirmed++; });
  f.env.axiosClient.post = async (path, body) => { f.requests.push({ path, body }); return new Promise(done => { resolve = done; }); };
  const callback = f.payments[0].callbacks;
  const first = callback.onReadyForServerCompletion('same-payment', 'same-txid');
  const repeated = callback.onReadyForServerCompletion('same-payment', 'same-txid');
  assert.equal(f.requests.length, 1);
  resolve({ data: { completed: true } }); await Promise.all([first, repeated]);
  await callback.onReadyForServerCompletion('same-payment', 'same-txid');
  assert.equal(f.requests.length, 1); assert.equal(confirmed, 1); assert.equal(f.loading, false);
});

test('incomplete SDK payments for a different account never reach recovery API', async () => {
  const f = paymentHost(); let confirmed = 0;
  f.env.window.Pi.authenticate = async (_scopes, incomplete) => {
    incomplete({ identifier: 'other-account-payment', user_uid: 'different-user' });
    return { accessToken: 'isolated-token', user: { uid: 'isolated-user' } };
  };
  await f.order(() => { confirmed++; });
  assert.equal(f.requests.length, 0); assert.equal(f.payments.length, 0); assert.equal(confirmed, 0);
  assert.match(f.diagnostic, /payment_account_mismatch/);
});

test('cached SDK discovery resumes an incomplete payment in the latest same-account order', async () => {
  const f = paymentHost(); let discovered, confirmed = 0;
  f.env.window.Pi.authenticate = async (_scopes, incomplete) => { discovered = incomplete; return { accessToken: 'isolated-token', user: { uid: 'isolated-user' } }; };
  f.env.mode = 'complete'; await f.order();
  f.env.mode = undefined; await f.order(() => { confirmed++; });
  discovered({ identifier: 'unfinished-latest-order', user_uid: 'isolated-user' });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(f.requests.filter(request => request.path === '/payments/incomplete').length, 1);
  assert.equal(confirmed, 1); assert.equal(f.loading, false);
});

test('mission checkout without an account prop verifies the SDK account even with the same cached token', async () => {
  const f = paymentHost({ omitAccountId: true });
  f.env.window.Pi.authenticate = async () => ({ accessToken: 'isolated-token', user: { uid: 'different-user' } });
  await f.order();
  assert.deepEqual(f.requests.map(request => request.path), ['/user/me']);
  assert.equal(f.payments.length, 0);
  assert.equal(f.values.get('cryptoid_pi_access_token'), 'isolated-token');
  assert.match(f.diagnostic, /payment_account_mismatch/);
  assert.equal(f.states[2], 'Your Pi Browser account does not match this game session. Sign in with the same Pi account before retrying.');
});

test('mission checkout binds incomplete-payment recovery to the verified session account', async () => {
  const f = paymentHost({ omitAccountId: true }); let discovered;
  f.env.window.Pi.authenticate = async (_scopes, incomplete) => {
    discovered = incomplete;
    return { accessToken: 'isolated-token', user: { uid: 'isolated-user' } };
  };
  await f.order();
  assert.equal(f.payments.length, 1);
  discovered({ identifier: 'foreign-payment', user_uid: 'different-user' });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.deepEqual(f.requests.map(request => request.path), ['/user/me']);
  assert.match(f.diagnostic, /payment_account_mismatch/);
});

test('a same-token SDK reply without the authenticated user cannot open a mission checkout', async () => {
  const f = paymentHost();
  f.env.window.Pi.authenticate = async () => ({ accessToken: 'isolated-token' });
  await f.order();
  assert.equal(f.payments.length, 0); assert.equal(f.requests.length, 0);
  assert.match(f.diagnostic, /payment_account_mismatch/);
});

test('a verified mission SDK session retains its account binding across cached checkouts', async () => {
  const f = paymentHost({ omitAccountId: true }); let discovered, confirmed = 0;
  f.env.window.Pi.authenticate = async (_scopes, incomplete) => {
    discovered = incomplete;
    return { accessToken: 'isolated-token', user: { uid: 'isolated-user' } };
  };
  f.env.mode = 'complete'; await f.order(() => { confirmed++; });
  assert.equal(confirmed, 1); assert.equal(f.loading, false);
  f.env.mode = undefined; await f.order();
  discovered({ identifier: 'foreign-cached-payment', user_uid: 'different-user' });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.deepEqual(f.requests.map(request => request.path), ['/user/me', '/payments/complete']);
  assert.equal(f.payments.length, 2);
  assert.match(f.diagnostic, /payment_account_mismatch/);
});


test('controlled checkout validates again after SDK authentication and before opening a payment', async () => {
  const f = paymentHost(); const phases = [];
  f.env.window.Pi.authenticate = async () => { phases.push('authenticate'); return { accessToken: 'isolated-token', user: { uid: 'isolated-user' } }; };
  const create = f.env.window.Pi.createPayment;
  f.env.window.Pi.createPayment = async (...args) => { phases.push('create'); return create(...args); };
  const metadata = { productId: 'weapon_twin', quantity: 1, weaponModel: 2, mainnetAcceptancePlanId: 'a'.repeat(32) };
  await f.api.orderProduct('Controlled check', .15, metadata, undefined, async () => { phases.push('preflight'); return true; });
  assert.deepEqual(phases, ['authenticate', 'preflight', 'create']);
  assert.deepEqual(f.payments[0].order.metadata, metadata);
});

test('expired or held controlled preflight cannot create a new Pi payment', async () => {
  for (const outcome of [false, 'retired']) {
    const f = paymentHost(); let checked = 0;
    await f.api.orderProduct('Controlled check', .15, { productId: 'weapon_twin', quantity: 1, weaponModel: 2, mainnetAcceptancePlanId: 'a'.repeat(32) }, undefined, async () => {
      checked++; if (outcome === 'retired') f.values.set('cryptoid_pi_auth_attempt_v1','retired'); return outcome !== false;
    });
    assert.equal(checked, 1); assert.equal(f.payments.length, 0);
  }
});

test('incomplete controlled payment recovery never runs a fresh preflight or creates a new charge', async () => {
  const f = paymentHost(); let preflights = 0;
  f.env.window.Pi.authenticate = async (_scopes, receive) => {
    receive({ identifier: 'existing-check', user_uid: 'isolated-user' });
    return { accessToken: 'isolated-token', user: { uid: 'isolated-user' } };
  };
  await f.api.orderProduct('Controlled check', .15, { productId: 'weapon_twin', quantity: 1, weaponModel: 2 }, undefined, async () => { preflights++; return true; });
  assert.equal(preflights, 0); assert.equal(f.payments.length, 0);
  assert.deepEqual(f.requests.map(request => request.path), ['/payments/incomplete']);
});
