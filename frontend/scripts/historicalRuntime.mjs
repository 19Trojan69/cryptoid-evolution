import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { restoreLocalizationPresentationChanges } from './localizationPresentationReviewedChanges.mjs';

const root = new URL('./fixtures/historical-runtime/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));
const cache = new Map();

// These are immutable Git blobs from the releases named in the manifest, never
// generated from the implementation under test. Keep regression runs offline:
// old local-only commit IDs need not remain fetchable for a negative control.
export function historicalRuntimeSource(baseline, file) {
  const entry = manifest.baselines[baseline]?.files[file];
  assert.ok(entry, `Missing historical runtime fixture: ${baseline}/${file}`);
  const key = `${baseline}/${file}`;
  if (!cache.has(key)) {
    const bytes = readFileSync(new URL(entry.fixture, root));
    assert.equal(bytes.length, entry.bytes, `Historical byte length changed: ${key}`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256,
      `Historical SHA-256 changed: ${key}`);
    assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'), entry.gitBlob,
      `Historical Git blob changed: ${key}`);
    cache.set(key, bytes.toString('utf8'));
  }
  return cache.get(key);
}

export const historicalRuntimeTree = baseline => manifest.baselines[baseline]?.tree;

// The October audit proves the historical change using its original two trees.
// Later authorized releases legitimately changed GamePage. Preserve today's
// complete controller against the actual December production release as well.
// Only the individually reviewed localization hunks may differ from that blob.
export function assertPublishedRuntimePreserved(file, source) {
  const current = source ?? readFileSync(new URL(`../src/pages/${file}`, import.meta.url), 'utf8');
  const normalized = file === 'GamePage.tsx' ? restoreLocalizationPresentationChanges(current) : current;
  assert.equal(normalized, historicalRuntimeSource('published-december', file),
    `${file} changed outside the reviewed localization presentation`);
}
