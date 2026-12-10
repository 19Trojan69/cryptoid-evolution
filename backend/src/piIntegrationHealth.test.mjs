import test from "node:test";
import assert from "node:assert/strict";
import health from "../build/piIntegrationHealth.js";
import { createRequire } from "node:module";
import clients from "../build/services/platformAPIClient.js";
const axios = createRequire(import.meta.url)("axios");

test("Pi session check distinguishes a rejected token from a denial, a transport error and a mismatched owner", async t => {
  const secret = "never-return-this-owner-token";
  const get = t.mock.method(clients.default, "get");
  t.mock.method(axios, "get", async () => ({ data: {} }));
  const inspect = async (status, { running = false, adminMode = false, token = secret } = {}) => {
    const session = Object.freeze({
      currentUser: Object.freeze({ uid: "owner", accessToken: token }),
      scoreRun: running ? Object.freeze({ id: "existing-run" }) : null,
      adminMode,
    });
    const before = get.mock.callCount();
    get.mock.mockImplementation(async () => {
      if (typeof status === "string") return { data: { uid: status } };
      throw Object.assign(Error(secret), { isAxiosError: true, config: { headers: { Authorization: secret } },
        response: status ? { status, data: secret } : undefined });
    });
    const report = await health.inspectPiIntegration({ get: () => undefined, session, app: { locals: {
      databaseClient: { db: () => ({ command: async () => ({ ok: 1 }) }) },
      adminCollection: { findOne: async () => null }, orderCollection: { findOne: async () => null }, userCollection: {},
    } } });
    assert.equal(get.mock.callCount() - before, token ? 1 : 0);
    if (token) {
      const [url, config] = get.mock.calls.at(-1).arguments;
      assert.equal(url, "/v2/me");
      assert.equal(config.headers.Authorization, "Bearer " + token);
      assert.equal(config.maxRedirects, 0);
    }
    assert.equal(JSON.stringify(report).includes(secret), false);
    assert.equal(report.nfts.purchasable, false);
    const auth = report.checks.find(check => check.id === "piAuth");
    return [auth.status, report.offerPiSignIn, auth.detail];
  };
  const again = "Bitte mit deinem Pi-Konto erneut anmelden.";
  assert.deepEqual(await inspect(401), ["unknown", true, again]);
  assert.deepEqual(await inspect(401, { token: "" }), ["unknown", true, again]);
  assert.deepEqual(await inspect(401, { running: true }), ["unknown", false, again]);
  assert.deepEqual(await inspect(401, { adminMode: true }), ["unknown", false, again]);
  for (const [status, detail] of [[403, /Zugriff abgewiesen/], [503, /Erneut abrufen/], [0, /Erneut abrufen/], ["other", /stimmt nicht/]]) {
    const [result, offer, message] = await inspect(status);
    assert.deepEqual([result, offer], ["error", false]);
    assert.match(message, detail);
  }
  assert.deepEqual((await inspect("owner")).slice(0, 2), ["ok", false]);
});

test("integration failures expose neither provider responses nor credentials", async () => {
  const secret = "private-api-key-and-pi-token";
  const result = await health.integrationCheck("pi", "Pi", async () => {
    throw Object.assign(Error(secret), { isAxiosError: true, config: { headers: { Authorization: secret } }, response: { status: 401, data: secret } });
  });
  assert.equal(result.status, "error");
  assert.doesNotMatch(JSON.stringify(result), /private-api-key|pi-token/);
  assert.match(result.detail, /Zugriff abgewiesen/);
});

test("a readable connection retains an unknown capability instead of inventing readiness", async () => {
  const result = await health.integrationCheck("payments", "Pi-Zahlungsdienst", async () => ({ status: "unknown", detail: "Noch kein Beleg" }));
  assert.equal(result.status, "unknown");
  assert.equal(result.detail, "Noch kein Beleg");
  assert.ok(result.responseMs >= 0);
});

test("live status uses reads only and never turns an available blockchain into NFT permission", async () => {
  const previousGet = axios.get, previousApiGet = clients.default.get, previousKey = process.env.PI_API_KEY;
  process.env.PI_API_KEY = "private-server-key";
  const calls = [];
  const readOnly = target => new Proxy(target, { get(object, property) {
    if (!(property in object)) throw Error(`Unexpected operation: ${String(property)}`);
    return object[property];
  } });
  try {
    axios.get = async url => {
      calls.push(url);
      return { data: { _embedded: { records: [{ closed_at: new Date().toISOString() }] } } };
    };
    clients.default.get = async path => {
      calls.push(path);
      return { data: { uid: "owner" } };
    };
    const report = await health.inspectPiIntegration({ get: () => undefined,
      session: { currentUser: { uid: "owner", accessToken: "private-pi-token" } },
      app: { locals: {
        databaseClient: readOnly({ db: () => readOnly({ command: async command => { calls.push(command); return { ok: 1 }; } }) }),
        adminCollection: readOnly({ findOne: async () => null }),
        userCollection: {}, orderCollection: readOnly({ findOne: async () => null }),
      } },
    });
    assert.equal(report.checks.find(check => check.id === "blockchain").status, "ok");
    assert.equal(report.checks.find(check => check.id === "piPayments").status, "unknown");
    assert.equal(report.nfts.purchasable, false);
    assert.equal(report.nfts.reservationMode, false);
    assert.equal(report.nfts.ownerReleased, false);
    assert.deepEqual(calls.filter(call => typeof call === "object"), [
      { ping: 1, maxTimeMS: 3000 }, { ping: 1, maxTimeMS: 3000 },
    ], "integration observation and release readiness both probe storage read-only");
    assert.deepEqual(calls.filter(call => typeof call === "string").sort(), [
      "/v2/me", "https://api.mainnet.minepi.com/ledgers?order=desc&limit=1",
    ]);
    assert.doesNotMatch(JSON.stringify(report), /private-server-key|private-pi-token/);
  } finally {
    axios.get = previousGet; clients.default.get = previousApiGet;
    if (previousKey === undefined) delete process.env.PI_API_KEY; else process.env.PI_API_KEY = previousKey;
  }
});
