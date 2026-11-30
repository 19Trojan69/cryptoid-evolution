import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const axios = require("axios");
const evidenceModule = require("../build/mainnetEvidence.js");
const commerce = require("../build/mainnetCommerce.js");
const fullRelease = require("../build/mainnetRelease.js");
const policy = require("../build/paymentPolicy.js");
const { hangarCatalog, findOffer } = require("../build/hangarCatalog.js");
const key = "synthetic-commerce-key-not-a-credential", wallet = "G" + "A".repeat(55), revision = "4".repeat(40);
const envNames = ["CRYPTOID_APP_NETWORK", "VERCEL_PROJECT_PRODUCTION_URL", "PI_MAINNET_APP_ID", "PI_MAINNET_API_KEY",
  "PI_MAINNET_WALLET_ADDRESS", "VERCEL_GIT_COMMIT_SHA", "CRYPTOID_CODE_REVISION", "ADMIN_PI_UID"];
function environment(t) {
  const old = Object.fromEntries(envNames.map(name => [name, process.env[name]]));
  for (const name of envNames) delete process.env[name];
  Object.assign(process.env, { CRYPTOID_APP_NETWORK: "mainnet", VERCEL_PROJECT_PRODUCTION_URL: "cryptoid-evolution.vercel.app",
    PI_MAINNET_APP_ID: "synthetic-mainnet-app", PI_MAINNET_API_KEY: key, PI_MAINNET_WALLET_ADDRESS: wallet,
    VERCEL_GIT_COMMIT_SHA: revision, ADMIN_PI_UID: "owner" });
  t.after(() => { for (const [name, value] of Object.entries(old)) value === undefined ? delete process.env[name] : process.env[name] = value; });
}
function proof() {
  const approval = { status: "approved", evidenceSha256: "a".repeat(64), sourceUrl: "https://develop.pi/app/synthetic-mainnet-app" };
  return { scope: "non_nft_commerce", schemaVersion: 1, network: "Pi Network", appId: "synthetic-mainnet-app", walletAddress: wallet,
    codeRevision: revision, reviewedBy: "owner", keyFingerprint: createHash("sha256").update(key).digest("hex"),
    reviewedAt: new Date(Date.now() - 300_000).toISOString(), validUntil: new Date(Date.now() + 3600_000).toISOString(),
    walletApproval: { ...approval }, appApproval: { ...approval },
    walletConnection: { status: "connected", appId: "synthetic-mainnet-app", network: "Pi Network", walletAddress: wallet,
      codeRevision: revision, evidenceSha256: "c".repeat(64), sourceUrl: approval.sourceUrl },
    checkoutPaymentId: "commerce-checkout", checkoutAcceptance: { kind: "end_to_end_u2a", codeRevision: revision,
      paymentId: "commerce-checkout", reviewedBy: "owner", verifiedAt: new Date(Date.now() - 600_000).toISOString(), evidenceSha256: "d".repeat(64) } };
}
function fixture(t, { commerceProof = proof(), productId = "weapon_twin", storedCommerce, network = "mainnet" } = {}) {
  const offer = findOffer(productId), amount = offer.pricePi;
  const order = { pi_payment_id: "commerce-checkout", user: "owner", product_id: productId, paid: true, payment_network: "Pi Network",
    payment_amount_pi: amount, quantity: 1, weapon_model: 1, to_address: wallet, txid: "b".repeat(64),
    approved_at: new Date(Date.now() - 1200_000), completed_at: new Date(Date.now() - 900_000) };
  const payment = { identifier: order.pi_payment_id, user_uid: "owner", direction: "user_to_app", amount,
    metadata: { productId }, network: "Pi Network", to_address: wallet,
    status: { developer_approved: true, developer_completed: true, transaction_verified: true }, transaction: { txid: order.txid } };
  const records = new Map([[evidenceModule.MAINNET_EVIDENCE_ID, proof()],
    ["mainnet-release:v1", { released: false, revision: 7 }]]);
  if (commerceProof) records.set(evidenceModule.MAINNET_COMMERCE_EVIDENCE_ID, commerceProof);
  if (storedCommerce) records.set(commerce.MAINNET_COMMERCE_RELEASE_ID, structuredClone(storedCommerce));
  const adminReads = [], writes = [], apiReads = [], orderReads = [];
  const matches = (record, query) => Object.entries(query).every(([field, value]) => field === "_id" || record[field] === value);
  const adminCollection = {
    async findOne(query) { adminReads.push(query); await Promise.resolve(); return structuredClone(records.get(query._id) ?? null); },
    async updateOne(query, update, options) {
      await Promise.resolve();
      let record = records.get(query._id);
      if (!record && options?.upsert) {
        record = { _id: query._id, ...structuredClone(update.$setOnInsert) }; records.set(query._id, record);
      }
      if (!record || !matches(record, query)) return { matchedCount: 0 };
      Object.assign(record, structuredClone(update.$set)); writes.push(structuredClone({ query, update }));
      return { matchedCount: 1 };
    },
  };
  t.mock.method(axios, "get", async (url, options) => { apiReads.push({ url, options }); return { data: structuredClone(payment) }; });
  t.mock.method(axios, "post", async () => { throw Error("Readiness may not invoke a Pi write"); });
  const req = { headers: { "x-cryptoid-app-network": network }, get: name => name === "x-cryptoid-app-network" ? network : undefined,
    session: { currentUser: { uid: "owner" } }, body: {}, app: { locals: { userCollection: {}, adminCollection,
      orderCollection: { async findOne(query) { orderReads.push(query); return structuredClone(order); },
        updateOne() { throw Error("Readiness may not change orders"); } },
      databaseClient: { db: () => ({ async command() { return { ok: 1 }; } }) } } } };
  return { req, records, order, payment, adminReads, writes, apiReads, orderReads,
    checks: async () => Object.fromEntries((await evidenceModule.inspectCheckoutEvidence(req, { commerce: true })).map(item => [item.id, item])) };
}
const ready = () => ({ ready: true, checks: [{ id: "database", ready: true, reason: "synthetic_acceptance" }] });
function routes(h, inspect = async () => ready()) {
  const handlers = {};
  commerce.mountMainnetCommerceRelease({ get(path, fn) { handlers[`GET ${path}`] = fn; }, post(path, fn) { handlers[`POST ${path}`] = fn; } }, inspect);
  return async (action, revision = 0, method = "POST") => {
    const req = { ...h.req, body: { action, revision } };
    const res = { code: 200, headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await handlers[`${method} /mainnet-commerce-release`](req, res);
    return res;
  };
}

test("commerce allowlist covers exactly eleven canonical offers and cannot widen Testnet or ship availability", () => {
  const expected = ["weapon_twin", "weapon_rapid_twin", "weapon_triple", "weapon_plasma", "start_shield", "start_rapid",
    "start_overdrive", "start_emp", "start_bomb", "armor_hull_mk1", "armor_hull_mk2"];
  assert.deepEqual(hangarCatalog.filter(policy.isNonNftMainnetOffer).map(offer => offer.id), expected);
  for (const offer of hangarCatalog) {
    const eligible = expected.includes(offer.id);
    assert.equal(policy.piPurchaseAllowed(offer, "Pi Network", { mainnetCommerceReleased: true }), eligible, offer.id);
    assert.equal(policy.piPurchaseAllowed(offer, "Pi Network"), false);
    for (const ownerTestnet of [false, true]) assert.equal(policy.piPurchaseAllowed(offer, "Pi Testnet",
      { mainnetCommerceReleased: true, mainnetReleased: true, ownerTestnet }), policy.testPiPurchaseAllowed(offer, "Pi Testnet", ownerTestnet));
  }
  for (const offer of [{ id: "weapon_future", kind: "weapon" }, { id: "weapon_twin", kind: "ship_upgrade" },
    { id: "armor_hull_mk1", kind: "power" }, { id: "__proto__", kind: "weapon" }, undefined]) {
    assert.equal(policy.isNonNftMainnetOffer(offer), false);
    assert.equal(policy.piPurchaseAllowed(offer, "Pi Network", { mainnetCommerceReleased: true }), false);
  }
  assert.equal(policy.piPurchaseAllowed(findOffer("ship_01_stage_2"), "Pi Network", { mainnetReleased: true }), true,
    "the separate full legacy release retains its original presentation policy");
});

test("reviewed non-NFT checkout can establish commerce readiness while the full NFT gate remains closed", async t => {
  environment(t); const h = fixture(t);
  const prepared = await commerce.inspectMainnetCommerceReadiness(h.req);
  assert.equal(prepared.ready, true);
  assert.equal(prepared.checks.some(check => ["nftIssuance", "nftMetadata"].includes(check.id)), false);
  const full = await fullRelease.inspectMainnetReadiness(h.req);
  assert.equal(full.ready, false);
  assert.equal(full.checks.find(check => check.id === "nftIssuance").ready, false);
  assert.equal(full.checks.find(check => check.id === "nftMetadata").ready, false);
  assert.equal((await fullRelease.readMainnetRelease(h.req)).enabled, false);
  assert.equal(h.writes.length, 0);
  assert.ok(h.apiReads.every(read => read.url === "https://api.minepi.com/v2/payments/commerce-checkout"));
});

for (const scope of [undefined, "full_nft", "non_nft_commerce_wrong"])
  test(`commerce rejects missing or foreign evidence scope: ${String(scope)}`, async t => {
    environment(t); const evidence = proof(); evidence.scope = scope;
    const h = fixture(t, { commerceProof: evidence });
    assert.equal((await commerce.inspectMainnetCommerceReadiness(h.req)).ready, false);
    assert.equal(h.orderReads.length + h.apiReads.length + h.writes.length, 0);
  });

test("legacy full evidence is never substituted for a missing commerce evidence record", async t => {
  environment(t); const h = fixture(t, { commerceProof: null });
  assert.equal((await commerce.inspectMainnetCommerceReadiness(h.req)).ready, false);
  assert.ok(h.adminReads.every(read => read._id === evidenceModule.MAINNET_COMMERCE_EVIDENCE_ID));
  assert.equal(h.orderReads.length + h.apiReads.length + h.writes.length, 0);
});

for (const name of ["CRYPTOID_APP_NETWORK", "PI_MAINNET_APP_ID", "PI_MAINNET_API_KEY", "PI_MAINNET_WALLET_ADDRESS", "VERCEL_GIT_COMMIT_SHA", "ADMIN_PI_UID"])
  test(`missing ${name} cannot read receipts or enable commerce`, async t => {
    environment(t); delete process.env[name]; const h = fixture(t);
    h.req.body = { mainnetCommerceReleased: true, ready: true, walletConnected: true };
    assert.equal((await commerce.inspectMainnetCommerceReadiness(h.req)).ready, false);
    assert.equal(await commerce.mainnetCommercePurchasesReleased(h.req), false);
    assert.equal(h.adminReads.filter(read => read._id === evidenceModule.MAINNET_COMMERCE_EVIDENCE_ID).length, 0);
    assert.equal(h.orderReads.length + h.apiReads.length + h.writes.length, 0);
  });

for (const [name, mutate] of [
  ["wallet pending", e => { e.walletApproval.status = "pending"; }],
  ["wallet not connected", e => { delete e.walletConnection; }],
  ["wallet bound to another app", e => { e.walletConnection.appId = "other-app"; }],
  ["app approval pending", e => { e.appApproval.status = "pending"; }],
  ["review bound to old revision", e => { e.codeRevision = "5".repeat(40); }],
]) test(`${name} prevents both commerce readiness and first-checkout prerequisites`, async t => {
  environment(t); const evidence = proof(); mutate(evidence); const h = fixture(t, { commerceProof: evidence });
  assert.equal((await commerce.inspectMainnetCommerceReadiness(h.req)).ready, false);
  assert.equal((await commerce.inspectMainnetCommerceReadiness(h.req, true)).ready, false);
  assert.equal(h.orderReads.length + h.apiReads.length + h.writes.length, 0);
});

test("a ship receipt cannot satisfy non-NFT commerce checkout evidence", async t => {
  environment(t); const h = fixture(t, { productId: "ship_01_stage_2" });
  const checks = await h.checks();
  assert.equal(checks.walletConnection.ready, true);
  assert.equal(checks.walletCheckout.ready, false);
  assert.equal((await commerce.inspectMainnetCommerceReadiness(h.req)).ready, false);
  assert.equal(h.apiReads.length, 0, "reject the NFT-bearing product before probing Pi");
});

test("first-checkout prerequisites omit only the not-yet-completed checkout and never create evidence", async t => {
  environment(t); const evidence = proof(); delete evidence.checkoutAcceptance; delete evidence.checkoutPaymentId;
  const h = fixture(t, { commerceProof: evidence });
  assert.equal((await commerce.inspectMainnetCommerceReadiness(h.req)).ready, false);
  const prerequisites = await commerce.inspectMainnetCommerceReadiness(h.req, true);
  assert.equal(prerequisites.ready, true);
  assert.deepEqual(prerequisites.checks.map(check => check.id), ["database", "appNetwork", "piPayments", "walletConnection", "externalPiApproval"]);
  assert.equal(h.orderReads.length + h.apiReads.length + h.writes.length, 0);
});

test("a stored release boolean cannot replace missing reviewed evidence", async t => {
  environment(t); const h = fixture(t, { commerceProof: null, storedCommerce: { released: true, revision: 2, acceptanceEpoch: 0 } });
  const state = await commerce.readMainnetCommerceRelease(h.req);
  assert.equal(state.released, true); assert.equal(state.enabled, false); assert.equal(state.ready, false);
  assert.equal(await commerce.mainnetCommercePurchasesReleased(h.req), false);
});

test("database failure and a Pi-unverified receipt keep a stored commerce release disabled", async t => {
  environment(t); const h = fixture(t, { storedCommerce: { released: true, revision: 1, acceptanceEpoch: 0 } });
  h.req.app.locals.databaseClient = { db: () => ({ async command() { throw Error("storage offline"); } }) };
  assert.equal((await commerce.inspectMainnetCommerceReadiness(h.req)).ready, false);
  assert.equal(await commerce.mainnetCommercePurchasesReleased(h.req), false);
  h.req.app.locals.databaseClient = { db: () => ({ async command() { return { ok: 1 }; } }) };
  h.payment.status.transaction_verified = false;
  assert.equal((await h.checks()).walletCheckout.ready, false);
  assert.equal(await commerce.mainnetCommercePurchasesReleased(h.req), false);
  assert.equal(h.writes.length, 0);
});

test("commerce release changes only its own revisioned record, preserving the full release", async t => {
  environment(t); const h = fixture(t), call = routes(h);
  const oldFull = structuredClone(h.records.get("mainnet-release:v1"));
  const result = await call("release");
  assert.equal(result.code, 200); assert.equal(result.body.enabled, true); assert.equal(result.body.revision, 1);
  assert.deepEqual(h.records.get("mainnet-release:v1"), oldFull);
  assert.ok(h.writes.every(write => write.query._id === commerce.MAINNET_COMMERCE_RELEASE_ID));
  assert.equal(h.records.get(commerce.MAINNET_COMMERCE_RELEASE_ID).acceptanceEpoch, 0);
});

test("stale commerce revision cannot write a release or acceptance epoch", async t => {
  environment(t); const old = { released: false, revision: 3, acceptanceEpoch: 2 };
  const h = fixture(t, { storedCommerce: old }), result = await routes(h)("release", 2);
  assert.equal(result.code, 409); assert.equal(result.body.error, "release_changed");
  assert.deepEqual(h.records.get(commerce.MAINNET_COMMERCE_RELEASE_ID), old);
  assert.equal(h.writes.length, 0);
});

test("concurrent release and Hold with the same revision have one state-changing winner", async t => {
  environment(t); const h = fixture(t), call = routes(h);
  const results = await Promise.all([call("release"), call("hold")]);
  assert.equal(results.filter(result => result.code === 200).length, 1);
  assert.equal(results.filter(result => result.code === 409).length, 1);
  assert.equal(h.records.get(commerce.MAINNET_COMMERCE_RELEASE_ID).revision, 1);
  assert.deepEqual(h.records.get("mainnet-release:v1"), { released: false, revision: 7 });
});

test("Hold persists before unavailable readiness and revokes unapproved acceptance through its epoch", async t => {
  environment(t); const old = { released: true, revision: 4, acceptanceEpoch: 3, acceptancePlans: { synthetic: { id: "retained" } } };
  const h = fixture(t, { storedCommerce: old }); let inspectedAfterWrite = false;
  const call = routes(h, async () => { inspectedAfterWrite = h.records.get(commerce.MAINNET_COMMERCE_RELEASE_ID).released === false; throw Error("offline"); });
  const result = await call("hold", 4);
  assert.equal(result.code, 200); assert.equal(inspectedAfterWrite, true);
  assert.equal(result.body.enabled, false); assert.equal(result.body.ready, false); assert.equal(result.body.released, false);
  assert.equal(result.body.revision, 5);
  const saved = h.records.get(commerce.MAINNET_COMMERCE_RELEASE_ID);
  assert.equal(saved.acceptanceEpoch, 4); assert.deepEqual(saved.acceptancePlans, old.acceptancePlans);
  assert.equal((await call(undefined, undefined, "GET")).body.revision, 5);
});

test("an explicit Hold in an already-held state still invalidates pending acceptance", async t => {
  environment(t); const h = fixture(t, { storedCommerce: { released: false, revision: 8, acceptanceEpoch: 1 } });
  const result = await routes(h)("hold", 8);
  assert.equal(result.code, 200); assert.equal(result.body.released, false); assert.equal(result.body.revision, 9);
  assert.equal(h.records.get(commerce.MAINNET_COMMERCE_RELEASE_ID).acceptanceEpoch, 2);
});

test("corrupt commerce state or a readiness outage cannot authorize release", async t => {
  environment(t); const h = fixture(t, { storedCommerce: { released: "yes", revision: 0, acceptanceEpoch: 0 } });
  assert.equal((await routes(h)("release")).code, 503); assert.equal(h.writes.length, 0);
  h.records.delete(commerce.MAINNET_COMMERCE_RELEASE_ID);
  assert.equal((await routes(h, async () => { throw Error("offline"); })("release")).code, 503);
  assert.equal(h.writes.length, 0);
});

test("Testnet requests cannot read or mutate the independent Mainnet release", async t => {
  environment(t); const h = fixture(t, { network: "testnet" }), call = routes(h);
  assert.equal((await call("release")).code, 403); assert.equal((await call(undefined, undefined, "GET")).code, 403);
  assert.equal(await commerce.mainnetCommercePurchasesReleased(h.req), false);
  assert.equal(h.adminReads.length + h.writes.length + h.orderReads.length + h.apiReads.length, 0);
});
