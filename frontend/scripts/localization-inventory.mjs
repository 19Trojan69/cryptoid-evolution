import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';
import { translationRevisionState, checkTranslationRevisions, assertRevisionUpdate } from './localization-revisions.mjs';
import { buildDomainInventory } from './localization-domains.mjs';
import { buildOriginalMediaInventory } from './localization-original-media.mjs';
import { backendUiSources } from './backend-localization-sources.mjs';
import { createStaticCopyResolver, staticSourceAddress } from './localization-static-values.mjs';
import dataIdentities from './localization-data-identities.json' with { type: 'json' };
import domainAdapterContract from './localization-domain-adapters.json' with { type: 'json' };
import { collectVisibleAssets, collectMarkupVisibleCopy, collectCssVisibleCopy, visibleAttributeNames, isVisibleAssetIdentity, hasVisibleLetters } from './localization-visible-assets.mjs';
import { languages, inspectTranslation, translate } from '../src/i18n.ts';
import { completeLanguages, supportedLocaleCodes } from '../src/locales/config.ts';
import { sourceLanguage, validateTranslationValue } from '../src/locales/validation.ts';
import { metallicPaintSources } from '../src/locales/paint.ts';
import storyLabels from '../src/locales/storyLabels.json' with { type: 'json' };
import { powerUpDescriptions, powerUpNames } from '../src/pages/powerUps.ts';
import { bossLoreEn } from '../src/pages/bossLore.ts';
import { BOSS_NAMES } from '../src/pages/bossNames.ts';
import { collectionLoreContract, supplementalCollectionLocales } from '../src/pages/collectionLore.ts';
import { shipStories } from '../src/pages/shipLore.ts';
import { shipCaptureLore } from '../src/pages/shipCaptureLore.ts';
import { hangarCatalog } from '../../backend/src/hangarCatalog.ts';

// Type-only syntax must never hide a source value from the inventory.
const unwrapExpression = node => {
  while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
    || ts.isSatisfiesExpression(node) || ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node))) node = node.expression;
  return node;
};

/** Builds deterministic source-only evidence. Mutation tests inject defects without editing the checkout. */
export function buildLocalizationInventory(options = {}) {
// Static copy only: no runtime account, payment, database, configuration or secret values.
const root = options.sourceRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const codes = options.supportedCodes ?? supportedLocaleCodes;
const inspect = options.inspectTranslation ?? inspectTranslation;
const collectionErrors = [];
const registryErrors = [];
const localizedFunctionSources = [];
const staticResolver = createStaticCopyResolver({
  localeCodes: codes,
  onTranslationSource(call, values) {
    const collect = node => {
      const value = template(node);
      if (value !== null) {
        const source = node.getSourceFile();
        record(value, path.relative(root, source.fileName), 'en', node.pos >= 0 ? source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 : null);
        const usage = call.getSourceFile();
        record(value, path.relative(root, usage.fileName), 'en', call.pos >= 0 ? usage.getLineAndCharacterOfPosition(call.getStart(usage)).line + 1 : null);
      } else if (ts.isArrayLiteralExpression(node)) node.elements.forEach(collect);
    };
    values.forEach(collect);
  },
  isValidatedLocalizationFunction(fn) {
    const file = path.relative(path.resolve(root, '../..'), fn.getSourceFile().fileName);
    const declaration = fn.name?.text ?? (ts.isVariableDeclaration(fn.parent) ? fn.parent.name.getText() : undefined);
    const contract = (options.domainAdapterContracts ?? domainAdapterContract.adapters)
      .find(adapter => adapter.file === file && adapter.declaration === declaration);
    if (!contract) return false;
    const sourceHash = createHash('sha256').update(fn.getText()).digest('hex');
    if (sourceHash !== contract.sourceHash) {
      if (!registryErrors.some(error => error.type === 'domain-adapter-source-changed' && error.file === file && error.declaration === declaration))
        registryErrors.push({ type: 'domain-adapter-source-changed', file, declaration, expected: contract.sourceHash, actual: sourceHash });
      return false;
    }
    const domain = getDomainCoverage();
    const entries = domain.entries.filter(entry => entry.domain === contract.domain);
    if (entries.length !== contract.requiredEntries || entries.some(entry => codes.some(locale => typeof entry.values[locale] !== 'string'))) {
      if (!registryErrors.some(error => error.type === 'domain-adapter-coverage' && error.file === file && error.declaration === declaration))
        registryErrors.push({ type: 'domain-adapter-coverage', file, declaration, domain: contract.domain, required: contract.requiredEntries, actual: entries.length });
      return false;
    }
    if (!localizedFunctionSources.some(entry => entry.file === file && entry.declaration === declaration))
      localizedFunctionSources.push({ file, declaration, sourceHash, domain: contract.domain, required: entries.length,
        domainIds: entries.map(entry => entry.id), reason: contract.reason });
    return true;
  },
  onCycle(node) {
    const source = node.getSourceFile();
    const file = path.relative(root, source.fileName);
    const line = node.pos >= 0 ? source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 : null;
    if (!registryErrors.some(error => error.type === 'source-resolution-cycle' && error.file === file && error.line === line))
      registryErrors.push({ type: 'source-resolution-cycle', file, line, message: 'A cyclic visible source cannot be resolved; replace it with a finite translation source.' });
  },
  onModuleError(error) { registryErrors.push({ type: 'visible-import-parse', ...error, file: path.relative(root, error.file) }); },
});
const expected = 'en,de,es,fr,pt,it,pl,tr,ru,hr,cs,sk,hu,ro,sr,uk,th,zh,vi'.split(',');
for (const [label, actual] of [['supported', codes], ['picker', Object.keys(options.languages ?? languages)], ['complete', options.completeCodes ?? completeLanguages]]) {
  if (JSON.stringify([...actual]) !== JSON.stringify(expected)) registryErrors.push({ type: 'locale-contract', registry: label, expected, actual });
}
const texts = new Map();
const unwrapped = [];
const dataIdentityExceptions = [];
const localizedDataSources = [];
let checkedDomainCoverage;
const getDomainCoverage = () => checkedDomainCoverage ??= (options.buildDomainInventory ?? buildDomainInventory)();
const isCheckedDomainData = node => {
  const values = staticResolver.localizedValues(node);
  if (!values || typeof values.en !== 'string') return false;
  const file = path.relative(path.resolve(root, '../..'), node.getSourceFile().fileName);
  const entry = getDomainCoverage().entries.find(entry => entry.source === values.en && entry.files.includes(file)
    && codes.every(locale => entry.values[locale] === values[locale]));
  if (!entry) return false;
  if (!localizedDataSources.some(item => item.id === entry.id)) localizedDataSources.push({ id: entry.id, source: entry.source, file,
    reason: 'Dynamic locale-indexed data exactly matches the separately validated domain values and source-revision contract.' });
  return true;
};
const isDataIdentity = (value, node) => {
  const address = staticSourceAddress(node);
  if (!address) return false;
  const file = path.relative(root, address.file);
  const exception = dataIdentities.entries.find(entry => entry.source === value && entry.file === file
    && entry.declaration === address.declaration && JSON.stringify(entry.fields) === JSON.stringify(address.fields));
  if (!exception) return false;
  if (!dataIdentityExceptions.some(entry => entry.source === value && entry.file === file
    && entry.declaration === address.declaration && JSON.stringify(entry.fields) === JSON.stringify(address.fields)))
    dataIdentityExceptions.push(exception);
  return true;
};
const record = (source, file, _language = 'en', line = null) => {
  const language = sourceLanguage(source);
  if (!source.trim() || !hasVisibleLetters(source)) return;
  const key = `${language}:${source}`;
  const entry = texts.get(key) ?? { source, language, files: [], locations: [] };
  if (!entry.locations.some(item => item.file === file && item.line === line)) entry.locations.push({ file, line });
  if (!entry.files.includes(file)) entry.files.push(file);
  texts.set(key, entry);
};
const template = node => {
  node = unwrapExpression(node);
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return staticResolver.templateText(node);
  return null;
};
const assetInventory = collectVisibleAssets({ sourceRoot: root, additionalDirectories: options.additionalSourceDirectories ?? [], inspect, locales: codes });
const displayAttributes = new Set([...visibleAttributeNames, ...assetInventory.attributes]);
const displayCssVariables = new Set(assetInventory.variables);
registryErrors.push(...assetInventory.errors);
for (const entry of assetInventory.entries) {
  if (!entry.localized && isVisibleAssetIdentity(entry.source, entry.file, entry.sink)) continue;
  record(entry.source, entry.file, 'en', entry.line);
  if (!entry.localized) unwrapped.push({ file: entry.file, line: entry.line, source: entry.source, sink: entry.sink });
}
const properNames = new Set(['Cryptoid', 'Evolution', 'CRYPTOID EVOLUTION', 'Cryptoid Evolution – Trojan Wolf Games', 'Trojan Wolf Games', 'Pi', 'Mainnet', 'Testnet', 'Test-Pi', '· Testnet-Beta 0.11', 'NFTs']);
const missionFiles = new Set([
  'GamePage.tsx', 'GameRoute.tsx', 'GameAccessGate.tsx', 'GameHudStats.tsx', 'GameSceneBoundary.tsx',
  'LevelCompletion.tsx', 'BossIntermission.tsx', 'BossHealthView.tsx', 'BossWeaponsView.tsx',
  'MissionWeaponShop.tsx', 'MissionPowerDock.tsx', 'WeaponPurchase.tsx', 'WeaponPreview.tsx',
  'WeaponSpentNotice.tsx', 'WeaponTutorial.tsx', 'PowerPreview.tsx', 'ReloadConfirmation.tsx',
  'BlockchainProgress.tsx', 'CardReveal.tsx', 'LoadingStripes.tsx',
  'SystemSettings.tsx', 'LanguagePicker.tsx', 'GameGuide.tsx', 'BossPhaseGuide.tsx', 'RouteRecovery.tsx',
  'bonusChallenge.ts', 'completionSaveFailure.ts', 'useAuth.ts', 'usePayments.ts',
]);
const collectionFiles = new Set([
  'Collection.tsx', 'CollectionCardView.tsx', 'CardReveal.tsx', 'BossDossier.tsx', 'collectionData.ts',
  'collectionExport.ts', 'useCollectionLore.tsx', 'bossLore.ts', 'shipLore.ts', 'shipCaptureLore.ts',
]);
const collectionStories = (() => {
  const bosses = bossLoreEn.map(({ title, story }, index) => ({ id: index + 1, name: BOSS_NAMES[index], copy: [title, ...story] }));
  const ships = Object.entries(shipStories).map(([id, story]) => ({ id, copy: [story.en, shipCaptureLore[id][1], story.advanced[1], story.elite[1]] }));
  const sourceHash = createHash('sha256').update(JSON.stringify({ bosses, ships })).digest('hex');
  const results = new Map();
  if (collectionLoreContract.sourceHash !== sourceHash
    || JSON.stringify(Object.entries(collectionLoreContract.bosses)) !== JSON.stringify(bosses.map(({ id, copy }) => [String(id), copy.length]))
    || JSON.stringify(Object.entries(collectionLoreContract.ships)) !== JSON.stringify(ships.map(({ id, copy }) => [id, copy.length]))) {
    collectionErrors.push({ type: 'collection-runtime-contract', message: 'Collection runtime contract differs from the authoritative source stories', file: 'frontend/src/locales/collectionLoreContract.json' });
  }
  for (const locale of supplementalCollectionLocales) {
    try {
    assert(Object.hasOwn(languages, locale), `Unexpected card language ${locale}`);
    const pack = JSON.parse((options.readCollectionFile ?? fs.readFileSync)(new URL(`../public/collection-lore/${locale}.json`, import.meta.url), 'utf8'));
    assert.equal(pack.locale, locale);
    assert.equal(pack.sourceHash, sourceHash, `Card story sources changed for ${locale}`);
    const localized = new Map();
    for (const [cards, translations] of [[bosses, pack.bosses], [ships, pack.ships]]) {
      assert.deepEqual(Object.keys(translations), cards.map(({ id }) => String(id)), `Card IDs for ${locale}`);
      for (const { id, copy } of cards) {
        const lines = translations[id];
        assert.equal(lines.length, copy.length, `Card ${locale}/${id}`);
        for (const [index, line] of lines.entries()) {
          assert(typeof line === 'string' && line.trim() && !/[<>\n]|\{\{/.test(line) && line !== copy[index],
            `Untranslated or malformed card text ${locale}/${id}/${index}`);
          localized.set(copy[index], line);
        }
      }
    }
    assert.equal(new Set(Object.values(pack.bosses).map(([title]) => title)).size, bosses.length, `Duplicate boss titles for ${locale}`);
    results.set(locale, localized);
    } catch (error) { collectionErrors.push({ locale, type: 'collection-file', message: String(error.message), file: `frontend/public/collection-lore/${locale}.json` }); }
  }
  return results;
})();
function scan(directory) {
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name), name = item.name;
    if (item.isDirectory()) { if (name !== 'locales') scan(file); continue; }
    if (!/\.[cm]?[jt]sx?$/.test(name) || /^(?:i18n\.ts)$|\.(?:test|spec)\.|\.d\.ts$/.test(name)) continue;
    scanScript(file, fs.readFileSync(file, 'utf8'), path.relative(root, file));
  }
}
function scanScript(file, fileText, relative, lineOffset = 0) {
    const name = path.basename(file);
    const scriptKind = /\.[jt]sx$/.test(file) ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
    const sourceFilename = path.isAbsolute(file) ? file : path.resolve(root, file);
    const source = staticResolver.register(ts.createSourceFile(sourceFilename, fileText, ts.ScriptTarget.Latest, true, scriptKind));
    const sourceLine = node => {
      const owner = node.getSourceFile();
      return owner.getLineAndCharacterOfPosition(node.getStart(owner)).line + 1 + (owner === source ? lineOffset : 0);
    };
    const sourcePath = node => node.getSourceFile() === source ? relative : path.relative(root, node.getSourceFile().fileName);
    for (const diagnostic of source.parseDiagnostics) registryErrors.push({ type: 'visible-script-parse', file: relative, line: source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1 + lineOffset, message: ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ') });
    const collect = (node, language = 'en', usage = node) => {
      node = unwrapExpression(node);
      if (!node) return;
      const text = template(node);
      if (text !== null) {
        record(text, sourcePath(node), language, sourceLine(node));
        if (usage && usage !== node && usage.pos >= 0) record(text, sourcePath(usage), language, sourceLine(usage));
      }
      else if (ts.isConditionalExpression(node)) { collect(node.whenTrue, language, usage); collect(node.whenFalse, language, usage); }
      else if (ts.isArrayLiteralExpression(node)) node.elements.forEach(child => collect(child, language, usage));
    };
    // Bindings such as const { t: label } = useLocale() are translation calls too.
    const translationMethods = new Set(['t', 'adminText']);
    const localValues = new Map();
    const localFunctions = new Map();
    const index = node => {
      if (ts.isFunctionDeclaration(node) && node.name && node.body) localFunctions.set(node.name.text, node);
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const initializer = unwrapExpression(node.initializer);
        if (ts.isIdentifier(node.name)) {
          localValues.set(node.name.text, initializer);
          if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) localFunctions.set(node.name.text, initializer);
        }
        if (ts.isObjectBindingPattern(node.name) && ts.isCallExpression(node.initializer)
          && /^(useLocale|useAdminLocale)$/.test(node.initializer.expression.getText(source))) {
          for (const element of node.name.elements) if ((element.propertyName?.getText(source) ?? element.name.getText(source)) === 't') translationMethods.add(element.name.getText(source));
        }
      }
      ts.forEachChild(node, index);
    };
    index(source);
    const bindingPath = (binding, name, fields = []) => {
      if (ts.isIdentifier(binding)) return binding.text === name ? fields : undefined;
      if (ts.isArrayBindingPattern(binding)) {
        for (const [index, item] of binding.elements.entries()) if (ts.isBindingElement(item)) {
          const found = bindingPath(item.name, name, [...fields, String(index)]);
          if (found) return found;
        }
      }
      if (ts.isObjectBindingPattern(binding)) {
        for (const item of binding.elements) {
          const key = (item.propertyName ?? item.name).getText(source).replace(/^['"]|['"]$/g, '');
          const found = bindingPath(item.name, name, [...fields, key]);
          if (found) return found;
        }
      }
      return undefined;
    };
    const parameterBinding = node => {
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (!ts.isFunctionLike(parent)) continue;
        for (const [index, parameter] of parent.parameters.entries()) {
          const fields = bindingPath(parameter.name, node.text);
          if (fields) return { fn: parent, index, fields };
        }
      }
      return undefined;
    };
    const resolutionCycle = node => {
      const line = node.pos >= 0 ? sourceLine(node) : null;
      if (!registryErrors.some(error => error.type === 'source-resolution-cycle' && error.file === relative && error.line === line))
        registryErrors.push({ type: 'source-resolution-cycle', file: relative, line,
          message: 'A cyclic visible source cannot be resolved; replace it with a finite translation source.' });
    };
    // Resolve local and imported finite data tables with lexical bindings.
    // Only values selected by the actual visible sink enter the inventory.
    const staticValues = expression => staticResolver.resolve(expression);
    // A local render helper may receive visible text in an arbitrary argument position.
    // Infer only parameters used as JSX copy; route names, IDs and callbacks stay internal.
    const visibleArguments = new Map();
    for (const [name, fn] of localFunctions) {
      const parameters = fn.parameters.map(parameter => ts.isIdentifier(parameter.name) ? parameter.name.text : null);
      const indices = new Set();
      const refs = expression => {
        expression = unwrapExpression(expression);
        if (ts.isIdentifier(expression)) {
          const index = parameters.indexOf(expression.text);
          if (index >= 0) indices.add(index);
        } else if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression)) refs(expression.expression);
        else if (ts.isConditionalExpression(expression)) { refs(expression.whenTrue); refs(expression.whenFalse); }
        else if (ts.isTemplateExpression(expression)) expression.templateSpans.forEach(span => refs(span.expression));
        else if (ts.isBinaryExpression(expression) && expression.operatorToken.kind === ts.SyntaxKind.PlusToken) { refs(expression.left); refs(expression.right); }
        else if (ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression)
          && ['toUpperCase', 'toLowerCase', 'toLocaleUpperCase', 'toLocaleLowerCase', 'trim'].includes(expression.expression.name.text)) refs(expression.expression.expression);
      };
      const inspect = node => {
        if (ts.isJsxExpression(node) && node.expression
          && (!ts.isJsxAttribute(node.parent) || displayAttributes.has(node.parent.name.getText(source)))) refs(node.expression);
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
          && ['fillText', 'strokeText'].includes(node.expression.name.text) && node.arguments[0]) refs(node.arguments[0]);
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left)
          && ['textContent', 'innerText', 'innerHTML', 'outerHTML', 'alt', 'title', 'placeholder', 'ariaLabel', 'ariaDescription', 'ariaPlaceholder', 'ariaValueText'].includes(node.left.name.text)) refs(node.right);
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
          const method = node.expression.name.text;
          if (method === 'createTextNode' && node.arguments[0]) refs(node.arguments[0]);
          if (['insertAdjacentText', 'insertAdjacentHTML'].includes(method) && node.arguments[1]) refs(node.arguments[1]);
          if (['append', 'prepend', 'replaceChildren', 'before', 'after', 'replaceWith'].includes(method)) node.arguments.forEach(refs);
          if (method === 'setAttribute' && displayAttributes.has(template(node.arguments[0])) && node.arguments[1]) refs(node.arguments[1]);
        }
        ts.forEachChild(node, inspect);
      };
      if (fn.body) inspect(fn.body);
      if (indices.size) visibleArguments.set(name, indices);
    }
    const resolveCopy = (node, seen = new Set(), usage = node) => {
      node = unwrapExpression(node);
      if (!node) return;
      if (seen.has(node)) { resolutionCycle(node); return; }
      seen.add(node);
      if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node)) {
        const resolved = staticValues(node);
        if (resolved.some(value => value !== node)) {
          resolved.forEach(value => resolveCopy(value, new Set(seen), usage));
          return;
        }
      }
      if (ts.isConditionalExpression(node)) { resolveCopy(node.whenTrue, new Set(seen), usage); resolveCopy(node.whenFalse, new Set(seen), usage); return; }
      if (ts.isArrayLiteralExpression(node)) { node.elements.forEach(item => resolveCopy(item, new Set(seen), usage)); return; }
      collect(node, 'en', usage);
    };
    const statusCopy = node => {
      node = unwrapExpression(node);
      if (ts.isConditionalExpression(node)) { statusCopy(node.whenTrue); statusCopy(node.whenFalse); return; }
      const value = template(node);
      if (typeof value === 'string' && /^[a-z0-9_-]+$/.test(value)) return; // Internal state discriminant; direct visible uses are scanned separately.
      resolveCopy(node);
    };
    const visit = node => {
      if (ts.isCallExpression(node)) {
        const method = node.expression.getText(source);
        if (translationMethods.has(method) && node.arguments[0]) resolveCopy(node.arguments[0]);
        if (method === 'translate' && node.arguments[1]) resolveCopy(node.arguments[1]);
        if (method === 'say' && node.arguments[1]) resolveCopy(node.arguments[1]);
        if (/^set[A-Za-z]*(Error|Message|Notice|Status)$/.test(method) && node.arguments[0]) {
          if (/Status$/.test(method)) statusCopy(node.arguments[0]); else resolveCopy(node.arguments[0]);
        }
        if (node.arguments[0] && (
          (name === 'GamePage.tsx' && method === 'setWeaponError') ||
          (name === 'SystemSettings.tsx' && method === 'setFullscreenStatus') ||
          (name === 'MissionWeaponShop.tsx' && method === 'setNotice') ||
          (name === 'usePayments.ts' && method === 'setPaymentStatus')
        )) collect(node.arguments[0]);
        if (/^set(?:AuthError|AdminError|AccountError|StartError|SaveNotice|LoadoutMessage|Message|HangarMessage|Error)$/.test(method) && node.arguments[0]) {
          const text = template(node.arguments[0]);
          if (text) record(text, relative, name.startsWith('Admin') ? 'de' : 'en');
        }
      }
      if (name === 'completionSaveFailure.ts' && ts.isReturnStatement(node) && node.expression) collect(node.expression);
      if (name === 'GamePage.tsx' && ts.isVariableDeclaration(node) && node.name.getText(source) === 'pickupEffectLabels'
        && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
        for (const property of node.initializer.properties) if (ts.isPropertyAssignment(property)) collect(property.initializer);
      }
      if (name.startsWith('Admin') && ts.isVariableDeclaration(node) && node.initializer) {
        const variable = node.name.getText(source);
        const initializer = unwrapExpression(node.initializer);
        if (['tabs', 'audioTests'].includes(variable) && ts.isArrayLiteralExpression(initializer)) {
          for (const item of initializer.elements) {
            const row = unwrapExpression(item);
            if (ts.isArrayLiteralExpression(row)) collect(row.elements[variable === 'tabs' ? 1 : 0], variable === 'tabs' ? 'de' : 'en');
          }
        }
        if (['stageNames', 'weaponNames'].includes(variable)) collect(node.initializer);
        if (['networkNames', 'statusNames', 'names'].includes(variable) && ts.isObjectLiteralExpression(node.initializer)) {
          for (const property of node.initializer.properties) if (ts.isPropertyAssignment(property)) collect(property.initializer, 'de');
        }
      }
      if (name.startsWith('Admin') && ts.isReturnStatement(node) && node.expression && (ts.isStringLiteral(node.expression) || ts.isNoSubstitutionTemplateLiteral(node.expression)) && /[ÄÖÜäöüß]|\s/.test(node.expression.text)) collect(node.expression, 'de');
      if (name.startsWith('Admin') && ts.isArrayLiteralExpression(node) && node.elements.some(child => ts.isArrayLiteralExpression(child)) && node.parent.getText(source).includes('.map(')) {
        for (const row of node.elements) if (ts.isArrayLiteralExpression(row)) for (const value of row.elements.slice(1)) if (ts.isStringLiteral(value)) collect(value, 'de');
      }
      if (ts.isPropertyAssignment(node)) {
        const property = node.name.getText(source);
        if (['label', 'title', 'description', 'placeholder', 'ariaLabel', 'tooltip', 'heading', 'subtitle'].includes(property)) {
          if (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer)) collect(node.initializer);
        }
        if (['GameGuide.tsx', 'bonusChallenge.ts'].includes(name) && ['label', 'title', 'intro', 'details'].includes(property)) collect(node.initializer);
        if (name === 'shipLore.ts' && property === 'en') collect(node.initializer);
        if (name === 'shipLore.ts' && ['advanced', 'elite'].includes(property) && ts.isArrayLiteralExpression(node.initializer)) collect(node.initializer.elements[1]);
        if (name === 'QuickAccessMenu.tsx' && property === 'title') collect(node.initializer);
        if (name === 'QuickAccessMenu.tsx' && property === 'items' && ts.isArrayLiteralExpression(node.initializer)) {
          for (const row of node.initializer.elements) if (ts.isArrayLiteralExpression(row) && row.elements[1]) collect(row.elements[1]);
        }
      }
      if (name === 'bossLore.ts' && ts.isVariableDeclaration(node) && node.name.getText(source) === 'bossLoreEn') {
        const dossier = entry => { if (ts.isStringLiteral(entry)) entry.text.split('|').forEach(text => record(text, relative)); ts.forEachChild(entry, dossier); };
        if (node.initializer) dossier(node.initializer);
      }
      if (name === 'shipCaptureLore.ts' && ts.isPropertyAssignment(node) && ts.isArrayLiteralExpression(node.initializer) && node.initializer.elements[1]) collect(node.initializer.elements[1]);
      // Only the DE/EN copy branches contain display text; locale-code branches do not.
      if (name === 'shipLore.ts' && ts.isConditionalExpression(node) && node.condition.getText(source) === 'de') collect(node.whenFalse);
      if (name === 'BossDossier.tsx' && ts.isVariableDeclaration(node) && node.name.getText(source) === 'weaponLabels' && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
        for (const property of node.initializer.properties) if (ts.isPropertyAssignment(property) && ts.isArrayLiteralExpression(property.initializer)) collect(property.initializer.elements[1]);
      }
      const recordUnwrapped = (value, sink = 'jsx', definition = node) => {
        if (typeof value === 'string' && isDataIdentity(value, definition)) return;
        if (isCheckedDomainData(definition)) return;
        if (typeof value === 'string' && ((sink === 'css-variable' && /^\s*['"]/.test(value)) || sink === 'css-declarations')) {
          const css = collectCssVisibleCopy(sink === 'css-declarations' ? `x{${value}}` : `x{content:${value}}`, relative);
          registryErrors.push(...css.errors.map(error => ({ ...error, line: sourceLine(node) })));
          for (const entry of css.entries) {
            if (isVisibleAssetIdentity(entry.source, relative, 'css-content')) continue;
            record(entry.source, relative, 'en', sourceLine(node));
            unwrapped.push({ file: relative, line: sourceLine(node), source: entry.source, sink: 'css-variable' });
          }
          return;
        }
        if (sink === 'dom-html' && typeof value === 'string' && /<[A-Za-z!/]/.test(value)) {
          const markup = collectMarkupVisibleCopy(value, relative, { inspect, locales: codes });
          registryErrors.push(...markup.errors.map(error => ({ ...error, line: sourceLine(node) })));
          for (const entry of markup.entries) {
            if (!entry.localized && isVisibleAssetIdentity(entry.source, relative, entry.sink)) continue;
            record(entry.source, relative, 'en', sourceLine(node));
            if (!entry.localized) unwrapped.push({ file: relative, line: sourceLine(node), source: entry.source, sink: 'dom-html' });
          }
          for (const script of markup.scripts) scanScript(relative, script.text, relative, sourceLine(node) + script.lineOffset - 1);
          return;
        }
        if (value && !properNames.has(value.trim()) && !isVisibleAssetIdentity(value, relative, sink) && hasVisibleLetters(value)) {
          record(value, relative, 'en', sourceLine(node));
          if (definition !== node && definition.pos >= 0) record(value, sourcePath(definition), 'en', sourceLine(definition));
          unwrapped.push({ file: relative, line: sourceLine(node), source: value, sink,
            ...(definition !== node && definition.pos >= 0 ? { sourceFile: sourcePath(definition), sourceLine: sourceLine(definition) } : {}) });
        }
      };
      const direct = (expression, seen = new Set(), sink = 'jsx') => {
        expression = unwrapExpression(expression);
        if (seen.has(expression)) { resolutionCycle(expression); return; }
        seen.add(expression);
        if (ts.isIdentifier(expression) || ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression) || ts.isCallExpression(expression)) {
          const resolved = staticValues(expression);
          if (resolved.some(value => value !== expression)) {
            resolved.forEach(value => direct(value, new Set(seen), sink));
            return;
          }
        }
        if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) recordUnwrapped(expression.text, sink, expression);
        else if (ts.isTemplateExpression(expression)) {
          recordUnwrapped(template(expression), sink, expression);
          for (const span of expression.templateSpans) direct(span.expression, new Set(seen), sink);
        }
        else if (ts.isBinaryExpression(expression) && expression.operatorToken.kind === ts.SyntaxKind.PlusToken) {
          const fragments = [];
          const flatten = item => {
            item = unwrapExpression(item);
            if (ts.isBinaryExpression(item) && item.operatorToken.kind === ts.SyntaxKind.PlusToken) { flatten(item.left); flatten(item.right); }
            else if (ts.isStringLiteral(item) || ts.isNoSubstitutionTemplateLiteral(item)) fragments.push(item.text);
            else { fragments.push(`{value${fragments.filter(fragment => /^\{value\d+\}$/.test(fragment)).length}}`); direct(item, new Set(seen), sink); }
          };
          flatten(expression); recordUnwrapped(fragments.join(''), sink);
        }
        else if (ts.isBinaryExpression(expression) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(expression.operatorToken.kind)) {
          if (expression.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) direct(expression.left, new Set(seen), sink);
          direct(expression.right, new Set(seen), sink);
        }
        else if (ts.isConditionalExpression(expression)) { direct(expression.whenTrue, new Set(seen), sink); direct(expression.whenFalse, new Set(seen), sink); }
        else if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression)) direct(expression.expression, seen, sink);
      };
      if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) direct(node.expression);
      if (ts.isJsxExpression(node) && node.expression && ts.isJsxAttribute(node.parent)
        && displayAttributes.has(node.parent.name.getText(source))) direct(node.expression);
      if (ts.isCallExpression(node)) {
        for (const index of visibleArguments.get(node.expression.getText(source)) ?? []) if (node.arguments[index]) direct(node.arguments[index]);
        const access = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text
          : ts.isElementAccessExpression(node.expression) ? template(node.expression.argumentExpression) : null;
        if (['fillText', 'strokeText'].includes(access) && node.arguments[0]) direct(node.arguments[0], new Set(), 'canvas');
        if (access === 'setAttribute' && displayAttributes.has(template(node.arguments[0])) && node.arguments[1]) direct(node.arguments[1], new Set(), 'dom-attribute');
        if (access === 'insertAdjacentHTML' && node.arguments[1]) direct(node.arguments[1], new Set(), 'dom-html');
        if (access === 'insertAdjacentText' && node.arguments[1]) direct(node.arguments[1], new Set(), 'dom-text');
        if (access === 'createTextNode' && node.arguments[0]) direct(node.arguments[0], new Set(), 'dom-text');
        if (['append', 'prepend', 'replaceChildren', 'before', 'after', 'replaceWith'].includes(access)) for (const argument of node.arguments) direct(argument, new Set(), 'dom-text');
        if (access === 'setProperty' && (template(node.arguments[0]) === 'content' || displayCssVariables.has(template(node.arguments[0]))) && node.arguments[1]) direct(node.arguments[1], new Set(), 'css-variable');
      }
      if (ts.isBinaryExpression(node) && [ts.SyntaxKind.EqualsToken, ts.SyntaxKind.PlusEqualsToken].includes(node.operatorToken.kind)) {
        const access = ts.isPropertyAccessExpression(node.left) ? node.left.name.text
          : ts.isElementAccessExpression(node.left) ? template(node.left.argumentExpression) : null;
        if (['textContent', 'innerText', 'innerHTML', 'outerHTML'].includes(access)) direct(node.right, new Set(), access === 'innerHTML' || access === 'outerHTML' ? 'dom-html' : 'dom-text');
        if (['title', 'alt', 'placeholder', 'ariaLabel', 'ariaDescription', 'ariaPlaceholder', 'ariaValueText'].includes(access)) direct(node.right, new Set(), 'dom-attribute');
        if (ts.isPropertyAccessExpression(node.left) && ts.isPropertyAccessExpression(node.left.expression) && node.left.expression.name.text === 'style') {
          if (access === 'content') direct(node.right, new Set(), 'css-variable');
          if (access === 'cssText') direct(node.right, new Set(), 'css-declarations');
        }
      }
      if (ts.isPropertyAssignment(node) && displayCssVariables.has(node.name.getText(source).replace(/^['"]|['"]$/g, ''))) direct(node.initializer, new Set(), 'css-variable');
      let raw = null;
      if (ts.isJsxText(node)) raw = node.text.trim().replace(/\s+/g, ' ');
      if (ts.isJsxAttribute(node) && displayAttributes.has(node.name.getText(source)) && node.initializer && ts.isStringLiteral(node.initializer)) raw = node.initializer.text;
      recordUnwrapped(raw);
      ts.forEachChild(node, visit);
    };
    visit(source);
}
for (const key of JSON.parse(fs.readFileSync(path.join(root, 'locales/uiKeys.json'), 'utf8'))) record(key, 'locales/uiKeys.json');
for (const source of Object.values(metallicPaintSources)) record(source, 'locales/paint.ts');
for (const source of Object.keys(storyLabels.en)) record(source, 'locales/storyTitles.ts');
for (const source of [...Object.values(powerUpNames), ...Object.values(powerUpDescriptions)]) record(source, 'pages/GamePage.tsx');
for (const { kind, name, description } of hangarCatalog) {
  if (kind === 'power' || kind === 'weapon') {
    record(name, 'pages/MissionWeaponShop.tsx');
    record(description, 'pages/MissionWeaponShop.tsx');
  }
}
scan(root);
for (const script of assetInventory.scripts) scanScript(script.file, script.text, script.file, script.lineOffset);
const backendUi = backendUiSources(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), options.readBackendSource);
registryErrors.push(...backendUi.errors);
for (const entry of backendUi.entries) for (const location of entry.locations) record(entry.source, `../../${location.file}`, entry.language, location.line);
for (const directory of options.additionalSourceDirectories ?? []) scan(directory);
const entries = [...texts.values()].sort((a, b) => a.language.localeCompare(b.language) || a.source.localeCompare(b.source)).map((entry, id) => ({ id, stableId: createHash('sha256').update(`${entry.language}:${entry.source}`).digest('hex').slice(0, 20), ...entry }));
const coverage = Object.fromEntries(codes.map(locale => {
  const stories = collectionStories.get(locale);
  const issues = [];
  const exceptions = [];
  for (const entry of entries) {
    const result = stories?.has(entry.source)
      ? validateTranslationValue({ locale, source: entry.source, value: stories.get(entry.source), english: entry.source, authoredLanguage: entry.language })
      : inspect(locale, entry.source, entry.language);
    if (!result.valid) issues.push({ id: entry.id, stableId: entry.stableId, reason: result.reason, source: entry.source, sourceLanguage: entry.language, files: entry.files });
    if (result.exception) exceptions.push({ id: entry.id, source: entry.source, value: result.value, reason: result.exception });
  }
  const ids = reason => issues.filter(issue => issue.reason === reason).map(issue => issue.id);
  return [locale, {
    label: languages[locale], required: entries.length, translated: entries.length - issues.length,
    percent: entries.length ? Number(((entries.length - issues.length) * 100 / entries.length).toFixed(4)) : 100,
    missing: ids('missing'), empty: ids('empty'), invalidTypes: ids('invalid-type'),
    unapprovedCopies: ids('untranslated-copy'), invalidPlaceholders: ids('invalid-placeholders'),
    fallback: issues.map(issue => issue.id), unlocalized: unwrapped.length, issues, exceptions, draft: false,
  }];
}));
const missionEntries = new Set(entries.filter(entry => entry.files.some(file => missionFiles.has(path.basename(file)))).map(entry => entry.id));
const missionMissing = Object.fromEntries(Object.entries(coverage).map(([locale, row]) => [locale, row.missing.filter(id => missionEntries.has(id))]));
const collectionEntries = new Set(entries.filter(entry => entry.files.some(file => collectionFiles.has(path.basename(file)))).map(entry => entry.id));
const collectionMissing = Object.fromEntries(Object.entries(coverage).map(([locale, row]) => [locale, row.missing.filter(id => collectionEntries.has(id))]));
const playerMenuFiles = new Set([
  'Shop.tsx', 'ShipSelectionPanel.tsx', 'ShipPreview.tsx', 'NftOverview.tsx', 'BossNftPreview.tsx',
  'ShipNftPreview.tsx', 'PilotProfile.tsx', 'CareerDashboard.tsx', 'AvatarCropper.tsx',
  'FeedbackHub.tsx', 'FeedbackDescription.tsx', 'CommunityText.tsx', 'Header.tsx', 'QuickAccessMenu.tsx',
]);
const playerMenuEntries = new Set(entries.filter(entry => entry.files.some(file => playerMenuFiles.has(path.basename(file)))).map(entry => entry.id));
const playerMenuMissing = Object.fromEntries(Object.entries(coverage).map(([locale, row]) => [locale, row.missing.filter(id => playerMenuEntries.has(id))]));
// Missing entries reference IDs above rather than duplicating long stories for every language.
const revisionFile = new URL('../src/locales/translation-revisions.json', import.meta.url);
let previousRevisions;
try { previousRevisions = options.previousRevisions ?? JSON.parse(fs.readFileSync(revisionFile, 'utf8')); } catch { /* Missing evidence is a gate failure below. */ }
const revisionState = translationRevisionState(entries, codes, (locale, entry) =>
  collectionStories.get(locale)?.get(entry.source) ?? inspect(locale, entry.source, entry.language).value ?? null);
if (options.writeRevisions) {
  assert(registryErrors.length === 0 && collectionErrors.length === 0 && unwrapped.length === 0
    && Object.values(coverage).every(row => row.issues.length === 0), 'Cannot record source revisions while translations or source checks fail.');
  assertRevisionUpdate(previousRevisions, revisionState);
  fs.writeFileSync(revisionFile, JSON.stringify(revisionState, null, 2) + '\n');
  previousRevisions = revisionState;
}
const sourceRevisionErrors = checkTranslationRevisions(previousRevisions, revisionState);
const domainCoverage = getDomainCoverage();
const originalMedia = (options.buildOriginalMediaInventory ?? buildOriginalMediaInventory)({ domainMedia: domainCoverage.media });
registryErrors.push(...originalMedia.errors);
const combinedCoverage = Object.fromEntries(codes.map(locale => {
  const core = coverage[locale];
  const domain = domainCoverage.coverage[locale];
  const required = core.required + (domain?.required ?? 0);
  const translated = core.translated + (domain?.translated ?? 0);
  return [locale, {
    required, translated, percent: required ? Number((translated * 100 / required).toFixed(4)) : 0,
    missing: core.missing.length + (domain?.missing.length ?? 0),
    empty: core.empty.length + (domain?.empty.length ?? 0),
    invalidTypes: core.invalidTypes.length + (domain?.invalidTypes.length ?? 0),
    unapprovedCopies: core.unapprovedCopies.length + (domain?.untranslatedCopies.length ?? 0),
    invalidPlaceholders: core.invalidPlaceholders.length + (domain?.invalidPlaceholders.length ?? 0),
    unlocalized: core.unlocalized,
    collectionLoadErrors: collectionErrors.filter(error => error.locale === locale).length,
    domainLoadErrors: domain?.loadErrors.length ?? 0,
    staleSources: sourceRevisionErrors.filter(error => !error.locale || error.locale === locale).length + (domain?.staleSources.length ?? 0),
  }];
}));
const report = {
  schemaVersion: 3, staticCopyOnly: true, entries, unwrapped, coverage, completeLanguages: codes,
  supportedLanguages: codes, dataIdentityExceptions, localizedDataSources, localizedFunctionSources, visibleAssets: { files: assetInventory.files, identityExceptions: assetInventory.identityExceptions, cssAttributes: assetInventory.attributes, cssVariables: assetInventory.variables }, backendUiSources: backendUi.entries, registryErrors, collectionErrors, sourceRevisionErrors, domainCoverage, originalMedia, combinedCoverage,
  missionCoverage: { required: missionEntries.size, missing: missionMissing },
  collectionCoverage: { required: collectionEntries.size, missing: collectionMissing },
  playerMenuCoverage: { required: playerMenuEntries.size, missing: playerMenuMissing },
  releaseReady: domainCoverage.releaseReady && originalMedia.releaseReady && sourceRevisionErrors.length === 0 && registryErrors.length === 0 && collectionErrors.length === 0 && unwrapped.length === 0
    && Object.values(coverage).every(row => row.issues.length === 0),
};
return report;
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
const report = buildLocalizationInventory({ writeRevisions: process.argv.includes('--record-source-revisions') });
const { entries, unwrapped, coverage } = report;
if (process.argv.includes('--json')) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
else {
  console.log(`Required static copy: ${entries.length}; unlocalized UI fragments: ${unwrapped.length}`);
  for (const [code, row] of Object.entries(coverage)) console.log(`${code}: ${row.translated}/${row.required} (${row.percent}%) missing=${row.missing.length} empty=${row.empty.length} invalidType=${row.invalidTypes.length} copies=${row.unapprovedCopies.length} placeholders=${row.invalidPlaceholders.length}`);
  for (const error of [...report.registryErrors, ...report.collectionErrors, ...report.sourceRevisionErrors, ...report.domainCoverage.errors]) console.error(JSON.stringify(error));
  for (const item of unwrapped) console.error(`${item.file}:${item.line}: unlocalized ${item.source}`);
  console.log(`Additional domain copy: ${report.domainCoverage.entries.length}; ready: ${report.domainCoverage.releaseReady}`);
  console.log(`Mandatory language gate: ${report.supportedLanguages.join(', ')}; release ready: ${report.releaseReady}`);
}
if (process.argv.includes('--check') && !report.releaseReady) process.exitCode = 1;

}
