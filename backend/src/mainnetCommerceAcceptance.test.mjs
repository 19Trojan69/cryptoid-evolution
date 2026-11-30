import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const axios = require('axios');
const commerce = require('../build/mainnetCommerce.js');
const { claimMainnetCommerceAcceptance } = require('../build/mainnetCommerceAcceptance.js');
const { MAINNET_COMMERCE_EVIDENCE_ID } = require('../build/mainnetEvidence.js');
const mountAdmin = require('../build/handlers/admin.js').default;
const mountPayments = require('../build/handlers/payments.js').default;
const platform = require('../build/services/platformAPIClient.js');
const quotes = require('../build/purchaseQuote.js');
const receipts = require('../build/paymentReceipt.js');
const key = 'synthetic-scoped-key';
const wallet = 'G' + 'A'.repeat(55);
const revision = '1'.repeat(40);
const get = (obj, path) => path.split('.').reduce((v, k) => v?.[k], obj);
const put = (obj, path, value) => {
  const parts = path.split('.'), final = parts.pop();
  let target = obj;
  for (const part of parts) target = target[part] ??= {};
  target[final] = structuredClone(value);
};
const unset = (obj, path) => {
  const parts = path.split('.'), final = parts.pop();
  const parent = parts.reduce((v, k) => v?.[k], obj);
  if (parent) delete parent[final];
};
const matches = (doc, query) => Object.entries(query).every(([path, value]) => {
  if (path === '$or') return value.some(part => matches(doc, part));
  const actual = get(doc, path);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.entries(value).every(([op, arg]) => op === '$exists' ? (actual !== undefined) === arg
      : op === '$ne' ? actual !== arg : op === '$gt' ? actual > arg : false);
  }
  return actual === value;
});
function collection(initial = []) {
  const rows = structuredClone(initial), writes = [];
  const store = {
    rows, writes, beforeWrite: null, fail: false,
    async findOne(query) { await Promise.resolve(); if (store.fail) throw Error('storage'); return structuredClone(rows.find(row => matches(row, query)) ?? null); },
    async updateOne(query, update, options) {
      await Promise.resolve();
      if (store.fail) throw Error('storage');
      if (store.beforeWrite) await store.beforeWrite(query, update);
      let row = rows.find(value => matches(value, query));
      const insert = !row;
      if (!row && options?.upsert) row = { ...query, ...structuredClone(update.$setOnInsert) };
      if (!row) return { acknowledged: true, matchedCount: 0, upsertedCount: 0 };
      const next = structuredClone(row);
      for (const [path, value] of Object.entries(update.$set ?? {})) put(next, path, value);
      for (const path of Object.keys(update.$unset ?? {})) unset(next, path);
      if (rows.some(other => other !== row && (next._id && other._id === next._id || next.pi_payment_id && other.pi_payment_id === next.pi_payment_id
        || typeof next.mainnet_armor_reservation_key === 'string' && other.mainnet_armor_reservation_key === next.mainnet_armor_reservation_key))) {
        throw Object.assign(Error('duplicate'), { code: 11000 });
      }
      for (const field of Object.keys(row)) delete row[field];
      Object.assign(row, next); if (insert) rows.push(row);
      writes.push(structuredClone({ query, update }));
      return { acknowledged: true, matchedCount: insert ? 0 : 1, upsertedCount: insert ? 1 : 0 };
    },
  };
  return store;
}
function fixture(t) {
  const settings = { CRYPTOID_APP_NETWORK: 'mainnet', VERCEL_PROJECT_PRODUCTION_URL: 'cryptoid-evolution.vercel.app',
    PI_MAINNET_APP_ID: 'synthetic-app', PI_MAINNET_API_KEY: key, PI_MAINNET_WALLET_ADDRESS: wallet,
    VERCEL_GIT_COMMIT_SHA: revision, ADMIN_PI_UID: 'owner' };
  const saved = Object.fromEntries(Object.keys(settings).map(name => [name, process.env[name]]));
  Object.assign(process.env, settings);
  t.after(() => { for (const [name, value] of Object.entries(saved)) value === undefined ? delete process.env[name] : process.env[name] = value; });
  const approval = { status: 'approved', sourceUrl: 'https://develop.pi/app/synthetic-app', evidenceSha256: 'a'.repeat(64) };
  const proof = { _id: MAINNET_COMMERCE_EVIDENCE_ID, schemaVersion: 1, scope: 'non_nft_commerce', network: 'Pi Network',
    appId: 'synthetic-app', walletAddress: wallet, codeRevision: revision, reviewedBy: 'owner',
    keyFingerprint: createHash('sha256').update(key).digest('hex'), reviewedAt: new Date(Date.now() - 1000).toISOString(),
    validUntil: new Date(Date.now() + 3600000).toISOString(), walletApproval: { ...approval }, appApproval: { ...approval },
    walletConnection: { status: 'connected', appId: 'synthetic-app', network: 'Pi Network', walletAddress: wallet,
      codeRevision: revision, sourceUrl: approval.sourceUrl, evidenceSha256: 'b'.repeat(64) } };
  const admin = collection([proof]), orders = collection();
  const req = { headers: { 'x-cryptoid-app-network': 'mainnet' }, body: {}, session: { currentUser: { uid: 'owner', username: 'owner' } },
    get(name) { return this.headers[name]; }, app: { locals: { adminCollection: admin, orderCollection: orders, userCollection: {},
      databaseClient: { db: () => ({ command: async () => ({ ok: 1 }) }) } } } };
  const routes = {}, middleware = [], paymentRoutes = {}, piPayments = new Map(), posts = [];
  mountAdmin({ use(fn) { middleware.push(fn); }, get(path, fn) { routes['GET ' + path] = fn; }, post(path, fn) { routes['POST ' + path] = fn; } });
  mountPayments({ post(path, fn) { paymentRoutes[path] = fn; } });
  const pi = { async get(path) { return { data: structuredClone(piPayments.get(path.split('/').at(-1))) }; },
    async post(path) { posts.push(path); const parts = path.split('/'); const p = piPayments.get(parts.at(-2));
      if (parts.at(-1) === 'approve') p.status.developer_approved = true;
      if (parts.at(-1) === 'complete') p.status.developer_completed = true;
      return { data: {} }; } };
  t.mock.method(platform, 'platformAPIClientForRequest', () => pi);
  t.mock.method(quotes, 'capturePurchaseQuote', async () => undefined);
  t.mock.method(receipts, 'readPaymentReceipt', async () => ({}));
  t.mock.method(axios, 'get', async () => { throw Error('No completed checkout should be probed by acceptance prerequisites'); });
  const response = () => ({ code: 200, status(code) { this.code = code; return this; }, setHeader() {}, json(body) { this.body = body; return this; } });
  const h = { req, admin, orders, proof: admin.rows[0], posts, piPayments,
    async call(method = 'GET', path = '/mainnet-commerce-acceptance', body) {
      req.body = body; const res = response();
      for (const fn of middleware) { let proceed = false; await fn(req, res, () => { proceed = true; }); if (!proceed) return res; }
      await routes[method + ' ' + path](req, res); return res;
    },
    async prepare() { return h.call('POST', '/mainnet-commerce-acceptance', { action: 'prepare', confirm: true }); },
    async pay(path, id = 'acceptance-payment') {
      req.body = path === '/incomplete' ? { payment: { identifier: id } } : { paymentId: id, txid: 'c'.repeat(64) };
      const res = response(); await paymentRoutes[path](req, res); return res;
    },
    state() { return admin.rows.find(row => row._id === commerce.MAINNET_COMMERCE_RELEASE_ID); },
    plan() { const state = h.state(); return state?.acceptancePlans?.[state.activeAcceptanceSlot]; },
    payment(planId, id = 'acceptance-payment') { const p = { identifier: id, user_uid: 'owner', direction: 'user_to_app', network: 'Pi Network',
      to_address: wallet, amount: 0.15, metadata: { mainnetAcceptancePlanId: planId, productId: 'weapon_twin', quantity: 1, weaponModel: 2 },
      status: {}, transaction: { txid: 'c'.repeat(64) } }; piPayments.set(id, p); return p; },
    expire() { const plan = h.plan(); plan.createdAt = new Date(Date.now() - 700000); plan.validUntil = new Date(plan.createdAt.getTime() + 600000); },
    async hold() { return h.call('POST', '/mainnet-commerce-release', { action: 'hold', revision: h.state()?.revision ?? 0 }); },
  };
  return h;
}

test('owner status is read-only and explicit preparation creates only the fixed quote without releasing commerce', async t => {
  const h = fixture(t);
  const status = await h.call(); assert.equal(status.code, 200); assert.equal(status.body.available, true);
  assert.equal(status.body.plan, null); assert.equal(h.admin.writes.length, 0);
  assert.deepEqual(status.body.checks.map(c => c.id), ['database', 'appNetwork', 'piPayments', 'walletConnection', 'externalPiApproval']);
  const prepared = await h.prepare(); assert.equal(prepared.code, 200);
  const plan = prepared.body.plan;
  assert.equal(plan.productId, 'weapon_twin'); assert.equal(plan.quantity, 1); assert.equal(plan.weaponModel, 2); assert.equal(plan.amount, .15);
  assert.equal(plan.network, 'Pi Network'); assert.equal(plan.appId, 'synthetic-app'); assert.equal(plan.walletAddress, wallet);
  assert.equal(plan.codeRevision, revision); assert.equal(plan.status, 'open'); assert.equal('keyFingerprint' in plan, false);
  assert.equal(h.state().released, false); assert.equal(h.state().expiresAt, undefined); assert.equal(h.plan().expiresAt, undefined);
  assert.equal((await h.prepare()).body.plan.id, plan.id); assert.equal(h.orders.rows.length, 0); assert.equal(h.posts.length, 0);
});

for (const [name, change, expected] of [
  ['anonymous', h => { h.req.session.currentUser = null; }, 401],
  ['non-owner', h => { h.req.session.currentUser.uid = 'other'; }, 403],
  ['Testnet', h => { h.req.headers['x-cryptoid-app-network'] = 'testnet'; }, 403],
  ['missing scoped key', () => { delete process.env.PI_MAINNET_API_KEY; }, 409],
  ['pending wallet', h => { h.proof.walletApproval.status = 'pending'; }, 409],
  ['unconnected wallet', h => { h.proof.walletConnection.status = 'pending'; }, 409],
  ['unapproved app', h => { h.proof.appApproval.status = 'pending'; }, 409],
  ['wrong evidence scope', h => { h.proof.scope = 'all'; }, 409],
]) test(`preparation rejects ${name} without writes or payment`, async t => {
  const h = fixture(t); change(h); assert.equal((await h.prepare()).code, expected);
  assert.equal(h.admin.writes.length, 0); assert.equal(h.orders.writes.length, 0); assert.equal(h.posts.length, 0);
});

test('preparation requires conscious confirmation and ignores no supplied quote or ready flag', async t => {
  const h = fixture(t);
  for (const body of [{ action: 'prepare' }, { action: 'prepare', confirm: false }, { action: 'prepare', confirm: true, amount: .01 }, { ready: true }]) {
    assert.equal((await h.call('POST', '/mainnet-commerce-acceptance', body)).code, 400);
  }
  assert.equal(h.admin.writes.length, 0);
});

test('concurrent preparation creates one plan and distinct Pi payment claims have one atomic winner', async t => {
  const h = fixture(t); const prepared = await Promise.all(Array.from({ length: 20 }, () => h.prepare()));
  assert.ok(prepared.some(r => r.code === 200)); assert.equal(Object.keys(h.state().acceptancePlans).length, 1);
  const id = h.plan().id;
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => claimMainnetCommerceAcceptance(h.req, h.payment(id, 'payment-' + i))));
  assert.equal(results.filter(Boolean).length, 1);
  const winner = h.plan().paymentId;
  assert.equal(await claimMainnetCommerceAcceptance(h.req, h.piPayments.get(winner)), id);
  const before = structuredClone(h.plan()); h.expire();
  assert.equal((await h.prepare()).code, 409); assert.equal(h.plan().id, before.id); assert.equal(h.plan().paymentId, winner);
});

for (const [name, mutate] of [
  ['account', p => { p.user_uid = 'other'; }], ['network', p => { p.network = 'Pi Testnet'; }],
  ['recipient', p => { p.to_address = 'G' + 'B'.repeat(55); }], ['direction', p => { p.direction = 'app_to_user'; }],
  ['amount', p => { p.amount = .01; }], ['product', p => { p.metadata.productId = 'weapon_plasma'; }],
  ['quantity', p => { p.metadata.quantity = 2; }], ['legacy model', p => { p.metadata.weaponModel = 1; }],
  ['power variant', p => { p.metadata.powerModel = 1; }], ['other plan', p => { p.metadata.mainnetAcceptancePlanId = 'f'.repeat(32); }],
  ['unknown metadata', p => { p.metadata.ready = true; }], ['cancelled', p => { p.status.cancelled = true; }],
]) test(`authoritative acceptance claim rejects changed ${name}`, async t => {
  const h = fixture(t); await h.prepare(); const p = h.payment(h.plan().id); mutate(p);
  assert.equal(await claimMainnetCommerceAcceptance(h.req, p), null); assert.equal(h.plan().paymentId, undefined);
});

test('expired unclaimed plans can be consciously renewed, Hold revokes even already-held admission', async t => {
  const h = fixture(t); await h.prepare(); const first = h.plan().id; h.expire();
  assert.equal(await claimMainnetCommerceAcceptance(h.req, h.payment(first)), null);
  assert.equal((await h.prepare()).code, 200); assert.notEqual(h.plan().id, first);
  const revoked = h.plan().id; assert.equal((await h.hold()).code, 200); assert.equal(h.state().acceptanceEpoch, 1);
  assert.equal(await claimMainnetCommerceAcceptance(h.req, h.payment(revoked)), null);
  assert.equal((await h.call()).body.plan.status, 'revoked'); assert.equal((await h.prepare()).code, 200);
  assert.notEqual(h.plan().id, revoked);
});

test('a Hold winning the final atomic claim stops upstream approval after initial order admission', async t => {
  const h = fixture(t); await h.prepare(); h.payment(h.plan().id);
  let claims = 0;
  h.admin.beforeWrite = async query => {
    if (!Object.keys(query).some(k => k.endsWith('.validUntil'))) return;
    if (++claims === 2) { h.admin.beforeWrite = null; assert.equal((await h.hold()).code, 200); }
  };
  assert.equal((await h.pay('/approve')).body.error, 'mainnet_acceptance_not_authorized');
  assert.equal(h.posts.length, 0); assert.equal(h.orders.rows[0].paid, false);
  assert.equal((await h.prepare()).code, 409);
});

test('expiry during quote capture occurs before any plan claim and cannot reach Pi approval', async t => {
  const h = fixture(t); await h.prepare(); h.payment(h.plan().id);
  t.mock.method(quotes, 'capturePurchaseQuote', async () => { h.expire(); return undefined; });
  assert.equal((await h.pay('/approve')).body.error, 'mainnet_acceptance_not_authorized');
  assert.equal(h.plan().paymentId, undefined); assert.equal(h.posts.length, 0); assert.equal(h.orders.rows.length, 0);
});

test('normal owner checkout records real approval, then survives Hold, expiry and deployment changes exactly once', async t => {
  const h = fixture(t); await h.prepare(); const p = h.payment(h.plan().id);
  assert.equal((await h.pay('/approve')).code, 200);
  const order = h.orders.rows[0]; assert.equal(order.mainnet_acceptance_plan_id, h.plan().id);
  assert.equal(order.to_address, wallet); assert.equal(order.payment_network, 'Pi Network'); assert.equal(order.payment_amount_pi, .15);
  assert.equal(order.paid, false); assert.equal(h.state().released, false);
  h.expire(); await h.hold(); process.env.VERCEL_GIT_COMMIT_SHA = '2'.repeat(40);
  assert.equal((await h.pay('/approve')).code, 200); assert.equal(h.posts.filter(path => path.endsWith('/approve')).length, 1);
  p.status.transaction_verified = true;
  const results = await Promise.all([h.pay('/complete'), h.pay('/incomplete')]);
  assert.ok(results.every(r => r.code === 200)); assert.equal(order.paid, true);
  assert.equal(h.orders.writes.filter(w => w.update.$set?.paid === true).length, 1);
  assert.equal((await h.pay('/incomplete')).code, 200);
});

test('changed acceptance marker after Pi approval cannot complete or recover another plan', async t => {
  const h = fixture(t); await h.prepare(); const p = h.payment(h.plan().id);
  assert.equal((await h.pay('/approve')).code, 200); p.status.transaction_verified = true;
  p.metadata.mainnetAcceptancePlanId = 'f'.repeat(32);
  assert.equal((await h.pay('/complete')).code, 400); assert.equal((await h.pay('/incomplete')).code, 400);
  assert.equal(h.orders.rows[0].paid, false); assert.equal(h.posts.filter(path => path.endsWith('/complete')).length, 0);
});

test('claimed unresolved older revision blocks preparation and active-slot CAS prevents old/new races', async t => {
  const h = fixture(t); await h.prepare(); const old = h.plan(); const p = h.payment(old.id);
  assert.equal(await claimMainnetCommerceAcceptance(h.req, p), old.id);
  process.env.VERCEL_GIT_COMMIT_SHA = '2'.repeat(40); h.proof.codeRevision = process.env.VERCEL_GIT_COMMIT_SHA;
  h.proof.walletConnection.codeRevision = process.env.VERCEL_GIT_COMMIT_SHA;
  const blocked = await h.prepare(); assert.equal(blocked.code, 409); assert.equal(blocked.body.blockedReason, 'previous_acceptance_unresolved');
  assert.equal(Object.keys(h.state().acceptancePlans).length, 1);
  h.orders.rows.push({ pi_payment_id: p.identifier, user: 'owner', product_id: 'weapon_twin', quantity: 1, weapon_model: 2,
    payment_amount_pi: .15, to_address: wallet, payment_network: 'Pi Network', mainnet_acceptance_plan_id: old.id,
    paid: true, txid: 'c'.repeat(64), completed_at: new Date() });
  assert.equal((await h.prepare()).code, 200); assert.notEqual(h.plan().id, old.id);
  const newSlot = h.state().activeAcceptanceSlot;
  process.env.VERCEL_GIT_COMMIT_SHA = revision; h.proof.codeRevision = revision; h.proof.walletConnection.codeRevision = revision;
  assert.equal(await claimMainnetCommerceAcceptance(h.req, p), null); assert.equal(h.state().activeAcceptanceSlot, newSlot);
});

test('admin test mode cannot spend even with an otherwise valid acceptance plan', async t => {
  const h = fixture(t); h.req.session.adminMode = true;
  assert.equal((await h.prepare()).code, 200); h.payment(h.plan().id);
  assert.equal((await h.pay('/approve')).code, 403); assert.equal(h.posts.length, 0); assert.equal(h.plan().paymentId, undefined);
});

test('authoritative armor cancellation alone can retire an unpaid permanent reservation', async t => {
  const h = fixture(t); const armor = { identifier: 'armor-payment', user_uid: 'owner', direction: 'user_to_app', network: 'Pi Network',
    to_address: wallet, amount: 19.9, metadata: { productId: 'armor_hull_mk1' }, status: { cancelled: true } };
  h.piPayments.set(armor.identifier, armor);
  const { permanentArmorReservationKey } = require('../build/mainnetArmorReservation.js');
  const reservation = permanentArmorReservationKey('owner', { id: 'armor_hull_mk1', kind: 'armor' }, 'Pi Network');
  h.orders.rows.push({ pi_payment_id: armor.identifier, user: 'owner', product_id: 'armor_hull_mk1', payment_network: 'Pi Network',
    paid: false, mainnet_armor_reservation_key: reservation });
  armor.status.transaction_verified = true;
  assert.equal((await h.pay('/cancelled_payment', armor.identifier)).code, 409);
  assert.equal(h.orders.rows[0].mainnet_armor_reservation_key, reservation);
  armor.status.transaction_verified = false; armor.status.cancelled = false;
  assert.equal((await h.pay('/cancelled_payment', armor.identifier)).code, 400);
  assert.equal(h.orders.rows[0].mainnet_armor_reservation_key, reservation);
  armor.status.cancelled = true;
  assert.equal((await h.pay('/cancelled_payment', armor.identifier)).code, 200);
  assert.equal(h.orders.rows[0].mainnet_armor_reservation_key, undefined); assert.equal(h.orders.rows[0].cancelled, true);
});

for (const productId of ['weapon_twin', 'weapon_rapid_twin', 'weapon_triple', 'weapon_plasma', 'start_shield', 'start_rapid', 'start_overdrive', 'start_emp', 'start_bomb', 'armor_hull_mk1', 'armor_hull_mk2']) {
  test(`ordinary release approves the canonical ${productId} without widening the full release`, async t => {
    const h = fixture(t); const offer = require('../build/hangarCatalog.js').findOffer(productId);
    t.mock.method(commerce, 'mainnetCommercePurchasesReleased', async () => true);
    const p = h.payment(undefined); p.metadata = { productId }; p.amount = offer.pricePi;
    if (offer.kind === 'weapon') Object.assign(p.metadata, { quantity: 1, weaponModel: 2 });
    if (offer.kind === 'power') Object.assign(p.metadata, { quantity: 1, powerModel: 1 });
    if (productId === 'armor_hull_mk2') h.orders.rows.push({ pi_payment_id: 'prior-armor', user: 'owner', product_id: 'armor_hull_mk1', paid: true, payment_network: 'Pi Network' });
    assert.equal((await h.pay('/approve')).code, 200);
    assert.equal(h.posts.length, 1); assert.equal(h.orders.rows.find(o => o.pi_payment_id === p.identifier).product_id, productId);
    assert.equal(h.state(), undefined);
  });
}

test('ordinary release cannot approve ship upgrades or substitute browser release flags', async t => {
  const h = fixture(t); t.mock.method(commerce, 'mainnetCommercePurchasesReleased', async () => true);
  const p = h.payment(undefined); p.metadata = { productId: 'ship_01_stage_2' }; p.amount = 9.9;
  assert.equal((await h.pay('/approve')).body.error, 'mainnet_release_pending');
  assert.equal(h.posts.length, 0); assert.equal(h.orders.rows.length, 0);
});

test('two different Mainnet payment requests cannot both approve one permanent armor benefit', async t => {
  const h = fixture(t); t.mock.method(commerce, 'mainnetCommercePurchasesReleased', async () => true);
  for (const id of ['armor-a', 'armor-b']) { const p = h.payment(undefined, id); p.metadata = { productId: 'armor_hull_mk1' }; p.amount = 19.9; }
  // Requests carry their own immutable bodies, as separate Express requests do.
  const paths = {};
  mountPayments({ post(path, fn) { paths[path] = fn; } });
  const call = async id => { const req = { ...h.req, body: { paymentId: id } };
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await paths['/approve'](req, res); return res; };
  const results = await Promise.all([call('armor-a'), call('armor-b')]);
  assert.equal(results.filter(r => r.code === 200).length, 1); assert.equal(h.posts.length, 1);
  assert.equal(h.orders.rows.filter(o => typeof o.mainnet_armor_reservation_key === 'string').length, 1);
  const winner = h.posts[0].split('/').at(-2);
  assert.equal((await call(winner)).code, 200); assert.equal(h.posts.length, 1);
});

test('a missing order after a claimed ambiguous approval never rearms on a new revision', async t => {
  const h = fixture(t); await h.prepare(); const p = h.payment(h.plan().id);
  assert.ok(await claimMainnetCommerceAcceptance(h.req, p));
  process.env.VERCEL_GIT_COMMIT_SHA = '2'.repeat(40); h.proof.codeRevision = process.env.VERCEL_GIT_COMMIT_SHA;
  h.proof.walletConnection.codeRevision = process.env.VERCEL_GIT_COMMIT_SHA;
  assert.equal((await h.prepare()).body.blockedReason, 'previous_acceptance_unresolved');
  assert.equal(Object.keys(h.state().acceptancePlans).length, 1); assert.equal(h.orders.rows.length, 0);
});
