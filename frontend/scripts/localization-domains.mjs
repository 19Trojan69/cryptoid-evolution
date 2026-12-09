import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { supportedLocaleCodes } from '../src/locales/config.ts';

const defaultRoot = fileURLToPath(new URL('../../', import.meta.url));
const digest = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value ?? null)).digest('hex');
const placeholders = value => [...value.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join('|');
const links = value => [...value.matchAll(/https?:\/\/[^\s)\]}>。，；、！？：]+|[\w.+-]+@[\w.-]+\.[A-Za-z]+/g)].map(m => m[0].replace(/[.,;]$/, '')).sort().join('|');
const flatten = (value, prefix = '') => Object.fromEntries(typeof value === 'string' ? [[prefix, value]] : value && typeof value === 'object'
  ? Object.entries(value).flatMap(([key, child]) => Object.entries(flatten(child, prefix ? `${prefix}.${key}` : key))) : []);

function loadRuntime(root) {
  const { outputFiles } = buildSync({ stdin: { contents: `
    import { arcadeLocales, arcadeLocale, arcadeTerms, arcadeStationCopy } from './backend/src/galaxyArcadeCopy';
    import { arcadeWords } from './backend/src/galaxyArcadeLanguages';
    import { galaxyArcadeNames } from './backend/src/galaxyArcadePayload';
    import { shipNftStories } from './backend/src/shipNftCatalog';
    import { premiumBossScenes } from './backend/src/premiumBossScenes';
    import { retroNftScenes } from './backend/src/retroNftScenes';
    import { bossNftEditions } from './backend/src/nftCollectionTerms';
    import { premiumBossEditions } from './backend/src/premiumBossNft';
    import { arcadeStickerLabels } from './backend/src/galaxyArcadeStickerCopy';
    import { bossNftPreviewCopy } from './frontend/src/locales/bossNftPreview';
    import { shipNftCopy } from './frontend/src/locales/shipNft';
    import { nftGalleryCopy } from './frontend/src/locales/bossNftGallery';
    import { retroNftCopy } from './frontend/src/locales/retroNft';
    import { storyCopy } from './frontend/src/pages/story/storyCopy';
    import { storyScenes } from './frontend/src/pages/story/storyScenes';
    import { storyCues } from './frontend/src/pages/story/storyCaptions';
    import { formatLives } from './frontend/src/locales/quantities';
    import { localizedStoryTitle, localizedStoryHeading } from './frontend/src/locales/storyTitles';
    export { arcadeLocales, arcadeLocale, storyScenes, storyCues, localizedStoryTitle, localizedStoryHeading };
    export const nftSources = [
      ...Object.entries(shipNftStories).flatMap(([ship,stories])=>stories.map((source,i)=>({kind:'shipStory',ids:[ship,i+1],source}))),
      ...premiumBossScenes.flatMap((row,i)=>row.map((source,j)=>({kind:j%2===0?'premiumBattle':'premiumStory',ids:[i+1,j<2?'platinum':'diamond'],source}))),
      ...Object.entries(retroNftScenes).map(([level,scene])=>({kind:'retroTitle',ids:[Number(level)],source:scene.title})),
      ...Object.values({...bossNftEditions,...premiumBossEditions}).map(value=>({kind:'edition',ids:[value.name],source:value.name})),
    ];
    export const domains = locale => ({
      arcadeWords: arcadeWords(locale), arcadeTerms: arcadeTerms(locale), arcadeStickers: arcadeStickerLabels(locale),
      arcadeStations: galaxyArcadeNames.map((germanName,i) => { const {name,description,scoring,medalLabel}=arcadeStationCopy(locale,i,germanName); return {name,description,scoring,medalLabel}; }),
      bossNftPreview: bossNftPreviewCopy(locale), shipNft: shipNftCopy(locale), nftGallery: nftGalleryCopy(locale), retroNft: retroNftCopy(locale),
      storyControls: storyCopy(locale), lives: [0,1,2,3,5,11,21].map(n=>formatLives(locale,n)),
    });
  `, resolveDir: root, loader: 'ts' }, bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'silent' });
  const module = { exports: {} };
  new Function('module','exports',outputFiles[0].text)(module,module.exports);
  return module.exports;
}

/** Discrete copy surfaces outside t(): timed subtitles, legal documents, NFT panels and server-rendered arcade. */
export function buildDomainInventory({ projectRoot = defaultRoot, checkRevisions = true, readSource = fs.readFileSync, revisionsOverride } = {}) {
  const root = path.resolve(projectRoot), entries = [], errors = [], media = [];
  const coverage = Object.fromEntries(supportedLocaleCodes.map(locale=>[locale,{required:0,translated:0,missing:[],empty:[],invalidTypes:[],untranslatedCopies:[],invalidPlaceholders:[],invalidLinks:[],staleSources:[],loadErrors:[]} ]));
  const exceptionsPath=path.join(root,'frontend/src/locales/domainIdentityExceptions.json');
  const exceptions=fs.existsSync(exceptionsPath)?JSON.parse(readSource(exceptionsPath,'utf8')):{};
  const revisionsPath=path.join(root,'frontend/src/locales/domainRevisions.json');
  const revisions=revisionsOverride ?? (fs.existsSync(revisionsPath)?JSON.parse(readSource(revisionsPath,'utf8')):{});
  function add({ id, source, language='en', files, values, domain }) {
    const sourceHash=digest(source);
    const entry={id,source,language,files,domain,sourceHash,values}; entries.push(entry);
    for(const locale of supportedLocaleCodes) {
      const row=coverage[locale]; row.required++;
      const value=values[locale];
      let field;
      if(value===undefined)field='missing';
      else if(typeof value!=='string')field='invalidTypes';
      else if(!value.trim())field='empty';
      else if(placeholders(source)!==placeholders(value))field='invalidPlaceholders';
      else if(domain==='legal' && links(source)!==links(value))field='invalidLinks';
      else if(locale!==language && value.trim()===source.trim() && !(exceptions[id]?.source===source && exceptions[id]?.locales.includes(locale) && exceptions[id]?.reason))field='untranslatedCopies';
      if(field)row[field].push(id);else row.translated++;
      if(checkRevisions && (!revisions[id] || revisions[id].sourceHash!==sourceHash
        || revisions[id].targetHashes?.[locale]!==digest(value))) row.staleSources.push(id);
    }
  }
  let runtime;
  try { runtime=loadRuntime(root); }
  catch(cause) { errors.push({type:'domain-module-load',message:String(cause.message)}); }
  if(runtime) {
    if(JSON.stringify(runtime.arcadeLocales)!==JSON.stringify(supportedLocaleCodes))errors.push({type:'arcade-language-contract',actual:runtime.arcadeLocales,expected:supportedLocaleCodes});
    for (const tag of ['zh-Hant','zh-Hant-CN','zh-TW','zh-HK','zh-MO']) if (runtime.arcadeLocale(tag) === 'zh') errors.push({type:'arcade-traditional-chinese',tag});
    for (const tag of ['zh','zh-CN','zh-SG','zh-Hans-TW','zh-Hans-HK','zh_Hans_MO']) if (runtime.arcadeLocale(tag) !== 'zh') errors.push({type:'arcade-simplified-chinese',tag});
    const values=Object.fromEntries(supportedLocaleCodes.map(locale=> {
      try { return [locale,flatten(runtime.domains(locale))]; }
      catch(cause) { errors.push({type:'domain-runtime',locale,message:String(cause.message)}); return [locale,{}]; }
    }));
    for(const [key,source] of Object.entries(values.en)) {
      const domain=key.split('.')[0];
      const file=domain.startsWith('arcade')?'backend/src/galaxyArcade'+(domain==='arcadeWords'?'Languages':domain==='arcadeStickers'?'StickerCopy':'Copy')+'.ts'
        : domain==='storyControls'?'frontend/src/pages/story/storyCopy.ts':domain==='lives'?'frontend/src/locales/quantities.ts':`frontend/src/locales/${({nftGallery:'bossNftGallery'})[domain]??domain}.ts`;
      add({id:`domain:${key}`,source,files:[file],values:Object.fromEntries(supportedLocaleCodes.map(locale=>[locale,values[locale][key]])),domain});
    }
    const packs={};
    for(const locale of supportedLocaleCodes.filter(code=>code!=='en')) {
      const file=path.join(root,`frontend/src/pages/story/subtitles/${locale}.json`);
      try { packs[locale]=JSON.parse(readSource(file,'utf8')); }
      catch(cause) { coverage[locale].loadErrors.push(`subtitles:${locale}`); errors.push({type:'subtitle-file-load',locale,file:path.relative(root,file),message:String(cause.code??cause.message)}); }
    }
    const sceneIds=Object.keys(runtime.storyScenes);
    for(const [locale,pack] of Object.entries(packs)) if(JSON.stringify(Object.keys(pack).sort())!==JSON.stringify([...sceneIds].sort()))errors.push({type:'subtitle-scene-ids',locale});
    for(const [scene,definition] of Object.entries(runtime.storyScenes)) {
      const cues=runtime.storyCues(scene,definition.timing);
      for(const [locale,pack] of Object.entries(packs)) if(!Array.isArray(pack[scene])||pack[scene].length!==cues.length) errors.push({type:'subtitle-cue-count',locale,scene,expected:cues.length,actual:pack[scene]?.length});
      for(const [index,cue] of cues.entries())add({id:`subtitle:${scene}:${index}`,source:cue.text,domain:'subtitles',files:[scene==='campaign'?'frontend/src/pages/story/storyTiming.json':'frontend/src/pages/story/robotCampaign.json'],values:Object.fromEntries(supportedLocaleCodes.map(locale=>[locale,locale==='en'?cue.text:packs[locale]?.[scene]?.[index]]))});
      media.push({id:`original-cinematic:${scene}`,file:`frontend/public/story/${definition.audio}`,language:'en',type:'original-narration',sourceSlates:{title:definition.title,chapterTitle:definition.chapterTitle,heading:definition.heading,...(definition.boss?{bossSubtitle:definition.boss.subtitle}:{})},localizedSubtitles:supportedLocaleCodes,localizedCrawl:supportedLocaleCodes,localizedSlates:supportedLocaleCodes,reason:'Existing English narration remains original media. Every spoken cue has target-language DOM subtitles and localized Canvas crawl text using the original audio timing. Canvas headings, boss labels, boss dossier titles and admin chapter titles are localized. Boss names remain proper names.'});
    }
  }
  try {
    const sourceFile='frontend/src/locales/storyTitles/sources.json';
    const sources=JSON.parse(readSource(path.join(root,sourceFile),'utf8')), packs={};
    if(digest(sources.entries)!==sources.sourceHash)errors.push({type:'story-title-manifest-hash'});
    if(runtime) {
      const expected=Object.keys(runtime.storyScenes).sort();
      const actual=sources.references.map(reference=>reference.scene).sort();
      if(JSON.stringify(expected)!==JSON.stringify(actual))errors.push({type:'story-title-scene-ids',expected,actual});
      for(const reference of sources.references) {
        if(runtime.storyScenes[reference.scene]?.chapterTitle!==reference.source)errors.push({type:'story-title-source-changed',reference});
        const heading=runtime.storyScenes[reference.scene]?.heading;
        if(typeof heading==='string' && !['CRYPTOID EVOLUTION','INCOMING TRANSMISSION'].includes(heading)
          && !/^LEVEL \d+$/.test(heading) && heading.toLowerCase()!==reference.source.toLowerCase())errors.push({type:'story-heading-source-unregistered',scene:reference.scene,source:heading});
      }
    }
    for(const locale of supportedLocaleCodes) {
      const file=`frontend/src/locales/storyTitles/${locale}.json`;
      try {
        const pack=JSON.parse(readSource(path.join(root,file),'utf8'));
        if(pack.locale!==locale||pack.sourceHash!==sources.sourceHash)errors.push({type:'story-title-stale-or-wrong-locale',locale,file});
        if(JSON.stringify(Object.keys(pack.entries??{}).sort())!==JSON.stringify(sources.entries.map(entry=>entry.id).sort()))errors.push({type:'story-title-ids',locale,file});
        packs[locale]=pack;
        if(locale==='en')for(const entry of sources.entries)if(pack.entries?.[entry.id]!==entry.source)errors.push({type:'story-title-english-source-mismatch',id:entry.id});
        if(runtime) for(const reference of sources.references) {
          const title=runtime.localizedStoryTitle(reference.scene,locale,pack);
          const definition=runtime.storyScenes[reference.scene];
          if(typeof title!=='string'||!title.trim())errors.push({type:'story-title-runtime-missing',locale,scene:reference.scene});
          const chapter=sources.entries.find(entry=>entry.source===reference.source);
          if(chapter && title!==pack.entries?.[chapter.id])errors.push({type:'story-title-runtime-value',locale,scene:reference.scene,id:chapter.id});
          if(definition && !runtime.localizedStoryHeading(reference.scene,definition.heading,locale,pack).trim())errors.push({type:'story-heading-runtime-missing',locale,scene:reference.scene});
        }
      } catch(cause) { coverage[locale].loadErrors.push(`storyTitles:${locale}`);errors.push({type:'story-title-file-load',locale,file,message:String(cause.code??cause.message)}); }
    }
    for(const entry of sources.entries)add({id:`storyTitle:${entry.id}`,source:entry.source,domain:'storyTitles',files:[sourceFile,'frontend/src/pages/story/robotCampaign.json','frontend/src/pages/story/storyScenes.ts'],values:Object.fromEntries(supportedLocaleCodes.map(locale=>[locale,packs[locale]?.entries?.[entry.id]]))});
  } catch(cause) { errors.push({type:'story-title-source-load',message:String(cause.code??cause.message)}); }
  const sourcesFile=path.join(root,'frontend/src/locales/legal/sources.json');
  try {
    const sources=JSON.parse(readSource(sourcesFile,'utf8')), packs={};
    const terms=readSource(path.join(root,'TERMS_OF_SERVICE.md'),'utf8').trim();
    const privacy=readSource(path.join(root,'PRIVACY_POLICY.md'),'utf8').trim();
    if(![sources.originalDocumentHashes.mainnetTerms,sources.originalDocumentHashes.testnetTerms].includes(digest(terms)))errors.push({type:'legal-original-changed',file:'TERMS_OF_SERVICE.md'});
    if(sources.originalDocumentHashes.privacy!==digest(privacy))errors.push({type:'legal-original-changed',file:'PRIVACY_POLICY.md'});
    for(const locale of supportedLocaleCodes) {
      const file=`frontend/src/locales/legal/${locale}.json`;
      try {
        const pack=JSON.parse(readSource(path.join(root,file),'utf8'));
        if(pack.locale!==locale||pack.sourceHash!==sources.sourceHash)errors.push({type:'legal-stale-or-wrong-locale',locale,file});
        if(JSON.stringify(Object.keys(pack.translations??{}).sort())!==JSON.stringify(sources.entries.map(e=>e.id).sort()))errors.push({type:'legal-paragraph-ids',locale,file});
        packs[locale]=pack.translations;
      } catch(cause) { coverage[locale].loadErrors.push(`legal:${locale}`); errors.push({type:'legal-file-load',locale,file,message:String(cause.code??cause.message)}); }
    }
    for(const source of sources.entries)add({...source,id:`legal:${source.id}`,domain:'legal',values:Object.fromEntries(supportedLocaleCodes.map(locale=>[locale,packs[locale]?.[source.id]]))});
  } catch(cause){errors.push({type:'legal-source-load',message:String(cause.code??cause.message)});}
  try {
    const sourceFile='frontend/src/locales/nft/sources.json';
    const sources=JSON.parse(readSource(path.join(root,sourceFile),'utf8')), packs={};
    if(digest(sources.entries)!==sources.sourceHash)errors.push({type:'nft-source-manifest-hash'});
    const key=reference=>`${reference.kind}:${JSON.stringify(reference.ids)}`;
    const references=new Map(sources.entries.flatMap(entry=>entry.references.map(ref=>[key(ref),entry.source])));
    if(runtime) {
      for(const item of runtime.nftSources)if(references.get(key(item))!==item.source)errors.push({type:'nft-source-changed',reference:item});
      const currentKeys=new Set(runtime.nftSources.map(key));
      for(const entry of sources.entries)for(const reference of entry.references)
        if(reference.kind!=='bossStory'&&!currentKeys.has(key(reference)))errors.push({type:'nft-source-retired',reference});
    }
    for(const locale of supportedLocaleCodes) {
      const file=`frontend/src/locales/nft/${locale}.json`;
      try {
        const pack=JSON.parse(readSource(path.join(root,file),'utf8'));
        if(pack.locale!==locale||pack.sourceHash!==sources.sourceHash)errors.push({type:'nft-stale-or-wrong-locale',locale,file});
        if(JSON.stringify(Object.keys(pack.translations??{}).sort())!==JSON.stringify(sources.entries.map(e=>e.id).sort()))errors.push({type:'nft-text-ids',locale,file});
        packs[locale]=pack.translations;
        if(locale==='en')for(const entry of sources.entries)if(pack.translations?.[entry.id]!==entry.source)errors.push({type:'nft-english-source-mismatch',id:entry.id});
      } catch(cause){coverage[locale].loadErrors.push(`nft:${locale}`);errors.push({type:'nft-file-load',locale,file,message:String(cause.code??cause.message)});}
    }
    for(const source of sources.entries)add({id:`nft:${source.id}`,source:source.source,domain:'nft',files:[sourceFile,...new Set(source.references.map(ref=>ref.file))],values:Object.fromEntries(supportedLocaleCodes.map(locale=>[locale,packs[locale]?.[source.id]]))});
    media.push({id:'original-nft-card-artwork',type:'embedded-original-artwork',language:'en',sources:['backend/ship-nft-previews/','backend/premium-boss-nft-previews/','backend/retro-nft-previews/','MongoDB:boss_nft_preview_art'],localizedDescriptions:supportedLocaleCodes,reason:'Established card images and sealed artwork retain their original printed typography. All separate descriptions, scene titles, edition labels and accessible text are localized; no collectible or metadata issuance is changed.'});
  } catch(cause){errors.push({type:'nft-source-load',message:String(cause.code??cause.message)});}
  try {
    const html=readSource(path.join(root,'frontend/index.html'),'utf8');
    const match=html.match(/const copy = (\{[\s\S]*?\n        \});/);
    if(!match)throw Error('Recovery catalog could not be extracted');
    const copy=new Function(`return (${match[1]});`)();
    if(JSON.stringify(Object.keys(copy))!==JSON.stringify(supportedLocaleCodes))errors.push({type:'startup-language-contract'});
    for(let index=0;index<4;index++)add({id:`startup:${index}`,source:copy.en[index],domain:'startup',files:['frontend/index.html'],values:Object.fromEntries(supportedLocaleCodes.map(locale=>[locale,copy[locale]?.[index]]))});
  } catch(cause){errors.push({type:'startup-catalog-load',message:String(cause.message)});}
  for(const row of Object.values(coverage)) row.percent=Number((row.translated/Math.max(1,row.required)*100).toFixed(4));
  const valid=errors.length===0 && Object.values(coverage).every(row=>row.required>0 && row.translated===row.required && !row.staleSources.length && !row.loadErrors.length);
  return {schemaVersion:1,entries,coverage,errors,media,releaseReady:valid};
}

/** An explicit review action, never called by a build. Refuse to bless changed English with unchanged targets. */
export function recordDomainRevisions(root=defaultRoot) {
  const report=buildDomainInventory({projectRoot:root,checkRevisions:false});
  if(!report.releaseReady)throw Error('Domain translations must be valid before recording revisions.');
  const file=path.join(root,'frontend/src/locales/domainRevisions.json');
  const previous=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
  const next={};
  for(const entry of report.entries) {
    const targetHashes=Object.fromEntries(supportedLocaleCodes.map(locale=>[locale,digest(entry.values[locale])]));
    if(previous[entry.id] && previous[entry.id].sourceHash!==entry.sourceHash) {
      for(const locale of supportedLocaleCodes.filter(code=>code!==entry.language)) {
        if(previous[entry.id].targetHashes?.[locale]===targetHashes[locale])throw Error(`Unchanged translation after source edit: ${entry.id}/${locale}`);
      }
    }
    next[entry.id]={sourceHash:entry.sourceHash,targetHashes};
  }
  fs.writeFileSync(file,JSON.stringify(next,null,2)+'\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(process.argv.includes('--record-revisions'))recordDomainRevisions();
  const report=buildDomainInventory();
  if(process.argv.includes('--json'))process.stdout.write(JSON.stringify(report,null,2)+'\n');
  else console.log(JSON.stringify({releaseReady:report.releaseReady,coverage:report.coverage,errors:report.errors},null,2));
  if(process.argv.includes('--check')&&!report.releaseReady)process.exitCode=1;
}
