import * as paint from '../locales/paint.ts';
import * as paymentDiagnostics from './paymentDiagnosticCodes.ts';
import test from 'node:test';
import { languages, translate } from '../i18n.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import * as fleet from './shipFleet.ts';
import * as evolution from './shipEvolution.ts';
import * as attributes from './shipAttributes.ts';
import { hangarCatalog } from '../../../backend/src/hangarCatalog.ts';
import { shipNftEditions } from '../../../backend/src/shipNftCatalog.ts';
import * as liveries from '../../../backend/src/shipLivery.ts';
import { shipNftCopy } from '../locales/shipNft.ts';
import { testPiPurchaseAllowed, isTestnetWeaponPurchaseEnabled } from '../../../backend/src/paymentPolicy.ts';
import { availableShipCards } from './cardRevealRules.ts';
import { bossCardAvailable, shipCardAvailable } from './cardAvailability.ts';
import { playerCardUnlocked } from './collectionRules.ts';
import { restoreOwnerTestnetGameChanges } from '../../scripts/ownerTestnetReviewedChanges.mjs';

const Price = ({amount,testnet}) => jsx.jsxs('span',{children:[amount,testnet?' Test-Pi':' Pi']});
function component(file, extra = {}) {
 const source = readFileSync(new URL(file, import.meta.url),'utf8');
 const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const exports = {};
 const modules = {'../locales/paint':paint,'./paymentDiagnosticCodes':paymentDiagnostics,'react/jsx-runtime':jsx,'./ShipPreview':{default:()=>null},'../components/PiPrice':{default:Price},'../i18n':{useLocale:()=>({locale:'en',t:s=>s})},'./shipFleet':fleet,'./shipEvolution':evolution,'./shipAttributes':attributes,'../../../backend/src/shipNftCatalog':{shipNftEditions},'../../../backend/src/shipLivery.ts':liveries,'../locales/shipNft':{shipNftCopy},'./shipNftVisibility':{shipNftMainnetVisible:false},...extra};
 vm.runInNewContext(code,{exports,require:name=>{if(!modules[name])throw Error(`Unstubbed ${name}`);return modules[name];}});
 return exports.default;
}
const Purchase = component('./TestPiPurchase.tsx');
const Panel = component('./ShipSelectionPanel.tsx',{'./TestPiPurchase':{default:Purchase}});
const nodes = tree => {const out=[]; const visit=n=>{if(!n||typeof n!=='object')return;if(n.type)out.push(n);[n.props?.children].flat(Infinity).forEach(visit);};visit(tree);return out;};
const defaults = () => ({view:'shop',skin:fleet.playerSkins[0],focusStage:1,ownedStage:1,fleet:{'grey-scout':{silver:1}},shards:10000,locale:'en',offers:hangarCatalog.filter(x=>x.kind==='ship_upgrade'),message:'',selectedSkinId:'grey-scout',t:s=>s,onStageChange:()=>{},onBuyStandard:()=>{},onEquipPreview:()=>{},onOpenShop:()=>{}});

test('owner permission expands every catalog item strictly on Pi Testnet',()=>{
 for(const offer of hangarCatalog){
  assert.equal(testPiPurchaseAllowed(offer,'Pi Testnet',true),true,offer.id);
  for(const network of ['Pi Network','testnet',undefined])assert.equal(testPiPurchaseAllowed(offer,network,true),false,offer.id);
  assert.equal(testPiPurchaseAllowed(offer,'Pi Testnet'),['weapon_twin','weapon_rapid_twin'].includes(offer.id));
 }
 assert.equal(testPiPurchaseAllowed(undefined,'Pi Testnet',true),false);
 assert.equal(isTestnetWeaponPurchaseEnabled({id:'unknown',kind:'weapon'},true),false);
});

test('the fully released Mainnet catalog keeps every original Shard price',()=>{
 for(const skin of fleet.playerSkins){
  const props={...defaults(),skin,fleet:{},mainnetReleased:true};
  const buy=p=>nodes(Panel({...props,...p})).find(n=>n.props.className?.includes('ship-shard-button'));
  const price=fleet.standardShipPrice(skin);
  assert.equal(Boolean(buy({shards:price-1}).props.disabled),true);
  assert.equal(Boolean(buy({shards:price}).props.disabled),false);
  assert.equal(Boolean(buy({shards:price,purchaseBusy:true}).props.disabled),true);
 }
 assert.deepEqual(fleet.buyStandardShip('core-carrier', {}, 4650, true), {
  fleet: { 'core-carrier': { grey: 1 } }, balance: 0,
 });
});

test('Mainnet preview locks all later hulls even with enough Shards and preserves previously owned ships', () => {
 assert.deepEqual(fleet.playerSkins.filter(skin => fleet.standardHullAvailable(skin.id)).map(skin => skin.id), ['grey-scout','nova-wing','solar-lance']);
 for (const skin of fleet.playerSkins.slice(1)) {
   const props = {...defaults(),skin,fleet:{},shards:10000};
   const tree = nodes(Panel(props));
   const button = tree.find(node => node.props.className?.includes('ship-shard-button'));
   const allowed = ['nova-wing','solar-lance'].includes(skin.id);
   assert.equal(Boolean(button.props.disabled), !allowed, skin.id);
   const html = renderToStaticMarkup(jsx.jsx(Panel, props));
   assert.ok(html.includes(skin.name));
   assert.equal(html.includes('PLANNED FOR MAINNET'), !allowed, skin.id);
 }
 const owned = Panel({...defaults(),skin:fleet.playerSkins[19],fleet:{'core-carrier':{grey:1}}});
 assert.ok(nodes(owned).some(node => node.props.className?.includes('ship-equip-button') && !node.props.disabled));
 assert.equal(fleet.buyStandardShip('core-carrier', {}, 10000), null);
 assert.equal(fleet.standardHullAvailableForNetwork('core-carrier','mainnet',false,true),false);
 assert.equal(fleet.standardHullAvailableForNetwork('core-carrier','testnet',true,false),false);
 assert.equal(fleet.standardHullAvailableForNetwork('core-carrier','testnet',false,true),true);
});

test('preview notice describes both release prerequisites and retained progress in all 19 languages', () => {
 for (const locale of Object.keys(languages)) {
   const Notice = component('./MainnetPreviewNotice.tsx', {'./mainnetPreviewNotice.css':{}, '../i18n':{useLocale:()=>({t:source=>translate(locale,source)})}});
   const compact = renderToStaticMarkup(jsx.jsx(Notice, {}));
   for (const commerceReleased of [undefined, false, true]) {
     const tree = nodes(Notice({commerceReleased}));
     const details = tree.findIndex(node => node.type === 'details');
     assert.ok(details > 0, locale);
     const visible = tree.slice(0, details).filter(node => node.type === 'p').map(node => node.props.children);
     assert.deepEqual(visible, [
       translate(locale, "CRYPTOID EVOLUTION is still in development. You can play this preview now, but not all features are available yet. More features, ships and NFTs will be unlocked gradually."),
       translate(locale, "You’ll keep your progress."),
     ], locale);
   }
   const expanded = renderToStaticMarkup(jsx.jsx(Notice, {expanded:true}));
   assert.ok(compact.includes(translate(locale,'Mainnet preview')), locale);
   assert.ok(compact.includes('Nova Wing') && compact.includes('Solar Lance'), locale);
   assert.ok(compact.includes(translate(locale,'Mainnet progress is saved separately from Testnet and will be retained when the full version opens.')), locale);
   assert.ok(!compact.includes('<details open'), locale);
   assert.ok(expanded.includes('<details open'), locale);
 }
});

test('Advanced and Elite list planned Pi prices and keep checkout locked',()=>{
 for (const [stage, price] of [[2, 9.9], [3, 19.9]]) {
  const props = { ...defaults(), focusStage: stage, ownedStage: stage - 1 };
  const tree = nodes(Panel(props));
  assert.equal(tree.some(node => node.type === Purchase), false);
  assert.equal(tree.find(node => node.type === 'button' && node.props.children === 'Purchases locked')?.props.disabled, true);
  assert.ok(tree.some(node => node.type === Price && node.props.amount === price && !node.props.testnet));
  const html = renderToStaticMarkup(jsx.jsx(Panel, props));
  assert.match(html, /Planned price/);
  assert.doesNotMatch(html, /Test-Pi/);
 }
});

test('expanded collection still requires an acquired hull and its actually bought stage',()=>{
 const skin=fleet.playerSkins[19];
 const cards=(inventory,upgrades=[])=>availableShipCards(fleet.playerSkins,inventory,[],upgrades,true);
 assert.deepEqual(cards({}),[]);
 assert.equal(cards({[skin.id]:{gold:1}}).length,1);
 assert.equal(cards({[skin.id]:{gold:1}},['ship_20_stage_2']).length,2);
 assert.equal(cards({[skin.id]:{gold:1}},['ship_20_stage_2','ship_20_stage_3']).length,3);
 assert.deepEqual(availableShipCards(fleet.playerSkins,{[skin.id]:{gold:1}},[],[]),[]);
 assert.equal(playerCardUnlocked(skin.id,skin.sprite,3,[skin.id],['ship_20_stage_2']),false);
 assert.equal(bossCardAvailable(50,true),true);assert.equal(bossCardAvailable(50),false);assert.equal(bossCardAvailable(51,true),false);
 assert.equal(shipCardAvailable(19,3,true),true);assert.equal(shipCardAvailable(20,3,true),false);
});

test('the actual ship panel describes the selected pickup benefit in every selectable language', () => {
 for (const locale of Object.keys(languages)) for (const stage of [1,2,3]) {
  const tree=Panel({...defaults(),focusStage:stage,locale,adminPreview:true,t:source=>translate(locale,source)});
  const benefit=nodes(tree).find(node=>node.props?.className==='ship-version-benefits');
  assert.ok(benefit);
  assert.equal(benefit.props.children.length,2);
  const html=renderToStaticMarkup(benefit);
  const percent=new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:0}).format([0,.1,.2][stage-1]);
  assert.ok(html.includes(translate(locale,'Power-up pickup radius')),locale+':'+stage);
  assert.ok(html.includes('+'+percent),locale+':'+stage);
 }
});

test('three exact controller permission arguments restore the complete released controller',()=>{
 const source=readFileSync(new URL('./GamePage.tsx',import.meta.url),'utf8');
 const pinned=readFileSync(new URL('../../scripts/ownerTestnetController.sha256',import.meta.url),'utf8').trim();
 const hash=text=>createHash('sha256').update(text).digest('hex');
 assert.equal(hash(restoreOwnerTestnetGameChanges(source)),pinned);
 assert.notEqual(hash(restoreOwnerTestnetGameChanges(source.replace('watch: callback => window.setInterval(callback, 500)','watch: callback => window.setInterval(callback, 1000)'))),pinned);
});
