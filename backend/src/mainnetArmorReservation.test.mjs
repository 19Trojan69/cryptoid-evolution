import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { permanentArmorReservationKey, reserveMainnetArmorOrder } = require("../build/mainnetArmorReservation.js");
const { findOffer } = require("../build/hangarCatalog.js");
const offer = findOffer("armor_hull_mk1");

function collection(initial = []) {
  const rows = structuredClone(initial), writes = [];
  const matches = (doc, query) => Object.entries(query).every(([key, value]) =>
    value && typeof value === "object" && "$ne" in value ? doc[key] !== value.$ne : doc[key] === value);
  const store = {
    rows, writes, afterInsert: undefined, failRead: false, failWrite: false, unacknowledged: false,
    async findOne(query) {
      await Promise.resolve();
      if (store.failRead) throw Error("unavailable");
      return structuredClone(rows.find(row => matches(row, query)) ?? null);
    },
    async updateOne(query, update, options) {
      await Promise.resolve();
      if (store.failWrite) throw Error("unavailable");
      if (store.unacknowledged) return { acknowledged: false };
      let row = rows.find(candidate => matches(candidate, query));
      const isInsert = !row;
      if (!row && options?.upsert) row = { ...query, ...structuredClone(update.$setOnInsert) };
      if (!row) return { acknowledged: true, matchedCount: 0, upsertedCount: 0 };
      const candidate = { ...row, ...structuredClone(update.$set) };
      for (const field of Object.keys(update.$unset ?? {})) delete candidate[field];
      // Model the deployed unique payment-id and partial reservation-key indexes.
      if (rows.some(other => other !== row && (other.pi_payment_id === candidate.pi_payment_id ||
          typeof candidate.mainnet_armor_reservation_key === "string" &&
          other.mainnet_armor_reservation_key === candidate.mainnet_armor_reservation_key))) {
        throw Object.assign(Error("duplicate"), { code: 11000 });
      }
      Object.assign(row, candidate);
      if (isInsert) rows.push(row);
      writes.push(structuredClone({ query, update }));
      if (isInsert) store.afterInsert?.(row);
      return { acknowledged: true, matchedCount: isInsert ? 0 : 1, upsertedCount: isInsert ? 1 : 0 };
    },
  };
  return store;
}

const request = (orders, uid = "owner") => ({ headers: {}, session: { currentUser: { uid } }, app: { locals: { orderCollection: orders } } });
const payment = (id = "armor-payment", changes = {}) => ({ identifier: id, user_uid: "owner", direction: "user_to_app",
  network: "Pi Network", amount: offer.pricePi, metadata: { productId: offer.id }, status: {}, ...changes });
const reserve = (orders, id = "armor-payment", changes = {}, order = {}) =>
  reserveMainnetArmorOrder(request(orders), payment(id, changes), offer, order);

test("only the two canonical Mainnet armor benefits obtain private stable reservation keys", () => {
  const key = permanentArmorReservationKey("owner", offer, "Pi Network");
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.equal(key, permanentArmorReservationKey("owner", { id: offer.id, kind: "armor" }, "Pi Network"));
  assert.notEqual(key, permanentArmorReservationKey("other", offer, "Pi Network"));
  assert.notEqual(key, permanentArmorReservationKey("owner", findOffer("armor_hull_mk2"), "Pi Network"));
  for (const invalid of [{ id: offer.id, kind: "weapon" }, { id: "future_armor", kind: "armor" }, findOffer("weapon_twin"), undefined])
    assert.equal(permanentArmorReservationKey("owner", invalid, "Pi Network"), null);
  assert.equal(permanentArmorReservationKey("owner", offer, "Pi Testnet"), null);
  assert.equal(permanentArmorReservationKey("", offer, "Pi Network"), null);
});

test("twenty simultaneous different payment IDs reserve one permanent benefit once", async () => {
  const orders = collection();
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => reserve(orders, `payment-${i}`)));
  assert.equal(results.filter(result => result.reserved).length, 1);
  assert.equal(results.filter(result => result.error === "armor_purchase_pending").length, 19);
  assert.equal(orders.rows.length, 1);
  assert.equal(orders.rows[0].paid, false);
  assert.equal(orders.rows[0].payment_network, "Pi Network");
  assert.equal(orders.rows[0].expiresAt, undefined);
});

test("concurrent and repeated same-payment retries retain one durable order and claim", async () => {
  const orders = collection();
  const results = await Promise.all(Array.from({ length: 20 }, () => reserve(orders)));
  assert.ok(results.every(result => result.reserved));
  assert.equal(orders.rows.length, 1);
  const key = orders.rows[0].mainnet_armor_reservation_key;
  assert.equal((await reserve(orders, "second-payment")).error, "armor_purchase_pending");
  assert.equal((await reserve(orders)).reserved, true);
  assert.equal(orders.rows[0].mainnet_armor_reservation_key, key);
});

test("canonical bindings cannot be replaced by supplied insertion fields", async () => {
  const orders = collection();
  assert.equal((await reserve(orders, "payment-a", {}, { user: "attacker", product_id: "weapon_twin", pi_payment_id: "other",
    payment_network: "Pi Testnet", paid: true, quantity: 99, mainnet_armor_reservation_key: "fake" })).reserved, true);
  assert.equal(orders.rows[0].user, "owner");
  assert.equal(orders.rows[0].product_id, offer.id);
  assert.equal(orders.rows[0].pi_payment_id, "payment-a");
  assert.equal(orders.rows[0].quantity, 1);
  assert.equal(orders.rows[0].paid, false);
  assert.match(orders.rows[0].mainnet_armor_reservation_key, /^[a-f0-9]{64}$/);
});

for (const [name, changes] of [
  ["account", { user_uid: "other" }], ["network", { network: "Pi Testnet" }], ["direction", { direction: "app_to_user" }],
  ["amount", { amount: .01 }], ["product", { metadata: { productId: "weapon_twin" } }],
  ["quantity", { metadata: { productId: offer.id, quantity: 2 } }],
  ["model", { metadata: { productId: offer.id, quantity: 1, weaponModel: 2 } }],
  ["cancelled", { status: { cancelled: true } }], ["user-cancelled", { status: { user_cancelled: true } }],
  ["payment ID", { identifier: "../invalid" }],
]) test(`wrong ${name} cannot reserve armor or write an order`, async () => {
  const orders = collection();
  assert.equal((await reserve(orders, "payment-a", changes)).error, "invalid_armor_reservation");
  assert.equal(orders.writes.length, 0);
});

test("a Testnet-scoped request cannot reserve a Mainnet payment", async () => {
  const orders = collection(), req = request(orders);
  req.headers["x-cryptoid-app-network"] = "testnet";
  assert.equal((await reserveMainnetArmorOrder(req, payment(), offer, {})).error, "invalid_armor_reservation");
  assert.equal(orders.rows.length, 0);
});

for (const [name, row, expected] of [
  ["paid Mainnet", { paid: true, payment_network: "Pi Network" }, "already_owned"],
  ["pending Mainnet", { paid: false, payment_network: "Pi Network" }, "armor_purchase_pending"],
  ["unclassified legacy", { paid: false }, "armor_purchase_pending"],
]) test(`existing ${name} same-benefit order blocks a new payment before reservation`, async () => {
  const orders = collection([{ pi_payment_id: "legacy", user: "owner", product_id: offer.id, ...row }]);
  assert.equal((await reserve(orders)).error, expected);
  assert.equal(orders.writes.length, 0);
});

test("known Testnet and cancelled legacy orders do not consume a Mainnet armor claim", async () => {
  const orders = collection([
    { pi_payment_id: "testnet", user: "owner", product_id: offer.id, paid: true, payment_network: "Pi Testnet" },
    { pi_payment_id: "owner-testnet", user: "owner", product_id: offer.id, paid: true, owner_testnet_catalog: true },
    { pi_payment_id: "cancelled", user: "owner", product_id: offer.id, paid: false, cancelled: true },
  ]);
  assert.equal((await reserve(orders)).reserved, true);
});

test("a legacy overlap appearing during reservation fails closed without releasing an uncertain claim", async () => {
  const orders = collection();
  orders.afterInsert = () => orders.rows.push({ pi_payment_id: "legacy", user: "owner", product_id: offer.id, paid: false });
  assert.equal((await reserve(orders)).error, "armor_purchase_pending");
  assert.match(orders.rows[0].mainnet_armor_reservation_key, /^[a-f0-9]{64}$/);
  assert.equal((await reserve(orders, "second-payment")).error, "armor_purchase_pending");
});

for (const changes of [
  { user: "other" }, { product_id: "weapon_twin" }, { payment_network: "Pi Testnet" },
  { cancelled: true }, { mainnet_armor_reservation_key: "wrong-key" },
]) test("a conflicting payment-id binding cannot be overwritten", async () => {
  const row = { pi_payment_id: "armor-payment", user: "owner", product_id: offer.id, paid: false, ...changes };
  const orders = collection([row]);
  assert.equal((await reserve(orders)).error, "invalid_armor_reservation");
  assert.deepEqual(orders.rows, [row]);
  assert.equal(orders.writes.length, 0);
});

test("unavailable or unacknowledged storage never authorizes a permanent purchase", async () => {
  for (const flag of ["failRead", "failWrite", "unacknowledged"]) {
    const orders = collection(); orders[flag] = true;
    assert.equal((await reserve(orders)).error, "armor_reservation_unavailable", flag);
    assert.equal(orders.rows.length, 0);
  }
  assert.equal((await reserveMainnetArmorOrder(request(undefined), payment(), offer, {})).error, "armor_reservation_unavailable");
});

test("a failed retry never clears a prior reservation and paid order retry never resets its receipt", async () => {
  const orders = collection();
  assert.equal((await reserve(orders)).reserved, true);
  orders.failWrite = true;
  assert.equal((await reserve(orders)).error, "armor_reservation_unavailable");
  assert.match(orders.rows[0].mainnet_armor_reservation_key, /^[a-f0-9]{64}$/);
  orders.failWrite = false; orders.rows[0].paid = true; orders.rows[0].txid = "a".repeat(64);
  assert.equal((await reserve(orders)).reserved, true);
  assert.equal(orders.rows[0].paid, true);
  assert.equal(orders.rows[0].txid, "a".repeat(64));
});
