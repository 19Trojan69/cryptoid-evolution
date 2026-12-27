import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildDomainInventory } from './localization-domains.mjs';
import { supportedLocaleCodes } from '../src/locales/config.ts';

const defaultRoot = fileURLToPath(new URL('../../', import.meta.url));
export const originalMediaContractPath = 'frontend/scripts/original-media-contract.json';
const audioReviewPath = 'docs/localization-20261209/media-inventory.json';
const rasterReviewPath = 'docs/localization-20261209/after/media-raster-review.json';
export const originalRasterRoots = Object.freeze({
  ship: 'backend/ship-nft-previews',
  retro: 'backend/retro-nft-previews',
  space: 'frontend/public/cards/space',
});
const rasterExtension = /\.(?:png|webp|jpe?g|avif|gif|bmp|tiff?|ico|heic|heif|jp2)$/i;
const sameSet = (a, b) => Array.isArray(a) && Array.isArray(b)
  && JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const gitBlobHash = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

/** List only the three reviewed public/non-private raster trees, including new files. */
export function listOriginalRasterFiles(root) {
  const files = [];
  const walk = directory => {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      const file = `${directory}/${entry.name}`;
      if (entry.isSymbolicLink()) throw new Error(`Media review does not follow symbolic links: ${file}`);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && rasterExtension.test(entry.name)) files.push(file);
    }
  };
  for (const directory of Object.values(originalRasterRoots)) walk(directory);
  return files.sort();
}

/**
 * Check reviewed bytes, exact raster membership and active audio references.
 * This is not translation coverage. A changed asset must receive a fresh review
 * and explicit contract update; the checker never writes files or accepts a
 * whole directory as an original-language exemption. Injected readers are used
 * only by negative tests; private/encrypted premium assets are outside scope.
 */
export function buildOriginalMediaInventory({ root = defaultRoot, domainMedia, readFile = fs.readFileSync,
  listRasterFiles = listOriginalRasterFiles } = {}) {
  root = path.resolve(root);
  const errors = [], files = [];
  const fail = (type, file, details = {}) => errors.push({ type, file, reviewRequired: true, ...details });
  const json = file => {
    try { return JSON.parse(readFile(path.join(root, file), 'utf8')); }
    catch (error) { fail('original-media-evidence-unavailable', file, { reason: String(error.code ?? error.message) }); return null; }
  };
  const contract = json(originalMediaContractPath);
  const audioReview = json(audioReviewPath), rasterReview = json(rasterReviewPath);
  const entries = Array.isArray(contract?.entries) ? contract.entries : [];
  if (contract?.schemaVersion !== 1 || !entries.length
    || JSON.stringify(contract?.rasterRoots) !== JSON.stringify(originalRasterRoots)
    || contract?.reviews?.audio !== audioReviewPath || contract?.reviews?.raster !== rasterReviewPath)
    fail('original-media-contract-invalid', originalMediaContractPath);
  const audioEntries = entries.filter(entry => entry.kind === 'audio');
  const rasterEntries = entries.filter(entry => entry.kind === 'raster');
  for (const [kind, subset] of [['audio', audioEntries], ['raster', rasterEntries]])
    if (contract?.expectedCounts?.[kind] !== subset.length)
      fail('original-media-contract-count', originalMediaContractPath, { kind, expected: contract?.expectedCounts?.[kind], actual: subset.length });
  const reviewedAudio = new Map(), reviewedRaster = new Map();
  if (!Array.isArray(audioReview?.audio)) fail('original-media-audio-review-invalid', audioReviewPath);
  for (const item of Array.isArray(audioReview?.audio) ? audioReview.audio : []) {
    if (reviewedAudio.has(item.path)) fail('original-media-duplicate-review', item.path);
    reviewedAudio.set(item.path, item);
  }
  for (const [group, definition] of Object.entries(rasterReview?.groups ?? {})) {
    if (!(group in originalRasterRoots) || !Array.isArray(definition?.entries) || definition.count !== definition.entries.length) {
      fail('original-media-raster-review-group', rasterReviewPath, { group });
      continue;
    }
    for (const item of definition.entries) {
      if (reviewedRaster.has(item.path)) fail('original-media-duplicate-review', item.path);
      reviewedRaster.set(item.path, { ...item, group });
    }
  }
  if (!sameSet([...reviewedAudio.keys()], audioEntries.map(entry => entry.path)))
    fail('original-media-audio-review-membership', audioReviewPath);
  if (!sameSet([...reviewedRaster.keys()], rasterEntries.map(entry => entry.path)))
    fail('original-media-raster-review-membership', rasterReviewPath);
  const seen = new Set();
  for (const entry of entries) {
    const file = entry.path;
    // Only reviewed Slate 068 uses PCM16 WAV to retain the existing quality gate.
    // Every other scene still requires its exact reviewed MP3 path and bytes.
    const safePath = typeof file === 'string' && file === path.posix.normalize(file) && !file.includes('\\')
      && (entry.kind === 'audio' ? (/^frontend\/public\/story\/(?:[\w-]+\/)*[\w-]+\.mp3$/.test(file)
        || (entry.scene === 'valdrek-outro' && file === 'frontend/public/story/suno-block05-20261217/level-23-outro.wav'))
        : entry.kind === 'raster' && Object.values(originalRasterRoots).some(directory => file.startsWith(`${directory}/`)) && rasterExtension.test(file));
    if (!safePath) { fail('original-media-outside-reviewed-scope', file); continue; }
    if (seen.has(file)) { fail('original-media-duplicate-contract-path', file); continue; }
    seen.add(file);
    if (!/^[a-f\d]{40}$/.test(entry.gitBlob) || !/^[a-f\d]{64}$/.test(entry.sha256)
      || typeof entry.reason !== 'string' || !entry.reason.trim()) { fail('original-media-entry-invalid', file); continue; }
    const review = (entry.kind === 'audio' ? reviewedAudio : reviewedRaster).get(file);
    const validReview = entry.kind === 'audio'
      ? review?.scene === entry.scene && review?.originalLanguage === 'en' && review?.translatedRecording === false
        && review?.localizedCaptions === true && entry.classification === 'original-english-narration' && entry.originalLanguage === 'en'
      : review?.group === entry.group && entry.originalLanguage === review?.visualReview?.observedEmbeddedLanguage
        && [null, 'en'].includes(entry.originalLanguage)
        && entry.classification === (entry.originalLanguage === 'en' ? 'original-english-card-artwork' : 'no-visible-language-copy-found-at-reviewed-scale')
        && typeof review?.visualReview?.finding === 'string' && entry.reason.startsWith(review.visualReview.finding)
        && review?.ocrExitCode === 0 && review?.visualReview?.standaloneOcrGuarantee === false;
    if (!validReview || review?.gitBlob !== entry.gitBlob || entry.review !== (entry.kind === 'audio' ? audioReviewPath : rasterReviewPath))
      fail('original-media-review-binding-changed', file);
    try {
      const stat = fs.lstatSync(path.join(root, file));
      if (!stat.isFile() || stat.isSymbolicLink()) { fail('original-media-not-regular-file', file); continue; }
      const bytes = readFile(path.join(root, file));
      if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) throw new Error('Expected binary file bytes');
      const actualSha256 = sha256(bytes), actualGitBlob = gitBlobHash(bytes);
      const verified = actualSha256 === entry.sha256 && actualGitBlob === entry.gitBlob;
      files.push({ kind: entry.kind, path: file, classification: entry.classification, originalLanguage: entry.originalLanguage,
        gitBlob: actualGitBlob, sha256: actualSha256, verified });
      if (!verified) fail('original-media-file-changed', file, { expectedGitBlob: entry.gitBlob, actualGitBlob, expectedSha256: entry.sha256, actualSha256 });
    } catch (error) { fail('original-media-file-unavailable', file, { reason: String(error.code ?? error.message) }); }
  }
  try {
    const actualRaster = listRasterFiles(root), expectedRaster = rasterEntries.map(entry => entry.path);
    for (const file of actualRaster) if (!expectedRaster.includes(file)) fail('original-media-raster-unreviewed', file);
    for (const file of expectedRaster) if (!actualRaster.includes(file)) fail('original-media-raster-missing', file);
    if (new Set(actualRaster).size !== actualRaster.length) fail('original-media-raster-list-duplicate', originalMediaContractPath);
  } catch (error) { fail('original-media-raster-list-unavailable', originalMediaContractPath, { reason: String(error.code ?? error.message) }); }
  if (domainMedia === undefined) {
    try { domainMedia = buildDomainInventory({ projectRoot: root, checkRevisions: false }).media; }
    catch (error) { fail('original-media-active-audio-unavailable', originalMediaContractPath, { reason: String(error.message) }); }
  }
  if (!Array.isArray(domainMedia)) fail('original-media-active-audio-unavailable', originalMediaContractPath);
  const activeAudio = (Array.isArray(domainMedia) ? domainMedia : []).filter(item => item.type === 'original-narration');
  const activeKeys = activeAudio.map(item => `${item.id}\0${item.file}`);
  const expectedKeys = audioEntries.map(entry => `original-cinematic:${entry.scene}\0${entry.path}`);
  if (!sameSet(activeKeys, expectedKeys)) fail('original-media-active-audio-changed', originalMediaContractPath, {
    unreviewed: activeAudio.filter((_, i) => !expectedKeys.includes(activeKeys[i])).map(item => ({ id: item.id, file: item.file })),
    removed: audioEntries.filter((_, i) => !activeKeys.includes(expectedKeys[i])).map(entry => ({ scene: entry.scene, file: entry.path })),
  });
  for (const item of activeAudio) if (item.language !== 'en'
    || !sameSet(item.localizedSubtitles, supportedLocaleCodes) || !sameSet(item.localizedCrawl, supportedLocaleCodes)
    || !sameSet(item.localizedSlates, supportedLocaleCodes)) fail('original-media-localized-alternative-changed', item.file);
  return { schemaVersion: 1, contract: originalMediaContractPath, translationCoverageExcluded: true,
    required: entries.length, checked: files.length, verified: files.filter(file => file.verified).length,
    counts: { audio: audioEntries.length, raster: rasterEntries.length,
      originalEnglishRaster: rasterEntries.filter(entry => entry.originalLanguage === 'en').length,
      noLanguageCopyFoundAtReviewedScale: rasterEntries.filter(entry => entry.originalLanguage === null).length },
    rasterRoots: originalRasterRoots, files, errors, releaseReady: errors.length === 0 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = buildOriginalMediaInventory();
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`Original media: ${report.verified}/${report.required} reviewed files verified; ready: ${report.releaseReady}`);
    for (const error of report.errors) console.error(JSON.stringify(error));
  }
  if (!report.releaseReady) process.exitCode = 1;
}
