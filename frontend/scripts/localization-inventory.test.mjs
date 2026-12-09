import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildLocalizationInventory } from './localization-inventory.mjs';
import { checkTranslationRevisions, assertRevisionUpdate, translationRevisionState } from './localization-revisions.mjs';
import { supportedLocaleCodes } from '../src/locales/config.ts';
import { inspectTranslation, translate, getLocalizationFailures, resetLocalizationFailures, setLocalizationFailureHandler } from '../src/i18n.ts';
import { sourceLanguage, validateTranslationValue } from '../src/locales/validation.ts';
import { galaxyRegions } from '../src/pages/galaxyModel.ts';
import { bossWeapons } from '../src/pages/bossWeapons.ts';
import { bossName } from '../src/pages/bossNames.ts';
import { localizedSectorName } from '../src/locales/sectorDisplay.ts';
import { sectorName } from '../src/pages/sectorManager.ts';
import domainAdapterContract from './localization-domain-adapters.json' with { type: 'json' };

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

test('imported tuple data reaches raw JSX through aliases, runtime indexing and destructuring', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-imported-tuples-'));
  try {
    fs.writeFileSync(path.join(directory, 'AuthoredData.ts'), `export const regions = [
      ['Imported first region fixture.', '#112233'], ['Imported second region fixture.', '#445566'],
    ] as const;`);
    fs.writeFileSync(path.join(directory, 'Barrel.ts'), "export { regions as landscapeRows } from './AuthoredData';");
    fs.writeFileSync(path.join(directory, 'UnrelatedMap.tsx'), `import { landscapeRows as imported } from './Barrel';
      const aliases = imported;
      export default function Panel({ index, playerLabel }) {
        const [caption, color] = aliases[index];
        return <section style={{ color }}><h2>{caption}</h2><p>{playerLabel}</p></section>;
      }`);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    for (const text of ['Imported first region fixture.', 'Imported second region fixture.']) {
      const raw = report.unwrapped.find(item => item.source === text);
      assert.ok(raw?.file.endsWith('UnrelatedMap.tsx'), text);
      assert.ok(raw?.sourceFile.endsWith('AuthoredData.ts'), text);
      assert.equal(raw.sourceLine, 2);
      assert.ok(report.entries.find(item => item.source === text)?.files.some(file => file.endsWith('AuthoredData.ts')));
    }
    assert.equal(report.entries.some(item => ['#112233', '#445566', 'playerLabel'].includes(item.source)), false);
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('namespace/default imports and object fields retain copy without exposing IDs or unrelated user props', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-imported-fields-'));
  try {
    fs.writeFileSync(path.join(directory, 'Fields.ts'), `const data = Object.freeze([
      { id: 'internal-only-route', caption: 'Imported object fixture.', color: '#abcdef' },
    ]); export default data; export const unrelated = 'Never displayed fixture.';`);
    fs.writeFileSync(path.join(directory, 'Forward.ts'), "export { default as records } from './Fields';");
    fs.writeFileSync(path.join(directory, 'TranslatedPanel.tsx'), `import direct from './Fields'; import * as forwarded from './Forward';
      const { t: label } = useLocale();
      const caption = 'Outer shadowed internal fixture.';
      export default function Panel({ caption: userCaption, selected }) {
        const { caption: copy, id } = forwarded.records[selected];
        return <div><p data-id={id}>{label(copy)}</p>{direct.map(({ caption }) => <p>{label(caption)}</p>)}<p>{userCaption}</p></div>;
      }
      export function User({ caption }) { return <p title={caption}>{caption}</p>; }`);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(issue(report, 'th', 'Imported object fixture.', 'missing'));
    assert.equal(report.unwrapped.some(item => item.source === 'Imported object fixture.'), false);
    for (const text of ['internal-only-route', '#abcdef', 'Never displayed fixture.', 'Outer shadowed internal fixture.'])
      assert.equal(report.entries.some(item => item.source === text), false, text);
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('static discriminant filters and constant interpolations preserve actual displayed source values', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-imported-filter-'));
  try {
    fs.writeFileSync(path.join(directory, 'Offers.ts'), `export const duration = 45000;
      export const offers = [{kind:'power', copy:\`Imported duration fixture: \${duration / 1000} seconds.\`},
      {kind:'hidden',copy:'Filtered-out internal fixture.'}];`);
    fs.writeFileSync(path.join(directory, 'OfferPanel.tsx'), `import { offers } from './Offers';
      const shown = offers.filter(({ kind }) => kind === 'power');
      export default () => shown.map(item => <p>{t(item.copy)}</p>);`);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.entries.some(item => item.source === 'Imported duration fixture: 45 seconds.'));
    assert.equal(report.entries.some(item => item.source === 'Filtered-out internal fixture.'), false);
    assert.equal(report.entries.some(item => item.source.includes('Imported duration fixture: {')), false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('an absent imported copy file blocks the inventory rather than silently dropping its visible values', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-imported-missing-'));
  try {
    fs.writeFileSync(path.join(directory, 'MissingPanel.tsx'), "import { missing } from './MissingCopy'; export default () => <h2>{missing}</h2>;");
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.registryErrors.some(error => error.type === 'visible-import-parse' && error.message.includes('./MissingCopy')));
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('documented source-field identities cannot exempt an unrelated equal word', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-name-field-'));
  try {
    fs.writeFileSync(path.join(directory, 'UnrelatedDescriptor.tsx'), "const explanation = 'Vector'; export default () => <p>{explanation}</p>;");
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.unwrapped.some(item => item.source === 'Vector' && item.file.endsWith('UnrelatedDescriptor.tsx')));
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('all ten actual map regions have complete native display translations in all nineteen languages', () => {
  resetLocalizationFailures();
  try {
    assert.equal(galaxyRegions.length, 10);
    for (const locale of supportedLocaleCodes) for (const [name] of galaxyRegions) {
      assert.equal(inspectTranslation(locale, name).valid, true, `${locale}/${name}`);
      const translated = translate(locale, name);
      assert.ok(translated.trim());
      if (locale !== 'en') assert.notEqual(translated, name, `${locale}/${name}`);
    }
    assert.deepEqual(getLocalizationFailures(), []);
    const source = fs.readFileSync(new URL('../src/pages/GalaxySector.tsx', import.meta.url), 'utf8');
    assert.ok(source.includes('{t(name)}</h2>'));
    assert.equal(source.includes('{name}</h2>'), false);
  } finally { resetLocalizationFailures(); }
});

test('all mounted weapon names retain their full German source meaning as translated display keys', () => {
  const names = [...new Set(bossWeapons.flat().map(gun => gun.name))];
  assert.equal(names.length, 115);
  assert.equal(bossWeapons.flat().length, 392);
  resetLocalizationFailures();
  try {
    for (const locale of supportedLocaleCodes) for (const guns of bossWeapons) for (const gun of guns) {
      assert.equal(sourceLanguage(gun.name), 'de', gun.name);
      assert.equal(inspectTranslation(locale, gun.name).valid, true, `${locale}/${gun.name}`);
      assert.ok(translate(locale, gun.name).trim());
      if (locale !== 'de') assert.notEqual(translate(locale, gun.name), gun.name, `${locale}/${gun.name}`);
    }
    assert.deepEqual(getLocalizationFailures(), []);
    const source = fs.readFileSync(new URL('../src/pages/BossDossier.tsx', import.meta.url), 'utf8');
    assert.ok(source.includes('{t(gun.name)}'));
    assert.equal(source.includes('de ? gun.name'), false);
  } finally { resetLocalizationFailures(); }
});

test('verified inline locale tables retain domain provenance and do not create new English-only sources', () => {
  const report = buildLocalizationInventory();
  assert.deepEqual(report.localizedDataSources.map(entry => entry.id).sort(), ['startup:0', 'startup:1', 'startup:2', 'startup:3']);
  assert.ok(report.localizedDataSources.every(entry => entry.file === 'frontend/index.html'));
  assert.equal(report.unwrapped.some(entry => report.localizedDataSources.some(source => source.source === entry.source)), false);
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

for (const [name, file, content, sources] of [
  ['literal CSS generated content', 'unexpected.css', '.status::after { content: "Untranslated phase fixture"; }', ['Untranslated phase fixture']],
  ['escaped CSS and custom property content', 'escaped.css', String.raw`:root { --copy: '\50 HASED fixture'; } .status::after { content: var(--copy); }`, ['PHASED fixture']],
  ['CSS accessible alternative after a symbol', 'alternative.css', '.next::before { content: "›" / "Untranslated next fixture"; }', ['Untranslated next fixture']],
  ['SVG titles, descriptions and text', 'unexpected.svg', '<svg><title>SVG title fixture</title><desc>SVG description fixture</desc><text>SVG displayed fixture</text></svg>', ['SVG title fixture', 'SVG description fixture', 'SVG displayed fixture']],
  ['HTML text and accessibility attributes', 'unexpected.html', '<!doctype html><html><body><h1>HTML heading fixture</h1><input placeholder="HTML placeholder fixture"><img alt="HTML alt fixture"><iframe title="HTML frame fixture"></iframe></body></html>', ['HTML heading fixture', 'HTML placeholder fixture', 'HTML alt fixture', 'HTML frame fixture']],
  ['HTML metadata and optional-end-tag options', 'metadata.html', '<META name="description" content="Metadata fixture"><select><option>First option fixture<option>Second option fixture</select>', ['Metadata fixture', 'First option fixture', 'Second option fixture']],
  ['JavaScript Canvas methods and local aliases', 'drawing.js', 'const text = "Canvas fill fixture"; context.fillText(text,0,0); context["strokeText"]("Canvas stroke fixture",0,0);', ['Canvas fill fixture', 'Canvas stroke fixture']],
  ['TypeScript Canvas helper arguments', 'drawing-helper.ts', 'function renderLabel(position: number, caption: string) { ctx.fillText(caption,position,0); } renderLabel(0,"Canvas helper fixture");', ['Canvas helper fixture']],
  ['DOM assignments, fallback branches and inline scripts', 'inline.html', '<script>element.textContent="DOM inline fixture"; element.innerText=userLabel||"DOM fallback fixture";</script>', ['DOM inline fixture', 'DOM fallback fixture']],
  ['imperative DOM markup without technical tags or IDs', 'dom.mjs', String.raw`node.innerHTML="<p id=\"technical-node-id\">DOM markup fixture</p>"; node["textContent"]="DOM property fixture"; node.setAttribute("aria-label","DOM aria fixture");`, ['DOM markup fixture', 'DOM property fixture', 'DOM aria fixture']],
  ['generated CSS attribute and JSX variable sources', 'generated.tsx', String.raw`const caption="Generated CSS attribute fixture"; export default () => <p data-caption={caption} style={{"--generated-label":'"Generated CSS variable fixture"'}} />;`, ['Generated CSS attribute fixture', 'Generated CSS variable fixture']],
  ['Canvas template and concatenated copy', 'composed.ts', 'ctx.fillText(`Canvas score fixture: ${score}`,0,0); node.textContent="DOM score fixture: "+score;', ['Canvas score fixture: {value0}', 'DOM score fixture: {value0}']],
]) {
  test(`release blocks ${name} independently of filenames`, () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-visible-sink-'));
    try {
      fs.writeFileSync(path.join(directory, file), content);
      if (file === 'generated.tsx') fs.writeFileSync(path.join(directory, 'arbitrary.css'), '.a::after{content:attr(data-caption)}.b::after{content:var(--generated-label)}');
      const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
      for (const source of sources) {
        assert.ok(report.unwrapped.some(entry => entry.source === source), source);
        assert.ok(report.entries.some(entry => entry.source === source), source);
      }
      assert.equal(report.entries.some(entry => entry.source === 'technical-node-id'), false);
      assert.equal(report.releaseReady, false);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  });
}

test('localized asset contracts accept parameters and keep URLs, IDs, comments and user data outside copy', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-visible-positive-'));
  try {
    fs.writeFileSync(path.join(directory, 'valid.html'), `<!doctype html><html><head><script type="application/json">{"title":"Internal JSON fixture"}</script></head><body>
      <!-- Nonvisible comment fixture --><button id="internal-action" data-i18n="Play">Play</button>
      <span data-i18n="Boss {id}: {status}" data-i18n-params="{&quot;id&quot;:1,&quot;status&quot;:&quot;ready&quot;}">Boss 1: ready</span>
      <iframe title="Play" data-i18n-title="Play" src="/internal-route"></iframe><img src="https://example.test/asset.png" alt="">
      <style>.icon::before { content:url('https://example.test/icon.svg') } .label::after { content:attr(data-translated-label) }</style>
      <script>const {t:localize}=useLocale(); const label=localize('Play'); node.textContent=label; ctx.fillText(translate(locale,'Play'),0,0); node.innerText=user.name;</script>
    </body></html>`);
    fs.writeFileSync(path.join(directory, 'user.ts'), 'const caption="Unrelated shadowed internal fixture"; function show(caption: string) { node.textContent=caption; ctx.fillText(caption,0,0); }');
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.equal(report.unwrapped.some(entry => entry.file.includes('cryptoid-i18n-visible-positive-')), false);
    assert.equal(report.registryErrors.some(entry => entry.file?.includes('cryptoid-i18n-visible-positive-')), false);
    for (const source of ['Internal JSON fixture', 'Nonvisible comment fixture', 'internal-action', 'internal-route', 'Unrelated shadowed internal fixture']) assert.equal(report.entries.some(entry => entry.source === source), false, source);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

for (const [name, content, error] of [
  ['incorrect HTML fallback', '<p data-i18n="Play">Wrong visible text</p>', 'visible-html-fallback-mismatch'],
  ['missing HTML interpolation parameter', '<p data-i18n="Boss {id}: {status}" data-i18n-params="{&quot;id&quot;:1}">Boss 1: {status}</p>', 'visible-html-placeholder-contract'],
  ['invalid HTML parameter JSON', '<p data-i18n="Play" data-i18n-params="not-json">Play</p>', 'visible-html-parameters'],
  ['missing static no-JavaScript language', '<noscript><p lang="en" data-i18n-static="Play">Play</p></noscript>', 'visible-html-static-language-contract'],
  ['raw English in static French branch', `<noscript>${supportedLocaleCodes.map(locale => `<p lang="${locale === 'zh' ? 'zh-Hans' : locale}" data-i18n-static="Play">${locale === 'fr' ? 'Play' : translate(locale, 'Play')}</p>`).join('')}</noscript>`, 'visible-html-static-translation'],
]) {
  test(`release rejects ${name}`, () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-markup-contract-'));
    try {
      fs.writeFileSync(path.join(directory, 'contract.html'), content);
      const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
      assert.ok(report.registryErrors.some(entry => entry.type === error), error);
      assert.equal(report.releaseReady, false);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  });
}


test('CSS content follows custom properties across shipped stylesheets and inline HTML', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-css-import-'));
  try {
    fs.writeFileSync(path.join(directory, 'consumer.css'), '.status::after{content:var(--visible-caption)}');
    fs.writeFileSync(path.join(directory, 'tokens.css'), ':root{--visible-caption:var(--visible-copy);--internal-token:"Unrelated CSS fixture"}');
    fs.writeFileSync(path.join(directory, 'page.html'), '<style>:root{--visible-copy:"Cross-file CSS fixture"}</style>');
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.unwrapped.some(entry => entry.source === 'Cross-file CSS fixture'));
    assert.equal(report.entries.some(entry => entry.source === 'Unrelated CSS fixture'), false);
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});


test('independent review mutations cover generated HTML attributes, CSS setters and DOM accessibility properties', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-independent-visible-'));
  try {
    fs.writeFileSync(path.join(directory, 'review.html'), String.raw`<style>.caption::after{content:attr(data-caption)}.dynamic::after{content:var(--review-copy)}</style>
      <div class="caption" data-caption="Review HTML generated caption"></div><div class="dynamic"></div>
      <script>
        document.querySelector('.dynamic').style.setProperty('--review-copy', '\"Review imperative CSS caption\"');
        document.body.append(document.createTextNode('Review created text node'));
        document.body.insertAdjacentText('beforeend', 'Review inserted text node');
        const image=document.createElement('img'); image.alt='Review imperative image alternative'; document.body.append(image);
        const action=document.createElement('button'); action.ariaLabel='Review imperative accessible label'; document.body.append(action);
        document.body.append('Review appended plain text');
        function appendCaption(caption) { document.body.insertAdjacentText('beforeend', caption); } appendCaption('Review helper appended text');
        action.style.content='"Review direct style content"';
        action.style.setProperty('content','"Review style content setter"');
        action.style.cssText='color:red;content:"Review style declaration"';
      </script>`);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    for (const source of ['Review HTML generated caption', 'Review imperative CSS caption', 'Review created text node', 'Review inserted text node', 'Review imperative image alternative', 'Review imperative accessible label', 'Review appended plain text', 'Review helper appended text', 'Review direct style content', 'Review style content setter', 'Review style declaration']) {
      assert.ok(report.entries.some(entry => entry.source === source), source);
      assert.ok(report.unwrapped.some(entry => entry.source === source), source);
    }
    assert.equal(report.registryErrors.some(error => error.file?.includes('cryptoid-i18n-independent-visible-')), false);
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});


test('changed reviewed media blocks the integrated release gate without inflating translated text counts', () => {
  const report = buildLocalizationInventory({ buildOriginalMediaInventory: () => ({
    required: 360, checked: 360, verified: 359, translationCoverageExcluded: true, releaseReady: false,
    errors: [{ type: 'original-media-file-changed', file: 'frontend/public/cards/space/review-fixture.png', reviewRequired: true }],
  }) });
  assert.equal(report.originalMedia.verified, 359);
  assert.ok(report.registryErrors.some(error => error.type === 'original-media-file-changed'));
  assert.equal(report.releaseReady, false);
  assert.equal(report.combinedCoverage.en.required, report.entries.length + report.domainCoverage.entries.length);
});

test('called local and imported return paths resolve original copy while unused helpers stay internal', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-function-returns-'));
  try {
    fs.writeFileSync(path.join(directory, 'Copy.ts'), `
      export function named() { return 'Imported named return fixture.'; }
      export const arrow = () => 'Imported arrow return fixture.';
      export function wrapped() { return 'Imported translated return fixture.'; }
      export default function defaultCopy() { return 'Default exported return fixture.'; }
      export function unused() { return 'Unused internal return fixture.'; }
      export function select(id, { caption }) { return caption; }
      export function conditional(enabled) {
        if (enabled) return 'Selected return fixture.';
        return 'Excluded return fixture.';
      }
    `);
    fs.writeFileSync(path.join(directory, 'Barrel.ts'), "export { named as renamed, arrow, wrapped, select, conditional } from './Copy';");
    fs.writeFileSync(path.join(directory, 'Calls.tsx'), `import defaultCopy from './Copy';
      import { renamed, arrow, wrapped, select, conditional } from './Barrel';
      const local = () => 'Local raw return fixture.';
      const caption = 'Unrelated shadowed return fixture.';
      function User({ caption }) { return <p>{select('internal-route-id', { caption })}</p>; }
      export default () => <div>{renamed()}{arrow()}{local()}{defaultCopy()}{t(wrapped())}
        {select('internal-data-id', { caption: 'Selected parameter return fixture.', color: '#112233' })}
        {conditional(true)}</div>;
    `);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    const raw = ['Imported named return fixture.', 'Imported arrow return fixture.', 'Default exported return fixture.',
      'Local raw return fixture.', 'Selected parameter return fixture.', 'Selected return fixture.'];
    for (const source of raw) {
      assert.ok(report.entries.some(entry => entry.source === source), source);
      assert.ok(report.unwrapped.some(entry => entry.source === source), source);
    }
    assert.ok(report.entries.some(entry => entry.source === 'Imported translated return fixture.'));
    assert.equal(report.unwrapped.some(entry => entry.source === 'Imported translated return fixture.'), false);
    for (const source of ['Unused internal return fixture.', 'Unrelated shadowed return fixture.', 'Excluded return fixture.', 'internal-route-id', 'internal-data-id', '#112233'])
      assert.equal(report.entries.some(entry => entry.source === source), false, source);
    assert.ok(report.unwrapped.find(entry => entry.source === 'Imported named return fixture.').sourceFile.endsWith('/Copy.ts'));
    assert.equal(report.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('conditional table branches exclude replaced status values through indexed and mapped data', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-conditional-data-'));
  try {
    fs.writeFileSync(path.join(directory, 'Conditional.tsx'), `
      const states = { open: 'Visible open fixture.', done: 'Excluded replaced state fixture.' };
      export default ({ current }) => <div>
        {current === 'done' ? t('Done replacement fixture.') : t(states[current])}
        {Object.entries(states).map(([key, label]) => <p>{key === 'done' ? t('Done replacement fixture.') : t(label)}</p>)}
      </div>;
    `);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.entries.some(entry => entry.source === 'Visible open fixture.'));
    assert.ok(report.entries.some(entry => entry.source === 'Done replacement fixture.'));
    assert.equal(report.entries.some(entry => entry.source === 'Excluded replaced state fixture.'), false);
    assert.equal(report.entries.some(entry => entry.source === 'Fixed / implemented'), false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('domain adapters bind exact functions and reviewed source hashes rather than matching a helper name', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-i18n-domain-adapter-'));
  try {
    fs.writeFileSync(path.join(directory, 'Unregistered.tsx'), `
      function formatLives() { return 'Unregistered domain helper fixture.'; }
      export default () => <p>{formatLives()}</p>;
    `);
    const report = buildLocalizationInventory({ additionalSourceDirectories: [directory] });
    assert.ok(report.unwrapped.some(entry => entry.source === 'Unregistered domain helper fixture.'));
    assert.ok(report.localizedFunctionSources.some(entry => entry.declaration === 'formatLives' && entry.domainIds.length === 7));
    const changed = buildLocalizationInventory({ domainAdapterContracts: domainAdapterContract.adapters.map(adapter => ({
      ...adapter, sourceHash: adapter.declaration === 'formatLives' ? 'unreviewed-function-body-or-return' : adapter.sourceHash,
    })) });
    assert.ok(changed.registryErrors.some(error => error.type === 'domain-adapter-source-changed' && error.declaration === 'formatLives'));
    assert.equal(changed.releaseReady, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('localized sector titles preserve every canonical pass suffix and proper boss callsign in all 19 languages', () => {
  resetLocalizationFailures();
  try {
    for (const locale of supportedLocaleCodes) {
      for (const level of [1, 11, 21, 31, 41, 51, 61, 120, 121, 500, 1201]) {
        const source = sectorName(level), suffix = / \d+$/.exec(source)?.[0] ?? '';
        const title = suffix ? source.slice(0, -suffix.length) : source;
        assert.equal(localizedSectorName(locale, level), translate(locale, title) + suffix, `${locale}/${level}`);
      }
      for (const id of [1, 14, 50]) assert.equal(bossName(id, locale), bossName(id, 'en'));
      assert.equal(bossName(999, locale), `${translate(locale, 'Boss')} 999`);
    }
    assert.deepEqual(getLocalizationFailures(), []);
  } finally { resetLocalizationFailures(); }
});
