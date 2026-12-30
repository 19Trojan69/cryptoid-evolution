import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createApiGateway } = require('../build/apiGateway.js');
const { emptyPlayerSave, firstMissionSnapshot } = require('../build/playerSave.js');
const { COMBAT_REF_KEYS } = require('../build/combatCheckpoint.js');
const { deletedAccountKey } = require('../build/playerAdministration.js');
const host = 'cryptoid-evolution-testnet.vercel.app',
  deployment = { VERCEL: '1', VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: host };
const id = '11111111-2222-4333-8444-555555555555',
  second = '22222222-3333-4444-8555-666666666666';
const synthetic = 'connect.sid=synthetic-cookie-only';
const headers = {
  host,
  origin: 'https://' + host,
  'content-type': 'application/json; charset=utf-8',
  cookie: 'secondary=unrelated; ' + synthetic + '; local.tools=unrelated',
  'x-cryptoid-app-network': 'mainnet',
};
const account = { user: { uid: 'pilot-a', username: 'SyntheticPilot', roles: [] }, canAdmin: false, adminMode: false };
const response = () => ({
  code: 200,
  headers: {},
  setHeader(k, v) {
    this.headers[k] = v;
  },
  status(n) {
    this.code = n;
    return this;
  },
  json(v) {
    this.body = v;
    return this;
  },
  send(bytes) {
    this.body = bytes.toString();
    return this;
  },
});
const get = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
const set = (o, path, value) => {
  const keys = path.split('.');
  const last = keys.pop();
  for (const k of keys) o = o[k] ??= {};
  o[last] = structuredClone(value);
};
const matches = (doc, query) =>
  Object.entries(query).every(([path, expected]) => {
    const actual = get(doc, path);
    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      if ('$gt' in expected) return actual > expected.$gt;
      if ('$exists' in expected) return (actual !== undefined) === expected.$exists;
      if ('$ne' in expected) return Array.isArray(actual) ? !actual.includes(expected.$ne) : actual !== expected.$ne;
      if ('$in' in expected) return expected.$in.includes(actual ?? null);
      if ('$regex' in expected) return typeof actual === 'string' && new RegExp(expected.$regex, expected.$options || '').test(actual);
    }
    return expected === null ? actual == null : actual === expected;
  });
function collection(docs) {
  const apply = (doc, update) => {
    for (const path of Object.keys(update.$unset || {})) {
      const keys = path.split('.');
      const last = keys.pop();
      const parent = get(doc, keys.join('.'));
      if (parent) delete parent[last];
    }
    for (const [path, value] of Object.entries(update.$set || {})) set(doc, path, value);
    for (const [path, value] of Object.entries(update.$inc || {})) set(doc, path, (get(doc, path) || 0) + value);
    for (const [path, value] of Object.entries(update.$max || {})) set(doc, path, Math.max(get(doc, path) || 0, value));
    for (const [path, value] of Object.entries(update.$addToSet || {}))
      set(doc, path, [...new Set([...(get(doc, path) || []), ...(value.$each || [value])])]);
  };
  return {
    async findOne(query) {
      return structuredClone(docs.find((doc) => matches(doc, query)) || null);
    },
    async updateOne(query, update) {
      const doc = docs.find((doc) => matches(doc, query));
      if (!doc) return { matchedCount: 0, modifiedCount: 0 };
      apply(doc, update);
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };
}
function fixture(t, options = {}) {
  const snapshot = { ...firstMissionSnapshot(3), score: 75800, shards: 60, destroyed: 78 };
  const runMeta = {
    id,
    scoreBase: snapshot.score,
    shardsBase: snapshot.shards,
    startedAt: Date.now() - (options.age ?? 1900),
    rulesVersion: 2,
    unlockedWeaponLevels: [1],
  };
  const player = {
    ...emptyPlayerSave(),
    version: 10,
    activeRunId: id,
    creditedShards: 60,
    creditedDestroyed: 78,
    mission: { sector: 500, phase: 'bonus', snapshot },
    lastStart: { startSector: 500, startPhase: 'bonus', runMeta, checkpoint: snapshot, combat: { state: { bonusHits: 4 } } },
  };
  const doc = {
    uid: 'pilot-a',
    playerByNetwork: { testnet: player, mainnet: { version: 6, balance: 1234 } },
    rewardRunId: { testnet: id },
    rewardEventKeys: { testnet: ['boss:50'] },
    careerScoreByNetwork: { testnet: 120000, mainnet: 99887 },
    bestRunByNetwork: { testnet: { score: 120000, level: 50 } },
  };
  const secondDoc = { uid: 'pilot-b', playerByNetwork: { testnet: emptyPlayerSave() } };
  const users = collection([doc, secondDoc]);
  const admin = {
    findOne: async (filter) => {
      assert.equal(filter._id, deletedAccountKey(options.user ?? 'pilot-a'));
      assert.equal(filter.kind, 'deleted-account');
      if (options.failedAdmin) throw Error('offline');
      return options.deleted ? { tokenHash: 'prior' } : null;
    },
  };
  const calls = { start: 0, regular: 0, get: [], other: [] };
  const app = Object.assign(
    (_req, res) => {
      calls.regular++;
      return res.json({ regular: true });
    },
    { locals: { userCollection: users, adminCollection: admin } },
  );
  const gateway = createApiGateway(
    async () => ({
      app,
      start: async (listen) => {
        assert.equal(listen, false);
        calls.start++;
        if (options.startFails && calls.start === 1) throw Error('temporary');
      },
    }),
    () => options.env ?? deployment,
  );
  t.mock.method(globalThis, 'fetch', async (target, init) => {
    if (init.method !== 'GET' || target.pathname !== '/api/user/me') {
      calls.other.push({ url: String(target), method: init.method });
      return options.legacy ? options.legacy(target, init) : Response.json({ regularProxy: true });
    }
    const h = new Headers(init.headers);
    calls.get.push({
      url: String(target),
      method: init.method,
      headers: Object.fromEntries(h),
      redirect: init.redirect,
      cache: init.cache,
      body: init.body,
    });
    return options.identity ? options.identity(init) : Response.json(account, { headers: { 'set-cookie': 'discard=1; HttpOnly' } });
  });
  const call = async (path, body, extra = {}, method = 'POST') => {
    const req = {
      method,
      url: '/api/index?path=' + path,
      body,
      headers: { ...headers, ...extra },
      session: { currentUser: { uid: 'pilot-b' }, scoreRun: { id: second }, adminMode: true },
    };
    const state = structuredClone(req.session),
      res = response();
    await gateway(req, res);
    assert.deepEqual(req.session, state);
    assert.equal(req.testnetSave, undefined);
    assert.equal(res.headers['set-cookie'], undefined);
    return res;
  };
  const combat = {
    version: 1,
    clock: 1500,
    sequence: 2,
    stage: 500,
    encounter: 'bonus',
    width: 390,
    height: 844,
    formationStarted: false,
    slots: null,
    escortSlots: null,
    refs: { ...Object.fromEntries(COMBAT_REF_KEYS.map((k) => [k, 0])), bonusIndex: 5 },
    state: {
      phase: 'ENTRY',
      bonusHits: 5,
      asteroids: [],
      bonusTargets: [],
      shots: [],
      enemyShots: [],
      powerUps: [],
      player: { x: 0.5, y: 0.8 },
      combo: { remainingMs: 0 },
      projectileGuard: 0,
      chainBlocks: 9,
      pendingStartPower: null,
    },
  };
  const checkpoint = { runId: id, save: { ...snapshot, score: 75950, shards: 61, destroyed: 79 }, combat };
  const save = { ...snapshot, score: 80000, shards: 85, destroyed: 90 };
  const reward = { runId: id, kind: 'bonus', stage: 500, level: 50, hits: 12, save };
  const score = { runId: id, finished: true, score: save.score, save };
  const verify = (count) => {
    assert.equal(calls.get.length, count);
    assert.equal(calls.other.length, 0);
    assert.equal(calls.regular, 0);
    for (const checked of calls.get)
      assert.deepEqual(checked, {
        url: 'https://cryptoid-evolution.vercel.app/api/user/me',
        method: 'GET',
        headers: { accept: 'application/json', cookie: synthetic, 'x-cryptoid-app-network': 'testnet' },
        redirect: 'manual',
        cache: 'no-store',
        body: undefined,
      });
    assert.deepEqual(doc.playerByNetwork.mainnet, { version: 6, balance: 1234 });
    assert.equal(doc.careerScoreByNetwork.mainnet, 99887);
  };
  return { calls, doc, secondDoc, player, call, reward, score, checkpoint, verify, app };
}
test('exact official project, three final paths, one atomic credit and confirmed replay', async (t) => {
  const h = fixture(t),
    before = structuredClone(h.secondDoc);
  const c = await h.call('progress/checkpoint', h.checkpoint);
  assert.equal(c.code, 200);
  assert.equal(h.player.mission.combat.state.bonusHits, 5);
  const event = await h.call('rewards/event', h.reward);
  assert.equal(event.code, 200);
  assert.equal(event.body.awarded, true);
  assert.equal(h.player.mission, null);
  assert.equal(h.player.lastCampaignCredit.score, 80000);
  assert.equal(h.doc.careerScoreByNetwork.testnet, 200000);
  const replay = await h.call('rewards/event', JSON.stringify(h.reward));
  assert.equal(replay.code, 200);
  assert.equal(replay.body.awarded, false);
  const score = await h.call('leaderboard/score', Buffer.from(JSON.stringify(h.score)));
  assert.equal(score.code, 200);
  assert.equal(score.body.careerScore, 200000);
  assert.equal(h.player.balance, 25);
  assert.equal(h.doc.rewardsByNetwork.testnet.perfectBonuses, 1);
  assert.deepEqual(h.secondDoc, before);
  assert.equal(h.calls.start, 1);
  h.verify(4);
});
test('parallel final requests credit one event and one score', async (t) => {
  const h = fixture(t);
  const rows = await Promise.all([0, 1, 2].map(() => h.call('rewards/event', h.reward)));
  assert.deepEqual(
    rows.map((r) => r.code),
    [200, 200, 200],
  );
  assert.deepEqual(rows.map((r) => r.body.awarded).sort(), [false, false, true]);
  assert.equal(h.doc.careerScoreByNetwork.testnet, 200000);
  assert.equal(h.player.balance, 25);
  h.verify(3);
});
test('normal owner playing without preview retains only ordinary progress access', async (t) => {
  const h = fixture(t, { identity: () => Response.json({ ...account, canAdmin: true }) });
  const result = await h.call('rewards/event', h.reward);
  assert.equal(result.code, 200);
  assert.equal(h.doc.careerScoreByNetwork.testnet, 200000);
  h.verify(1);
});
for (const [label, identity, code] of [
  ['expired', () => new Response(null, { status: 401 }), 401],
  ['forbidden', () => new Response(null, { status: 403 }), 403],
  ['deleted', () => new Response(null, { status: 410 }), 410],
  ['throttled', () => new Response(null, { status: 429 }), 503],
  ['busy', () => new Response(null, { status: 503 }), 503],
  ['redirect', () => new Response(null, { status: 302, headers: { location: 'https://invalid.invalid/' } }), 503],
  [
    'disconnected',
    () => {
      throw Error('offline');
    },
    503,
  ],
  [
    'timeout',
    () => {
      throw Error('deadline');
    },
    503,
  ],
  ['HTML', () => new Response('<html/>'), 503],
  ['bad JSON', () => new Response('[', { headers: { 'content-type': 'application/json' } }), 503],
  ['partial', () => Response.json({ user: account.user }), 503],
  ['no admin status', () => Response.json({ user: account.user, canAdmin: false }), 503],
  ['untyped admin status', () => Response.json({ ...account, adminMode: 'false' }), 503],
  ['missing uid', () => Response.json({ ...account, user: {} }), 503],
  ['empty uid', () => Response.json({ ...account, user: { uid: ' ' } }), 503],
  ['admin preview', () => Response.json({ ...account, adminMode: true, canAdmin: true }), 403],
])
  test('no account write or proxy fallback for ' + label, async (t) => {
    const h = fixture(t, { identity }),
      before = structuredClone(h.doc);
    for (const [path, body] of [
      ['rewards/event', h.reward],
      ['progress/checkpoint', h.checkpoint],
      ['leaderboard/score', h.score],
    ]) {
      assert.equal((await h.call(path, body)).code, code);
    }
    assert.equal(h.calls.start, 0);
    assert.deepEqual(h.doc, before);
    h.verify(3);
  });
for (const [label, options, code] of [
  ['local deletion record', { deleted: true }, 410],
  ['deletion guard database unavailable', { failedAdmin: true }, 503],
  ['unknown uid', { user: 'absent', identity: () => Response.json({ ...account, user: { uid: 'absent' } }) }, 401],
  ['verified other pilot', { user: 'pilot-b', identity: () => Response.json({ ...account, user: { uid: 'pilot-b' } }) }, 403],
  ['expired run', { age: 8 * 3600000 + 1 }, 403],
])
  test(label + ' leaves every account intact', async (t) => {
    const h = fixture(t, options),
      before = structuredClone([h.doc, h.secondDoc]);
    const r = await h.call('rewards/event', h.reward);
    assert.equal(r.code, code);
    assert.deepEqual([h.doc, h.secondDoc], before);
    h.verify(1);
  });
for (const [label, extra, code] of [
  ['ambiguous cookie', { cookie: synthetic + '; ' + synthetic }, 401],
  ['no proxy account cookie', { cookie: 'local.tools=irrelevant' }, 401],
  ['admin flag', { 'x-cryptoid-admin-test': '1' }, 403],
  ['other origin', { origin: 'https://invalid.invalid' }, 403],
  ['absent origin', { origin: undefined }, 403],
  ['other host', { host: 'cryptoid-evolution.vercel.app' }, 403],
  ['wrong content type', { 'content-type': 'text/plain' }, 400],
])
  test('do not send any request for ' + label, async (t) => {
    const h = fixture(t),
      before = structuredClone(h.doc);
    assert.equal((await h.call('rewards/event', h.reward, extra)).code, code);
    h.verify(0);
    assert.deepEqual(h.doc, before);
  });
for (const [label, env] of [
  ['host alone', { VERCEL_ENV: 'production' }],
  ['preview', { ...deployment, VERCEL_ENV: 'preview' }],
  ['no Vercel runtime', { ...deployment, VERCEL: undefined }],
  ['other project', { ...deployment, VERCEL_PROJECT_PRODUCTION_URL: 'another.vercel.app' }],
])
  test('selection excludes ' + label, async (t) => {
    const h = fixture(t, { env });
    const r = await h.call('rewards/event', h.reward);
    assert.equal(r.headers['x-cryptoid-backend'], 'production-proxy');
    assert.equal(h.calls.get.length, 0);
    assert.equal(h.calls.other.length, 1);
    assert.equal(h.calls.start, 0);
  });
test('normal traffic remains on existing gateway paths', async (t) => {
  const h = fixture(t);
  const controls = [
    ['rewards/event', { ...h.reward, stage: 490, level: 49 }],
    ['rewards/event', { ...h.reward, kind: 'boss' }],
    ['progress/checkpoint', { ...h.checkpoint, combat: { stage: 490, encounter: 'bonus' } }],
    ['progress/checkpoint', { ...h.checkpoint, combat: { stage: 500, encounter: 'normal' } }],
    ['leaderboard/score', { ...h.score, finished: false }],
    ['leaderboard/score', { ...h.score, save: { ...h.score.save, hearts: 0 } }],
    ['hangar/start', { runId: id }],
    ['progress/recover', { runId: id }],
    ['leaderboard/checkpoint', h.score],
    ['rewards/event', { ...h.reward, runId: '' }],
  ];
  for (const [path, body] of controls) assert.equal((await h.call(path, body)).headers['x-cryptoid-backend'], 'production-proxy');
  assert.equal(h.calls.get.length, 0);
  assert.equal(h.calls.other.length, controls.length);
  assert.equal(h.calls.start, 0);
});
test('failed local startup may be retried on a new authenticated request', async (t) => {
  const h = fixture(t, { startFails: true }),
    before = structuredClone(h.doc);
  assert.equal((await h.call('rewards/event', h.reward)).code, 503);
  assert.deepEqual(h.doc, before);
  assert.equal((await h.call('rewards/event', h.reward)).code, 200);
  assert.equal(h.doc.careerScoreByNetwork.testnet, 200000);
  h.verify(2);
});
function legacyFinish(h) {
  h.player.mission = null;
  h.player.creditedShards = h.reward.save.shards;
  h.player.creditedDestroyed = h.reward.save.destroyed;
  h.doc.rewardEventKeys.testnet.push('bonus:50');
  // A receipt for an earlier mission must not classify this one as finished.
  h.player.lastCampaignCredit = { runId: second, score: 120000, hits: 12, rules: 2 };
  h.player.lastFinishedRunId = second;
}
for (const status of [200, 400, 403, 409, 503, 'disconnect']) {
  test('explicit old bonus replay and final score keep the original service: ' + status, async (t) => {
    const sent = [];
    const h = fixture(t, {
      age: 65000,
      legacy: async (target, init) => {
        sent.push({
          target: String(target),
          headers: Object.fromEntries(new Headers(init.headers)),
          method: init.method,
          body: JSON.parse(init.body),
        });
        if (status === 'disconnect') throw Error('offline');
        return Response.json({ priorService: true }, { status });
      },
    });
    legacyFinish(h);
    const before = structuredClone(h.doc);
    for (const [path, body] of [
      ['rewards/event', h.reward],
      ['leaderboard/score', h.score],
    ]) {
      const reply = await h.call(path, body, { 'x-pilot': 'untrusted' });
      assert.equal(reply.code, status === 'disconnect' ? 503 : status);
      if (status !== 'disconnect') assert.equal(reply.headers['x-cryptoid-backend'], 'production-proxy');
      assert.deepEqual(sent.at(-1), {
        target: 'https://cryptoid-evolution.vercel.app/api/' + path,
        headers: { cookie: synthetic, 'content-type': 'application/json', 'x-cryptoid-app-network': 'testnet' },
        method: 'POST',
        body,
      });
      assert.deepEqual(h.doc, before);
    }
    assert.equal(h.calls.get.length, 2);
    assert.equal(h.calls.other.length, 2);
    assert.equal(h.calls.regular, 0);
  });
}
for (const [name, mutate] of [
  [
    'different active run',
    (h) => {
      h.player.activeRunId = second;
    },
  ],
  [
    'different stored start',
    (h) => {
      h.player.lastStart.runMeta.id = second;
    },
  ],
  [
    'different reward run',
    (h) => {
      h.doc.rewardRunId.testnet = second;
    },
  ],
  [
    'unconfirmed final event',
    (h) => {
      h.doc.rewardEventKeys.testnet = ['boss:50'];
    },
  ],
  [
    'existing receipt',
    (h) => {
      h.player.lastCampaignCredit.runId = id;
    },
  ],
  [
    'finished run',
    (h) => {
      h.player.lastFinishedRunId = id;
    },
  ],
  [
    'expired unfinished legacy run',
    (h) => {
      h.player.lastStart.runMeta.startedAt = Date.now() - 8 * 3600000 - 1;
    },
  ],
])
  test('no legacy write on ' + name, async (t) => {
    const h = fixture(t, { age: 65000 });
    legacyFinish(h);
    mutate(h);
    const before = structuredClone(h.doc);
    const event = await h.call('rewards/event', h.reward);
    assert.ok([400, 403, 409].includes(event.code));
    assert.deepEqual(h.doc, before);
    h.verify(1);
  });
test('new campaign is never sent back to old service on lost response, new start or delayed score', async (t) => {
  const h = fixture(t);
  assert.equal((await h.call('rewards/event', h.reward)).code, 200);
  h.player.activeRunId = second;
  h.player.lastStart.runMeta.id = second;
  h.doc.rewardRunId.testnet = second;
  h.doc.rewardEventKeys.testnet = [];
  const before = structuredClone(h.doc);
  const repeated = await h.call('rewards/event', h.reward);
  assert.equal(repeated.code, 200);
  assert.equal(repeated.body.awarded, false);
  const final = await h.call('leaderboard/score', h.score);
  assert.equal(final.code, 200);
  assert.equal(final.body.careerScore, 200000);
  assert.deepEqual(h.doc, before);
  h.verify(3);
});
test('fresh account verification is required again on a previously confirmed pilot', async (t) => {
  let count = 0;
  const h = fixture(t, { identity: () => (++count === 1 ? Response.json(account) : new Response(null, { status: 401 })) });
  assert.equal((await h.call('progress/checkpoint', h.checkpoint)).code, 200);
  const before = structuredClone(h.doc);
  assert.equal((await h.call('rewards/event', h.reward)).code, 401);
  assert.deepEqual(h.doc, before);
  h.verify(2);
});
test('client identity fields cannot override the verified account', async (t) => {
  const h = fixture(t),
    before = structuredClone(h.secondDoc);
  const result = await h.call(
    'rewards/event',
    { ...h.reward, uid: 'pilot-b', user: { uid: 'pilot-b' } },
    { 'x-pilot-uid': 'pilot-b', 'x-cryptoid-user': 'pilot-b' },
  );
  assert.equal(result.code, 200);
  assert.equal(h.doc.careerScoreByNetwork.testnet, 200000);
  assert.deepEqual(h.secondDoc, before);
  h.verify(1);
});
test('the legacy campaign decision does not forward upstream session changes', async (t) => {
  const h = fixture(t, {
    age: 65000,
    legacy: async () => Response.json({ awarded: false }, { headers: { 'set-cookie': 'connect.sid=discard; Secure; HttpOnly' } }),
  });
  legacyFinish(h);
  const event = await h.call('rewards/event', h.reward);
  assert.equal(event.code, 200);
  assert.equal(event.headers['x-cryptoid-backend'], 'production-proxy');
  assert.equal(event.headers['set-cookie'], undefined);
  assert.equal(h.calls.other.length, 1);
  assert.equal(h.calls.get.length, 1);
});
