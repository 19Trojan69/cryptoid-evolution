import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
import { careerTotal, readCareerBase } from '../src/pages/careerScore.ts';
import { restoreCareerDisplay } from './careerDisplayReviewedChanges.mjs';

const game = readFileSync(new URL('../src/pages/GamePage.tsx', import.meta.url), 'utf8');
test('the run stays separate through the last bonus, replay, checkpoints and resume', () => {
  const first = careerTotal(0, 120000);
  assert.equal(first, 120000);
  assert.equal(careerTotal(first, 0), first);
  assert.equal(careerTotal(first, 30000), 150000);
  assert.equal(careerTotal(first, 30000), 150000);
  assert.equal(careerTotal(first, 80000), 200000);
  assert.equal(careerTotal(200000, 1), 200001);
  assert.equal(careerTotal(Number.MAX_SAFE_INTEGER, 1), null);
  assert.equal(careerTotal(null, 30000), null);
  assert.equal(careerTotal(100, -1), null);
});
test('malformed, offline, and cross-network records never supply a balance', async () => {
  for (const careerScore of [undefined, '100', NaN, -1, Infinity, 1.2, 2 ** 53]) {
    assert.equal(await readCareerBase('testnet', async () => ({data:{network:'testnet',careerScore}})), null);
  }
  assert.equal(await readCareerBase('testnet', async () => ({ data: {network:'mainnet',careerScore:5} })), null);
  assert.equal(await readCareerBase('testnet', async () => { throw Error('offline'); }), null);
  assert.equal(await readCareerBase('mainnet', async () => ({data:{network:'mainnet',careerScore:0}})), 0);
});

const begin = game.indexOf('      if (!adminRunRef.current && data.scoreRunId) {', game.indexOf('rewardProgressRef.current = emptyRewardProgress();'));
const end = game.indexOf('      if (adminRunRef.current || data.checkpoint)', begin);
const setup = game.slice(begin,end);
assert.ok(begin > game.indexOf('await saveQueueRef.current.recover()') && end > begin);
const apply = new Function('inputs', 'return (async () => { const {data,adminRunRef,weaponMountedRef,stateRef,startKeyRef,scoreRunRef,readCareerBase,shipSaveNetwork,axiosClient,rewardProgressRef,setCareerBase}=inputs;\n' +
  stripTypeScriptTypes('async function load() {\n'+setup+'\n}') + '\nreturn load();' + '\n})()');
function fixture(read) {
  const values = [];
  return {values,data:{scoreRunId:'run1'},adminRunRef:{current:false},weaponMountedRef:{current:true},
    stateRef:{current:{score:17}},startKeyRef:{current:'key1'},scoreRunRef:{current:'run1'},readCareerBase,
    shipSaveNetwork:'testnet',axiosClient:{get:path=>path === '/leaderboard/me' ? read() : Promise.resolve({data:{progress:{}}})},
    rewardProgressRef:{}, setCareerBase:base=>values.push(base)};
}
const record = {data:{network:'testnet',careerScore:100}};
test('account start loads once after recovery, ignores guests and preview sessions', async () => {
  let calls = 0;
  const state = fixture(async () => {calls++;return record;});
  await apply(state);
  assert.deepEqual(state.values,[100]);
  assert.equal(state.stateRef.current.score,17);
  state.adminRunRef.current=true;await apply(state);
  state.adminRunRef.current=false;state.data.scoreRunId=null;await apply(state);
  assert.equal(calls,1);
});
test('stale leaderboard replies never overwrite the new ship, run or account', async () => {
  for (const key of ['startKeyRef','scoreRunRef','stateRef','weaponMountedRef']) {
    let finish;
    const state=fixture(()=>new Promise(resolve=>{finish=resolve;}));
    const pending=apply(state);
    state[key].current=key==='weaponMountedRef'?false:'next';
    finish(record);await pending;
    assert.deepEqual(state.values,[]);
  }
});
test('one bounded retry after a transient failure, isolated from the next mission', async () => {
  for (const replace of [false,true]) {
    let calls=0, finish;
    const state=fixture(()=>++calls === 1 ? Promise.reject(Error('offline')) : new Promise(resolve=>{finish=resolve;}));
    await apply(state);assert.deepEqual(state.values,[null]);assert.equal(calls,2);
    if (replace) state.scoreRunRef.current='next';
    finish(record);await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(state.values,replace?[null]:[null,100]);
  }
});
test('the reviewed display changes leave every saved score and gameplay byte intact', () => {
  const original=restoreCareerDisplay(game);
  assert.equal(createHash('sha256').update(original).digest('hex'),'a8c5994777ed65fd27e6cc5fa1ea76a4c94e934981d5b65dac7b55f3cc62ed16');
  assert.match(game,/score=\{game.score\} careerScore=\{careerScore\}/);
  assert.match(game,/setAccountRun\(false\);\s+setCareerBase\(null\)/);
  assert.throws(()=>restoreCareerDisplay(game.replace('careerTotal(careerBase, game.score)','game.score = 1')),/one exact/);
});
