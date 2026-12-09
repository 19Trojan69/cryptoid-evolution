/**
 * Revalidate published source trees without importing today's translations into them.
 *
 * Usage: node --experimental-strip-types frontend/scripts/localization-baseline.mjs
 * The immutable schema-2 inventories are inputs/evidence and are never overwritten.
 * A Git object database containing the two published commits is required.
 */
import fs from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import ts from 'typescript';
import { buildLocalizationInventory } from './localization-inventory.mjs';
import { backendUiSources } from './backend-localization-sources.mjs';
import { indexHistoricalVisibleSources } from './localization-historical-visible-sources.mjs';
import { indexHistoricalDataSources, historicalDataVariants } from './localization-historical-data-sources.mjs';
import { supportedLocaleCodes } from '../src/locales/config.ts';
import { sourceLanguage, validateTranslationValue, identityException } from '../src/locales/validation.ts';

const projectRoot = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const locales = [...supportedLocaleCodes];
const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const git = (...args) => execFileSync('git', args, { cwd: projectRoot, maxBuffer: 80 * 1024 * 1024, encoding: 'utf8' });
const normalize = value => value.replace(/\s+/gu, ' ').trim();
const flatten = (value, prefix = '') => Object.fromEntries(typeof value === 'string' ? [[prefix, value]] : value && typeof value === 'object'
  ? Object.entries(value).flatMap(([key, child]) => Object.entries(flatten(child, prefix ? `${prefix}.${key}` : key))) : []);
const links = value => [...value.matchAll(/https?:\/\/[^\s)\]}>。，；、！？：]+|[\w.+-]+@[\w.-]+\.[A-Za-z]+/gu)].map(match => match[0].replace(/[.,;]$/u, '')).sort().join('|');
const relocatedCoreSources = new Map(['Boss-Intro', 'Boss-Outro', 'Level-Briefing', 'Spieleinleitung · Beim Start'].map(source => [source, 'frontend/src/pages/AdminStoryScenes.tsx']));
const percent = (a, b) => b ? Number((100 * a / b).toFixed(4)) : null;
const repoPath = file => path.posix.normalize(file.startsWith('frontend/') || file.startsWith('backend/') ? file : `frontend/src/${file}`);
const textValue = node => ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text
  : ts.isTemplateExpression(node) ? node.head.text + node.templateSpans.map((span, index) => `{value${index}}${span.literal.text}`).join('') : null;

/** Only source, public translation packs and legal text; no credentials or production data. */
export function materializePublishedTree(commit) {
  if (!/^[a-f0-9]{40}$/u.test(commit)) throw Error('A full immutable commit SHA is required.');
  const resolved = git('rev-parse', `${commit}^{commit}`).trim();
  if (resolved !== commit) throw Error('Git commit identity mismatch.');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-localization-audit-'));
  const entries = git('ls-tree', '-r', '--format=%(objectname) %(path)', commit).trim().split('\n');
  const provenance = [];
  for (const line of entries) {
    const [blob, ...parts] = line.split(' '), file = parts.join(' ');
    if (!(/^(frontend|backend)\/src\/.+\.(?:[cm]?[jt]sx?|json)$/u.test(file)
      || /^frontend\/public\/collection-lore\/[^/]+\.json$/u.test(file)
      || /^frontend\/(?:src|public)\/.+\.(?:css|html?|svg)$/u.test(file)
      || /^frontend\/[^/]+\.html?$/u.test(file)
      || /^(?:frontend\/index\.html|TERMS_OF_SERVICE\.md|PRIVACY_POLICY\.md|frontend\/(?:package|tsconfig(?:\.app)?)\.json)$/u.test(file))) continue;
    const bytes = execFileSync('git', ['show', `${commit}:${file}`], { cwd: projectRoot, maxBuffer: 40 * 1024 * 1024 });
    const actualBlob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    if (actualBlob !== blob) throw Error(`Git blob identity mismatch: ${file}`);
    fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    fs.writeFileSync(path.join(directory, file), bytes);
    provenance.push({ file, gitBlob: blob, sha256: hash(bytes), bytes: bytes.length });
  }
  return { commit, directory, provenance, tree: git('rev-parse', `${commit}^{tree}`).trim() };
}

/** Export observation helpers only. All values and fallback logic remain the historical code. */
export async function loadPublishedRuntime(snapshot) {
  const root = snapshot.directory;
  const originalI18n = path.join(root, 'frontend/src/i18n.ts');
  const i18nSource = fs.readFileSync(originalI18n, 'utf8');
  if (!/const localizedValue\s*=/u.test(i18nSource) || !/const legacyCatalog\s*:/u.test(i18nSource))
    throw Error('Unreviewed historical i18n implementation: explicit-value access cannot be established.');
  const { outputFiles } = await build({
    stdin: { contents: `
      import { languages, translate, __baselineLocalizedValue, __baselineLegacyCatalog } from './frontend/src/i18n';
      import { localeCatalog } from './frontend/src/locales/catalog';
      import { adminText } from './frontend/src/adminLocale';
      import { bossLoreEn, bossLoreDe, bossLore } from './frontend/src/pages/bossLore';
      import { shipStories, playerShipStory, sharedHullNote } from './frontend/src/pages/shipLore';
      import { shipCaptureLore } from './frontend/src/pages/shipCaptureLore';
      import { supplementalCollectionLocales } from './frontend/src/pages/collectionLore';
      import { BOSS_NAMES } from './frontend/src/pages/bossNames';
      import { arcadeLocales, arcadeLocale, arcadeTerms, arcadeStationCopy } from './backend/src/galaxyArcadeCopy';
      import { arcadeWords } from './backend/src/galaxyArcadeLanguages';
      import { galaxyArcadeNames } from './backend/src/galaxyArcadePayload';
      import { arcadeStickerLabels } from './backend/src/galaxyArcadeStickerCopy';
      import { shipNftStories } from './backend/src/shipNftCatalog';
      import { premiumBossScenes } from './backend/src/premiumBossScenes';
      import { retroNftScenes } from './backend/src/retroNftScenes';
      import { bossNftEditions } from './backend/src/nftCollectionTerms';
      import { premiumBossEditions } from './backend/src/premiumBossNft';
      import { bossNftPreviewCopy } from './frontend/src/locales/bossNftPreview';
      import { shipNftCopy } from './frontend/src/locales/shipNft';
      import { nftGalleryCopy } from './frontend/src/locales/bossNftGallery';
      import { retroNftCopy } from './frontend/src/locales/retroNft';
      import { storyCopy } from './frontend/src/pages/story/storyCopy';
      import { storyScenes } from './frontend/src/pages/story/storyScenes';
      import { storyCues } from './frontend/src/pages/story/storyCaptions';
      import { formatLives } from './frontend/src/locales/quantities';
      export { languages, translate, adminText, localeCatalog, __baselineLocalizedValue, __baselineLegacyCatalog,
        bossLoreEn, bossLoreDe, bossLore, shipStories, playerShipStory, sharedHullNote, shipCaptureLore,
        supplementalCollectionLocales, BOSS_NAMES, arcadeLocales, arcadeLocale, storyScenes, storyCues };
      export const domains = locale => ({
        arcadeWords: arcadeWords(locale), arcadeTerms: arcadeTerms(locale), arcadeStickers: arcadeStickerLabels(locale),
        arcadeStations: galaxyArcadeNames.map((name,index) => { const row=arcadeStationCopy(locale,index,name); return {name:row.name,description:row.description,scoring:row.scoring,medalLabel:row.medalLabel}; }),
        bossNftPreview: bossNftPreviewCopy(locale), shipNft: shipNftCopy(locale), nftGallery: nftGalleryCopy(locale), retroNft: retroNftCopy(locale),
        storyControls: storyCopy(locale), lives: [0,1,2,3,5,11,21].map(count=>formatLives(locale,count)),
      });
      export const nftSources = [
        ...Object.entries(shipNftStories).flatMap(([ship,stories])=>stories.map((source,i)=>({kind:'shipStory',ids:[ship,i+1],source}))),
        ...premiumBossScenes.flatMap((row,i)=>row.map((source,j)=>({kind:j%2===0?'premiumBattle':'premiumStory',ids:[i+1,j<2?'platinum':'diamond'],source}))),
        ...Object.entries(retroNftScenes).map(([level,scene])=>({kind:'retroTitle',ids:[Number(level)],source:scene.title})),
        ...Object.values({...bossNftEditions,...premiumBossEditions}).map(value=>({kind:'edition',ids:[value.name],source:value.name})),
      ];
    `, resolveDir: root, loader: 'ts' },
    plugins: [{ name: 'observe-original-explicit-values', setup(builder) {
      builder.onLoad({ filter: /\/frontend\/src\/i18n\.ts$/ }, ({ path: file }) => ({
        contents: fs.readFileSync(file, 'utf8') + '\nexport { localizedValue as __baselineLocalizedValue, legacyCatalog as __baselineLegacyCatalog };\n', loader: 'ts', resolveDir: path.dirname(file),
      }));
    }}],
    bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent',
    nodePaths: [path.join(projectRoot, 'frontend/node_modules')], external: ['react'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputFiles[0].text)(createRequire(path.join(projectRoot, 'frontend/package.json')), module, module.exports);
  return module.exports;
}

/** Source presence and actual call-site language are separate from catalog availability. */
export function indexHistoricalSources(snapshot) {
  const byText = new Map(), files = new Map();
  const add = (text, value) => {
    if (typeof text !== 'string' || !text.trim()) return;
    const key = normalize(text), rows = byText.get(key) ?? [];
    if (!rows.some(row => row.file === value.file && row.line === value.line && row.mode === value.mode)) rows.push(value);
    byText.set(key, rows);
  };
  for (const item of snapshot.provenance) {
    if (!/^(frontend|backend)\/src\/.+\.[cm]?[jt]sx?$/u.test(item.file) || /(?:\/locales\/|\/i18n\.|\.test\.|\.d\.ts$)/u.test(item.file)) continue;
    const text = fs.readFileSync(path.join(snapshot.directory, item.file), 'utf8');
    const ast = ts.createSourceFile(item.file, text, ts.ScriptTarget.Latest, true, item.file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const adminAliases = new Set(['adminText']);
    let adminHook = /useAdminLocale\s*\(/u.test(text), regularHook = /useLocale\s*\(/u.test(text);
    const bind = node => {
      if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer && ts.isCallExpression(node.initializer)
        && node.initializer.expression.getText(ast) === 'useAdminLocale') {
        for (const el of node.name.elements) if ((el.propertyName?.getText(ast) ?? el.name.getText(ast)) === 't') adminAliases.add(el.name.getText(ast));
      }
      ts.forEachChild(node, bind);
    };
    bind(ast);
    files.set(item.file, { text, adminHook, regularHook });
    const visit = node => {
      let value = textValue(node), mode = 'catalog-or-indirect', call;
      if (ts.isJsxText(node)) { value = normalize(node.text); mode = 'literal'; }
      if (value !== null && value !== undefined) {
        let parent = node.parent, child = node, directVisiblePath = true;
        while (parent && parent !== ast) {
          if (ts.isCallExpression(parent)) {
            const method = parent.expression.getText(ast);
            if (adminAliases.has(method)) { mode = 'forced-admin-de'; call = method; break; }
            if (['t', 'translate', 'say'].includes(method)) { mode = 'translation'; call = method; break; }
            directVisiblePath = false;
          }
          if (ts.isArrayLiteralExpression(parent) || ts.isObjectLiteralExpression(parent) || ts.isFunctionLike(parent)) directVisiblePath = false;
          if (ts.isConditionalExpression(parent) && parent.condition === child) directVisiblePath = false;
          if (ts.isBinaryExpression(parent) && parent.operatorToken.kind !== ts.SyntaxKind.PlusToken
            && !([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(parent.operatorToken.kind) && parent.right === child)) directVisiblePath = false;
          if (ts.isJsxExpression(parent)) {
            const attribute = ts.isJsxAttribute(parent.parent) ? parent.parent : null;
            if (directVisiblePath && (!attribute || ['aria-label', 'title', 'placeholder', 'alt'].includes(attribute.name.getText(ast)))) mode = 'literal';
            break;
          }
          if (ts.isJsxAttribute(parent)) {
            if (directVisiblePath && ['aria-label', 'title', 'placeholder', 'alt'].includes(parent.name.getText(ast))) mode = 'literal';
            break;
          }
          child = parent; parent = parent.parent;
        }
        if (mode === 'catalog-or-indirect' && adminHook && !regularHook) mode = 'forced-admin-de';
        const location = { file: item.file, line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1, mode, ...(call ? { call } : {}) };
        add(value, location);
        // Named backend placeholders retain the names used in the API contract.
        if (ts.isTemplateExpression(node) && node.templateSpans.every(span => ts.isIdentifier(span.expression)))
          add(node.head.text + node.templateSpans.map(span => `{${span.expression.text}}${span.literal.text}`).join(''), location);
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  const keysFile = 'frontend/src/locales/uiKeys.json';
  if (fs.existsSync(path.join(snapshot.directory, keysFile))) for (const value of readJson(path.join(snapshot.directory, keysFile)))
    add(value, { file: keysFile, line: null, mode: 'catalog-contract' });
  return { byText, files };
}

export function strictResult(locale, entry, value, { english = entry.source, renderedLanguage, mode, explicit = true, forceFailure, domainExceptions = {} } = {}) {
  let result = validateTranslationValue({ locale, source: entry.source, value, english, authoredLanguage: entry.language ?? sourceLanguage(entry.source) });
  const domainException = domainExceptions[entry.id];
  if (!result.valid && result.reason === 'untranslated-copy' && domainException?.source === entry.source
      && domainException.locales.includes(locale) && domainException.reason) result = { valid: true, exception: domainException.reason };
  // A German wrapper/raw API response remains German even if it differs from an English key.
  if (renderedLanguage && renderedLanguage !== locale && typeof value === 'string'
      && !(locale === (entry.language ?? sourceLanguage(entry.source)) && value.trim() === entry.source.trim())
      && !identityException(locale, entry.source, value) && !(domainException?.source === entry.source && domainException.locales.includes(locale) && domainException.reason))
    result = { valid: false, reason: 'foreign-render-path' };
  if (entry.domain === 'legal' && typeof value === 'string' && links(value) !== links(entry.source)) result = { valid: false, reason: 'invalid-links' };
  if (forceFailure) result = { valid: false, reason: forceFailure };
  if (!explicit && locale !== (entry.language ?? 'en') && result.valid && !result.exception)
    result = { valid: false, reason: 'implicit-fallback' };
  return { valid: result.valid, ...(result.reason ? { reason: result.reason } : {}), ...(result.exception ? { exception: result.exception } : {}),
    ...(value !== undefined ? { value } : {}), mode, ...(renderedLanguage ? { renderedLanguage } : {}), explicit };
}

function collectionValues(snapshot, runtime, errors) {
  const values = new Map();
  const bosses = runtime.bossLoreEn.map(({ title, story }, i) => ({ id: i + 1, name: runtime.BOSS_NAMES[i], copy: [title, ...story] }));
  const ships = Object.entries(runtime.shipStories).map(([id, story]) => ({ id, copy: [story.en, runtime.shipCaptureLore[id][1], story.advanced[1], story.elite[1]] }));
  const sourceHash = hash({ bosses, ships });
  for (const locale of locales) {
    let pack;
    if (runtime.supplementalCollectionLocales.has(locale)) {
      const file = `frontend/public/collection-lore/${locale}.json`;
      try {
        pack = readJson(path.join(snapshot.directory, file));
        if (pack.locale !== locale || pack.sourceHash !== sourceHash) throw Error('Historical source hash or locale mismatch.');
        for (const [cards, translations] of [[bosses, pack.bosses], [ships, pack.ships]]) {
          if (JSON.stringify(Object.keys(translations)) !== JSON.stringify(cards.map(({ id }) => String(id)))) throw Error('Historical card IDs differ.');
          for (const { id, copy } of cards) if (!Array.isArray(translations[id]) || translations[id].length !== copy.length) throw Error(`Historical line count differs: ${id}`);
        }
      } catch (cause) { errors.push({ type: 'historical-collection-load', locale, file, message: cause.message }); pack = undefined; }
    }
    for (const { id, copy } of bosses) {
      const result = runtime.bossLore(id, locale, pack);
      for (const [i, source] of copy.entries()) {
        const sourceValues = values.get(source) ?? {};
        sourceValues[locale] = { value: [result?.title, ...(result?.story ?? [])][i], mode: pack ? 'original-collection-pack' : 'original-boss-runtime', explicit: locale === 'en' || locale === 'de' || Boolean(pack) || runtime.__baselineLocalizedValue(locale, source) !== undefined };
        values.set(source, sourceValues);
      }
    }
    for (const { id, copy } of ships) {
      const standard = runtime.playerShipStory(id, 1, locale, pack), advanced = runtime.playerShipStory(id, 2, locale, pack), elite = runtime.playerShipStory(id, 3, locale, pack);
      // Both authored branches describe the same visible paragraph. The German
      // branch is not rendered as German when a different locale is selected.
      for (const noteSource of [runtime.sharedHullNote(true), runtime.sharedHullNote(false)]) {
        const sourceValues = values.get(noteSource) ?? {};
        sourceValues[locale] = { value: advanced[2], english: runtime.sharedHullNote(false), mode: 'original-conditional-ship-runtime', explicit: locale === 'en' || locale === 'de' || runtime.__baselineLocalizedValue(locale, runtime.sharedHullNote(false)) !== undefined };
        values.set(noteSource, sourceValues);
      }
      for (const [i, source] of copy.entries()) {
        const sourceValues = values.get(source) ?? {};
        sourceValues[locale] = { value: [standard[0], standard[1], advanced[0], elite[0]][i], mode: pack ? 'original-collection-pack' : 'original-ship-runtime', explicit: locale === 'en' || locale === 'de' || Boolean(pack) || runtime.__baselineLocalizedValue(locale, source) !== undefined };
        values.set(source, sourceValues);
      }
    }
  }
  return values;
}

function paragraphRows(markdown) {
  return markdown.trim().split(/\n\s*\n/u).map(paragraph => ({ text: paragraph.replace(/^#{1,6}\s+/u, '').trim(), heading: paragraph.match(/^(#{1,6})\s/u)?.[1].length ?? 0 }));
}

const reviewedGermanPrivacyGaps = {
  'legal-054': 'The historical German paragraph omits the explicit warning not to use a Pi username the player does not want displayed publicly.',
  'legal-058': 'The historical German paragraph omits the retention rule for support messages and related obligations.',
};

function buildHistoricalDomainRows(snapshot, runtime, current, manifests, domainExceptions, errors) {
  const result = new Map();
  const put = (entry, scope, evidence, get) => result.set(entry.id, { scope, evidence, before: Object.fromEntries(locales.map(locale => [locale, get(locale)])) });
  const domains = Object.fromEntries(locales.map(locale => [locale, flatten(runtime.domains(locale))]));
  const nftKey = item => `${item.kind}:${JSON.stringify(item.ids)}`;
  const nftSources = new Map(runtime.nftSources.map(item => [nftKey(item), item.source]));
  const nftEntries = new Map(manifests.nft.entries.map(entry => [`nft:${entry.id}`, entry]));
  const titles = new Map(manifests.titles.entries.map(entry => [`storyTitle:${entry.id}`, entry]));
  const rawContracts = {
    shipStory: { file: 'frontend/src/pages/ShipNftPreview.tsx', patterns: ['lang=\"en\">{card.story}'] },
    premiumStory: { file: 'frontend/src/pages/PremiumBossNftPreview.tsx', patterns: ['<p>{card.story}</p>'] },
    premiumBattle: { file: 'frontend/src/pages/PremiumBossNftPreview.tsx', patterns: ['lang=\"en\">{card.battle}'] },
    retroTitle: { file: 'frontend/src/pages/RetroNftCardPreview.tsx', patterns: ['lang=\"en\">{preview.title}'] },
    bossStory: { file: 'frontend/src/pages/BossNftPreview.tsx', patterns: ['lang=\"en\">{card.story}'] },
    edition: { file: 'frontend/src/pages/BossNftPreview.tsx', patterns: ['nft-preview-edition\">{name}'] },
  };
  for (const [kind, contract] of Object.entries(rawContracts)) {
    const source = fs.readFileSync(path.join(snapshot.directory, contract.file), 'utf8');
    contract.proved = contract.patterns.every(pattern => source.includes(pattern));
    if (!contract.proved) errors.push({ type: 'historical-NFT-render-contract', kind, file: contract.file });
  }
  const originalAdminStory = fs.readFileSync(path.join(snapshot.directory, 'frontend/src/pages/AdminStoryScenes.tsx'), 'utf8');
  const chapterRenderProved = originalAdminStory.includes('lang=\"en\">{storyScenes[scene].chapterTitle}');
  if (!chapterRenderProved) errors.push({ type: 'historical-chapter-title-render-contract' });
  const storyRendererFile = 'frontend/src/pages/story/StoryBriefing.tsx';
  const cinematicFile = 'frontend/src/pages/story/cinematic.js';
  const storyRenderer = fs.readFileSync(path.join(snapshot.directory, storyRendererFile), 'utf8');
  const cinematicSource = fs.readFileSync(path.join(snapshot.directory, cinematicFile), 'utf8');
  const proofPatterns = [
    [storyRendererFile, storyRenderer, 'const story = definition.timing;'],
    [storyRendererFile, storyRenderer, 'cinematic = createCinematic(context, { nebula, outline, ship, muzzles: boss?.muzzles }, story,'],
    [storyRendererFile, storyRenderer, 'const translation = subtitles?.locale === locale ? subtitles.captions[scene]?.[cueIndex] : undefined;'],
    [cinematicFile, cinematicSource, 'for (const group of timeline.groups)'],
    [cinematicFile, cinematicSource, "const text = line.map(word => word.text).join(' ');"],
    [cinematicFile, cinematicSource, 'ctx.fillText(row.text, width / 2, focus);'],
  ];
  const englishCanvasProved = proofPatterns.every(([,source,pattern])=>source.includes(pattern));
  result.canvasRoute = { proved: englishCanvasProved, source: 'Original English timing words passed unchanged into createCinematic; localized captions loaded separately.',
    proof: proofPatterns.map(([file,source,pattern])=>({file,line:source.slice(0,source.indexOf(pattern)).split('\n').length,source:pattern,present:source.includes(pattern)})),
    unitPolicy: 'Each of the 789 cues is one text unit. Both DOM-subtitle and Canvas-crawl render paths must be localized; a valid subtitle does not excuse the English Canvas output.' };
  if (!englishCanvasProved) errors.push({ type: 'historical-English-Canvas-render-contract' });
  const subtitlePacks = {};
  for (const locale of locales.filter(locale => locale !== 'en')) {
    try { subtitlePacks[locale] = readJson(path.join(snapshot.directory, `frontend/src/pages/story/subtitles/${locale}.json`)); }
    catch (cause) { errors.push({ type: 'historical-subtitles-load', locale, message: cause.code ?? cause.message }); }
  }
  const html = fs.readFileSync(path.join(snapshot.directory, 'frontend/index.html'), 'utf8');
  const startup = html.match(/const copy = (\{[\s\S]*?\n        \});/u);
  const startupCopy = startup ? new Function(`return (${startup[1]});`)() : undefined;
  const terms = fs.readFileSync(path.join(snapshot.directory, 'TERMS_OF_SERVICE.md'), 'utf8').trim();
  const privacy = fs.readFileSync(path.join(snapshot.directory, 'PRIVACY_POLICY.md'), 'utf8').trim();
  const termsRows = paragraphRows(terms);
  const legalMode = hash(terms) === manifests.legal.originalDocumentHashes.mainnetTerms ? 'mainnetTerms'
    : hash(terms) === manifests.legal.originalDocumentHashes.testnetTerms ? 'testnetTerms' : null;
  const applicableTerms = new Map((manifests.legal.documents[legalMode] ?? []).map((ref, index) => [ref.id, termsRows[index]?.text]));
  const privacyPrefix = privacy.split('## English\n')[0];
  const privacyEn = paragraphRows(privacyPrefix + privacy.split('## English\n')[1]?.split('\n---\n')[0]);
  const privacyDe = paragraphRows(privacyPrefix + privacy.split('## Deutsch\n')[1]);
  const privacyIds = new Map(manifests.legal.documents.privacy.map((entry, index) => [entry.id, index]));
  if (!legalMode) errors.push({ type: 'historical-unrecognized-terms', sha256: hash(terms) });
  if (privacyEn.length !== manifests.legal.documents.privacy.length || privacyDe.length !== privacyEn.length)
    errors.push({ type: 'historical-privacy-paragraph-layout', en: privacyEn.length, de: privacyDe.length, expected: manifests.legal.documents.privacy.length });
  const legalRenderer = fs.readFileSync(path.join(snapshot.directory, 'frontend/src/components/LegalDocument.tsx'), 'utf8');
  const establishedLegalPath = legalRenderer.includes("kind === 'terms' || locale === 'de'") && legalRenderer.includes("privacyText.split('## Deutsch\\n')[1]");
  for (const entry of current.domainCoverage.entries) {
    const validate = (locale, value, options = {}) => strictResult(locale, entry, value, { domainExceptions, ...options });
    if (entry.id.startsWith('domain:')) {
      const key = entry.id.slice(7), oldSource = domains.en[key];
      if (oldSource !== entry.source) { result.set(entry.id, { scope: oldSource === undefined ? 'absent-historical-source' : 'changed-source', evidence: { files: entry.files, historicalSource: oldSource ?? null }, before: {} }); continue; }
      put(entry, 'comparable', { files: entry.files, method: 'historical-domain-function' }, locale => validate(locale, domains[locale][key], { mode: 'original-domain-runtime', explicit: locale === 'en' || domains[locale][key] !== oldSource }));
    } else if (entry.domain === 'subtitles') {
      const [, scene, cueIndex] = entry.id.split(':'), definition = runtime.storyScenes[scene];
      const cue = definition && runtime.storyCues(scene, definition.timing)[Number(cueIndex)];
      if (cue?.text !== entry.source) { result.set(entry.id, { scope: cue ? 'changed-source' : 'absent-historical-source', evidence: { historicalSource: cue?.text ?? null }, before: {} }); continue; }
      if (!englishCanvasProved) { result.set(entry.id, { scope: 'unresolved-render-path', evidence: { files: [storyRendererFile, cinematicFile] }, before: {} }); continue; }
      put(entry, 'comparable', { files: [...entry.files, storyRendererFile, cinematicFile], method: 'original-timed-cue-with-both-render-paths', canvasEvidence: 'historicalCanvasRoute' }, locale => {
        const subtitle = validate(locale, locale === 'en' ? cue.text : subtitlePacks[locale]?.[scene]?.[Number(cueIndex)], { mode: 'original-subtitle-pack' });
        const canvas = validate(locale, cue.text, { mode: 'original-English-canvas-crawl', renderedLanguage: 'en', explicit: locale === 'en', ...(locale !== 'en' ? { forceFailure: 'foreign-canvas-render-path' } : {}) });
        const effective = subtitle.valid ? canvas : subtitle;
        return { ...effective, catalogAvailable: subtitle.valid, variants: [subtitle, canvas] };
      });
    } else if (entry.domain === 'storyTitles') {
      const source = titles.get(entry.id);
      const references = manifests.titles.references.filter(ref => ref.source === source?.source);
      const matching = references.filter(ref => runtime.storyScenes[ref.scene]?.chapterTitle === entry.source);
      if (!chapterRenderProved || matching.length !== references.length || !matching.length) { result.set(entry.id, { scope: 'changed-source', evidence: { references, matching }, before: {} }); continue; }
      put(entry, 'comparable', { references: matching, files: ['frontend/src/pages/story/storyScenes.ts', 'frontend/src/pages/story/StoryBriefing.tsx'], method: 'raw-English-chapter-title-before-localization' }, locale => validate(locale, entry.source, { mode: 'original-chapter-title', renderedLanguage: 'en', explicit: locale === 'en' }));
    } else if (entry.domain === 'nft') {
      const source = nftEntries.get(entry.id);
      if (source.references.every(ref => ref.kind === 'bossStory')) {
        result.set(entry.id, { scope: 'external-snapshot', evidence: { references: source.references, observedAt: manifests.database.retrievedAt, rawRendererProved: rawContracts.bossStory.proved, rendererFile: rawContracts.bossStory.file, note: 'Database rows are an observed read-only snapshot, not historical Git evidence.' }, before: {} }); continue;
      }
      const actual = source.references.map(ref => ({ ...ref, historicalSource: nftSources.get(nftKey(ref)) ?? null, rendererFile: rawContracts[ref.kind]?.file, rendererProved: rawContracts[ref.kind]?.proved ?? false }));
      if (actual.some(ref => !ref.rendererProved)) { result.set(entry.id, { scope: 'unresolved-render-path', evidence: { references: actual }, before: {} }); continue; }
      if (actual.some(ref => ref.historicalSource !== entry.source)) { result.set(entry.id, { scope: actual.some(ref => ref.historicalSource === null) ? 'absent-historical-source' : 'changed-source', evidence: { references: actual }, before: {} }); continue; }
      put(entry, 'comparable', { references: actual, method: 'original-backend-source-rendered-directly' }, locale => validate(locale, entry.source, { mode: 'original-raw-NFT-text', renderedLanguage: 'en', explicit: locale === 'en' }));
    } else if (entry.domain === 'legal') {
      const id = entry.id.slice(6), privacyIndex = privacyIds.get(id);
      if (!establishedLegalPath) { result.set(entry.id, { scope: 'unresolved-render-path', evidence: { files: entry.files }, before: {} }); continue; }
      if (privacyIndex !== undefined) {
        if (privacyEn[privacyIndex]?.text !== entry.source) { result.set(entry.id, { scope: 'changed-source', evidence: { historicalSource: privacyEn[privacyIndex]?.text ?? null }, before: {} }); continue; }
        put(entry, 'comparable', { files: ['PRIVACY_POLICY.md', 'frontend/src/components/LegalDocument.tsx'], method: 'original-Markdown-renderer', ...(reviewedGermanPrivacyGaps[id] ? { reviewedGermanContentGap: reviewedGermanPrivacyGaps[id] } : {}) }, locale => {
          const de = locale === 'de';
          return validate(locale, de ? privacyDe[privacyIndex]?.text : entry.source, { mode: 'original-privacy-Markdown', renderedLanguage: de ? 'de' : 'en', explicit: de || locale === 'en',
            ...(de && reviewedGermanPrivacyGaps[id] && hash(privacy) === manifests.legal.originalDocumentHashes.privacy ? { forceFailure: 'stale-content' } : {}) });
        });
      } else if (!applicableTerms.has(id)) {
        result.set(entry.id, { scope: legalMode ? 'other-network-document' : 'unresolved-render-path', evidence: { document: legalMode, files: ['TERMS_OF_SERVICE.md'] }, before: {} });
      } else if (applicableTerms.get(id) !== entry.source) {
        result.set(entry.id, { scope: 'changed-source', evidence: { document: legalMode, historicalSource: applicableTerms.get(id) }, before: {} });
      } else put(entry, 'comparable', { document: legalMode, files: ['TERMS_OF_SERVICE.md', 'frontend/src/components/LegalDocument.tsx'], method: 'original-German-terms-Markdown' }, locale => validate(locale, entry.source, { mode: 'original-terms-Markdown', renderedLanguage: 'de', explicit: locale === 'de' }));
    } else if (entry.domain === 'startup') {
      const i = Number(entry.id.split(':')[1]);
      if (startupCopy?.en?.[i] !== entry.source) { result.set(entry.id, { scope: 'unresolved-render-path', evidence: { files: entry.files }, before: {} }); continue; }
      put(entry, 'comparable', { files: entry.files, method: 'original-inline-startup-catalog' }, locale => validate(locale, startupCopy[locale]?.[i], { mode: 'original-startup-catalog' }));
    } else result.set(entry.id, { scope: 'unresolved-render-path', evidence: { domain: entry.domain }, before: {} });
  }
  return result;
}

function afterState(current, entry, locale, core) {
  if (core) {
    const issue = current.coverage[locale].issues.find(issue => issue.id === entry.id);
    return issue ? { valid: false, reason: issue.reason } : { valid: true };
  }
  const row = current.domainCoverage.coverage[locale];
  const issue = ['missing','empty','invalidTypes','untranslatedCopies','invalidPlaceholders','invalidLinks'].find(field => row[field].includes(entry.id));
  return issue ? { valid: false, reason: issue } : { valid: true };
}

function summarize(entries, phase, predicate) {
  const selected = entries.filter(predicate);
  return Object.fromEntries(locales.map(locale => {
    const rows = selected.map(entry => ({ id: entry.id, ...entry[phase][locale] }));
    const translated = rows.filter(row => row.valid).length;
    const unresolved = rows.filter(row => row.valid === undefined).length;
    const reasons = {};
    for (const row of rows.filter(row => row.valid === false)) (reasons[row.reason ?? 'invalid'] ??= []).push(row.id);
    const failed = rows.filter(row => row.valid === false);
    return [locale, { required: selected.length, translated, failed: failed.length, unresolved, percent: percent(translated, selected.length),
      missingExplicit: failed.filter(row => (row.explicit === false && !row.catalogAvailable) || row.reason === 'missing').length,
      empty: failed.filter(row => row.reason === 'empty').length, invalidTypes: failed.filter(row => row.reason === 'invalid-type' || row.reason === 'invalidTypes').length,
      invalidPlaceholders: failed.filter(row => row.reason === 'invalid-placeholders' || row.reason === 'invalidPlaceholders').length,
      foreignOrFallback: failed.filter(row => ['foreign-render-path','foreign-canvas-render-path','implicit-fallback','untranslated-copy','untranslatedCopies'].includes(row.reason)).length,
      staleContent: failed.filter(row => row.reason === 'stale-content').length,
      incompleteMountedNames: failed.filter(row => row.reason === 'incomplete-mounted-weapon-name').length, issues: reasons }];
  }));
}

export async function revalidatePublishedBaseline(record, current, manifests, legacy) {
  const snapshot = materializePublishedTree(record.commitSha);
  try {
    const runtime = await loadPublishedRuntime(snapshot), index = indexHistoricalSources(snapshot), errors = [];
    const collection = collectionValues(snapshot, runtime, errors);
    const historicalVisible = indexHistoricalVisibleSources(snapshot);
    errors.push(...historicalVisible.errors);
    const historicalData = indexHistoricalDataSources(snapshot);
    errors.push(...historicalData.errors);
    const historicalBackend = backendUiSources(snapshot.directory);
    errors.push(...historicalBackend.errors.map(error => ({ ...error, type: `historical-${error.type}` })));
    const backendTexts = new Set(historicalBackend.entries.map(entry => entry.source));
    const legacySources = new Map(legacy.entries.map(entry => [normalize(entry.source), entry]));
    const domainExceptions = readJson(path.join(projectRoot, 'frontend/src/locales/domainIdentityExceptions.json'));
    const entries = [];
    for (const entry of current.entries) {
      const data = historicalData.entries.get(entry.source);
      if (data) {
        const before = {};
        for (const locale of locales) {
          const variants = historicalDataVariants(entry.source, data, locale, runtime).map(({ value, ...options }) => ({
            ...strictResult(locale, entry, value, { english: runtime.translate('en', entry.source), ...options }),
            ...(options.catalogSource ? { catalogSource: options.catalogSource, kind: options.kind } : {}),
            ...(options.historicalIdentity ? { historicalIdentity: options.historicalIdentity } : {}),
          }));
          const effective = variants.find(value => !value.valid) ?? variants[0];
          const nativeCandidate = runtime.__baselineLocalizedValue(locale, entry.source) ?? (locale === entry.language ? entry.source : undefined);
          const catalogAvailable = validateTranslationValue({ locale, source: entry.source, value: nativeCandidate,
            english: runtime.translate('en', entry.source), authoredLanguage: entry.language }).valid;
          before[locale] = { ...effective, catalogAvailable, ...(variants.length > 1 ? { variants } : {}) };
        }
        entries.push({ id: `core:${entry.stableId}`, currentOrdinalId: entry.id, source: entry.source, language: entry.language, files: entry.files.map(repoPath),
          scope: data.scope, evidence: data.evidence, before, after: Object.fromEntries(locales.map(locale => [locale, afterState(current, entry, locale, true)])) });
        continue;
      }
      const visible = historicalVisible.entries.get(entry.source);
      if (visible) {
        const before = {};
        if (visible.scope === 'comparable') for (const locale of locales) {
          const variants = visible.variants.map(variant => strictResult(locale, entry, variant.value, {
            english: entry.source, renderedLanguage: variant.renderedLanguage, mode: variant.mode, explicit: locale === variant.renderedLanguage,
          }));
          const effective = variants.find(value => !value.valid) ?? variants[0];
          before[locale] = { ...effective, catalogAvailable: locale === visible.variants[0].renderedLanguage, ...(variants.length > 1 ? { variants } : {}) };
        }
        entries.push({ id: `core:${entry.stableId}`, currentOrdinalId: entry.id, source: entry.source, language: entry.language, files: entry.files.map(repoPath),
          scope: visible.scope, evidence: visible.evidence, before, after: Object.fromEntries(locales.map(locale => [locale, afterState(current, entry, locale, true)])) });
        continue;
      }
      const all = index.byText.get(normalize(entry.source)) ?? [];
      const expectedFiles = new Set(entry.files.map(repoPath));
      let occurrences = all.filter(item => expectedFiles.has(item.file));
      // Dictionary-only declarations do not override a real historical render site.
      if (occurrences.some(item => item.mode !== 'catalog-contract')) occurrences = occurrences.filter(item => item.mode !== 'catalog-contract');
      if (!occurrences.length && (legacySources.has(normalize(entry.source)) || backendTexts.has(entry.source))) occurrences = all;
      if (!occurrences.length && relocatedCoreSources.has(entry.source)) occurrences = all.filter(item => item.file === relocatedCoreSources.get(entry.source));
      const before = {}, after = Object.fromEntries(locales.map(locale => [locale, afterState(current, entry, locale, true)]));
      const row = { id: `core:${entry.stableId}`, currentOrdinalId: entry.id, source: entry.source, language: entry.language, files: entry.files.map(repoPath),
        scope: occurrences.length || collection.has(entry.source) ? 'comparable' : 'absent-historical-source', evidence: { occurrences, ...(legacySources.has(normalize(entry.source)) ? { legacyOrdinalId: legacySources.get(normalize(entry.source)).id } : {}) }, before, after };
      if (row.scope !== 'comparable') { entries.push(row); continue; }
      const actualOccurrences = occurrences.filter(item => item.mode !== 'catalog-contract');
      for (const locale of locales) {
        const variants = [];
        const english = runtime.translate('en', entry.source);
        const add = (value, options) => variants.push(strictResult(locale, entry, value, { english, ...options }));
        if (collection.has(entry.source)) {
          const item = collection.get(entry.source)[locale]; add(item.value, item);
        } else {
          const modes = new Set(actualOccurrences.map(item => item.mode));
          if (modes.has('forced-admin-de')) add(runtime.adminText(entry.source), { mode: 'original-forced-admin-de', renderedLanguage: 'de', explicit: locale === 'de' });
          if (backendTexts.has(entry.source)) add(entry.source, { mode: 'original-untranslated-API-response', renderedLanguage: entry.language, explicit: locale === entry.language });
          if (modes.has('literal')) add(entry.source, { mode: 'original-visible-literal', renderedLanguage: entry.language, explicit: locale === entry.language });
          if (!variants.length || modes.has('translation') || (modes.has('catalog-or-indirect') && !backendTexts.has(entry.source))) {
            const explicit = runtime.__baselineLocalizedValue(locale, entry.source);
            const value = runtime.translate(locale, entry.source);
            add(value, { mode: explicit === undefined ? 'original-emergency-fallback' : 'original-explicit-catalog', explicit: explicit !== undefined || (locale === entry.language && value === entry.source) });
          }
        }
        const invalid = variants.find(item => !item.valid), effective = invalid ?? variants[0];
        const rawCatalog = runtime.__baselineLocalizedValue(locale, entry.source);
        const nativeCandidate = rawCatalog ?? (locale === entry.language ? entry.source : undefined);
        const catalogAvailable = collection.has(entry.source)
          ? validateTranslationValue({locale,source:entry.source,value:collection.get(entry.source)[locale].value,english:collection.get(entry.source)[locale].english ?? english,authoredLanguage:entry.language}).valid
          : validateTranslationValue({locale,source:entry.source,value:nativeCandidate,english,authoredLanguage:entry.language}).valid;
        before[locale] = { ...effective, catalogAvailable, ...(variants.length > 1 ? { variants } : {}) };
      }
      entries.push(row);
    }
    const domainRows = buildHistoricalDomainRows(snapshot, runtime, current, manifests, domainExceptions, errors);
    for (const entry of current.domainCoverage.entries) entries.push({ id: entry.id, source: entry.source, language: entry.language, files: entry.files, domain: entry.domain,
      ...domainRows.get(entry.id), after: Object.fromEntries(locales.map(locale => [locale, afterState(current, entry, locale, false)])) });
    const scopes = Object.fromEntries(Object.entries(Object.groupBy(entries, entry => entry.scope)).map(([key, rows]) => [key, { count: rows.length, ids: rows.map(row => row.id) }]));
    const before = summarize(entries, 'before', entry => entry.scope === 'comparable'), after = summarize(entries, 'after', entry => entry.scope === 'comparable');
    const snapshotIds = entries.filter(entry => entry.scope === 'external-snapshot');
    const databaseSources = new Map(Object.entries(manifests.database.documents).map(([, item]) => [item._id, item.story]));
    const databaseErrors = [];
    for (const entry of snapshotIds) for (const reference of entry.evidence.references) if (databaseSources.get(reference.ids[0]) !== entry.source) databaseErrors.push(reference);
    return {
      schemaVersion: 1, generatedAt: new Date().toISOString(), network: record.network, historicalDeployment: record,
      historicalGit: { commit: snapshot.commit, tree: snapshot.tree, extraction: 'git show <commit>:<path>, every byte verified against git ls-tree blob ID', files: snapshot.provenance },
      methodology: { id: 'original-runtime-shared-source-v1', currentScopeIsNotHistoricalScope: true, sourceMatching: 'same stable source identity and original source presence; reviewed public HTML/CSS aliases preserve original Git text and parameter values; changed/new/unresolved sources excluded explicitly',
        catalogSource: 'only the specified historical Git tree; esbuild adds exports for the original private explicit-value resolver without changing it',
        validationRules: ['frontend/src/locales/validation.ts','frontend/src/locales/sourceLanguages.json','frontend/src/locales/identityExceptions.json','frontend/src/locales/domainIdentityExceptions.json','frontend/scripts/localization-historical-visible-sources.mjs','frontend/scripts/localization-historical-data-sources.mjs','frontend/scripts/localization-visible-assets.mjs'].map(file => ({ file, sha256: hash(fs.readFileSync(path.join(projectRoot, file))) })),
        currentTranslationsUsedForHistoricalValues: false, originalMediaPolicy: 'Existing audio recordings and established collectible artwork are separate original-media findings. Generated Canvas text is required UI copy and is checked for every locale alongside its DOM subtitles.',
      },
      currentSnapshot: { branch: git('branch','--show-current').trim(), head: git('rev-parse','HEAD').trim(), inventorySha256: hash(current), required: current.entries.length + current.domainCoverage.entries.length, releaseReady: current.releaseReady,
        validationTimeOnly: true, note: 'Working-tree inventory at this report generation; does not establish deployment or visual acceptance.' },
      legacyInventory: { path: `docs/localization-20261209/before/${record.network}-inventory.json`, sha256: hash(fs.readFileSync(path.join(projectRoot, `docs/localization-20261209/before/${record.network}-inventory.json`))), schemaVersion: legacy.schemaVersion, required: legacy.entries.length, completeLanguages: legacy.completeLanguages,
        note: 'Retained unchanged. This restricted legacy gate is not the denominator of the comparable current-scope revalidation.' },
      supportedLanguages: locales, historicalLanguagePicker: Object.keys(runtime.languages), scopes,
      historicalCanvasRoute: domainRows.canvasRoute,
      historicalDataDisplays: { mapping: 'frontend/scripts/localization-historical-data-sources.mjs', provedSources: historicalData.entries.size,
        matchedSources: entries.filter(row => historicalData.entries.has(row.source) && row.id.startsWith('core:')).length,
        mountedWeaponNames: 115, mountedWeaponInstances: 392, nativeFullNameLanguage: 'de',
        nonNativeNameReason: 'incomplete-mounted-weapon-name', classNormalizationDoesNotCreateNewUi: true, files: historicalData.checkedFiles },
      historicalVisibleAssets: { mapping: 'frontend/scripts/localization-historical-visible-sources.mjs', provedAliases: [...historicalVisible.entries.values()].filter(row => row.scope === 'comparable').length, currentMatchedAliases: entries.filter(row => row.evidence?.method === 'verified-original-public-visible-source').length, originalGermanMobilePagePreserved: true, normalizedParametersKeepOriginalValues: true },
      failureBreakdown: Object.fromEntries(locales.map(locale => {
        const failed = entries.filter(entry => entry.scope === 'comparable' && !entry.before[locale].valid);
        const counts = fn => Object.fromEntries(Object.entries(Object.groupBy(failed, fn)).map(([key, rows]) => [key, rows.length]));
        return [locale, { total: failed.length, byDomain: counts(entry => entry.domain ?? 'core'), byRenderPath: counts(entry => entry.before[locale].mode), byReason: counts(entry => entry.before[locale].reason) }];
      })),
      comparableCoverage: Object.fromEntries(locales.map(locale => [locale, { before: before[locale], after: after[locale] }])),
      currentFullScopeCoverage: current.combinedCoverage,
      externalDatabaseSnapshot: { observedAt: manifests.database.retrievedAt, collection: manifests.database.collection, recordCount: databaseSources.size, uniqueTexts: snapshotIds.length,
        historicalCommitBinding: false, historicalNetworkBinding: false, evidencePath: 'docs/localization-20261209/before/nft-database-stories.json', sourceHash: hash(manifests.database), referenceErrors: databaseErrors,
        beforeObservedRawText: Object.fromEntries(locales.map(locale => [locale, { required: snapshotIds.length, translated: locale === 'en' ? snapshotIds.length : 0, percent: locale === 'en' ? 100 : 0,
          basis: 'Observed English database stories combined with the original raw-English card renderer; observation is not a historical deployment claim.' }])),
        after: summarize(entries, 'after', entry => entry.scope === 'external-snapshot') },
      coverageConstraints: [
        'Comparable percentages use proved historical source identities, including explicitly reviewed normalization of pre-existing public markup; the complete current contract has a separate denominator.',
        'A catalog entry alone does not prove localized rendering. The historical Admin wrapper and raw API/NFT/legal paths are evaluated separately.',
        'The 115 mounted weapon names were complete in German only; other locales rendered the old generic weapon kind. Those actual old values are retained and classified as incomplete names, separately from foreign-language fallbacks. Lowercase light/medium/heavy/elite tooltip values are the historical identity of the current title-case keys.',
        'Absent-historical-source, changed-source and unresolved-render-path rows have no passed historical result.',
        'The two terms documents belong to different networks. Paragraphs exclusive to the other network are excluded from this historical denominator.',
        'Database contents are a read-only observation dated in the snapshot; they cannot prove the contents at a historical commit.',
        'Current strict placeholder/copy/empty/type rules can revalidate old values, but cannot retrospectively prove human linguistic review or visual rendering on devices.',
        'Original releases had no full source/target revision evidence. Absence of that new manifest is recorded as missing historical QA, not fabricated missing text.',
        'Historical browser/Pi authentication runs, payments, NFT issuance and device screenshots are not performed by this source audit.',
      ],
      errors, historicalQa: { fullNineteenLanguageReleaseGate: false, completeSourceTargetRevisionManifest: false, visualDeviceMatrixProven: false }, entries,
    };
  } finally { fs.rmSync(snapshot.directory, { recursive: true, force: true }); }
}

function markdownReport(reports) {
  const lines = ['# Vergleichbare Lokalisierungs-Baselines', '',
    'Diese Auswertung ergänzt die unveränderten Ausgangsinventare. Sie lädt die ursprünglichen Kataloge und Funktionen aus den tatsächlich veröffentlichten Git-Commits in isolierten Audit-Verzeichnissen. Aktuelle Übersetzungswerte werden nicht in historische Prüfungen übernommen.', '',
    'Die Spalte „vergleichbar“ enthält ausschließlich heute erforderliche Texte, deren unveränderter Ursprung und damaliger Ausgabepfad belegt sind. Der Nenner des alten, eingeschränkten Inventars ist kein Nachweis für den heutigen vollständigen Umfang. Nicht belegbare, neu eingeführte und zum anderen Netzwerk gehörende Texte stehen mit aufgelösten IDs außerhalb dieses Nenners.', '',
    '## Prüfung der tatsächlichen historischen Ausgabe', '',
    '- Die alte Admin-Hilfe erzwang Deutsch. Vorhandene Übersetzungen für andere Sprachen verbesserten diesen Ausgabepfad nicht.',
    '- Die ursprüngliche Markdown-Komponente zeigte Nutzungsbedingungen auf Deutsch. Die Datenschutzerklärung erschien auf Deutsch beziehungsweise für alle anderen Sprachen auf Englisch. Zwei unvollständige deutsche Absätze sind als veralteter Inhalt gekennzeichnet.',
    '- NFT-Geschichten aus dem Backend und Kapiteltitel wurden als englische Originale ausgegeben. Fehlende neue JSON-Manifeste werden deshalb nicht als erfundene historische Katalogfehler gezählt.',
    '- Alle 789 gesprochenen Cue-Texte werden genau einmal gezählt, aber auf beiden damaligen Textpfaden geprüft: übersetzter DOM-Untertitel und englische Canvas-Laufschrift. Für die 18 nicht englischen Sprachen war der Canvas-Pfad unübersetzt. Das wird als fremdsprachiger Ausgabepfad ausgewiesen; die vorhandenen Untertitel werden nicht als fehlende Katalogwerte bezeichnet. Nur bestehende Sprecheraufnahmen und eingebettete Originalgrafik bleiben gesonderte Medien.',
    '- Die 115 montierten Waffennamen erschienen vollständig nur auf Deutsch. Andere Sprachen zeigten stattdessen den übersetzten generischen Waffentyp; dessen tatsächlicher damaliger Wert bleibt erhalten, wird aber als unvollständiger Anzeigename ausgewiesen. Die früher kleingeschriebenen Klassen light/medium/heavy/elite sind keine neu hinzugekommenen UI-Texte. Importierte Regionen-, Retro-, Editions- und Lackierungstitel werden anhand ihrer damaligen rohen Ausgabepfade belegt.',
    '- Collection-Lore wird aus den damaligen öffentlichen Sprachpaketen und den damaligen Boss-/Schiffsfunktionen zusammengesetzt; Inline-Ausnahmen der ursprünglichen fünf Sprachen werden mitgeprüft.', '',
  ];
  for (const report of reports) {
    lines.push(`## ${report.network === 'mainnet' ? 'Mainnet' : 'Testnet'}`, '',
      `Veröffentlichter Commit: \`${report.historicalGit.commit}\`. Deployment: \`${report.historicalDeployment.deploymentId}\`. Unverändertes altes Inventar: **${report.legacyInventory.required}** Quellen. Heutiger Gesamtumfang bei dieser Auswertung: **${report.currentSnapshot.required}** Quellen.`, '',
      '| Sprache | Vergleichbar erforderlich | Vorher gültig | Nachher gültig | Vorher fehlerhaft | Nachher fehlerhaft | Vorher % | Nachher % |',
      '|---|---:|---:|---:|---:|---:|---:|---:|');
    for (const [locale, { before, after }] of Object.entries(report.comparableCoverage)) lines.push(`| ${locale} | ${before.required} | ${before.translated} | ${after.translated} | ${before.failed} | ${after.failed} | ${before.percent} | ${after.percent} |`);
    lines.push('', 'Abgrenzung:', '', ...Object.entries(report.scopes).map(([scope, item]) => `- \`${scope}\`: ${item.count} Texte; sämtliche IDs und Quellen stehen im JSON-Bericht.`), '',
      '| Ausgabepfad der historischen Fehler | Englisch | Deutsch |',
      '|---|---:|---:|',
      ...[...new Set([...Object.keys(report.failureBreakdown.en.byRenderPath), ...Object.keys(report.failureBreakdown.de.byRenderPath)])].sort().map(mode => `| \`${mode}\` | ${report.failureBreakdown.en.byRenderPath[mode] ?? 0} | ${report.failureBreakdown.de.byRenderPath[mode] ?? 0} |`), '',
      `Fehler beim Laden oder Rekonstruieren historischer Quellen: **${report.errors.length}**. Diese Zahl ist kein Test- oder Freigabeergebnis für eine Veröffentlichung.`, '',
      `Datenbankbeobachtung vom ${report.externalDatabaseSnapshot.observedAt}: **${report.externalDatabaseSnapshot.recordCount} Datensätze / ${report.externalDatabaseSnapshot.uniqueTexts} eindeutige Geschichten**. Sie ist weder an diesen Commit noch historisch an ein Netzwerk gebunden und bleibt außerhalb der Git-Baseline.`, '');
  }
  lines.push('## Reproduktion und Grenzen', '',
    'Aufruf aus dem Repository: `node --experimental-strip-types frontend/scripts/localization-baseline.mjs`.', '',
    'Erforderlich sind die originalen Git-Objekte sowie die projektspezifischen Node-/esbuild-/TypeScript-Abhängigkeiten. Jeder extrahierte Blob wird gegen seine Git-Objektkennung geprüft. Die Auswertung verändert weder den Testnet-Arbeitsbaum noch die archivierten Legacy-Inventare. Temporäre Audit-Verzeichnisse werden anschließend entfernt.', '',
    'Die verlustfrei komprimierten JSON-Dateien (`revalidated-*.json.gz`) enthalten die Hashes der angewendeten festen Prüfregeln, Quellorte, historische effektive Texte je Sprache, Fehlergründe, aktuelle Ergebnisse desselben Vergleichsumfangs und alle ausgeschlossenen IDs. Sie können mit gzip oder Node.js zlib gelesen werden; kein Eintrag wurde für die Speicherung gekürzt. Der Zustand „nachher“ ist der lokale Arbeitsstand zum angegebenen Erstellungszeitpunkt. Visuelle Geräteprüfungen, menschliche sprachliche Abnahme und eine spätere Veröffentlichung müssen getrennt nachgewiesen werden.', '',
    'Ein Prozentsatz von 100 im vergleichbaren Teilumfang darf nicht als historische oder aktuelle Gesamtfreigabe ausgegeben werden. Maßgeblich bleibt zusätzlich das vollständige aktuelle Freigabeinventar mit seinen Tests und dokumentierten Einschränkungen.', '');
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const deploymentFile = path.join(projectRoot, 'docs/localization-20261209/before/deployments.json');
  const deployment = readJson(deploymentFile), current = buildLocalizationInventory();
  const manifests = { legal: readJson(path.join(projectRoot, 'frontend/src/locales/legal/sources.json')), nft: readJson(path.join(projectRoot, 'frontend/src/locales/nft/sources.json')),
    titles: readJson(path.join(projectRoot, 'frontend/src/locales/storyTitles/sources.json')), database: readJson(path.join(projectRoot, 'docs/localization-20261209/before/nft-database-stories.json')) };
  const reports = [], compressedRecords = [];
  for (const record of deployment.records) {
    const legacy = readJson(path.join(projectRoot, `docs/localization-20261209/before/${record.network}-inventory.json`));
    const report = await revalidatePublishedBaseline(record, current, manifests, legacy);
    const file = path.join(projectRoot, `docs/localization-20261209/before/revalidated-${record.network}.json.gz`);
    const bytes = Buffer.from(JSON.stringify(report, null, 2) + '\n'), compressed = gzipSync(bytes, { level: 9 });
    if (!gunzipSync(compressed).equals(bytes)) throw Error('Lossless baseline compression verification failed.');
    fs.writeFileSync(file, compressed); reports.push(report);
    compressedRecords.push({ network: record.network, file: path.relative(projectRoot, file), encoding: 'gzip; complete UTF-8 JSON', uncompressedBytes: bytes.length, compressedBytes: compressed.length,
      uncompressedSha256: hash(bytes), compressedSha256: hash(compressed), roundTripByteIdentical: true });
    console.log(JSON.stringify({ network: record.network, file: path.relative(projectRoot, file), scopes: Object.fromEntries(Object.entries(report.scopes).map(([key, value]) => [key, value.count])), errors: report.errors }));
  }
  fs.writeFileSync(path.join(projectRoot, 'docs/localization-20261209/before/vergleichbare-baselines.md'), markdownReport(reports));
  fs.writeFileSync(path.join(projectRoot, 'docs/localization-20261209/before/compressed-baselines.json'), JSON.stringify({ reason: 'Lossless transport of full evidence; no source or result removed', records: compressedRecords }, null, 2) + '\n');
  if (reports.some(report => report.errors.length)) process.exitCode = 1;
}
