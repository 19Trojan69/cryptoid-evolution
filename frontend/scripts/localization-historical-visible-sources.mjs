/**
 * Reviewed identity mappings for pre-existing public markup/CSS normalized into
 * central source keys. Original text always comes from the authenticated Git
 * snapshot. These aliases do not import any current translation into history.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { collectMarkupVisibleCopy, collectCssVisibleCopy } from './localization-visible-assets.mjs';

const mobile = 'frontend/public/mobile-layout-check.html';
const galaxy = 'frontend/public/galaxy-layout-check.html';
const index = 'frontend/index.html';
const mobileRows = [
  ['Cryptoid · Mobile layout check', 'Cryptoid · Mobile Layoutprüfung'],
  ['Cryptoid · Smartphone layout check', 'Cryptoid · Smartphone-Layoutprüfung'],
  ['The actual game interface is shown at the selected CSS size. This does not simulate real touch hardware, Pi Browser, device performance, a screen notch or an on-screen keyboard. Fullscreen is disabled in the test frame.', 'Die echte Testnet-Oberfläche wird in der gewählten CSS-Größe angezeigt. Dies simuliert weder echte Touch-Hardware noch Pi Browser, Gerätegeschwindigkeit, Notch oder Bildschirmtastatur. Vollbild ist im Prüffenster gesperrt.'],
  ['Viewport size', 'Ansichtsgröße'],
  ['{width} × {height} · Landscape', '852 × 393 · Querformat', { width: 852, height: 393 }],
  ['{width} × {height} · Tablet', '800 × 1100 · Tablet', { width: 800, height: 1100 }],
  ['{width} × {height} · Short viewport', '320 × 320 · Niedrige Ansicht', { width: 320, height: 320 }],
  ['Initial view', 'Startansicht'],
  ['Home and menus', 'Startseite und Menüs'],
  ['Game and HUD', 'Spiel und HUD'],
  ['Admin control center', 'Admin-Zentrale'],
  ['Reload view', 'Ansicht neu laden'],
  ['Measure layout', 'Layout messen'],
  ['Back to the home page', 'Zur Testnet-Startseite'],
  ['Cryptoid mobile test view', 'Cryptoid Smartphone-Testansicht'],
  ['Open menus directly inside the test frame. Change the language using the usual quick menu. Measurements cover the current view, horizontal overflow and visible controls.', 'Menüs im Prüffenster direkt öffnen. Sprache über den normalen Schnellzugriff ändern. Gemessen werden die aktuelle Ansicht, seitlicher Überlauf und sichtbare Bedienflächen.'],
  ['No measurements yet.', 'Noch keine Messung.'],
  ['View changed. Measure the layout again if needed.', 'Ansicht geändert. Layout bei Bedarf neu messen.', null, 'dom-text'],
  ['This view could not be measured. Reload it and try again.', 'Diese Ansicht lässt sich nicht messen. Bitte erneut laden.', null, 'dom-text'],
];
const galaxyRows = [
  ['Galaxy layout check · development QA', 'Galaxy layout check · development QA'],
  ['Layout viewport', 'Layout viewport'],
  ['{width} px · small phone', '320 px · small phone', { width: 320 }],
  ['{width} px · phone', '375 px · phone', { width: 375 }],
  ['{width} px · phone', '390 px · phone', { width: 390 }],
  ['{width} px · large phone', '414 px · large phone', { width: 414 }],
  ['{width} px · tablet', '768 px · tablet', { width: 768 }],
  ['Development QA only. This embeds the actual read-only /galaxy page without fixtures, simulated wins or rewards. Viewport checks do not emulate a physical device or Pi Browser.', 'Development QA only. This embeds the actual read-only /galaxy page without fixtures, simulated wins or rewards. Viewport checks do not emulate a physical device or Pi Browser.'],
  ['Galaxy map layout', 'Galaxy map layout'],
];
export const mainnetMetaSource = 'Pilot your ship through 9-block chains, defeat bosses, and collect power-ups in this evolving space shooter.';
export const testnetMetaSource = 'Pilot your ship through 9-block chains, defeat bosses, collect power-ups and earn Testnet rewards in this evolving space shooter.';
export const historicalVisibleAliases = [
  { source: 'PHASED', originalSource: 'PHASED', file: 'frontend/src/index.css', language: 'en', sink: 'css-content' },
  ...mobileRows.map(([source, originalSource, parameters, sink]) => ({ source, originalSource, file: mobile, language: 'de', ...(parameters ? { parameters } : {}), ...(sink ? { sink } : {}),
    ...(originalSource.includes('Testnet') ? { normalizationNote: 'The formerly German-only public QA page used Testnet wording in both published networks; current source wording is network-neutral. The original value is retained verbatim as evidence.' } : {}) })),
  ...galaxyRows.map(([source, originalSource, parameters]) => ({ source, originalSource, file: galaxy, language: 'en', ...(parameters ? { parameters } : {}) })),
  ...[mainnetMetaSource, testnetMetaSource, 'You need to enable JavaScript to run this app.'].map(source => ({ source, originalSource: source, file: index, language: 'en' })),
];
const canonicalParameterText = (value, parameters) => {
  if (!parameters) return value;
  // The two equal dimensions in the short viewport option must get distinct
  // named placeholders; replacement follows the authored visible parameter order.
  for (const [name, number] of Object.entries(parameters)) value = value.replace(String(number), `{${name}}`);
  return value;
};

export function indexHistoricalVisibleSources(snapshot) {
  const entries = new Map(), errors = [], fileValues = new Map();
  for (const file of new Set(historicalVisibleAliases.map(row => row.file))) {
    const absolute = path.join(snapshot.directory, file), provenance = snapshot.provenance.find(row => row.file === file);
    if (!provenance || !fs.existsSync(absolute)) { errors.push({ type: 'historical-visible-file-missing', file }); continue; }
    const text = fs.readFileSync(absolute, 'utf8');
    if (createHash('sha256').update(text).digest('hex') !== provenance.sha256) { errors.push({ type: 'historical-visible-blob-mismatch', file }); continue; }
    const found = file.endsWith('.css') ? collectCssVisibleCopy(text, file) : collectMarkupVisibleCopy(text, file);
    const values = [...found.entries];
    errors.push(...found.errors.map(error => ({ ...error, type: `historical-${error.type}` })));
    for (const script of found.scripts ?? []) {
      const ast = ts.createSourceFile(file, script.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
      const visit = node => {
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left)
          && ['textContent','innerText'].includes(node.left.name.text) && (ts.isStringLiteral(node.right) || ts.isNoSubstitutionTemplateLiteral(node.right)))
          values.push({ source: node.right.text, file, sink: 'dom-text', line: ast.getLineAndCharacterOfPosition(node.right.getStart(ast)).line + 1 + script.lineOffset });
        ts.forEachChild(node, visit);
      };
      visit(ast);
    }
    fileValues.set(file, { values, provenance });
  }
  for (const alias of historicalVisibleAliases) {
    const record = fileValues.get(alias.file); if (!record) continue;
    const matches = record.values.filter(row => row.source === alias.originalSource && (!alias.sink || row.sink === alias.sink));
    // The networks intentionally have different original meta descriptions.
    if (!matches.length && [mainnetMetaSource, testnetMetaSource].includes(alias.source)) {
      const other = record.values.find(row => [mainnetMetaSource, testnetMetaSource].includes(row.source));
      if (other) entries.set(alias.source, { scope: 'changed-source', evidence: { method: 'network-specific-original-meta-description', historicalSource: other.source, file: alias.file, line: other.line, gitBlob: record.provenance.gitBlob } });
      else errors.push({ type: 'historical-visible-unrecognized-meta', source: alias.source, file: alias.file });
      continue;
    }
    if (!matches.length) { errors.push({ type: 'historical-visible-alias-unproved', file: alias.file, source: alias.source, expectedOriginal: alias.originalSource }); continue; }
    const item = entries.get(alias.source) ?? { scope: 'comparable', evidence: { method: 'verified-original-public-visible-source', occurrences: [] }, variants: [] };
    for (const match of matches) item.evidence.occurrences.push({ file: alias.file, line: match.line, sink: match.sink, originalSource: alias.originalSource,
      language: alias.language, gitBlob: record.provenance.gitBlob, sha256: record.provenance.sha256,
      ...(alias.parameters ? { fixedParameters: alias.parameters, parameterizedOriginal: canonicalParameterText(alias.originalSource, alias.parameters) } : {}),
      ...(alias.normalizationNote ? { normalizationNote: alias.normalizationNote } : {}) });
    item.variants.push({ value: canonicalParameterText(alias.originalSource, alias.parameters), renderedLanguage: alias.language,
      mode: 'original-visible-asset', originalSource: alias.originalSource });
    entries.set(alias.source, item);
  }
  return { entries, errors };
}
