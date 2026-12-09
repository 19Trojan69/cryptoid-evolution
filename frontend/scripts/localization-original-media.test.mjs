import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { buildDomainInventory } from './localization-domains.mjs';
import { buildOriginalMediaInventory, listOriginalRasterFiles, originalMediaContractPath, gitBlobHash } from './localization-original-media.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const contract = JSON.parse(fs.readFileSync(path.join(root, originalMediaContractPath), 'utf8'));
const domainMedia = buildDomainInventory({ projectRoot: root, checkRevisions: false }).media;
const audio = contract.entries.find(entry => entry.kind === 'audio');
const raster = contract.entries.find(entry => entry.kind === 'raster');
const check = options => buildOriginalMediaInventory({ root, domainMedia, ...options });
const withFile = (file, read) => (absolute, encoding) => path.relative(root, absolute).split(path.sep).join('/') === file
  ? read(absolute, encoding) : fs.readFileSync(absolute, encoding);
const requiresReview = (report, type, file) => {
  assert.equal(report.releaseReady, false);
  assert.ok(report.errors.some(error => error.type === type && (!file || error.file === file) && error.reviewRequired),
    `${type}: ${JSON.stringify(report.errors)}`);
};

test('all 150 active narrations and all 210 reviewed raster assets match actual bytes and review evidence', () => {
  const report = check();
  assert.deepEqual(report.errors, []);
  assert.equal(report.releaseReady, true);
  assert.equal(report.required, 360);
  assert.equal(report.checked, 360);
  assert.equal(report.verified, 360);
  assert.deepEqual(report.counts, { audio: 150, raster: 210, originalEnglishRaster: 60, noLanguageCopyFoundAtReviewedScale: 150 });
  assert.equal(report.translationCoverageExcluded, true, 'Original media must never raise translated-text coverage');
});

for (const entry of [audio, raster]) {
  test(`changed ${entry.kind} bytes require review through the injected reader without modifying an original file`, () => {
    const report = check({ readFile: withFile(entry.path, absolute => Buffer.concat([fs.readFileSync(absolute), Buffer.from('changed-test-byte')])) });
    requiresReview(report, 'original-media-file-changed', entry.path);
    assert.equal(report.verified, 359);
  });
  test(`a missing ${entry.kind} file blocks release instead of silently omitting media`, () => {
    const report = check({ readFile: withFile(entry.path, () => { throw Object.assign(new Error('Injected missing file'), { code: 'ENOENT' }); }) });
    requiresReview(report, 'original-media-file-unavailable', entry.path);
    assert.equal(report.checked, 359);
  });
}

test('an additional raster file has no inherited directory exemption', () => {
  const added = 'backend/retro-nft-previews/unreviewed-new-card.webp';
  const report = check({ listRasterFiles: root => [...listOriginalRasterFiles(root), added] });
  requiresReview(report, 'original-media-raster-unreviewed', added);
});

test('changing an active scene audio reference requires a new exact-file review', () => {
  const changed = domainMedia.map(item => item.id === `original-cinematic:${audio.scene}`
    ? { ...item, file: 'frontend/public/story/unreviewed-narration.mp3' } : item);
  const report = check({ domainMedia: changed });
  requiresReview(report, 'original-media-active-audio-changed');
  const error = report.errors.find(error => error.type === 'original-media-active-audio-changed');
  assert.deepEqual(error.unreviewed, [{ id: `original-cinematic:${audio.scene}`, file: 'frontend/public/story/unreviewed-narration.mp3' }]);
  assert.deepEqual(error.removed, [{ scene: audio.scene, file: audio.path }]);
});

test('original narration cannot retain its exception after losing a localized alternative', () => {
  const changed = domainMedia.map(item => item.id === `original-cinematic:${audio.scene}`
    ? { ...item, localizedCrawl: item.localizedCrawl.filter(locale => locale !== 'th') } : item);
  requiresReview(check({ domainMedia: changed }), 'original-media-localized-alternative-changed', audio.path);
});

test('updating a file hash alone cannot reuse an earlier visual review', () => {
  const bytes = Buffer.concat([fs.readFileSync(path.join(root, raster.path)), Buffer.from('changed-review-test-byte')]);
  const edited = structuredClone(contract);
  Object.assign(edited.entries.find(entry => entry.path === raster.path), {
    gitBlob: gitBlobHash(bytes), sha256: createHash('sha256').update(bytes).digest('hex'),
  });
  const readFile = withFile(originalMediaContractPath, () => JSON.stringify(edited));
  const report = check({ readFile: (absolute, encoding) => path.relative(root, absolute).split(path.sep).join('/') === raster.path
    ? bytes : readFile(absolute, encoding) });
  requiresReview(report, 'original-media-review-binding-changed', raster.path);
  assert.equal(report.verified, 360, 'Matching bytes are insufficient without matching review evidence');
});

test('the contract cannot expand into private premium artwork and does not read such paths', () => {
  const edited = structuredClone(contract), privatePath = 'backend/premium-boss-nft-previews/private-card.webp';
  edited.entries.push({ ...raster, path: privatePath }); edited.expectedCounts.raster++;
  let privateRead = false;
  const reader = withFile(originalMediaContractPath, () => JSON.stringify(edited));
  const report = check({ readFile: (absolute, encoding) => {
    if (absolute.includes('premium-boss-nft-previews')) { privateRead = true; throw new Error('Forbidden private read'); }
    return reader(absolute, encoding);
  } });
  requiresReview(report, 'original-media-outside-reviewed-scope', privatePath);
  assert.equal(privateRead, false);
});
