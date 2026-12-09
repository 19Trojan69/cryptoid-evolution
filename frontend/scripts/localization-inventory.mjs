import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';
import { translationRevisionState, checkTranslationRevisions, assertRevisionUpdate } from './localization-revisions.mjs';
import { buildDomainInventory } from './localization-domains.mjs';
import { backendUiSources } from './backend-localization-sources.mjs';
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
const expected = 'en,de,es,fr,pt,it,pl,tr,ru,hr,cs,sk,hu,ro,sr,uk,th,zh,vi'.split(',');
for (const [label, actual] of [['supported', codes], ['picker', Object.keys(options.languages ?? languages)], ['complete', options.completeCodes ?? completeLanguages]]) {
  if (JSON.stringify([...actual]) !== JSON.stringify(expected)) registryErrors.push({ type: 'locale-contract', registry: label, expected, actual });
}
const texts = new Map();
const unwrapped = [];
const record = (source, file, _language = 'en', line = null) => {
  const language = sourceLanguage(source);
  if (!source.trim() || !/[A-Za-z\u00c0-\u024f\u0400-\u04ff]/u.test(source.replace(/\{\w+\}/g, ''))) return;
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
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((span, index) => `{value${index}}${span.literal.text}`).join('');
  return null;
};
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
    if (!/\.tsx?$/.test(name) || /i18n|\.test\./.test(name)) continue;
    const relative = path.relative(root, file);
    const fileText = fs.readFileSync(file, 'utf8');
    const source = ts.createSourceFile(file, fileText, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const collect = (node, language = 'en') => {
      node = unwrapExpression(node);
      if (!node) return;
      const text = template(node);
      if (text !== null) record(text, relative, language, source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
      else if (ts.isConditionalExpression(node)) { collect(node.whenTrue, language); collect(node.whenFalse, language); }
      else if (ts.isArrayLiteralExpression(node)) node.elements.forEach(child => collect(child, language));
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
      const line = node.pos >= 0 ? source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 : null;
      if (!registryErrors.some(error => error.type === 'source-resolution-cycle' && error.file === relative && error.line === line))
        registryErrors.push({ type: 'source-resolution-cycle', file: relative, line,
          message: 'A cyclic visible source cannot be resolved; replace it with a finite translation source.' });
    };
    // Follow table values through map/filter/find callbacks. Only the selected
    // property/tuple field reaches the copy scanner; route IDs and other fields
    // are not inferred to be visible merely because they share a table.
    const staticValues = (expression, seen = new Set()) => {
      const node = unwrapExpression(expression);
      if (!node) return [];
      if (seen.has(node)) { resolutionCycle(node); return []; }
      const next = new Set(seen).add(node);
      const values = child => staticValues(child, next);
      const items = child => values(child).flatMap(value => ts.isArrayLiteralExpression(value) ? [...value.elements] : []);
      const member = (value, key) => {
        value = unwrapExpression(value);
        if (ts.isArrayLiteralExpression(value) && /^\d+$/.test(key)) return value.elements[Number(key)];
        if (ts.isObjectLiteralExpression(value)) return value.properties.find(property => ts.isPropertyAssignment(property)
          && property.name.getText(source).replace(/^['"]|['"]$/g, '') === key)?.initializer;
        return undefined;
      };
      if (ts.isIdentifier(node)) {
        const parameter = parameterBinding(node);
        if (parameter) {
          if (parameter.index !== 0) return [node];
          let callback = parameter.fn;
          while (callback.parent && callback.parent.expression === callback
            && unwrapExpression(callback.parent) !== callback.parent) callback = callback.parent;
          const call = callback.parent;
          if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression)
            || !['map', 'filter', 'find', 'some', 'every', 'forEach'].includes(call.expression.name.text)) return [node];
          return items(call.expression.expression).flatMap(item => {
            const selected = parameter.fields.reduce((value, key) => value ? member(value, key) : undefined, item);
            return selected ? values(selected) : [];
          });
        }
        return localValues.has(node.text) ? values(localValues.get(node.text)) : [node];
      }
      if (ts.isConditionalExpression(node)) return [...values(node.whenTrue), ...values(node.whenFalse)];
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const key = ts.isPropertyAccessExpression(node) ? node.name.text : node.argumentExpression?.getText(source).replace(/^['"]|['"]$/g, '');
        return values(node.expression).flatMap(value => {
          const selected = key === undefined ? undefined : member(value, key);
          return selected ? values(selected) : [];
        });
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const method = node.expression.name.text;
        if (['filter', 'slice', 'sort', 'toSorted', 'reverse', 'toReversed'].includes(method)) return values(node.expression.expression);
        if (method === 'concat') return [ts.factory.createArrayLiteralExpression([
          ...items(node.expression.expression), ...node.arguments.flatMap(argument => values(argument).flatMap(value =>
            ts.isArrayLiteralExpression(value) ? [...value.elements] : [value])),
        ])];
        if (method === 'find') return items(node.expression.expression).flatMap(values);
        if (method === 'map') {
          const fn = unwrapExpression(node.arguments[0]);
          if (fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) {
            const mapped = [];
            const returns = child => {
              if (ts.isReturnStatement(child) && child.expression) mapped.push(...values(child.expression));
              else if (!ts.isFunctionLike(child)) ts.forEachChild(child, returns);
            };
            if (ts.isBlock(fn.body)) returns(fn.body); else mapped.push(...values(fn.body));
            // A synthetic array is used only as a container; original children
            // retain their source locations and lexical callback bindings.
            return [ts.factory.createArrayLiteralExpression(mapped)];
          }
        }
      }
      return [node];
    };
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
          && (!ts.isJsxAttribute(node.parent) || ['aria-label', 'title', 'placeholder', 'alt'].includes(node.parent.name.getText(source)))) refs(node.expression);
        ts.forEachChild(node, inspect);
      };
      if (fn.body) inspect(fn.body);
      if (indices.size) visibleArguments.set(name, indices);
    }
    const resolveCopy = (node, seen = new Set()) => {
      node = unwrapExpression(node);
      if (!node) return;
      if (seen.has(node)) { resolutionCycle(node); return; }
      seen.add(node);
      if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const resolved = staticValues(node);
        if (resolved.some(value => value !== node)) {
          resolved.forEach(value => resolveCopy(value, new Set(seen)));
          return;
        }
      }
      if (ts.isIdentifier(node) && localValues.has(node.text) && !seen.has(node.text)) {
        if (parameterBinding(node)) return;
        seen.add(node.text); return resolveCopy(localValues.get(node.text), seen);
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && localFunctions.has(node.expression.text) && !seen.has(`fn:${node.expression.text}`)) {
        seen.add(`fn:${node.expression.text}`);
        const fn = localFunctions.get(node.expression.text);
        const returns = child => {
          if (ts.isReturnStatement(child) && child.expression) resolveCopy(child.expression, new Set(seen));
          else if (!ts.isFunctionLike(child) || child === fn) ts.forEachChild(child, returns);
        };
        if (fn.body && !ts.isBlock(fn.body)) resolveCopy(fn.body, seen);
        else if (fn.body) returns(fn.body);
        return;
      }
      if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && localValues.has(node.expression.text)) {
        let value = localValues.get(node.expression.text);
        value = unwrapExpression(value);
        if (ts.isObjectLiteralExpression(value)) {
          const property = value.properties.find(property => ts.isPropertyAssignment(property) && property.name.getText(source).replace(/^['"]|['"]$/g, '') === node.name.text);
          if (property) { resolveCopy(property.initializer, seen); return; }
        }
      }
      if (ts.isConditionalExpression(node)) { resolveCopy(node.whenTrue, new Set(seen)); resolveCopy(node.whenFalse, new Set(seen)); return; }
      if (ts.isArrayLiteralExpression(node)) { node.elements.forEach(item => resolveCopy(item, new Set(seen))); return; }
      collect(node);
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
      const recordUnwrapped = value => {
        if (value && !properNames.has(value.trim()) && /[\p{L}]{2}/u.test(value)) {
          record(value, relative, 'en', source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
          unwrapped.push({ file: relative, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, source: value });
        }
      };
      const direct = (expression, seen = new Set()) => {
        expression = unwrapExpression(expression);
        if (seen.has(expression)) { resolutionCycle(expression); return; }
        seen.add(expression);
        if (ts.isIdentifier(expression) || ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)) {
          const resolved = staticValues(expression);
          if (resolved.some(value => value !== expression)) {
            resolved.forEach(value => direct(value, new Set(seen)));
            return;
          }
        }
        if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) recordUnwrapped(expression.text);
        else if (ts.isConditionalExpression(expression)) { direct(expression.whenTrue, new Set(seen)); direct(expression.whenFalse, new Set(seen)); }
        else if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression)) direct(expression.expression, seen);
        else if (ts.isIdentifier(expression) && localValues.has(expression.text) && !seen.has(expression.text)) {
          if (parameterBinding(expression)) return;
          seen.add(expression.text); direct(localValues.get(expression.text), seen);
        }
      };
      if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) direct(node.expression);
      if (ts.isJsxExpression(node) && node.expression && ts.isJsxAttribute(node.parent)
        && ['aria-label', 'title', 'placeholder', 'alt'].includes(node.parent.name.getText(source))) direct(node.expression);
      if (ts.isCallExpression(node)) {
        for (const index of visibleArguments.get(node.expression.getText(source)) ?? []) if (node.arguments[index]) direct(node.arguments[index]);
      }
      let raw = null;
      if (ts.isJsxText(node)) raw = node.text.trim().replace(/\s+/g, ' ');
      if (ts.isJsxAttribute(node) && ['aria-label', 'title', 'placeholder', 'alt'].includes(node.name.getText(source)) && node.initializer && ts.isStringLiteral(node.initializer)) raw = node.initializer.text;
      recordUnwrapped(raw);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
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
const domainCoverage = (options.buildDomainInventory ?? buildDomainInventory)();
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
  supportedLanguages: codes, backendUiSources: backendUi.entries, registryErrors, collectionErrors, sourceRevisionErrors, domainCoverage, combinedCoverage,
  missionCoverage: { required: missionEntries.size, missing: missionMissing },
  collectionCoverage: { required: collectionEntries.size, missing: collectionMissing },
  playerMenuCoverage: { required: playerMenuEntries.size, missing: playerMenuMissing },
  releaseReady: domainCoverage.releaseReady && sourceRevisionErrors.length === 0 && registryErrors.length === 0 && collectionErrors.length === 0 && unwrapped.length === 0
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
