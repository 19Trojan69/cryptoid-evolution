import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { default: mountRewards } = require('../build/handlers/rewards.js');
const { default: mountProgress } = require('../build/handlers/progress.js');
const { validResumedFinalBonus } = require('../build/leaderboardRules.js');
const { COMBAT_REF_KEYS } = require('../build/combatCheckpoint.js');
const { default: mountScores } = require('../build/handlers/leaderboard.js');
const { emptyPlayerSave, firstMissionSnapshot } = require('../build/playerSave.js');

function fixture({ prior = 120000, score = 80000, network = 'testnet' } = {}) {
  const uid = 'fixture', runId = 'final-bonus-run';
  const save = { ...firstMissionSnapshot(3), score, shards: 85, destroyed: 90 };
  const runMeta = { id: runId, startedAt: Date.now() - 15000, scoreBase: score - 4800, rulesVersion: 2 };
  const checkpoint = { ...save, score: runMeta.scoreBase, shards: 60, destroyed: 78 };
  const player = { ...emptyPlayerSave(), activeRunId: runId, creditedShards: 60, creditedDestroyed: 78,
    mission: { sector: 500, phase: 'bonus', snapshot: checkpoint },
    lastStart: { startSector: 500, startPhase: 'bonus', checkpoint, runMeta } };
  const user = { uid, playerByNetwork: { [network]: player }, careerScoreByNetwork: { [network]: prior },
    rewardRunId: { [network]: runId }, rewardEventKeys: { [network]: ['boss:50'] },
    bestScoreV2: { [network]: 120000 }, bestRunByNetwork: { [network]: { score: 120000, level: 50 } } };
  const writes = [], handlers = {};
  const router = { get() {}, use() {}, post(path, handler) { handlers[path] = handler; } };
  mountRewards(router);
  mountScores(router);
  mountProgress(router);
  const collection = {
    async findOne({ uid: owner }) { return owner === uid ? structuredClone(user) : null; },
    async updateOne(filter, ops) {
      const prefix = 'playerByNetwork.' + network;
      if (filter.uid !== uid || filter[prefix + '.activeRunId'] !== player.activeRunId ||
          filter[prefix + '.version'] !== player.version) return { modifiedCount: 0 };
      writes.push({ filter, ops });
      for (const [op, values] of Object.entries(ops)) for (const [path, value] of Object.entries(values)) {
        const parts = path.split('.'), field = parts.pop();
        const doc = parts.reduce((obj, key) => (obj[key] ??= {}), user);
        if (op === '$set') doc[field] = structuredClone(value);
        else if (op === '$inc') doc[field] = (doc[field] ?? 0) + value;
        else if (op === '$max') doc[field] = Math.max(doc[field] ?? 0, value);
        else if (op === '$addToSet') doc[field] = [...new Set([...(doc[field] || []), value])];
        else throw Error('Unsupported fixture update ' + op);
      }
      return { modifiedCount: 1 };
    },
  };
  const call = (path, body, owner = uid, requestNetwork = network, session = { currentUser: { uid: owner } }) => new Promise((resolve, reject) => {
    const req = { app: { locals: { userCollection: collection } }, session,
      body, testnetSave: requestNetwork === 'testnet', get: () => requestNetwork };
    let status = 200;
    const res = { status(code) { status = code; return this; }, json(data) { resolve({ status, data }); } };
    Promise.resolve(handlers[path](req, res)).catch(reject);
  });
  const event = { kind: 'bonus', stage: 500, level: 50, hits: 12, runId, save };
  const final = { score, runId, finished: true, save };
  return { call, event, final, writes, user, player };
}

for (const network of ['testnet', 'mainnet']) {
test(network + ' bonus 50 banks once before closing the summary, including simultaneous retries', async () => {
  const { call, event, final, writes, user, player } = fixture({ network });
  const replies = await Promise.all([call('/event', event), call('/event', event)]);
  assert.deepEqual(replies.map(r => r.status), [200, 200]);
  assert.deepEqual(replies.map(r => r.data.awarded).sort(), [false, true]);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].filter['rewardEventKeys.' + network].$ne, 'bonus:50');
  assert.equal(writes[0].ops.$inc['careerScoreByNetwork.' + network], 80000);
  assert.equal(player.mission, null);
  assert.equal(player.activeRunId, null);
  assert.equal(player.lastFinishedRunId, event.runId);
  assert.equal(player.balance, 25);
  assert.equal(user.careerScoreByNetwork[network], 200000);
  assert.equal(user.rewardsByNetwork[network].perfectBonuses, 1);
  assert.equal((await call('/event', event)).data.awarded, false);
  for (const reply of await Promise.all([call('/score', final), call('/score', final)])) {
    assert.equal(reply.status, 200);
    assert.equal(reply.data.careerScore, 200000);
    assert.deepEqual(reply.data.bestRun, { score: 120000, level: 50 });
  }
  assert.equal((await call('/score', { ...final, score: 80001 })).status, 403);
  assert.equal((await call('/score', final, 'other-pilot')).status, 403);
  assert.equal((await call('/event', { ...event, hits: 11 })).status, 403);
  assert.equal(writes.length, 1);
});

test(network + ' record improves with the winning level and an unsafe total never clears the mission', async () => {
  const higher = fixture({ network, score: 130000 });
  assert.equal((await higher.call('/event', higher.event)).status, 200);
  assert.deepEqual(higher.user.bestRunByNetwork[network], { score: 130000, level: 50 });
  assert.equal(higher.user.bestScoreV2[network], 130000);
  const limit = fixture({ network, prior: Number.MAX_SAFE_INTEGER });
  assert.equal((await limit.call('/event', limit.event)).status, 400);
  assert.equal(limit.writes.length, 0);
  assert.equal(limit.player.mission.phase, 'bonus');
});

test(network + ' a missing snapshot cannot consume bonus 50 or prevent a valid retry', async () => {
  const { call, event, writes, user } = fixture({ network });
  for (const save of [undefined, null, { score: event.save.score }]) {
    const incomplete = await call('/event', { ...event, save });
    assert.equal(incomplete.status, 400);
    assert.equal(incomplete.data.reason, 'schema');
  }
  assert.equal(writes.length, 0);
  assert.equal((await call('/event', event)).data.awarded, true);
  assert.equal(writes.length, 1);
  assert.equal(user.careerScoreByNetwork[network], 200000);
});
}

test('Mainnet validates the persisted run when a session is stale and never clears a newer run on receipt replay', async () => {
  const { call, event, final, user, player, writes } = fixture({ network: 'mainnet' });
  const session = { currentUser: { uid: user.uid }, scoreRun: { id: 'old-session-run' } };
  const submit = (route, body) => call(route, body, user.uid, 'mainnet', session);
  user.careerScoreByNetwork.testnet = 7;
  assert.equal((await submit('/event', event)).data.awarded, true);
  assert.equal(session.scoreRun, null);
  const next = { id: 'new-run', startedAt: Date.now() };
  session.scoreRun = next;
  player.activeRunId = user.rewardRunId.mainnet = next.id;
  player.lastStart.runMeta = next;
  assert.equal((await submit('/event', event)).data.awarded, false);
  assert.equal((await submit('/score', final)).data.careerScore, 200000);
  assert.equal(session.scoreRun.id, next.id);
  assert.equal(player.activeRunId, next.id);
  assert.equal((await call('/score', final, user.uid, 'testnet')).status, 403);
  assert.equal((await call('/event', event, user.uid, 'testnet')).status, 403);
  assert.equal(user.careerScoreByNetwork.testnet, 7);
  assert.equal(writes.length, 1);
});

test('Mainnet never banks a replaced attempt, even if its session is still present', async () => {
  const { call, event, user, player, writes } = fixture({ network: 'mainnet' });
  const session = { currentUser: { uid: user.uid }, scoreRun: player.lastStart.runMeta };
  player.activeRunId = user.rewardRunId.mainnet = 'another-run';
  assert.equal((await call('/event', event, user.uid, 'mainnet', session)).status, 403);
  assert.equal(writes.length, 0);
});

test('Mainnet keeps the score budget for ordinary and mismatched starts and caps a resumed finale', async () => {
  for (const change of [
    f => { f.player.lastStart.startPhase = 'normal'; },
    f => { f.player.lastStart.startSector = 490; },
    f => { f.player.mission.phase = 'boss'; },
    f => { f.event.save.score += 3000; },
    f => { f.player.lastStart.checkpoint.score -= 1; },
    f => { f.player.lastStart.combat = { state: { bonusHits: 13 } }; },
  ]) {
    const f = fixture({ network: 'mainnet' });
    change(f);
    const result = await f.call('/event', f.event);
    assert.equal(result.status, 400);
    assert.equal(result.data.reason, 'score_budget');
    assert.equal(f.writes.length, 0);
  }
  const f = fixture({ network: 'mainnet' });
  f.player.lastStart.startPhase = 'normal';
  f.player.lastStart.runMeta.startedAt -= 120000;
  const session = { currentUser: { uid: f.user.uid }, scoreRun: f.player.lastStart.runMeta };
  assert.equal((await f.call('/event', f.event, f.user.uid, 'mainnet', session)).data.awarded, true);
  assert.equal(f.user.careerScoreByNetwork.mainnet, 200000);
  assert.equal(session.scoreRun, null);
});

for (const network of ['testnet', 'mainnet']) for (const age of [1900, 5000, 60000]) {
test(network + ' resumed finale keeps the same hit and payout limits after ' + age + ' ms', async () => {
  const { call, event, final, player, writes, user } = fixture({ network });
  player.lastStart.runMeta.startedAt = Date.now() - age;
  player.lastStart.runMeta.scoreBase += 600;
  player.lastStart.checkpoint.score += 600;
  player.lastStart.combat = { state: { bonusHits: 4 } };
  const save = { ...player.lastStart.checkpoint, score: player.lastStart.checkpoint.score + 150,
    destroyed: 79, shards: 61 };
  const combat = { version: 1, clock: 1500, sequence: 2, stage: 500, encounter: 'bonus',
    width: 390, height: 844, formationStarted: false, slots: null, escortSlots: null,
    refs: { ...Object.fromEntries(COMBAT_REF_KEYS.map(k => [k, 0])), bonusIndex: 5 },
    state: { phase: 'ENTRY', bonusHits: 5, asteroids: [], bonusTargets: [], shots: [],
      enemyShots: [], powerUps: [], player: { x: .5, y: .8 }, combo: { remainingMs: 0 },
      projectileGuard: 0, chainBlocks: 9, pendingStartPower: null } };
  const checkpoint = { runId: event.runId, save, combat };
  for (const [hits, points] of [[5, 3150], [5, 700], [4, 150], [3, 0], [5.5, 150], [6, 300], [13, 150]]) {
    const reply = await call('/checkpoint', { ...checkpoint,
      save: { ...save, score: player.lastStart.checkpoint.score + points },
      combat: { ...combat, state: { ...combat.state, bonusHits: hits } } });
    assert.equal(reply.status, 400);
    assert.equal(reply.data.reason, 'score_budget');
  }
  assert.equal(writes.length, 0);
  const session = { currentUser: { uid: user.uid }, scoreRun: { id: 'previous-run' } };
  const saved = await call('/checkpoint', checkpoint, user.uid, network, session);
  assert.equal(saved.data.saved, true);
  assert.equal(session.scoreRun.id, event.runId);
  assert.equal(player.mission.combat.state.bonusHits, 5);
  assert.equal(user.careerScoreByNetwork[network], 120000);
  const late = { ...combat, sequence: 1, state: { ...combat.state, bonusHits: 4 } };
  assert.equal((await call('/checkpoint', { ...checkpoint, combat: late })).data.stale, true);
  assert.equal((await call('/checkpoint', { ...checkpoint, combat: { ...late, sequence: 3 } })).status, 400);
  assert.equal((await call('/event', { ...event, hits: 4, save })).status, 400);
  assert.equal((await call('/event', { ...event, save: { ...event.save, score: 80201 } })).status, 400);
  assert.equal(writes.length, 1);
  assert.equal((await call('/event', event)).data.awarded, true);
  assert.equal((await call('/score', final)).data.careerScore, 200000);
  assert.equal(writes.length, 2);
});
}

test('resumed bonus 50 allows carried doubles and the correct medal at all 91 hit combinations', () => {
  const medals = [0, 0, 0, 0, 0, 750, 750, 750, 750, 1500, 1500, 1500, 3000];
  for (let previous = 0; previous <= 12; previous++) {
    const { player } = fixture();
    const run = player.lastStart.runMeta;
    player.lastStart.combat = { state: { bonusHits: previous } };
    for (let hits = previous; hits <= 12; hits++) {
      const delta = hits - previous;
      const base = run.scoreBase + delta * 150;
      const max = base + Math.ceil(delta / 2) * 50;
      for (const completed of [false, true]) {
        const medal = completed ? medals[hits] : 0;
        const valid = score => validResumedFinalBonus(score, run, player, run.startedAt + 60000, hits, completed);
        assert.equal(valid(base + medal), true);
        assert.equal(valid(max + medal), true);
        assert.equal(valid(max + medal + 1), false);
      }
    }
  }
});
