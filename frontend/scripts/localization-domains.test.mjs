import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { buildDomainInventory } from './localization-domains.mjs';
import { supportedLocaleCodes } from '../src/locales/config.ts';

const digest = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value ?? null)).digest('hex');
const baseline = buildDomainInventory({ checkRevisions: false });
const revisions = Object.fromEntries(baseline.entries.map(entry => [entry.id, {
  sourceHash: entry.sourceHash,
  targetHashes: Object.fromEntries(supportedLocaleCodes.map(locale => [locale, digest(entry.values[locale])])),
}]));
const jsonReader = (suffix, mutate) => (file, encoding) => {
  const raw = fs.readFileSync(file, encoding);
  if (!String(file).endsWith(suffix)) return raw;
  const value = JSON.parse(raw);
  mutate(value);
  return JSON.stringify(value);
};

test('all declared legal, NFT, subtitle, startup and feature sources have valid targets in all nineteen locales', () => {
  assert.deepEqual(baseline.errors, []);
  assert.equal(baseline.releaseReady, true);
  assert.deepEqual(Object.keys(baseline.coverage), [...supportedLocaleCodes]);
  for (const [locale, row] of Object.entries(baseline.coverage)) {
    assert.equal(row.translated, row.required, locale);
    assert.equal(row.percent, 100, locale);
  }
  const report = buildDomainInventory({ revisionsOverride: revisions });
  assert.equal(report.releaseReady, true);
});

test('missing French legal text blocks the domain release', () => {
  const report = buildDomainInventory({ checkRevisions: false,
    readSource: jsonReader('/locales/legal/fr.json', value => { delete value.translations['legal-000']; }),
  });
  assert.ok(report.coverage.fr.missing.includes('legal:legal-000'));
  assert.ok(report.errors.some(error => error.type === 'legal-paragraph-ids' && error.locale === 'fr'));
  assert.equal(report.releaseReady, false);
});

test('missing Thai NFT description blocks the domain release', () => {
  const report = buildDomainInventory({ checkRevisions: false,
    readSource: jsonReader('/locales/nft/th.json', value => { delete value.translations['nft-000']; }),
  });
  assert.ok(report.coverage.th.missing.includes('nft:nft-000'));
  assert.ok(report.errors.some(error => error.type === 'nft-text-ids' && error.locale === 'th'));
  assert.equal(report.releaseReady, false);
});

test('a missing startup locale cannot silently fall back to English', () => {
  const report = buildDomainInventory({ checkRevisions: false, readSource(file, encoding) {
    const raw = fs.readFileSync(file, encoding);
    return String(file).endsWith('/frontend/index.html') ? raw.replace(/^\s*th: \[[^\n]*\],?\n/m, '') : raw;
  } });
  assert.ok(report.errors.some(error => error.type === 'startup-language-contract'));
  assert.deepEqual(report.coverage.th.missing.filter(id => id.startsWith('startup:')), ['startup:0', 'startup:1', 'startup:2', 'startup:3']);
  assert.equal(report.releaseReady, false);
});

test('changed English source behind a stable startup key invalidates all target revisions', () => {
  const original = baseline.entries.find(entry => entry.id === 'startup:0').source;
  const report = buildDomainInventory({ revisionsOverride: revisions, readSource(file, encoding) {
    const raw = fs.readFileSync(file, encoding);
    return String(file).endsWith('/frontend/index.html') ? raw.replace(JSON.stringify(original), JSON.stringify(original + ' Source revision test.')) : raw;
  } });
  for (const locale of supportedLocaleCodes) assert.ok(report.coverage[locale].staleSources.includes('startup:0'), locale);
  assert.equal(report.releaseReady, false);
});

test('an unreadable subtitle file is an explicit release failure with its locale and path', () => {
  const report = buildDomainInventory({ checkRevisions: false, readSource(file, encoding) {
    if (String(file).endsWith('/subtitles/vi.json')) throw new Error('Simulated chunk read failure');
    return fs.readFileSync(file, encoding);
  } });
  assert.deepEqual(report.coverage.vi.loadErrors, ['subtitles:vi']);
  assert.ok(report.errors.some(error => error.type === 'subtitle-file-load' && error.locale === 'vi'));
  assert.equal(report.releaseReady, false);
});

test('a translated NFT description cannot be replaced by its English original', () => {
  const original = baseline.entries.find(entry => entry.id === 'nft:nft-000').source;
  const report = buildDomainInventory({ checkRevisions: false,
    readSource: jsonReader('/locales/nft/vi.json', value => { value.translations['nft-000'] = original; }),
  });
  assert.ok(report.coverage.vi.untranslatedCopies.includes('nft:nft-000'));
  assert.equal(report.releaseReady, false);
});

test('edited translation evidence must be explicitly recorded after review', () => {
  const report = buildDomainInventory({ revisionsOverride: revisions,
    readSource: jsonReader('/locales/nft/fr.json', value => { value.translations['nft-000'] += ' Révision de test.'; }),
  });
  assert.ok(report.coverage.fr.staleSources.includes('nft:nft-000'));
  assert.equal(report.releaseReady, false);
});


test('a missing localized chapter title blocks the domain release', () => {
  const report = buildDomainInventory({ checkRevisions: false,
    readSource: jsonReader('/locales/storyTitles/fr.json', value => { delete value.entries['chapter-000']; }),
  });
  assert.ok(report.coverage.fr.missing.includes('storyTitle:chapter-000'));
  assert.ok(report.errors.some(error => error.type === 'story-title-ids' && error.locale === 'fr'));
  assert.equal(report.releaseReady, false);
});
