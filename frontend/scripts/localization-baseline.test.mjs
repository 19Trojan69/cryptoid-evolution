import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { materializePublishedTree, loadPublishedRuntime, strictResult } from './localization-baseline.mjs';
import { indexHistoricalVisibleSources, mainnetMetaSource, testnetMetaSource } from './localization-historical-visible-sources.mjs';
import { indexHistoricalDataSources, historicalDataVariants } from './localization-historical-data-sources.mjs';
import { identityException } from '../src/locales/validation.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = name => JSON.parse(gunzipSync(fs.readFileSync(path.join(root, `docs/localization-20261209/before/${name}`))).toString('utf8'));
const reports = ['mainnet','testnet'].map(network => read(`revalidated-${network}.json.gz`));
const find = (report, source) => report.entries.find(entry => entry.source === source);
const commit = 'ed587ca9e2722b29e0a3dd857363499b3fd078be';

test('historical resolver loads original catalog values, even though current completion is present', async () => {
  const snapshot = materializePublishedTree(commit);
  try {
    const runtime = await loadPublishedRuntime(snapshot);
    assert.equal(runtime.__baselineLocalizedValue('fr', 'Could not save. Please retry.'), undefined);
    assert.equal(runtime.translate('fr', 'Could not save. Please retry.'), 'Could not save. Please retry.');
    const currentPack = JSON.parse(fs.readFileSync(path.join(root, 'frontend/src/locales/completion/fr.json'), 'utf8'));
    assert.notEqual(currentPack['Could not save. Please retry.'], 'Could not save. Please retry.');
    assert.equal(runtime.domains('fr').shipNft.title, 'Ship NFTs');
    assert.equal(runtime.adminText('Spieler verwalten'), 'Spieler verwalten');
    const oldFile = snapshot.provenance.find(file => file.file === 'frontend/src/i18n.ts');
    const blob = execFileSync('git', ['rev-parse', `${commit}:frontend/src/i18n.ts`], { cwd: root, encoding: 'utf8' }).trim();
    assert.equal(oldFile.gitBlob, blob);
  } finally { fs.rmSync(snapshot.directory, { recursive: true, force: true }); }
});

for (const report of reports) {
  test(`${report.network}: all comparable IDs have 19 proved before/after results; excluded evidence never passes by absence`, () => {
    assert.equal(report.supportedLanguages.length, 19);
    assert.deepEqual(report.historicalLanguagePicker, report.supportedLanguages);
    assert.equal(report.errors.length, 0);
    assert.equal(report.methodology.currentTranslationsUsedForHistoricalValues, false);
    assert.equal(report.entries.length, report.currentSnapshot.required);
    assert.equal(new Set(report.entries.map(entry => entry.id)).size, report.entries.length);
    for (const entry of report.entries) {
      assert.ok(entry.source.trim());
      if (entry.scope === 'comparable') {
        assert.deepEqual(Object.keys(entry.before), report.supportedLanguages, entry.id);
        for (const locale of report.supportedLanguages) {
          assert.equal(typeof entry.before[locale].valid, 'boolean', `${entry.id}/${locale}`);
          assert.equal(typeof entry.after[locale].valid, 'boolean', `${entry.id}/${locale}`);
        }
      } else assert.deepEqual(entry.before, {}, entry.id);
    }
    for (const [locale, { before, after }] of Object.entries(report.comparableCoverage)) {
      assert.equal(before.required, report.scopes.comparable.count, locale);
      assert.equal(before.required, before.translated + before.failed, locale);
      assert.equal(after.required, before.required, locale);
    }
  });

  test(`${report.network}: forced German admin output fails English and French despite available catalogs`, () => {
    const entry = find(report, 'Admin-Zentrale');
    assert.equal(entry.before.de.valid, true);
    assert.equal(entry.before.en.catalogAvailable, true);
    for (const locale of ['en','fr','th','vi']) {
      assert.equal(entry.before[locale].valid, false);
      assert.equal(entry.before[locale].reason, 'foreign-render-path');
      assert.equal(entry.before[locale].value, entry.before.de.value);
    }
  });

  test(`${report.network}: original German terms remain valid native text and foreign for other locales`, () => {
    const entry = report.entries.find(entry => entry.id === 'legal:legal-004');
    assert.equal(entry.scope, 'comparable');
    assert.equal(entry.before.de.valid, true);
    assert.equal(entry.before.de.value, entry.source);
    for (const locale of ['en','fr','th','vi']) assert.equal(entry.before[locale].valid, false);
    const other = report.entries.filter(entry => entry.scope === 'other-network-document');
    assert.ok(other.length > 0);
    assert.ok(other.every(entry => entry.id.startsWith('legal:')));
  });

  test(`${report.network}: both shortened German privacy paragraphs are stale, not passed translations`, () => {
    for (const id of ['legal:legal-054', 'legal:legal-058']) {
      const entry = report.entries.find(entry => entry.id === id);
      assert.equal(entry.before.de.valid, false);
      assert.equal(entry.before.de.reason, 'stale-content');
      assert.ok(entry.evidence.reviewedGermanContentGap);
      assert.equal(entry.before.en.valid, true);
    }
  });

  test(`${report.network}: old ship fallback, chapter titles and raw NFT text fail all affected locales`, () => {
    const ship = report.entries.find(entry => entry.id === 'domain:shipNft.title');
    assert.equal(ship.before.fr.value, 'Ship NFTs');
    assert.equal(ship.before.fr.valid, false);
    assert.equal(ship.before.fr.explicit, false);
    for (const entry of report.entries.filter(entry => entry.scope === 'comparable' && ['storyTitles', 'nft'].includes(entry.domain))) {
      assert.equal(entry.before.en.valid, true, entry.id);
      for (const locale of report.supportedLanguages.filter(locale => locale !== 'en')) assert.equal(entry.before[locale].valid, false, `${entry.id}/${locale}`);
    }
  });

  test(`${report.network}: 789 cue units preserve valid subtitles and expose the original English Canvas path`, () => {
    assert.equal(report.historicalCanvasRoute.proved, true);
    assert.ok(report.historicalCanvasRoute.proof.every(row => row.present && row.line > 0));
    const cues = report.entries.filter(entry => entry.domain === 'subtitles' && entry.scope === 'comparable');
    assert.equal(cues.length, 789);
    for (const entry of cues) {
      assert.equal(entry.before.en.valid, true, entry.id);
      for (const locale of report.supportedLanguages.filter(locale => locale !== 'en')) {
        const row = entry.before[locale];
        assert.equal(row.valid, false, `${entry.id}/${locale}`);
        assert.equal(row.reason, 'foreign-canvas-render-path');
        assert.equal(row.catalogAvailable, true);
        assert.equal(row.variants[0].valid, true);
        assert.equal(row.variants[1].value, entry.source);
      }
    }
  });

  test(`${report.network}: deferred translated props and event state values are not raw visible literals`, () => {
    for (const source of ['Admin test mode: purchases and records are not saved.', 'Back to quick access', 'Connect your Pi account to see your saved loadout.', 'Requires Reinforced Hull', 'Game saved.']) {
      const entry = find(report, source);
      assert.equal(entry.before.de.valid, true, source);
      assert.ok(!entry.evidence.occurrences.some(row => row.mode === 'literal'), source);
    }
  });

  test(`${report.network}: conditional German/English hull paragraph uses the actual selected-language branch`, () => {
    const entry = find(report, 'This hull family is used by BOTH players and enemy fleets. Its silhouette does not identify allegiance; enemy stats depend on their own class and level.');
    assert.equal(entry.before.en.valid, true);
    assert.equal(entry.before.de.valid, true);
    assert.equal(entry.before.fr.valid, true);
    assert.match(entry.before.en.value, /^This hull family/u);
    assert.equal(entry.before.fr.mode, 'original-conditional-ship-runtime');
  });

  test(`${report.network}: 205 database records / 50 stories remain outside historical Git coverage`, () => {
    assert.equal(report.externalDatabaseSnapshot.recordCount, 205);
    assert.equal(report.externalDatabaseSnapshot.uniqueTexts, 50);
    assert.equal(report.externalDatabaseSnapshot.historicalCommitBinding, false);
    assert.equal(report.externalDatabaseSnapshot.historicalNetworkBinding, false);
    assert.equal(report.externalDatabaseSnapshot.referenceErrors.length, 0);
    assert.equal(report.scopes['external-snapshot'].count, 50);
    for (const entry of report.entries.filter(entry => entry.scope === 'external-snapshot')) {
      assert.equal(entry.evidence.rawRendererProved, true);
      assert.deepEqual(entry.before, {});
    }
  });
}

test('native original and documented identity rules do not permit foreign render paths', () => {
  const entry = { source: 'Bereit', language: 'de' };
  assert.equal(strictResult('de', entry, 'Bereit', { renderedLanguage: 'de' }).valid, true);
  assert.equal(strictResult('fr', entry, 'Bereit', { renderedLanguage: 'de' }).valid, false);
  assert.equal(strictResult('en', { source: 'EMP', language: 'en' }, 'EMP', { renderedLanguage: 'de' }).valid, true);
  assert.equal(strictResult('fr', { source: 'Stage {count}', language: 'en' }, 'Étape').reason, 'invalid-placeholders');
  assert.equal(strictResult('th', { source: 'Play', language: 'en' }, '').reason, 'empty');
  assert.equal(strictResult('vi', { source: 'Play', language: 'en' }, 'Play').reason, 'untranslated-copy');
});


for (const [network, sha, ownMeta, otherMeta] of [
  ['mainnet', 'ed587ca9e2722b29e0a3dd857363499b3fd078be', mainnetMetaSource, testnetMetaSource],
  ['testnet', 'cf6d644238d63ac3928d843165538bc13a0d67d0', testnetMetaSource, mainnetMetaSource],
]) {
  test(`${network}: all 30 newly inventoried visible units already existed in authenticated CSS/HTML`, () => {
    const snapshot = materializePublishedTree(sha);
    try {
      const result = indexHistoricalVisibleSources(snapshot);
      assert.deepEqual(result.errors, []);
      assert.equal([...result.entries.values()].filter(row => row.scope === 'comparable').length, 30);
      assert.equal(result.entries.get(ownMeta).scope, 'comparable');
      assert.equal(result.entries.get(otherMeta).scope, 'changed-source');
      const mobile = result.entries.get('Viewport size');
      assert.equal(mobile.variants[0].value, 'Ansichtsgröße');
      assert.equal(mobile.variants[0].renderedLanguage, 'de');
      assert.equal(strictResult('de', { source: 'Viewport size', language: 'en' }, mobile.variants[0].value, { ...mobile.variants[0], explicit: true }).valid, true);
      assert.equal(strictResult('fr', { source: 'Viewport size', language: 'en' }, mobile.variants[0].value, { ...mobile.variants[0], explicit: false }).reason, 'foreign-render-path');
      const size = result.entries.get('{width} × {height} · Short viewport');
      assert.equal(size.variants[0].value, '{width} × {height} · Niedrige Ansicht');
      assert.equal(size.evidence.occurrences[0].originalSource, '320 × 320 · Niedrige Ansicht');
      assert.deepEqual(size.evidence.occurrences[0].fixedParameters, { width: 320, height: 320 });
      assert.ok(result.entries.get('PHASED').evidence.occurrences.every(row => row.sink === 'css-content'));
      assert.ok(result.entries.get('This view could not be measured. Reload it and try again.').evidence.occurrences.every(row => row.sink === 'dom-text'));
      for (const row of result.entries.values()) if (row.scope === 'comparable') for (const occurrence of row.evidence.occurrences) {
        assert.match(occurrence.gitBlob, /^[a-f0-9]{40}$/u);
        assert.match(occurrence.sha256, /^[a-f0-9]{64}$/u);
        assert.ok(occurrence.line > 0);
        assert.ok(occurrence.originalSource.trim());
      }
      // Corrupting the materialized source cannot silently turn a lost alias into
      // an excluded/"new" unit, and the original Git objects remain untouched.
      fs.appendFileSync(path.join(snapshot.directory, 'frontend/src/index.css'), '\n.mutation::after{content:"Changed snapshot"}');
      const corrupt = indexHistoricalVisibleSources(snapshot);
      assert.ok(corrupt.errors.some(error => error.type === 'historical-visible-blob-mismatch'));
    } finally { fs.rmSync(snapshot.directory, { recursive: true, force: true }); }
  });
}

for (const [network, sha] of [
  ['mainnet', 'ed587ca9e2722b29e0a3dd857363499b3fd078be'],
  ['testnet', 'cf6d644238d63ac3928d843165538bc13a0d67d0'],
]) {
  test(`${network}: all 115 historical mounted names retain actual native names and non-native generic substitutions`, async () => {
    const snapshot = materializePublishedTree(sha);
    try {
      const result = indexHistoricalDataSources(snapshot), runtime = await loadPublishedRuntime(snapshot);
      assert.deepEqual(result.errors, []);
      assert.equal(result.entries.size, 145);
      const names = [...result.entries].filter(([, item]) => item.mountedKinds);
      assert.equal(names.length, 115);
      assert.equal(names.reduce((sum, [, item]) => sum + item.evidence.references.length, 0), 392);
      for (const [source, item] of names) {
        assert.ok(item.evidence.renderer.expression.includes('weaponLabels[gun.kind][1]'));
        assert.equal(item.evidence.nativeLanguage, 'de');
        for (const locale of Object.keys(runtime.languages)) {
          for (const { value, ...options } of historicalDataVariants(source, item, locale, runtime)) {
            const inspected = strictResult(locale, { source, language: 'de' }, value, options);
            if (locale === 'de') {
              assert.equal(inspected.valid, true, source);
              assert.equal(value, source);
            } else {
              assert.equal(value, runtime.translate(locale, options.catalogSource), `${source}/${locale}`);
              assert.equal(inspected.valid, false, `${source}/${locale}`);
              assert.equal(inspected.reason, 'incomplete-mounted-weapon-name');
            }
          }
        }
        for (const reference of item.evidence.references) {
          assert.match(reference.gitBlob, /^[a-f0-9]{40}$/u);
          assert.match(reference.sha256, /^[a-f0-9]{64}$/u);
          assert.ok(reference.boss >= 1 && reference.boss <= 50);
          assert.ok(reference.genericLabel.en.length > 0);
        }
      }
      const native = historicalDataVariants('Open dossier ↗', result.entries.get('Open dossier ↗'), 'de', runtime)[0];
      assert.equal(native.value, 'Feindakte öffnen ↗');
      assert.equal(native.mode, 'original-native-dossier-label');
      assert.equal(strictResult('de', { source: 'Open dossier ↗', language: 'en' }, native.value, native).valid, true);
      for (const locale of Object.keys(runtime.languages).filter(locale => locale !== 'de')) {
        const [item] = historicalDataVariants('Open dossier ↗', result.entries.get('Open dossier ↗'), locale, runtime);
        assert.equal(item.value, runtime.translate(locale, 'Open dossier ↗'));
      }
    } finally { fs.rmSync(snapshot.directory, { recursive: true, force: true }); }
  });

  test(`${network}: newly inventoried imported text and case-normalized classes preserve original raw render evidence`, () => {
    const snapshot = materializePublishedTree(sha);
    try {
      const result = indexHistoricalDataSources(snapshot);
      assert.deepEqual(result.errors, []);
      const raw = [...result.entries].filter(([, item]) => item.variants);
      assert.equal(raw.length, 27);
      for (const [source, item] of raw) {
        assert.equal(item.scope, 'comparable');
        assert.equal(item.evidence.method, 'verified-original-raw-data-renderer');
        for (const locale of Object.keys(reports[0].comparableCoverage)) {
          const [{ value, ...options }] = historicalDataVariants(source, item, locale, {});
          assert.equal(strictResult(locale, { source, language: 'en' }, value, options).valid,
            locale === 'en' || Boolean(identityException(locale, source, value)), `${source}/${locale}`);
        }
      }
      for (const [source, original] of [['Light','light'],['Medium','medium'],['Heavy','heavy'],['Elite','elite']]) {
        const item = result.entries.get(source);
        assert.equal(item.variants[0].value, original);
        assert.ok(item.evidence.occurrences[0].note.includes('not newly introduced UI'));
      }
      for (const source of ['Genesis Sector','Final Singularity','Retro Mini Game','Retro Mini Games','Retro Games Sticker Album','Metallic Edition','Victory Edition','Holo Edition']) {
        assert.equal(result.entries.get(source).variants[0].value, source);
      }
      for (const source of ['GENESIS BELT','CRYSTAL CHAIN','MEME NEBULA','DARK LEDGER','MAINNET CORE','QUANTUM VAULT']) {
        assert.equal(result.entries.get(source).variants[0].value, source);
        assert.ok(result.entries.get(source).evidence.occurrences[0].renderer.functionReturn.expression.includes('pass + 1'));
      }
      for (const source of ['Mainnet','Testnet']) {
        const item = result.entries.get(source);
        assert.equal(item.networkIdentifier, source.toLowerCase());
        assert.equal(item.evidence.method, 'verified-original-network-identifier');
        for (const locale of Object.keys(reports[0].comparableCoverage)) {
          const [variant] = historicalDataVariants(source, item, locale, {});
          assert.equal(variant.value, source.toLowerCase());
          assert.ok(variant.historicalIdentity.includes('language-neutral'));
          assert.equal(strictResult(locale, { source, language: 'en' }, variant.value, variant).valid, true);
        }
      }
    } finally { fs.rmSync(snapshot.directory, { recursive: true, force: true }); }
  });

  test(`${network}: changed historical data bytes and an unrecognized name renderer fail the reconstruction`, () => {
    const snapshot = materializePublishedTree(sha);
    try {
      const file = 'frontend/src/pages/BossDossier.tsx', absolute = path.join(snapshot.directory, file);
      const original = fs.readFileSync(absolute, 'utf8');
      const changed = original.replace('de ? gun.name : t(weaponLabels[gun.kind][1])', 't(gun.name)');
      assert.notEqual(changed, original);
      fs.writeFileSync(absolute, changed);
      assert.ok(indexHistoricalDataSources(snapshot).errors.some(error => error.type === 'historical-data-blob-mismatch' && error.file === file));
      // Synthetic fixture metadata proves the separate AST contract check too;
      // no Git object or published tree is ever modified by this negative test.
      const bytes = Buffer.from(changed), row = snapshot.provenance.find(value => value.file === file);
      row.sha256 = createHash('sha256').update(bytes).digest('hex');
      row.gitBlob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
      const result = indexHistoricalDataSources(snapshot);
      assert.ok(result.errors.some(error => error.type === 'historical-data-render-contract' && error.file === file));
      assert.equal([...result.entries.values()].filter(item => item.mountedKinds).length, 0);
    } finally { fs.rmSync(snapshot.directory, { recursive: true, force: true }); }
  });
}
