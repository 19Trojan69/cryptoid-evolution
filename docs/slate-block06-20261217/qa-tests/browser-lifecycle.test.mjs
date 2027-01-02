import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const here=path.dirname(fileURLToPath(import.meta.url));
const candidateRoot=path.resolve(here,'../../..');
const repository=existsSync(path.join(candidateRoot,'frontend/package.json'))?candidateRoot:path.join(candidateRoot,'cryptoid-block06');
const privateProposal=path.resolve(here,'../proposed');
const root=path.resolve(process.env.QA_MINIMAL_PROPOSAL||(existsSync(privateProposal)?privateProposal:repository));
const {runPlaybackCases,assertNativeFullSourceDuration}=await import(pathToFileURL(path.join(root,'docs/slate-block06-20261217/qaPlaybackHost.mjs')));
const sha=b=>createHash('sha256').update(b).digest('hex');
const scenes=Array.from({length:15},(_,i)=>`scene-${i}`);
for(const engine of ['webkit','chromium'])test(`${engine} uses exactly one browser and fixed workers with no duplicate case`,async()=>{
 let launches=0,closes=0,live=0,maxLive=0;const entries=[];
 const r=await runPlaybackCases({engine,webkitMode:'shared-browser-sequential-webkit',scenes,chromiumConcurrency:3,
  launch:async()=>{launches++;return{version:()=> 'pinned',isConnected:()=>false,close:async()=>{closes++;}};},
  createEntry:scene=>{const e={scene,passed:false};entries.push(e);return e;},
  runCase:async(scene,browser,entry)=>{live++;maxLive=Math.max(live,maxLive);await new Promise(resolve=>setImmediate(resolve));live--;entry.passed=true;}});
 assert.ok(r.passed);assert.equal(launches,1);assert.equal(closes,1);assert.equal(entries.length,15);assert.equal(new Set(entries.map(e=>e.scene)).size,15);
 assert.equal(maxLive,engine==='webkit'?1:3);assert.ok(entries.every(e=>e.browserLifecycle.assignmentCount===1&&e.browserLifecycle.sharedBrowser));
});
test('Shared WebKit case/cleanup failures remain failed with no retry and all planned assignments once',async()=>{
 const entries=[];let launches=0,closes=0;
 const r=await runPlaybackCases({engine:'webkit',webkitMode:'shared-browser-sequential-webkit',scenes,
  launch:async()=>{launches++;return{version:()=> 'pinned',isConnected:()=>false,close:async()=>{closes++;throw Error('native close rejected');}};},
  createEntry:scene=>{const e={scene,passed:false};entries.push(e);return e;},runCase:async(scene,browser,entry)=>{if(scene===scenes[2])throw Error('original case failure');entry.passed=true;}});
 assert.equal(r.passed,false);assert.equal(launches,1);assert.equal(closes,1);assert.equal(entries.length,15);assert.equal(entries[2].passed,false);assert.match(entries[2].failure,/original case failure/);
});
test('Missing/adaptive WebKit mode is rejected before native launch',async()=>{
 let launches=0;
 await assert.rejects(()=>runPlaybackCases({engine:'webkit',scenes,launch:async()=>{launches++;},createEntry:()=>({}),runCase:()=>{}}));
 await assert.rejects(()=>runPlaybackCases({engine:'webkit',webkitMode:'fresh-browser-per-case-once',scenes,launch:async()=>{launches++;},createEntry:()=>({}),runCase:()=>{}}));
 assert.equal(launches,0);
});
