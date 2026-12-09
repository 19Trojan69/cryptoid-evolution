/**
 * Reviewed original display contracts for data paths missed by the former
 * inventory. Every value is read from the authenticated historical tree.
 * No present-day translation is ever used to reconstruct a former rendering.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const compact = value => value.replace(/\s+/gu, '');
const unwrap = value => {
  while (value && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value)
    || ts.isParenthesizedExpression(value) || ts.isTypeAssertionExpression(value))) value = value.expression;
  return value;
};
const key = node => ts.isIdentifier(node) || ts.isStringLiteralLike(node) ? node.text : undefined;
const children = (node, predicate) => {
  const found = [];
  const visit = value => { if (predicate(value)) found.push(value); ts.forEachChild(value, visit); };
  visit(node); return found;
};
const property = (node, name) => unwrap(node)?.properties?.find(value => ts.isPropertyAssignment(value) && key(value.name) === name)?.initializer;
const literal = node => { node = unwrap(node); return node && ts.isStringLiteralLike(node) ? node.text : undefined; };

export function indexHistoricalDataSources(snapshot) {
  const entries = new Map(), errors = [], loaded = new Map();
  const read = file => {
    if (loaded.has(file)) return loaded.get(file);
    const provenance = snapshot.provenance.find(value => value.file === file);
    const absolute = path.join(snapshot.directory, file);
    if (!provenance || !fs.existsSync(absolute)) { errors.push({ type: 'historical-data-file-missing', file }); loaded.set(file, null); return null; }
    const bytes = fs.readFileSync(absolute);
    const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    if (sha256(bytes) !== provenance.sha256 || blob !== provenance.gitBlob) {
      errors.push({ type: 'historical-data-blob-mismatch', file }); loaded.set(file, null); return null;
    }
    const text = bytes.toString('utf8');
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    if (ast.parseDiagnostics.length) { errors.push({ type: 'historical-data-parse', file }); loaded.set(file, null); return null; }
    const value = { file, text, ast, provenance };
    loaded.set(file, value); return value;
  };
  const location = (file, node, extra = {}) => {
    const record = read(file);
    return { file, line: record.ast.getLineAndCharacterOfPosition(node.getStart(record.ast)).line + 1,
      gitBlob: record.provenance.gitBlob, sha256: record.provenance.sha256, ...extra };
  };
  const declaration = (file, name) => {
    const record = read(file); if (!record) return undefined;
    const values = children(record.ast, node => ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name);
    if (values.length !== 1) { errors.push({ type: 'historical-data-declaration', file, name, matches: values.length }); return undefined; }
    return unwrap(values[0].initializer);
  };
  const prove = (file, expression, predicate = () => true) => {
    const record = read(file); if (!record) return undefined;
    const nodes = children(record.ast, node => predicate(node) && compact(node.getText(record.ast)) === compact(expression));
    if (!nodes.length) { errors.push({ type: 'historical-data-render-contract', file, expression }); return undefined; }
    return location(file, nodes[0], { expression: nodes[0].getText(record.ast) });
  };
  const raw = (source, definitionFile, definition, renderer, { originalSource = source, note } = {}) => {
    if (typeof source !== 'string' || !source.trim() || !definition || !renderer) return;
    const item = entries.get(source) ?? { scope: 'comparable', evidence: { method: 'verified-original-raw-data-renderer', occurrences: [] }, variants: [] };
    item.evidence.occurrences.push({ ...location(definitionFile, definition), originalSource, renderer, ...(note ? { note } : {}) });
    if (!item.variants.some(value => value.value === originalSource)) item.variants.push({ value: originalSource, renderedLanguage: 'en', mode: 'original-raw-imported-data' });
    entries.set(source, item);
  };

  // The old dossier showed exact German names only to German readers. Other
  // readers saw a translated generic class, which drops the authored name.
  const gunsFile = 'frontend/src/pages/bossWeapons.ts', dossierFile = 'frontend/src/pages/BossDossier.tsx';
  const guns = declaration(gunsFile, 'bossWeapons'), labels = declaration(dossierFile, 'weaponLabels');
  const gunRenderer = prove(dossierFile, 'de ? gun.name : t(weaponLabels[gun.kind][1])', ts.isConditionalExpression);
  const localeBranch = prove(dossierFile, "locale.toLowerCase().startsWith('de')", ts.isCallExpression);
  const selectedGuns = prove(dossierFile, 'bossWeapons[id - 1]', ts.isElementAccessExpression);
  const gunData = new Map();
  if (guns && ts.isArrayLiteralExpression(guns) && labels && ts.isObjectLiteralExpression(labels) && gunRenderer && localeBranch && selectedGuns) {
    for (const [bossIndex, group] of guns.elements.entries()) {
      if (!ts.isArrayLiteralExpression(unwrap(group))) { errors.push({ type: 'historical-mounted-weapon-group', boss: bossIndex + 1 }); continue; }
      for (const [weaponIndex, object] of unwrap(group).elements.entries()) {
        const nameNode = property(object, 'name'), name = literal(nameNode), kind = literal(property(object, 'kind')), weaponKey = literal(property(object, 'key'));
        const pair = unwrap(property(labels, kind));
        const englishKind = pair && ts.isArrayLiteralExpression(pair) ? literal(pair.elements[1]) : undefined;
        const germanKind = pair && ts.isArrayLiteralExpression(pair) ? literal(pair.elements[0]) : undefined;
        if (!name || !kind || !weaponKey || !englishKind || !germanKind) { errors.push({ type: 'historical-mounted-weapon-fields', boss: bossIndex + 1, index: weaponIndex + 1 }); continue; }
        const value = gunData.get(name) ?? { scope: 'comparable', evidence: { method: 'verified-original-mounted-weapon-display', nativeLanguage: 'de',
          nonNativeDisplay: 'translated generic weapon kind substituted for authored mounted name', renderer: gunRenderer, localeBranch, selectedGuns, references: [] }, mountedKinds: [] };
        value.evidence.references.push({ boss: bossIndex + 1, index: weaponIndex + 1, key: weaponKey, kind, source: name,
          ...location(gunsFile, nameNode), genericLabel: { de: germanKind, en: englishKind, ...location(dossierFile, pair) } });
        if (!value.mountedKinds.some(value => value.english === englishKind)) value.mountedKinds.push({ kind, english: englishKind });
        gunData.set(name, value);
      }
    }
    if (guns.elements.length !== 50 || [...gunData.values()].reduce((sum, item) => sum + item.evidence.references.length, 0) !== 392 || gunData.size !== 115)
      errors.push({ type: 'historical-mounted-weapon-review-set', bosses: guns.elements.length, names: gunData.size });
    for (const [source, item] of gunData) entries.set(source, item);
  } else if (guns || labels) errors.push({ type: 'historical-mounted-weapon-data-shape' });

  const regionFile = 'frontend/src/pages/galaxyModel.ts', sectorFile = 'frontend/src/pages/GalaxySector.tsx';
  const regions = declaration(regionFile, 'galaxyRegions');
  const regionRenderer = prove(sectorFile, '<h2 id={`galaxy-region-${region}`}>{name}</h2>', ts.isJsxElement);
  const regionBinding = prove(sectorFile, '[name, color] = galaxyRegions[region]', ts.isVariableDeclaration);
  if (regions && ts.isArrayLiteralExpression(regions) && regionRenderer && regionBinding) {
    if (regions.elements.length !== 10) errors.push({ type: 'historical-region-review-set', actual: regions.elements.length });
    for (const row of regions.elements) {
      const value = unwrap(row)?.elements?.[0]; raw(literal(value), regionFile, value, { ...regionRenderer, binding: regionBinding });
    }
  }

  const gameFile = 'frontend/src/pages/GamePage.tsx', rosterFile = 'frontend/src/pages/cryptoidRoster.ts';
  const roster = read(rosterFile), game = read(gameFile);
  const classRenderer = game && children(game.ast, node => ts.isJsxAttribute(node) && node.name.getText(game.ast) === 'title'
    && node.initializer && children(node.initializer, child => ts.isPropertyAccessExpression(child) && child.getText(game.ast) === 'asteroid.shipClass').length)[0];
  if (!classRenderer) errors.push({ type: 'historical-class-render-contract', file: gameFile });
  for (const [source, originalSource] of [['Light', 'light'], ['Medium', 'medium'], ['Heavy', 'heavy'], ['Elite', 'elite']]) {
    const values = roster && children(roster.ast, node => ts.isPropertyAssignment(node) && key(node.name) === 'shipClass' && literal(node.initializer) === originalSource);
    if (!values?.length) { errors.push({ type: 'historical-class-data-contract', file: rosterFile, originalSource }); continue; }
    if (classRenderer) raw(source, rosterFile, values[0].initializer, location(gameFile, classRenderer), { originalSource,
      note: 'The previously visible lowercase ship-class value is now normalized to a title-case translation key; it is not newly introduced UI.' });
  }

  const sectorManagerFile = 'frontend/src/pages/sectorManager.ts';
  const sectorNames = declaration(sectorManagerFile, 'sectorNames');
  const sectorRenderer = prove(gameFile, '<strong className="game-region-name">{sectorName(game.sector)}</strong>', ts.isJsxElement);
  const sectorReturn = prove(sectorManagerFile, '`${sectorNames[index % sectorNames.length]}${pass > 0 ? ` ${pass + 1}` : ""}`', ts.isTemplateExpression);
  if (sectorNames && ts.isArrayLiteralExpression(sectorNames) && sectorRenderer && sectorReturn) {
    if (sectorNames.elements.length !== 6) errors.push({ type: 'historical-HUD-sector-review-set', actual: sectorNames.elements.length });
    for (const value of sectorNames.elements) raw(literal(value), sectorManagerFile, value, { ...sectorRenderer, functionReturn: sectorReturn }, {
      note: 'The source unit is the full authored sector title. Its original numeric pass suffix is separately preserved in the authenticated return expression; no invented text or game number is substituted.',
    });
  }

  const bossNamesFile = 'backend/src/bossNames.ts';
  const bossFallback = prove(bossNamesFile, 'BOSS_NAMES[id - 1] || `Boss ${id}`', ts.isBinaryExpression);
  const bossFallbackRecord = read(bossNamesFile);
  const bossFallbackText = bossFallbackRecord && children(bossFallbackRecord.ast, node => ts.isTemplateExpression(node)
    && node.head.text === 'Boss ' && node.templateSpans.length === 1 && node.templateSpans[0].expression.getText(bossFallbackRecord.ast) === 'id')[0];
  if (bossFallback && bossFallbackText) raw('Boss', bossNamesFile, bossFallbackText, bossFallback, {
    note: 'The current atomic Boss key is the descriptive prefix of the original Boss-plus-ID fallback. The dynamic numeric ID remains separate in both renderers; all actual named bosses remain unchanged proper names.',
  });

  const fleetFile = 'frontend/src/pages/shipFleet.ts', playersFile = 'frontend/src/pages/AdminPlayers.tsx';
  const networkRenderer = prove(playersFile, '<strong>{shipSaveNetwork}</strong>', ts.isJsxElement);
  const networkFunction = declaration(fleetFile, 'shipSaveNetworkForHost');
  const networkConditional = networkFunction && unwrap(networkFunction.body);
  if (!networkConditional || !ts.isConditionalExpression(networkConditional)
      || literal(networkConditional.whenTrue) !== 'testnet' || literal(networkConditional.whenFalse) !== 'mainnet')
    errors.push({ type: 'historical-network-display-contract', file: fleetFile });
  else if (networkRenderer) for (const [source, node] of [['Testnet', networkConditional.whenTrue], ['Mainnet', networkConditional.whenFalse]]) {
    entries.set(source, { scope: 'comparable', evidence: { method: 'verified-original-network-identifier', occurrences: [
      { ...location(fleetFile, node), originalSource: literal(node), renderer: networkRenderer,
        note: 'Exact lowercase technical network enum. It is language-neutral, yet its raw UI binding remains a separate architectural diagnostic.' },
    ] }, networkIdentifier: literal(node) });
  }

  const bossLoreFile = 'frontend/src/pages/bossLore.ts', dossierLabel = declaration(bossLoreFile, 'bossDossierLabel');
  const labelBranch = dossierLabel && unwrap(dossierLabel.body);
  const labelRenderer = prove(bossLoreFile, "locale.toLowerCase().startsWith('de') ? 'Feindakte öffnen ↗' : translate(normalizeLocale(locale)??'en','Open dossier ↗')", ts.isConditionalExpression);
  if (labelBranch && labelRenderer) entries.set('Open dossier ↗', { scope: 'comparable', evidence: {
    method: 'verified-original-native-dossier-label-branch', renderer: labelRenderer,
  }, nativeDossierLabel: literal(labelBranch.whenTrue), catalogSource: 'Open dossier ↗' });

  const recordsFile = 'frontend/src/pages/galaxyArcadeRecords.ts', schemaFile = 'backend/src/galaxyArcadeStickerSchema.ts';
  for (const [file, name, rendererFile, expression] of [
    [recordsFile, 'retroMiniGameName', 'frontend/src/pages/GalaxyStickerAlbum.tsx', '<span>{retroMiniGameName}</span>'],
    [recordsFile, 'retroMiniGamesName', 'frontend/src/pages/GalaxyMap.tsx', '<h2>{retroMiniGamesName}</h2>'],
    [schemaFile, 'arcadeStickerAlbumName', 'frontend/src/pages/NftOverview.tsx', '<strong>{arcadeStickerAlbumName}</strong>'],
  ]) {
    const value = declaration(file, name); raw(literal(value), file, value, prove(rendererFile, expression, ts.isJsxElement));
  }

  const liveryFile = 'backend/src/shipLivery.ts', previewFile = 'frontend/src/pages/ShipNftPreview.tsx';
  const metallic = property(declaration(liveryFile, 'vanguardMetallic'), 'name');
  raw(literal(metallic), liveryFile, metallic, prove(previewFile, 'card.livery === vanguardMetallic.name ? vanguardMetallic.name : t("Original Livery")', ts.isConditionalExpression));
  const termsFile = 'backend/src/nftCollectionTerms.ts', overviewFile = 'frontend/src/pages/NftOverview.tsx';
  const editions = declaration(termsFile, 'bossNftEditions');
  const editionRenderer = prove(overviewFile, '<strong>{name}</strong>', ts.isJsxElement);
  const editionBinding = prove(overviewFile, '{ name, supply } = bossNftEditions[edition]', ts.isVariableDeclaration);
  for (const id of ['victory', 'holo']) {
    const value = property(property(editions, id), 'name');
    if (editionRenderer && editionBinding) raw(literal(value), termsFile, value, { ...editionRenderer, binding: editionBinding });
  }
  return { entries, errors, checkedFiles: [...loaded.values()].filter(Boolean).map(value => value.provenance) };
}

/** Use only the old runtime for old kind-label translations. */
export function historicalDataVariants(source, item, locale, runtime) {
  if (item.networkIdentifier) return [{ value: item.networkIdentifier, mode: 'original-network-identifier', explicit: true,
    historicalIdentity: 'Exact case-preserving technical Mainnet/Testnet enum; language-neutral name, raw binding separately diagnosed.' }];
  if (item.nativeDossierLabel) {
    if (locale === 'de') return [{ value: item.nativeDossierLabel, renderedLanguage: 'de', mode: 'original-native-dossier-label', explicit: true }];
    return [{ value: runtime.translate(locale, item.catalogSource), mode: 'original-dossier-label-catalog',
      explicit: locale === 'en' || runtime.__baselineLocalizedValue(locale, item.catalogSource) !== undefined }];
  }
  if (!item.mountedKinds) return item.variants.map(variant => ({ ...variant, explicit: locale === variant.renderedLanguage }));
  if (locale === 'de') return [{ value: source, renderedLanguage: 'de', mode: 'original-mounted-name-de', explicit: true }];
  return item.mountedKinds.map(kind => ({ value: runtime.translate(locale, kind.english),
    catalogSource: kind.english, kind: kind.kind, mode: 'original-generic-weapon-kind-substitution',
    explicit: runtime.__baselineLocalizedValue(locale, kind.english) !== undefined || locale === 'en',
    forceFailure: 'incomplete-mounted-weapon-name' }));
}
