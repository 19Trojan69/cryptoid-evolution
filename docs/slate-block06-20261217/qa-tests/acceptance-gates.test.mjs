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
const contract='be3e130e7a560f703319428ffaf3faea01973bea1692dae839bec0a85851a65c';
const docs=(await fs.readdir(path.join(root,'docs'))).filter(n=>/^slate-block0[1-6]-/.test(n)).sort();
const expectedCleanupFixtureSha256='a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd';
test('All six checkers preserve the exact original predicates, fixed minimal fixture and no intrusive observers',async()=>{
 assert.equal(docs.length,6);
 for(const doc of docs){
  const p=path.join(root,'docs',doc),source=await fs.readFile(path.join(p,'verify_browser_playback.mjs'),'utf8');
  const a=source.indexOf('            assert.ok(ended && fade && finish && returning,'),token='            entry.passed = true;',b=source.indexOf(token,a)+token.length;
  assert.equal(sha(source.slice(a,b)),contract,doc);
  assert.equal(sha(await fs.readFile(path.join(p,'browser-fixture.tsx'))),expectedCleanupFixtureSha256);
  for(const forbidden of ['request.sizes(',"observeRequest(",'nativeRequests','.buffered','.played','.seekable','.readyState','.networkState'])assert.ok(!source.includes(forbidden),doc+forbidden);
  assert.ok(source.includes('assertNativeFullSourceDuration(ended.duration,'));
  assert.ok(source.includes('webkitMode: qaPolicy.webkitMode'));
 }
});
for(const samples of [1265760,1033920,852960]){
 test(`Full source${samples}samples: exact ±4608 integer bound passes, ±4609/truncation rejects`,()=>{
  const binding={independentlyDecodedOutputSamples:samples};
  for(const delta of [-4608,-2208,0,2208,4608]){
   const r=assertNativeFullSourceDuration((samples+delta)/48000,samples/48000,binding);assert.equal(r.differenceSamples,delta);
  }
  for(const delta of [-4609,4609])assert.throws(()=>assertNativeFullSourceDuration((samples+delta)/48000,samples/48000,binding));
  for(const seconds of [.168,.648,1.032,NaN,Infinity,0])assert.throws(()=>assertNativeFullSourceDuration(seconds,samples/48000,binding));
  assert.throws(()=>assertNativeFullSourceDuration(samples/48000,(samples+1152)/48000,binding));
 });
}
for(const doc of docs)test(`${doc}: actual original predicate rejects missing EOS, early fade, seek, rate and error regressions`,async()=>{
 const source=await fs.readFile(path.join(root,'docs',doc,'verify_browser_playback.mjs'),'utf8');
 const a=source.indexOf('            assert.ok(ended && fade && finish && returning,'),end='            entry.passed = true;',b=source.indexOf(end,a)+end.length;
 const apply=new Function('assert','probe','ended','fade','finish','returning','errors','violations','entry',source.slice(a,b));
 const make=()=>{const e=(type,at,t)=>({type,at,mediaTime:t,duration:10,rate:1,error:null});
  const probe={started:0,events:Array.from({length:11},(_,i)=>e('timeupdate',(i+1)*800,(i+1)*.8))};
  const ended=e('ended',10000,10),fade=e('fade-start',10000,10),returning=e('return',10800,10),finish=e('finish',11800,10);
  probe.events.push(ended,fade,returning,finish);return{probe,ended,fade,returning,finish};};
 const run=x=>apply(assert,x.probe,x.ended,x.fade,x.finish,x.returning,[],[],{});run(make());
 for(const mutate of [x=>{x.ended=null;},x=>{x.fade.at=9749;},x=>{x.probe.events[0].rate=undefined;},x=>{x.probe.events[0].type='seeked';},x=>{x.probe.events[0].error=3;},x=>{x.returning.at=9000;}]){const x=make();mutate(x);assert.throws(()=>run(x));}
});
