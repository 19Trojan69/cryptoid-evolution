import * as paint from '../locales/paint.ts';
import * as paymentDiagnostics from './paymentDiagnosticCodes.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import * as fleet from './shipFleet.ts';
import * as evolution from './shipEvolution.ts';
import * as attributes from './shipAttributes.ts';
import {hangarCatalog} from '../../../backend/src/hangarCatalog.ts';
import {shipNftEditions} from '../../../backend/src/shipNftCatalog.ts';
import * as liveries from '../../../backend/src/shipLivery.ts';
import {shipNftCopy} from '../locales/shipNft.ts';
const ShipPreview=()=>null;
const code=ts.transpileModule(readFileSync(new URL('./ShipSelectionPanel.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const loadPanel=shipNftMainnetVisible=>{const exports={};
vm.runInNewContext(code,{exports,require:name=>({'react/jsx-runtime':jsx,'../locales/paint':paint,'./paymentDiagnosticCodes':paymentDiagnostics,'./ShipPreview':{default:ShipPreview},'../components/PiPrice':{default:()=>null},'./shipFleet':fleet,'./shipEvolution':evolution,'./shipAttributes':attributes,'./shipPreviewPlacement':{shipPreviewPlacement:()=>({})},'../../../backend/src/shipNftCatalog':{shipNftEditions},'../../../backend/src/shipLivery.ts':liveries,'../locales/shipNft':{shipNftCopy},'./shipNftVisibility':{shipNftMainnetVisible}})[name]});
return exports.default;};
const Panel=loadPanel(false);
const nodes=tree=>{const out=[];function walk(node){if(!node||typeof node!=='object')return;if(node.type)out.push(node);for(const child of [node.props?.children].flat(Infinity))walk(child);}walk(tree);return out;};
const label=node=>typeof node==='string'?node:Array.isArray(node)?node.map(label).join(''):node?.props?label(node.props.children):'';
const defaults=()=>({view:'shop',skin:fleet.playerSkins[0],focusStage:1,ownedStage:1,fleet:{'grey-scout':{silver:1}},shards:500,locale:'de',offers:hangarCatalog.filter(x=>x.kind==='ship_upgrade'),message:'',selectedSkinId:'nova-wing',t:x=>x,onStageChange:()=>{},onColorChange:()=>{},onBuyStandard:()=>{},onEquipPreview:()=>{},onOpenShop:()=>{}});

test('all versions use one preview with the corresponding stage, fixed livery and actual offer',()=>{
  for(const stage of [1,2,3]){
    const clicks=[],props={...defaults(),focusStage:stage,onStageChange:x=>clicks.push(x)};
    const tree=nodes(Panel(props));const tabs=tree.find(x=>x.props.className==='ship-version-tabs');
    const buttons=nodes(tabs).filter(x=>x.type==='button');assert.equal(buttons.length,3);
    assert.deepEqual(buttons.map(x=>x.props['aria-pressed']),[stage===1,stage===2,stage===3]);
    buttons.forEach(x=>x.props.onClick());assert.deepEqual(clicks,[1,2,3]);
    const artwork=tree.filter(x=>x.type===ShipPreview);assert.equal(artwork.length,1);assert.equal(artwork[0].props.stage,stage);assert.equal(artwork[0].props.color,'original');
    assert.equal(tree.some(x=>x.props.className==='ship-one-colors'),true);
    const metallic = nodes(Panel({...props,skin:fleet.playerSkins[18]})).find(x=>x.type===ShipPreview);
    assert.equal(metallic.props.color,'vanguard-metallic');
    assert.equal(tree.some(x=>x.props.className==='ship-evolution-stage-art'),false);
  if(stage>1)assert.ok(tree.some(x=>x.type==='p'&&label(x).includes(stage===2?'10% larger pickup radius':'20% larger pickup radius')));
  }
});

test('owned shop colors preview before selecting and only the confirmed paint is equipped', () => {
  const previews = [], equips = [];
  const props = { ...defaults(), selectedSkinId: 'grey-scout', selectedColorId: 'silver',
    previewColorId: 'bronze', onColorChange: color => previews.push(color),
    onEquipPreview: (stage, color) => equips.push({ stage, color }) };
  const tree = nodes(Panel(props));
  const palette = tree.find(node => node.props.className === 'ship-color-dots');
  const swatches = nodes(palette).filter(node => node.type === 'button');
  assert.equal(swatches.length, 10);
  const bronze = swatches.find(node => node.props['aria-label'] === 'Bronze paint');
  assert.equal(bronze.props['aria-pressed'], true);
  bronze.props.onClick();
  assert.deepEqual(previews, ['bronze']);
  assert.equal(tree.find(node => node.type === ShipPreview).props.color, 'bronze');
  const equip = tree.find(node => node.props.className?.includes('ship-equip-button'));
  assert.equal(label(equip), 'Select');
  equip.props.onClick();
  assert.deepEqual(equips, [{ stage: 1, color: 'bronze' }]);
  const confirmed = nodes(Panel({ ...props, selectedColorId: 'bronze', previewColorId: undefined }));
  assert.equal(label(confirmed.find(node => node.props.className?.includes('ship-equip-button'))), 'EQUIPPED');
  assert.equal(nodes(Panel({ ...props, fleet: {} })).some(node => node.props.className === 'ship-one-colors'), false);
});

test('Shard balance and busy state gate Standard purchases, and Pi upgrades stay locked',()=>{
  const buy=props=>nodes(Panel({...defaults(),skin:fleet.playerSkins[1],...props})).find(x=>x.type==='button'&&x.props.className?.includes('ship-shard-button'));
  assert.equal(Boolean(buy({shards:149}).props.disabled),true);
  assert.equal(Boolean(buy({shards:150}).props.disabled),false);
  assert.equal(Boolean(buy({purchaseBusy:true}).props.disabled),true);
  assert.equal(Boolean(buy({skin:fleet.playerSkins[19],shards:4650}).props.disabled),true);
  assert.equal(Boolean(buy({skin:fleet.playerSkins[19],shards:4650,mainnetReleased:true}).props.disabled),false);
  assert.equal(buy({fleet:{'nova-wing':{gold:2}},shards:10000}),undefined);
  for(const focusStage of [2,3]){
    const buttons=nodes(Panel({...defaults(),focusStage})).filter(x=>x.type==='button'&&label(x).includes('Purchases locked'));
    assert.equal(buttons.length,1);assert.equal(buttons[0].props.disabled,true);
  }
});

test('owned stages use explicit selection rather than highest ownership',()=>{
  let equipped=0;
  const props={...defaults(),view:'hangar',ownedStage:2,focusStage:2,fleet:{'grey-scout':{silver:1,gold:1}},onEquipPreview:()=>equipped++};
  let tree=nodes(Panel(props));const equip=tree.find(x=>x.props.className?.includes('ship-equip-button'));
  assert.ok(equip);equip.props.onClick();assert.equal(equipped,1);
  assert.equal(tree.some(x=>x.props['data-paint']),false);
  assert.equal(nodes(Panel({...props,focusStage:1})).some(x=>x.props.className?.includes('ship-equip-button')),true);
  assert.equal(nodes(Panel({...props,focusStage:3})).some(x=>x.props.className?.includes('ship-equip-button')),false);
  tree=nodes(Panel({...props,selectedSkinId:'grey-scout',selectedStage:2}));assert.equal(tree.find(x=>x.props.className?.includes('ship-equip-button')).props.disabled,true);
});

test('an owned legacy hull can equip the fixed livery and an unowned hull cannot be equipped',()=>{
  assert.equal(nodes(Panel({...defaults(),fleet:{}})).some(x=>x.props.className?.includes('ship-equip-button')),false);
  const props={...defaults(),skin:fleet.playerSkins[18],fleet:{'pi-vanguard':{silver:1}},focusStage:3,ownedStage:3};
  assert.ok(nodes(Panel(props)).some(x=>x.props.className?.includes('ship-equip-button')));
});

test('shop comparisons reflect the actual equipped hull and owned stage rather than paint or preview stage',()=>{
  const comparison=props=>nodes(Panel({...defaults(),locale:'en',...props})).find(x=>x.props.className==='ship-hull-comparison');
  let node=comparison({skin:fleet.playerSkins[1],selectedSkinId:'grey-scout',selectedStage:1});
  assert.match(label(node),/\+6%/);assert.equal(node.props['data-improved'],true);
  node=comparison({skin:fleet.playerSkins[1],selectedSkinId:'grey-scout',selectedStage:3});
  assert.match(label(node),/-18%/);assert.equal(node.props['data-improved'],false);
  node=comparison({skin:fleet.playerSkins[1],selectedSkinId:'nova-wing',focusStage:2,selectedStage:2});
  assert.match(label(node),/: 0%/);
});


test('purchase ownership exposes Select for each owned stage; only the confirmed exact hull and stage says Equipped',()=>{
 for(const focusStage of [1,2,3]){
  const chosen=[],props={...defaults(),ownedStage:3,focusStage,selectedSkinId:'grey-scout',selectedStage:1,onEquipPreview:stage=>chosen.push(stage)};
  let button=nodes(Panel(props)).find(n=>n.props.className?.includes('ship-equip-button'));
  assert.equal(Boolean(button.props.disabled),focusStage===1);assert.equal(label(button),focusStage===1?'EQUIPPED':'Select');
  button.props.onClick();assert.deepEqual(chosen,[focusStage]);
  button=nodes(Panel({...props,selectionConfirmed:false})).find(n=>n.props.className?.includes('ship-equip-button'));assert.equal(Boolean(button.props.disabled),false);assert.equal(label(button),'Select');
  button=nodes(Panel({...props,purchaseBusy:true})).find(n=>n.props.className?.includes('ship-equip-button'));assert.equal(button.props.disabled,true);
 }
});


test('the ship purchase note names the correct edition only in the released Mainnet shop',()=>{
  const LivePanel=loadPanel(true);
  const note=(panel,props)=>nodes(panel({...defaults(),...props})).find(node=>node.props.className==='ship-nft-purchase-note');
  for(const focusStage of [1,2,3]) {
    const props={skin:fleet.playerSkins[1],focusStage};
    assert.equal(note(Panel,props),undefined);
    assert.equal(note(LivePanel,{...props,view:'hangar'}),undefined);
    assert.equal(note(LivePanel,{...props,adminPreview:true}),undefined);
    assert.ok(label(note(LivePanel,props)).includes(`Nova Wing ${shipNftEditions[focusStage-1].toUpperCase()} NFT`));
    assert.match(label(note(LivePanel,props)),focusStage===1?/mit Shards.*kostenlos/:/Kauf.*ohne Aufpreis/);
  }
  assert.match(label(note(LivePanel,{})),/kostenloses Startschiff/);
});
