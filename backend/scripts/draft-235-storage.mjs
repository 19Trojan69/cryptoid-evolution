// Isolated MongoDB 8 integration for the unpublished draft. No app startup,
// environment configuration, remote services, existing accounts or payments.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { request } from 'node:http';
import { promisify } from 'node:util';
import express from 'express';
import { MongoClient } from 'mongodb';
import * as sessionModule from 'connect-mongo';

const require = createRequire(import.meta.url);
const { default: mountRewards } = require('../build/handlers/rewards.js');
const { default: mountScores } = require('../build/handlers/leaderboard.js');
const { default: mountProgress } = require('../build/handlers/progress.js');
const { emptyPlayerSave, firstMissionSnapshot } = require('../build/playerSave.js');
const { COMBAT_REF_KEYS } = require('../build/combatCheckpoint.js');
const MongoStore = sessionModule.MongoStore ?? sessionModule.default?.MongoStore
  ?? sessionModule.default?.default ?? sessionModule.default;
assert.equal(typeof MongoStore.create, 'function');
assert.equal(process.argv.length, 2, 'No runtime configuration allowed');
const endpoint = 'mongodb://127.0.0.1:27018/cryptoid_draft_235';
const database = 'cryptoid_draft_235';
const host = '127.0.0.1';
const url = new URL(endpoint);
assert.equal(url.protocol, 'mongodb:');
assert.equal(url.hostname, host);
assert.equal(url.port, '27018');
assert.equal(url.pathname, '/' + database);
assert.equal(url.username + url.password + url.search + url.hash, '');
const tag = randomUUID();
const uid = 'draft-235-' + tag;
const networks = ['mainnet', 'testnet'];
const byNetwork = fn => Object.fromEntries(networks.map(n => [n, fn(n)]));
const sid = network => tag + '-' + network;
const runId = network => 'run-' + sid(network);
const startedAt = Date.now() - 1500;
const checkpoint = { ...firstMissionSnapshot(3), score: 75800, shards: 60, destroyed: 78 };
const snapshot = { ...checkpoint, score: 80000, shards: 85, destroyed: 90 };
const runMeta = network => ({ id: runId(network), startedAt, scoreBase: checkpoint.score,
  shardsBase: checkpoint.shards, rulesVersion: 2, unlockedWeaponLevels: [1] });
const bonus = network => ({ runId: runId(network), kind: 'bonus', level: 50, stage: 500, hits: 12, save: snapshot });
const score = network => ({ runId: runId(network), score: snapshot.score, save: snapshot, finished: true });
const account = {
  uid, username: 'Isolated pilot',
  playerByNetwork: byNetwork(network => ({
    ...emptyPlayerSave(), activeRunId: runId(network), creditedShards: 60, creditedDestroyed: 78,
    mission: { sector: 500, phase: 'bonus', snapshot: checkpoint },
    lastStart: { startSector: 500, startPhase: 'bonus', checkpoint, runMeta: runMeta(network),
      combat: { state: { bonusHits: 4 } } },
  })),
  rewardRunId: byNetwork(runId), rewardEventKeys: byNetwork(() => ['boss:50']),
  careerScoreByNetwork: byNetwork(() => 120000), bestScoreV2: byNetwork(() => 120000),
  bestRunByNetwork: byNetwork(() => ({ score: 120000, level: 50 })),
};

function post(port, path, body) {
  return new Promise((resolve, reject) => {
    const req = request({ host, port, path, method: 'POST', agent: false,
      headers: { 'Content-Type': 'application/json' } }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('error', reject);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(raw) }); }
        catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('Loopback request timed out')));
    req.end(JSON.stringify(body));
  });
}

async function verify(db, users, network) {
  const saved = await users.findOne({ uid });
  const player = saved.playerByNetwork[network];
  assert.equal(db.databaseName, database);
  assert.equal(saved.careerScoreByNetwork[network], 200000);
  assert.deepEqual(saved.bestRunByNetwork[network], { score: 120000, level: 50 });
  assert.equal(saved.rewardsByNetwork[network].perfectBonuses, 1);
  assert.equal(saved.rewardEventKeys[network].filter(key => key === 'bonus:50').length, 1);
  assert.equal(player.lastCampaignCredit.runId, runId(network));
  assert.equal(player.lastCampaignCredit.score, 80000);
  assert.equal(player.activeRunId, null);
  assert.equal(player.mission, null);
  assert.equal(player.version, 2); // One saved checkpoint and one final bonus.
  assert.equal(player.balance, 25);
  assert.equal(player.totalDestroyed, 12);
}

async function exercise(reopened) {
  // A direct connection prevents the client from following advertised replica
  // hosts. Use fresh collection names on every run. No cleanup of other data.
  const client = new MongoClient(endpoint, { directConnection: true, serverSelectionTimeoutMS: 10000 });
  let server;
  try {
    await client.connect();
    const db = client.db(database);
    assert.equal(db.databaseName, database);
    const info = await db.command({ buildInfo: 1 });
    assert.match(info.version, /^8\./);
    const users = db.collection('draft_users_' + tag);
    const store = MongoStore.create({ client, dbName: database, collectionName: 'draft_sessions_' + tag,
      autoRemove: 'disabled' });
    const set = promisify(store.set.bind(store));
    const get = promisify(store.get.bind(store));
    if (!reopened) {
      await users.insertOne(structuredClone(account));
      for (const network of networks) {
        await set(sid(network), { cookie: { expires: new Date(Date.now() + 600000) },
          currentUser: { uid }, scoreRun: runMeta(network), network });
      }
    }
    const app = express();
    app.locals.userCollection = users;
    app.use(express.json());
    for (const network of networks) {
      const session = await get(sid(network));
      assert.equal(session.currentUser.uid, uid);
      assert.equal(session.scoreRun.id, runId(network));
      assert.equal(session.network, network);
      const router = express.Router();
      // Auth is intentionally synthetic. Load a separate copy of the stored
      // session for each request so concurrent submissions cannot share state.
      router.use((req, _res, next) => {
        get(sid(network)).then(value => {
          assert.equal(value.currentUser.uid, uid);
          assert.equal(value.network, network);
          req.session = value;
          if (network === 'testnet') {
            req.headers['x-cryptoid-app-network'] = 'testnet';
            req.testnetSave = true;
          }
          next();
        }).catch(next);
      });
      for (const [prefix, mount] of [['rewards', mountRewards], ['leaderboard', mountScores], ['progress', mountProgress]]) {
        const child = express.Router();
        mount(child);
        router.use('/' + prefix, child);
      }
      app.use('/' + network, router);
    }
    server = await new Promise((resolve, reject) => {
      const listener = app.listen(0, host, () => resolve(listener));
      listener.once('error', reject);
    });
    assert.equal(server.address().address, host);
    const port = server.address().port;
    for (const network of networks) {
      const send = (path, body) => post(port, '/' + network + path, body);
      const event = () => send('/rewards/event', bonus(network));
      const finish = () => send('/leaderboard/score', score(network));
      if (!reopened) {
        const combat = { version: 1, clock: 1500, sequence: 2, stage: 500, encounter: 'bonus',
          width: 390, height: 844, formationStarted: false, slots: null, escortSlots: null,
          refs: { ...Object.fromEntries(COMBAT_REF_KEYS.map(k => [k, 0])), bonusIndex: 5 },
          state: { phase: 'ENTRY', bonusHits: 5, asteroids: [], bonusTargets: [], shots: [],
            enemyShots: [], powerUps: [], player: { x: .5, y: .8 }, combo: { remainingMs: 0 },
            projectileGuard: 0, chainBlocks: 9, pendingStartPower: null } };
        const saved = await send('/progress/checkpoint', { runId: runId(network), combat,
          save: { ...checkpoint, score: 75950, shards: 61, destroyed: 79 } });
        assert.equal(saved.status, 200);
        assert.equal(saved.data.saved, true);
        const mid = await users.findOne({ uid });
        assert.equal(mid.playerByNetwork[network].mission.combat.state.bonusHits, 5);
        assert.equal(mid.careerScoreByNetwork[network], 120000);
        // Race legitimate retries. A score arriving before the final bonus can
        // be rejected. Every retry after the commit must return the receipt.
        const first = await Promise.all([...Array.from({ length: 5 }, event), ...Array.from({ length: 5 }, finish)]);
        const payouts = first.slice(0, 5);
        assert.ok(payouts.every(r => r.status === 200));
        assert.equal(payouts.filter(r => r.data.awarded === true).length, 1);
        for (const r of first.slice(5)) {
          assert.ok([200, 400, 403, 409].includes(r.status));
          if (r.status === 200) assert.equal(r.data.careerScore, 200000);
        }
        if (network === 'mainnet') assert.equal((await users.findOne({ uid })).careerScoreByNetwork.testnet, 120000);
      }
      await verify(db, users, network);
      const repeats = await Promise.all([...Array.from({ length: 5 }, event), ...Array.from({ length: 5 }, finish)]);
      for (const [i, reply] of repeats.entries()) {
        assert.equal(reply.status, 200);
        if (i < 5) assert.equal(reply.data.awarded, false);
        else assert.equal(reply.data.careerScore, 200000);
      }
      await verify(db, users, network);
      console.log('DRAFT_235_STORAGE', JSON.stringify({ network, reopened, mongo: info.version, career: 200000,
        sessionRead: true, receiptReplayed: true, finalCredits: 1, checkpointHits: 5 }));
    }
    assert.equal(await users.countDocuments({}), 1);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await client.close();
  }
}

await exercise(false);
await exercise(true);
