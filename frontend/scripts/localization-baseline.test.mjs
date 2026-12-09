import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { materializePublishedTree, loadPublishedRuntime, strictResult } from './localization-baseline.mjs';
import { indexHistoricalVisibleSources, mainnetMetaSource, testnetMetaSource } from './localization-historical-visible-sources.mjs';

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
    const entry = find(report, 'Diese Baureihe wird von Spielern UND gegnerischen Flotten eingesetzt. Die Silhouette verrät keine Zugehörigkeit; Gegnerwerte richten sich nach ihrer eigenen Klasse und dem Level.');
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
