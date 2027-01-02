import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import * as model from './galaxyModel.ts';
import * as arcadeRecords from './galaxyArcadeRecords.ts';
import { arcadeStickerMotifs } from './arcadeStickerMotifs.ts';
import { loadGalaxyEquipment, loadGalaxySnapshot, emptyGalaxySnapshot, readGalaxyGuestProgress } from './galaxyData.ts';
import { emptyRewardProgress, REWARD_PROGRESS_KEY } from './rewardProgress.ts';
import { bossManifest } from './bossManifest.ts';
import { bossName } from './bossNames.ts';
import { translate, languages } from '../i18n.ts';
import { galaxyMapTranslations } from '../locales/galaxyMap.ts';
import { galaxyScenery, galaxySceneryAsset } from './galaxyScenery.ts';
import { MAX_DIFFICULTY_LEVEL } from './levelDifficulty.ts';
import { BOSS_STICKER_COUNT } from '../../../backend/src/rewardRules.ts';
import { arcadeRankIds } from '../../../backend/src/galaxyArcadeStickerSchema.ts';
import { retroNftScenes } from '../../../backend/src/retroNftScenes.ts';
import { retroNftPreviewCount, retroNftPreviewFor } from './retroNftPreviews.ts';

test('500 unique levels ascend from the bottom across ten regions with exact port counts', () => {
  const stations = model.galaxyStations.flat();
  assert.equal(stations.length, 500);
  assert.deepEqual(stations.map(s => s.level).sort((a,b) => a-b), Array.from({ length: 500 }, (_,i) => i+1));
  assert.equal(stations.filter(s => s.boss).length, 50);
  assert.equal(stations.filter(s => s.mini).length, 100);
  assert.equal(stations.filter(s => s.trade).length, 10);
  for (let level=1;level<500;level++) assert.ok(model.galaxyPoint(level).mapY > model.galaxyPoint(level+1).mapY);
  for (const stations of model.galaxyStations) {
    assert.ok(stations.at(-1).y+90 < model.GALAXY_REGION_HEIGHT);
    assert.ok(model.galaxyRoute(stations).startsWith('M 50 0 C'));
  }
  for (let id=1;id<=50;id++) {
    const station=model.galaxyPoint(id*10);
    assert.equal(station.boss, bossManifest[id-1]);
    assert.equal(station.name, bossName(id));
    assert.equal(station.mini,true);
  }
});

test('saved reached stage is not counted as a completed level or a boss win', () => {
  const rewards=emptyRewardProgress(); rewards.highestLevel=180;
  const before=JSON.stringify(rewards), progress=model.galaxyProgress(rewards,180);
  assert.equal(progress.completedLevel,179); assert.equal(progress.currentLevel,180);
  assert.equal(model.eligibleMiniStations(progress.completedLevel).length,35);
  assert.equal(model.galaxyBossState(progress,18).defeated,false);
  assert.equal(JSON.stringify(rewards),before);
});

test('each Retro Mini Game station has a distinct sticker motif', () => {
  const levels = Object.keys(arcadeStickerMotifs).map(Number);
  assert.deepEqual(levels, Array.from({ length: 40 }, (_, index) => (index + 1) * 5));
  assert.equal(new Set(Object.values(arcadeStickerMotifs).map(motif => motif.shape)).size, levels.length);
});

test('all playable Retro stations have a distinct HD scene shared by their six ranks', () => {
  const scenes = new Set();
  for (const level of Object.keys(arcadeStickerMotifs).map(Number)) {
    const previews = arcadeRankIds.map((_, index) => retroNftPreviewFor({ level, rank: index + 1 }));
    assert.deepEqual(previews.map(preview => preview?.rankId), arcadeRankIds);
    const { artwork, title } = retroNftScenes[level];
    assert.ok(title.trim());
    assert.ok(previews.every(preview => preview.title === title));
    assert.deepEqual(previews.map(preview => preview.artworkPath),
      arcadeRankIds.map(rank => `/admin/nft-collection/retro/${level}/${rank}`));
    assert.ok(existsSync(new URL(`../../../backend/retro-nft-previews/${artwork}.webp`, import.meta.url)), artwork);
    assert.ok(!existsSync(new URL(`../../public/nft/retro/${artwork}.webp`, import.meta.url)), artwork);
    assert.ok(!scenes.has(artwork), artwork);
    scenes.add(artwork);
  }
  assert.equal(scenes.size, 40);
  assert.equal(retroNftPreviewCount, 240);
  assert.equal(retroNftPreviewFor({ level: 205, rank: 1 }), undefined);
  for (const rank of [0, 1.5, 7]) assert.equal(retroNftPreviewFor({ level: 5, rank }), undefined);
});

test('six arcade ranks retain legacy best scores without treating a legacy medal as a sticker rank', () => {
  const memory = (values = []) => {
    const data = new Map(values);
    return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  };
  const game = { level: 60, rulesVersion: 'survival-levels-1' };
  const owner = 'pilot';
  const storage = memory([['cryptoid_testnet_arcade_score:' + JSON.stringify([60, game.rulesVersion, owner]),
    JSON.stringify({ last: 1200, best: 7200, medal: 3 })]]);
  const session = memory();
  const run = '12345678-1234-1234-1234-123456789abc';
  assert.deepEqual(arcadeRecords.readArcadeRecord(game, owner, storage), { last: 1200, best: 7200, rank: 0 });
  arcadeRecords.markArcadeLaunch(session, game, owner, run);
  const result = '#arcade-run=' + run + '&station=60&score=3600&best=4000';
  assert.equal(arcadeRecords.claimArcadeResult(result + '&rank=7', session, storage), null);
  assert.equal(arcadeRecords.claimArcadeResult(result + '&rank=6', session, storage), 60);
  assert.deepEqual(arcadeRecords.readArcadeRecord(game, owner, storage), { last: 3600, best: 7200, rank: 6 });
  assert.equal(arcadeRecords.readArcadeRecord(game, 'another-pilot', storage), null);
  assert.equal(arcadeRecords.claimArcadeResult(result + '&rank=6', session, storage), null);
});

test('confirmed block and boss records yield retroactive eligibility without bypassing card releases', () => {
  const rewards=emptyRewardProgress(); rewards.linkedBlocks[18]=9; rewards.bossWins[18]=1;
  const progress=model.galaxyProgress(rewards);
  assert.equal(progress.completedLevel,180); assert.equal(progress.currentLevel,181);
  assert.equal(model.eligibleMiniStations(progress.completedLevel).length,36);
  assert.deepEqual(model.galaxyBossState(progress,18),{defeated:true,cardAvailable:false});
  assert.deepEqual(model.galaxyBossState({...progress,bossWins:{1:1}},1),{defeated:true,cardAvailable:true});
  assert.equal(model.galaxyBossState(progress,17).defeated,false);
  assert.equal(model.futureMiniGamePolicy.enabled,false);
  const final=model.galaxyProgress({...rewards,bossWins:{50:1}});
  assert.equal(final.currentLevel,500); assert.equal(final.completedLevel,500);
});

test('invalid records cannot create future stations or simulated boss wins', () => {
  const progress=model.galaxyProgress({...emptyRewardProgress(),highestLevel:900,linkedBlocks:{51:9,1:10},bossWins:{0:1,51:1,1:-1,2:1.5}},NaN);
  assert.deepEqual(progress,model.emptyGalaxyProgress());
});

test('the ship and its label never cover a level number at any of the 500 mobile positions',()=>{
  const width=305;
  const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  const levels=Array.from({length:500},(_,i)=>model.galaxyPoint(i+1)).map(p=>({left:p.x/100*width-22,right:p.x/100*width+22,top:p.mapY-22,bottom:p.mapY+22}));
  for(let level=1;level<=500;level++) {
    const p=model.galaxyShipPoint(level),x=p.x/100*width+p.dx,y=p.mapY+p.dy;
    const ship={left:x-21,right:x+21,top:y-26,bottom:y+26};
    const label={left:x-60,right:x+60,top:p.port==='above'?y-38:y+26,bottom:p.port==='above'?y-26:y+38};
    assert.ok(ship.left>=0&&ship.right<=width&&label.left>=0&&label.right<=width,`Level ${level}`);
    assert.ok(!levels.some(node=>overlaps(node,ship)||overlaps(node,label)),`Level ${level}`);
  }
});

test('guest progress uses existing origin-local records but never a different network override', () => {
  const data=new Map([[REWARD_PROGRESS_KEY,JSON.stringify({...emptyRewardProgress(),bossWins:{1:1}})],['cryptoid_highest_sector','18']]);
  const storage={getItem:key=>data.get(key)??null};
  assert.equal(readGalaxyGuestProgress(storage,'testnet','testnet').currentLevel,18);
  assert.deepEqual(readGalaxyGuestProgress(storage,'mainnet','testnet'),model.emptyGalaxyProgress());
  data.set('cryptoid_highest_sector_mainnet','42');
  assert.equal(readGalaxyGuestProgress(storage,'mainnet','testnet').currentLevel,42);
  assert.equal(data.size,3);
});

const unauthorized=()=>Promise.reject({response:{status:401}});
test('unauthenticated map remains available without invoking sign-in or any write',async()=>{
  const calls=[],get=path=>{calls.push(path);return unauthorized();};
  const guest={...emptyGalaxySnapshot(),progress:{currentLevel:18,completedLevel:17,bossWins:{}}};
  assert.equal(await loadGalaxySnapshot(get,'testnet',()=>guest),guest);
  assert.deepEqual(calls,['/user/me']);
  await assert.rejects(loadGalaxySnapshot(get,'testnet',()=>guest,'owner'));
});

test('account snapshot uses only four GETs, actual wins and equipped ship inventory',async()=>{
  const calls=[],rewards={...emptyRewardProgress(),bossWins:{1:2},highestLevel:11};
  const responses={'/user/me':{user:{uid:'qa'}},'/progress/me':{save:{skin:'nova-wing',color:'metallic-blue',shipStage:1,highestSector:18}},'/rewards/me':{network:'testnet',progress:rewards},'/hangar/inventory':{ownedShipUpgrades:['ship_01_stage_2','ship_01_stage_3']}};
  const before=JSON.stringify(responses),get=async path=>{calls.push(path);return {data:responses[path]};};
  const snapshot=await loadGalaxySnapshot(get,'testnet',()=>{throw Error('No guest fallback');},'qa');
  assert.deepEqual(calls.sort(),Object.keys(responses).sort());
  assert.equal(snapshot.progress.currentLevel,18); assert.deepEqual(snapshot.progress.bossWins,{1:2});
  assert.equal(snapshot.skin,'nova-wing'); assert.equal(snapshot.color,'metallic-blue'); assert.equal(snapshot.shipStage,1);
  assert.deepEqual(snapshot.upgrades,['ship_01_stage_2','ship_01_stage_3']); assert.equal(JSON.stringify(responses),before);
  await assert.rejects(loadGalaxySnapshot(get,'mainnet',emptyGalaxySnapshot,'qa'),/network mismatch/);
  await assert.rejects(loadGalaxySnapshot(get,'testnet',emptyGalaxySnapshot,'different'),/Account changed/);
});

test('network/server failures do not reinterpret old local records as an account save',async()=>{
  let guests=0;
  await assert.rejects(loadGalaxySnapshot(async()=>{throw {response:{status:503}};},'testnet',()=>{guests++;return emptyGalaxySnapshot();}));
  assert.equal(guests,0);
});

test('only a verified Testnet owner asks the same-origin preview for playable stations',async()=>{
  const calls=[], stations=[{level:5,name:'Klassischer Sammelflug'}];
  const fixture=(network,canAdmin,available=true)=>async(path,options)=>{
    calls.push([path,options]);
    if(path==='/admin/galaxy-minigames'&&!available)throw {response:{status:404}};
    return {data:{
      '/user/me':{user:{uid:'qa'},canAdmin},
      '/progress/me':{save:{skin:'grey-scout',color:'grey',highestSector:1}},
      '/rewards/me':{network,progress:emptyRewardProgress()},
      '/hangar/inventory':{},
      '/admin/galaxy-minigames':{stations},
    }[path]};
  };
  const owner=await loadGalaxySnapshot(fixture('testnet',true),'testnet',emptyGalaxySnapshot);
  assert.equal(owner.progress.completedLevel,0);
  assert.deepEqual(owner.miniGames,stations);
  assert.deepEqual(calls.find(([path])=>path==='/admin/galaxy-minigames'),['/admin/galaxy-minigames',{baseURL:'/api'}]);
  calls.length=0;
  for (const [network,canAdmin] of [['testnet',false],['mainnet',true]]) {
    assert.equal((await loadGalaxySnapshot(fixture(network,canAdmin),network,emptyGalaxySnapshot)).miniGames,undefined);
  }
  assert.ok(calls.every(([path])=>path!=='/admin/galaxy-minigames'));
  assert.equal((await loadGalaxySnapshot(fixture('testnet',true,false),'testnet',emptyGalaxySnapshot)).miniGames,undefined);
});

function component(file,imports,globals={}) {
  const code=ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const exports={};vm.runInNewContext(code,{exports,require:name=>{
    if(name==='react/jsx-runtime')return jsx;
    if(name==='../lib/frameScheduler')return {requestGameFrame:globals.requestAnimationFrame,cancelGameFrame:globals.cancelAnimationFrame};
    if(name==='../lib/cssFramePacing')return {paceAnimation:animation=>animation};
    if(name==='react'&&!imports.react)return {memo:fn=>fn,useRef:value=>({current:value}),useEffect:()=>{},useState:value=>[typeof value==='function'?value():value,()=>{}]};
    if(name.endsWith('.css'))return {};
    assert.ok(name in imports,`Unmapped dependency: ${name}`);return imports[name];
  },...globals});return exports.default;
}
const elements=tree=>{const result=[];const walk=node=>{if(!node||typeof node!=='object')return;if(node.type)result.push(node);for(const child of [node.props?.children].flat(Infinity))walk(child);};walk(tree);return result;};
const text=node=>typeof node==='string'?node:typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):node?.props?text(node.props.children):'';
const locale={'../i18n':{useLocale:()=>({t:(source,params)=>translate('de',source,params)})}};

test('every region has ten HD scene stretches and all shipped artwork URLs resolve',()=>{
  assert.equal(galaxyScenery.length,10);
  const assets=new Set(galaxyScenery.flat().map(galaxySceneryAsset));
  assert.ok(assets.size>=70);
  for(const region of galaxyScenery)assert.equal(region.length,10);
  for(const asset of assets) {
    const bytes=readFileSync(new URL(`../../public${asset}`,import.meta.url));
    assert.equal(bytes.subarray(8,12).toString(),'WEBP',asset);
    assert.ok(bytes.length>10000,asset);
  }
});

test('actual scenery loads images only near the viewport and releases offscreen image elements',()=>{
  let near=false,callback,observed=false,disconnected=false;
  const scrollport = {};
  const target = { closest: selector => selector === '.galaxy-scroll' ? scrollport : null };
  const effects=[];
  const Backdrop=component('./GalaxyBackdrop.tsx',{
    './galaxyModel':model,'./galaxyScenery':{galaxyScenery,galaxySceneryAsset},
    react:{memo:fn=>fn,useRef:()=>({current:target}),useEffect:effect=>effects.push(effect),useState:()=>[near,value=>{near=value;}]},
  },{IntersectionObserver:class{constructor(fn,options){
    callback=fn;
    assert.equal(options.root,scrollport);
    assert.equal(options.rootMargin,'300px');
  }observe(node){observed=node===target;}disconnect(){disconnected=true;}}});
  const scene=elements(Backdrop({region:9})).find(node=>typeof node.type==='function');
  assert.equal(elements(scene.type(scene.props)).filter(node=>node.type==='img').length,0);
  const cleanup=effects[0]();assert.equal(observed,true);
  callback([{isIntersecting:true}]);
  const image=elements(scene.type(scene.props)).find(node=>node.type==='img');
  assert.equal(image.props.src,'/galaxy/final-singularity-hd.webp');
  callback([{isIntersecting:false}]);
  assert.equal(elements(scene.type(scene.props)).filter(node=>node.type==='img').length,0);
  cleanup();assert.equal(disconnected,true);
});

test('boss artwork is prepared relative to the map scrollport and released outside its margin',()=>{
  const scrollport = {};
  const target = { closest: selector => selector === '.galaxy-scroll' ? scrollport : null };
  let effect,notify,disconnected=false,visible=false;
  const Sector=component('./GalaxySector.tsx',{...locale,'./galaxyModel':model,'./galaxyArcadeRecords':arcadeRecords,
    './GalaxyBackdrop':{default:()=>null},'./GalaxyBossArt':{default:()=>null},'../components/BlockchainIcon':{default:()=>null},
    react:{memo:fn=>fn,useRef:()=>({current:target}),useEffect:fn=>{effect=fn;},useState:()=>[visible,value=>{visible=value;}]},
  },{IntersectionObserver:class{
    constructor(fn,options){
      notify=fn;
      assert.equal(options.root,scrollport);
      assert.equal(options.rootMargin,'500px');
    }
    observe(node){assert.equal(node,target);}
    disconnect(){disconnected=true;}
  }});
  Sector({region:4,progress:model.emptyGalaxyProgress(),onSelect:()=>{}});
  const cleanup=effect();
  notify([{isIntersecting:true}]);assert.equal(visible,true);
  notify([{isIntersecting:false}]);assert.equal(visible,false);
  cleanup();assert.equal(disconnected,true);
});

test('near sectors allow nested scenery observations while distant sectors retain containment',()=>{
  const base=readFileSync(new URL('./galaxyMap.css',import.meta.url),'utf8');
  const art=readFileSync(new URL('./galaxyArt.css',import.meta.url),'utf8');
  assert.match(base,/\.galaxy-sector\s*\{[^}]*content-visibility:\s*auto/);
  assert.match(art,/\.galaxy-sector\[data-visible="true"\]\s*\{[^}]*content-visibility:\s*visible/);
});

test('actual sector buttons have labels and independent level, boss, mini-game and trade callbacks',()=>{
  const hits=[],Sector=component('./GalaxySector.tsx',{...locale,'./galaxyModel':model,'./galaxyArcadeRecords':arcadeRecords,'./GalaxyBackdrop':{default:()=>null},'./GalaxyBossArt':{default:()=>null},'../components/BlockchainIcon':{default:()=>null}});
  const nodes=model.galaxyRegions.flatMap((_,region)=>elements(Sector({region,progress:model.emptyGalaxyProgress(),onSelect:value=>hits.push(value)})));
  const buttons=nodes.filter(node=>node.type==='button');
  assert.equal(buttons.length,660);
  for(const button of buttons)button.props.onClick();
  assert.equal(hits.filter(hit=>hit.kind==='level').length,500);
  assert.equal(hits.filter(hit=>hit.kind==='boss').length,50);
  assert.equal(hits.filter(hit=>hit.kind==='mini').length,100);
  assert.equal(hits.filter(hit=>hit.kind==='trade').length,10);
  for(const button of buttons.filter(node=>node.props.className==='galaxy-mini')) assert.match(text(button),/Minispiel/);
  for(const kind of ['level','boss','mini'])assert.ok(hits.some(hit=>hit.kind===kind&&hit.level===10));
  const retro=elements(Sector({region:0,progress:model.emptyGalaxyProgress(),onSelect:()=>{},retroLevels:[5,10],unlockedGames:[{level:5,name:'Klassischer Sammelflug'}]}));
  assert.match(text(retro.find(node=>node.props['data-mini-level']===5)),/Retro-MinispielKlassischer Sammelflug/);
  assert.equal(text(retro.find(node=>node.props['data-mini-level']===10)),'✧Retro-MinispielKampagnenabschnitt 10');
});

test('dialogs preserve future-only mini-games and route trades into the supplied existing shop',()=>{
  const shop=[],Dialog=component('./GalaxyInfoDialog.tsx',{...locale,'./galaxyModel':model,'./galaxyArcadeRecords':arcadeRecords,'./GalaxyBossArt':{default:()=>null},'./GalaxyArcadePanel':{default:()=>null},'../lib/axiosClient':{axiosClient:{}}});
  const props={progress:model.emptyGalaxyProgress(),onLaunch:()=>{},onClose:()=>{},onCards:()=>{},onShop:value=>shop.push(value)};
  const mini=elements(Dialog({...props,selection:{kind:'mini',level:5}}));
  assert.equal(mini.filter(node=>node.type==='button').length,1);
  assert.match(text(mini.find(node=>node.type==='h2')),/Minispiel.*Entwicklung/);
  const arcade=elements(Dialog({...props,selection:{kind:'mini',level:5},miniGameName:'Klassischer Sammelflug'}));
  assert.equal(text(arcade.find(node=>node.type==='h2')),'Klassischer Sammelflug');
  assert.equal(arcade.filter(node=>node.type==='button').length,2);
  assert.ok(arcade.some(node=>node.type==='button'&&node.props.className==='galaxy-primary'));
  assert.ok(arcade.every(node=>node.type!=='iframe'));
  assert.match(text(arcade.find(node=>node.type==='header')),/Retro-Minispiel · Kampagnenabschnitt 5/);
  const lockedRetro=elements(Dialog({...props,selection:{kind:'mini',level:90},lockedRetro:'level'}));
  assert.equal(text(lockedRetro.find(node=>node.type==='h2')),'Retro-Minispiel');
  assert.ok(lockedRetro.some(node=>node.type==='p'&&text(node)==='Erreiche Kampagnenabschnitt 90, um dieses Spiel freizuschalten.'));
  assert.equal(lockedRetro.filter(node=>node.type==='button').length,1);
  let enter=0;
  const locked=elements(Dialog({...props,selection:{kind:'mini',level:5},onEnterTestCode:()=>enter++}));
  assert.equal(text(locked.find(node=>node.type==='h2')),'Privater Minispieltest');
  locked.find(node=>node.type==='button'&&text(node)==='Testcode eingeben').props.onClick();
  assert.equal(enter,1);
  const trade=elements(Dialog({...props,selection:{kind:'trade',level:50}}));
  trade.filter(node=>node.type==='button'&&node.props.className!=='galaxy-dialog-close').forEach(node=>node.props.onClick());
  assert.deepEqual(shop,['shop','hangar']);
});

test('both native navigation entries show campaign stages and bosses and open the map',()=>{
  let opened=0;
  const Home=component('./CinematicHome.tsx',{...locale,'./levelDifficulty':{MAX_DIFFICULTY_LEVEL},'../../../backend/src/rewardRules':{BOSS_STICKER_COUNT},'../components/ServiceBadge':{default:()=>null},'../components/BlockchainIcon':{default:()=>null},'./HomeEarthNetwork':{default:()=>null},'./gameFullscreen':{isGameFullscreen:()=>false}});
  const entry=elements(Home({onGalaxy:()=>opened++,paused:false,busy:false})).find(node=>node.type==='button'&&node.props.className==='cinematic-galaxy');
  assert.ok(entry);assert.match(text(entry),/500 Kampagnenabschnitte · 50 Bosse/);entry.props.onClick();assert.equal(opened,1);
  const actions=[],Quick=component('../components/QuickAccessMenu.tsx',{...locale,'../pages/levelDifficulty':{MAX_DIFFICULTY_LEVEL},'../../../backend/src/rewardRules':{BOSS_STICKER_COUNT},'./BlockchainIcon':{default:()=>null}});
  const menu=elements(Quick({onClose:()=>{},onAction:value=>actions.push(value),signedIn:false,canAdmin:false}));
  const quick=menu.find(node=>node.type==='button'&&text(node).includes('500'));
  assert.ok(quick);assert.match(text(quick),/500 Kampagnenabschnitte · 50 Bosse/);quick.props.onClick();assert.deepEqual(actions,['galaxy']);
});

test('all 19 selectable languages translate every new map string and retain their existing language choice',()=>{
  const keys=Object.keys(galaxyMapTranslations.en);
  for(const language of Object.keys(languages)) {
    assert.deepEqual(Object.keys(galaxyMapTranslations[language]).sort(),keys.slice().sort());
    for(const key of keys) {
      assert.ok(translate(language,key).trim(),`${language}: ${key}`);
      assert.equal(translate(language,key),galaxyMapTranslations[language][key]);
      if(language!=='en')assert.notEqual(translate(language,key),key,`${language}: ${key}`);
    }
  }
});

test('actual ship flight only reflects a new adjacent confirmed stage and never writes progress',()=>{
  let cursor=0,refIndex=0;
  const hooks=[],pending=[],flights=[],scrollCalls=[];
  const scroll={clientHeight:700,scrollTop:0,scrollTo:options=>scrollCalls.push(options)};
  const ship={parentElement:{clientWidth:390},animate:(frames,options)=>{flights.push({frames,options});return {cancel(){}};}};
  let data={snapshot:{...emptyGalaxySnapshot(),progress:{currentLevel:11,completedLevel:10,bossWins:{1:1}}},status:'ready',refresh:()=>{}};
  const original=JSON.stringify(data.snapshot);
  const doc={documentElement:{dataset:{motion:'standard'},style:{overflow:'auto'}},body:{style:{overflow:''}}};
  const Map=component('./GalaxyMap.tsx',{
    ...locale,
    './levelDifficulty':{MAX_DIFFICULTY_LEVEL},'../../../backend/src/rewardRules':{BOSS_STICKER_COUNT},
    react:{useCallback:fn=>fn,useState:initial=>{const id=cursor++;return hooks[id]??(hooks[id]=[typeof initial==='function'?initial():initial,()=>{}]);},useRef:initial=>{const id=cursor++,target=refIndex++;return hooks[id]??(hooks[id]={current:target===0?scroll:target===1?ship:initial});},useEffect:(fn,deps)=>{const id=cursor++,before=hooks[id];if(!before||deps.some((value,i)=>value!==before.deps[i]))pending.push(()=>{before?.cleanup?.();hooks[id]={deps,cleanup:fn()};});}},
    'react-router-dom':{useLocation:()=>({state:null}),useNavigate:()=>()=>{}},
    '../components/BlockchainIcon':{default:()=>null},'./ShipPortrait':{default:()=>null},
    './GalaxySector':{default:()=>null},'./GalaxyInfoDialog':{default:()=>null},'./GalaxyArcadeAccess':{default:()=>null},
    './GalaxyStickerAlbum':{default:()=>null},
    './usePageMusic':{usePageMusic:()=>({fadeOut:async()=>{},resume:()=>{},enabled:true,playing:false,toggle:()=>{}})},
    './galaxyData':{loadGalaxyEquipment},'./galaxyArcadeEquipment':{prepareArcadeFlightShip:()=>{}},
    './galaxyArcadeRecords':arcadeRecords,
    './galaxyArcadeStickers':{syncArcadeStickerAlbum:async()=>{}},
    '../lib/axiosClient':{axiosClient:{get:async()=>({data:undefined})}},
    './useGalaxyData':{default:()=>data},'./galaxyModel':model,'./displaySettings':{readReducedEffects:()=>false},
    './controlPreferences':{readControlHand:()=> 'right'},
    './shipFleet':{shipSaveNetwork:'testnet',playerSkins:[{id:'grey-scout',name:'Grey Scout',sprite:1}],shipFactoryPaint:()=>({id:'original'})},
    './shipEvolution':{selectedShipStage:()=>1,shipEvolutionAsset:()=>'/existing.png'},
  },{document:doc,localStorage:{getItem:()=>null},window:{matchMedia:()=>({matches:false})},
    AbortController});
  const render=()=>{cursor=0;refIndex=0;const nodes=elements(Map());pending.splice(0).forEach(fn=>fn());return nodes;};
  let nodes=render();assert.equal(flights.length,0);assert.equal(JSON.stringify(data.snapshot),original);
  const player=nodes.find(node=>node.props.className==='galaxy-player');assert.equal(player.props['data-player-level'],11);
  const position=nodes.find(node=>node.props.className==='galaxy-position');
  assert.match(text(position),/Zu meiner Position.*11/);
  position.props.onClick();
  assert.equal(scrollCalls[0].top,model.galaxyPoint(11).mapY-385);
  data={...data,snapshot:{...data.snapshot,progress:{...data.snapshot.progress,currentLevel:12,completedLevel:11}}};
  render();assert.equal(flights.length,1);assert.equal(flights[0].options.duration,850);
  render();assert.equal(flights.length,1);
  data={...data,snapshot:{...data.snapshot,progress:{...data.snapshot.progress,currentLevel:180,completedLevel:179}}};
  render();assert.equal(flights.length,1);
  doc.documentElement.dataset.motion='reduced';
  data={...data,snapshot:{...data.snapshot,progress:{...data.snapshot.progress,currentLevel:181,completedLevel:180}}};
  render();assert.equal(flights.length,1);
  assert.equal(data.snapshot.progress.completedLevel,180);
  assert.equal(doc.documentElement.style.overflow,'hidden');
  hooks.forEach(hook=>hook?.cleanup?.());
  assert.equal(doc.documentElement.style.overflow,'auto');assert.equal(doc.body.style.overflow,'');
});
