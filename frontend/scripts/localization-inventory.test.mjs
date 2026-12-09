import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildLocalizationInventory } from './localization-inventory.mjs';
import { checkTranslationRevisions, assertRevisionUpdate, translationRevisionState } from './localization-revisions.mjs';
import { supportedLocaleCodes } from '../src/locales/config.ts';
import { inspectTranslation, translate, getLocalizationFailures, resetLocalizationFailures, setLocalizationFailureHandler } from '../src/i18n.ts';
import { validateTranslationValue } from '../src/locales/validation.ts';

const mutateValue = (locale, source, value) => (candidate, key, authoredLanguage) => candidate === locale && key === source
  ? validateTranslationValue({ locale, source, value, english: source, authoredLanguage })
  : inspectTranslation(candidate, key, authoredLanguage);
const issue = (report, locale, source, reason) => report.coverage[locale].issues.find(item => item.source === source && item.reason === reason);

for (const [name, locale, key, value, reason] of [
  ['removed French translation', 'fr', 'Play', undefined, 'missing'],
  ['removed Thai translation', 'th', 'Play', undefined, 'missing'],
  ['Vietnamese replaced with English', 'vi', 'Could not load your collection.', 'Could not load your collection.', 'untranslated-copy'],
  ['empty catalog entry', 'de', 'Play', '  ', 'empty'],
  ['wrong catalog value type', 'es', 'Play', 123, 'invalid-type'],
  ['missing required placeholder', 'fr', 'Boss {id}: {status}', 'Boss {id}', 'invalid-placeholders'],
]) {
  test(`release rejects ${name}`, () => {
    assert.equal(inspectTranslation(locale, key).valid, true, `The positive control must be valid: ${locale}/${key}`);
    const result = buildLocalizationInventory({ inspectTranslation: mutateValue(locale, key, value) });
    assert.ok(issue(result, locale, key, reason), `Expected a resolved ${reason} issue for ${locale}/${key}`);
    assert.equal(result.releaseReady, false);
  });
}

test('release rejects a newly added unlocalized JSX sentence in any component', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-negative-'));
  try {
    fs.writeFileSync(path.join(directory, 'PreviouslyUnknownComponent.tsx'), 'export default () => <p>Unlocalized release mutation fixture.</p>;');
    const result = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(result.unwrapped.some(item => item.source === 'Unlocalized release mutation fixture.'));
    assert.equal(result.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('release rejects an unreadable Collection Lore file instead of skipping its locale', () => {
  const result = buildLocalizationInventory({
    readCollectionFile(file, encoding) {
      if (String(file).endsWith('/fr.json')) throw new Error('Simulated missing collection file');
      return fs.readFileSync(file, encoding);
    },
  });
  assert.ok(result.collectionErrors.some(error => error.locale === 'fr' && error.type === 'collection-file'));
  assert.equal(result.releaseReady, false);
});

test('release rejects a missing supported language independently of catalogs', () => {
  const result = buildLocalizationInventory({ supportedCodes: supportedLocaleCodes.filter(code => code !== 'th') });
  assert.ok(result.registryErrors.some(error => error.registry === 'supported'));
  assert.equal(result.releaseReady, false);
});

test('release rejects silently enabling a prepared twentieth language', () => {
  const result = buildLocalizationInventory({ languages: { ...Object.fromEntries(supportedLocaleCodes.map(code => [code, code])), id: 'Indonesia' } });
  assert.ok(result.registryErrors.some(error => error.registry === 'picker'));
  assert.equal(result.releaseReady, false);
});

test('indirect and renamed translation calls are inventoried without filename conventions', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-indirect-'));
  try {
    fs.writeFileSync(path.join(directory, 'AnyNewPanel.tsx'), "const { t: label } = useLocale(); const message = 'Indirect translation fixture.'; export default () => <p>{label(message)}</p>;");
    const result = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(result.entries.some(entry => entry.source === 'Indirect translation fixture.'));
    assert.ok(result.coverage.th.missing.length > 0);
    assert.equal(result.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('typed tables preserve translated tuple and object fields through callbacks without collecting route IDs', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-typed-table-'));
  try {
    fs.writeFileSync(path.join(directory, 'UnrelatedNavigation.tsx'), `
      const { t: localized } = useLocale();
      const navigation = ([['internal-route-a', 'Typed tuple copy fixture.']] as const) satisfies readonly unknown[];
      const cards = ([{ id: 'internal-route-b', caption: 'Typed object copy fixture.' }] as readonly unknown[]);
      const visible = navigation.filter(row => row[0] !== 'hidden');
      export default () => <section>
        {visible.map(([id, caption]) => <button key={id}>{localized(caption)}</button>)}
        {navigation.map(row => <p>{localized(row[1])}</p>)}
        {cards.map(({ caption }) => <p>{localized(caption)}</p>)}
      </section>;
    `);
    // Angle-bracket type assertions are TypeScript-only syntax, so verify them
    // in a .ts source independently of the JSX component.
    fs.writeFileSync(path.join(directory, 'TypedCopy.ts'), "const copy = <string>('Type assertion copy fixture.'); const value = t(copy!);");
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    for (const source of ['Typed tuple copy fixture.', 'Typed object copy fixture.', 'Type assertion copy fixture.']) {
      assert.ok(report.entries.some(entry => entry.source === source), source);
      assert.ok(issue(report, 'th', source, 'missing'), source);
    }
    for (const source of ['internal-route-a', 'internal-route-b', 'hidden']) assert.equal(report.entries.some(entry => entry.source === source), false, source);
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('type wrappers cannot hide an unlocalized JSX value', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-wrapped-raw-'));
  try {
    fs.writeFileSync(path.join(directory, 'WrappedValue.tsx'), "const message = ('Wrapped raw UI fixture.' as const) satisfies string; export default () => <p>{message!}</p>;");
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.unwrapped.some(entry => entry.source === 'Wrapped raw UI fixture.'));
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('raw labels in mapped typed tables block release without treating internal keys as copy', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-raw-table-'));
  try {
    fs.writeFileSync(path.join(directory, 'UntranslatedTable.tsx'), "const navigation = [['route-internal', 'Raw table label fixture.']] as const; export default () => navigation.map(([id, label]) => <button key={id}>{label}</button>);");
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.unwrapped.some(entry => entry.source === 'Raw table label fixture.'));
    assert.equal(report.entries.some(entry => entry.source === 'route-internal'), false);
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('concatenated tables, typed callbacks and indirect accessibility labels remain in scope', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-table-followup-'));
  try {
    fs.writeFileSync(path.join(directory, 'MoreTables.tsx'), `
      const first = [['route-a', 'First table copy fixture.']] as const;
      const rows = first.concat([['route-b', 'Concatenated copy fixture.']]);
      const hint = 'Raw accessibility fixture.';
      export default () => <section aria-label={hint}>
        {rows.map(((row) => <p>{t(row[1])}</p>) as Function)}
      </section>;
    `);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    for (const source of ['First table copy fixture.', 'Concatenated copy fixture.']) assert.ok(issue(report, 'fr', source, 'missing'), source);
    assert.ok(report.unwrapped.some(entry => entry.source === 'Raw accessibility fixture.'));
    assert.equal(report.entries.some(entry => entry.source === 'route-a' || entry.source === 'route-b'), false);
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('dynamic user props shadow same-named constants and cyclic values do not recurse forever', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-scopes-'));
  try {
    fs.writeFileSync(path.join(directory, 'UserFields.tsx'), `
      const label = 'Internal unrelated constant.';
      const first = second; const second = first;
      const labels = { text: labels.text };
      function UserLabel({ label }) { return <p title={label}>{label}</p>; }
      function Translation({ label }) { return <p>{t(label)}</p>; }
      export const cyclic = () => <p>{t(first)}{t(labels.text)}</p>;
    `);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.equal(report.entries.some(entry => entry.source === 'Internal unrelated constant.'), false);
    assert.equal(report.unwrapped.some(entry => entry.source === 'Internal unrelated constant.'), false);
    assert.ok(report.registryErrors.some(error => error.type === 'source-resolution-cycle'));
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('English changes behind a stable alias invalidate every recorded target revision', () => {
  const entries = [{ stableId: 'stable', source: 'stable-copy-key', language: 'en' }];
  const before = translationRevisionState(entries, ['en', 'fr'], locale => locale === 'en' ? 'One charge lasts 45 seconds.' : 'Une charge dure 45 secondes.');
  const after = translationRevisionState(entries, ['en', 'fr'], locale => locale === 'en' ? 'One charge lasts 60 seconds.' : 'Une charge dure 45 secondes.');
  assert.equal(checkTranslationRevisions(before, after).filter(error => error.reason === 'stale-source-revision').length, 2);
  assert.throws(() => assertRevisionUpdate(before, after), /unchanged/);
});

test('emergency runtime fallbacks are observable and can fail a browser release harness', () => {
  resetLocalizationFailures();
  try {
    const key = 'Runtime mutation fixture without a translation.';
    assert.equal(translate('th', key), key);
    assert.equal(getLocalizationFailures()[0]?.reason, 'missing');
    setLocalizationFailureHandler(failure => { throw new Error(`Localization failure: ${failure.reason}`); });
    assert.throws(() => translate('fr', key), /Localization failure: missing/);
  } finally { setLocalizationFailureHandler(); resetLocalizationFailures(); }
});


test('indirect metallic paint sources are mandatory and keep their paint context', () => {
  const report = buildLocalizationInventory();
  for (const source of ['Gold paint', 'Silver paint', 'Bronze paint']) {
    const entry = report.entries.find(entry => entry.source === source);
    assert.ok(entry?.files.includes('locales/paint.ts'));
    for (const locale of supportedLocaleCodes) assert.equal(inspectTranslation(locale, source).valid, true, `${locale}/${source}`);
  }
});


test('raw copy passed through a local render helper is blocked independent of helper and file names', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-render-helper-'));
  try {
    fs.writeFileSync(path.join(directory, 'ArbitraryPanel.tsx'), "const renderThing = (id, text) => <button data-id={id}><span>{text}</span></button>; export default () => renderThing('internal-route', 'Raw helper argument fixture.');");
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.unwrapped.some(entry => entry.source === 'Raw helper argument fixture.'));
    assert.equal(report.unwrapped.some(entry => entry.source === 'internal-route'), false);
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
