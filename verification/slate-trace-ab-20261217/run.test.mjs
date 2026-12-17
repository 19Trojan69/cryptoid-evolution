import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { verifyReport, applyOverlay, requireDependencyPreparation } from './run.mjs';
import { traceCollectorPolicies } from './overlay/frontend/scripts/localization-browser-stall-diagnostic.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const sha = data => createHash('sha256').update(data).digest('hex');
const commit = 'a'.repeat(40), policyName = 'timeline-32m-8s';
const time = index => new Date(1700000000000 + index * 100).toISOString();
function settlement() {
  const state = { visibilityState: 'visible', hidden: false, hasFocus: true, sameDocument: true, timeOrigin: 1500000000 };
  return { callbackBudget: 32, frames: [1, 2].map(timestamp => ({ ...state, timestamp, before: { ...state } })),
    attempts: [{}, {}], documentIdentity: { method: 'retained-document-reference/current-page-context', acquired: true,
      disposeRequested: true, disposed: true, fonts: { before: true, after: true }, transitions: { before: true, after: true } } };
}
// Synthetic bounded receipts only exercise rejection logic. They are never native evidence.
function fixture(profile = policyName) {
  const views = ['home', 'game', 'guide', 'galaxy', 'ship', 'card-boss', 'card-ship', 'dossier', 'nft', 'nft-platinum', 'nft-diamond', 'cloaked', 'legal-terms', 'legal-terms-page', 'legal-privacy', 'settings', 'admin-receipts-list-mainnet', 'admin-receipts-list-testnet', 'admin-receipts-list-unknown', 'admin-checks', 'admin-scenes', 'story-campaign', 'story-boss', 'standalone-mobile', 'standalone-galaxy'];
  const policy = traceCollectorPolicies[profile];
  const trace = { requested: true, enabled: true, started: true, discarded: true, saved: false, compressedBytes: 0,
    stopReason: 'scan-complete', dataLossOccurred: false, completionReceipt: { dataLossOccurred: false, streamProvided: true },
    categories: [...policy.categories], bufferKiB: policy.bufferKiB, flushBudgetMs: policy.flushMs, maxTraceBytes: 16 * 1024 * 1024,
    flushElapsedMs: 500, bufferUsage: { reportingIntervalMs: 1000, samples: 2, peakPercentFull: 0.1 },
    startedAt: time(0), stopRequestedAt: time(8), completedAt: time(9) };
  const traceCoverage = { clock: 'host-ISO-diagnostic-only', nativeTraceStartedAt: time(0), nativeStartSettledAt: time(1),
    firstLayoutAt: time(2), lastLayoutAt: time(3), lastLayoutFinishedAt: time(4), lastPhaseAt: time(5),
    localeChecksCompletedAt: time(6), finishRequestedAt: time(7), finishedAt: time(10),
    layoutCallsStarted: views.length, layoutCallsCompleted: views.length, layoutCallsFailed: 0 };
  return { sourceCommit: commit, network: 'testnet', engine: 'chromium', mode: 'smoke', profileFilter: 'desktop', expectedCases: 1,
    languages: ['en'], profiles: [{ name: 'desktop', viewport: { width: 1365, height: 900 }, isMobile: false, hasTouch: false }],
    passed: true, profileMatrixPassed: false, all19LanguageMatrixPassed: false, errors: [], originalFontFailures: [],
    originalFontEvidenceErrors: [], productionWebFontMetricsVerified: true,
    negativeTests: ['retained-native-document-rejects-navigation-disposal-context-and-identity-change',
      'ancestor-clipping-detected-with-visible-and-native-scroll-positive-controls',
      'aria-hidden-prose-still-fails-with-binary-and-zero-area-label-positive-controls',
      'glyph-clipping-detected-with-empty-pseudo-decoration-positive-control',
      'content-visibility-auto-preserves-visible-glyph-coverage',
      'collection-file-unavailable-no-English-fallback-and-retry',
      'traditional-Chinese-is-not-Simplified-support'].map(name => ({ name, passed: true, evidence: { positive: { settlement: settlement() } } })),
    cases: [{ locale: 'en', profile: 'desktop', passed: true, pageErrors: [], failures: [], lifecycle: { passed: true, failures: [], elapsedMs: 45000 },
      fonts: Array.from({ length: 4 }, () => ({ loaded: true })), checks: Array(23).fill('synthetic-only'),
      layouts: views.map(view => ({ view, issues: [], documentIdentity: { sameDocumentBefore: true, sameDocumentAfter: true }, nativeFrameSettlement: settlement() })),
      nativeInputCapability: { home: true, end: true, wheelSupportedByPlaywright: true },
      localeTraceDiagnostic: { scope: 'whole-locale', kind: 'chromium-whole-locale-diagnostic-v1', diagnosticOnly: true,
        changesVerdict: false, capturePolicy: 'failure-or-finish', collectorProfile: profile, errors: [], trace, traceCoverage } }] };
}
for (const profile of Object.keys(traceCollectorPolicies)) test(`strict synthetic positive receipt for ${profile} remains diagnostic-only`, () => {
  const result = verifyReport(fixture(profile), profile, commit);
  assert.equal(result.passed, true); assert.equal(result.releaseQualification, false); assert.equal(result.diagnosticOnly, true);
});
test('finite raw origin changes preserve the retained actual Document contract', () => {
  const report = fixture(), frames = report.cases[0].layouts[0].nativeFrameSettlement.frames;
  frames[0].before.timeOrigin = 1500000001;
  frames[1].before.timeOrigin = 1500000002;
  frames[1].timeOrigin = 1500000003;
  assert.equal(verifyReport(report, policyName, commit).passed, true);
  frames[1].timeOrigin = NaN;
  assert.throws(() => verifyReport(report, policyName, commit));
  frames[1].timeOrigin = 1500000003; frames[0].before.timeOrigin = Infinity;
  assert.throws(() => verifyReport(report, policyName, commit));
});
const mutations = {
  'native data loss': r => { r.cases[0].localeTraceDiagnostic.trace.dataLossOccurred = true; },
  'raw lost-data completion': r => { r.cases[0].localeTraceDiagnostic.trace.completionReceipt.dataLossOccurred = true; },
  'missing raw completion': r => { delete r.cases[0].localeTraceDiagnostic.trace.completionReceipt; },
  'missing raw no-loss value': r => { r.cases[0].localeTraceDiagnostic.trace.completionReceipt.dataLossOccurred = null; },
  'flush error': r => { r.cases[0].localeTraceDiagnostic.errors.push({ stage: 'trace-flush' }); },
  'flush budget exceeded': r => { r.cases[0].localeTraceDiagnostic.trace.flushElapsedMs = 8000; },
  'unreviewed buffer': r => { r.cases[0].localeTraceDiagnostic.trace.bufferKiB = 65536; },
  'wrong categories': r => { r.cases[0].localeTraceDiagnostic.trace.categories.push('v8'); },
  'missing buffer observations': r => { r.cases[0].localeTraceDiagnostic.trace.bufferUsage.samples = 0; },
  'short Galaxy scope': r => { r.cases[0].localeTraceDiagnostic.scope = 'galaxy'; },
  'trace before locale completion': r => { r.cases[0].localeTraceDiagnostic.trace.stopRequestedAt = time(3); },
  'trace ACK after first layout': r => { r.cases[0].localeTraceDiagnostic.traceCoverage.nativeStartSettledAt = time(3); },
  'missing late Admin view': r => { r.cases[0].layouts = r.cases[0].layouts.filter(v => v.view !== 'admin-scenes'); },
  'incomplete layout count': r => { r.cases[0].localeTraceDiagnostic.traceCoverage.layoutCallsCompleted--; },
  'unqualified native callback': r => { r.cases[0].layouts[0].nativeFrameSettlement.frames[1].sameDocument = false; },
  'equal native clocks': r => { r.cases[0].layouts[0].nativeFrameSettlement.frames[1].timestamp = 1; },
  'changed callback budget': r => { r.cases[0].layouts[0].nativeFrameSettlement.callbackBudget = 64; },
  'font identity changed': r => { r.cases[0].layouts[0].nativeFrameSettlement.documentIdentity.fonts.after = false; },
  'native input failed': r => { r.cases[0].nativeInputCapability.end = false; },
  'negative control missing': r => { r.negativeTests.pop(); },
  'false source identity': r => { r.sourceCommit = 'b'.repeat(40); },
  'full matrix overclaim': r => { r.all19LanguageMatrixPassed = true; },
  'non-English selection': r => { r.languages = ['de']; },
};
for (const [name, mutate] of Object.entries(mutations)) test(`strict diagnostic receipt rejects ${name}`, () => {
  const report = fixture(); mutate(report); assert.throws(() => verifyReport(report, policyName, commit));
});

test('hash-bound overlay verifies all originals before copying and freezes executed source hashes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-ab-overlay-test-'));
  const targetPath = 'frontend/synthetic-only.mjs', original = Buffer.from('synthetic baseline');
  const overlayPath = 'overlay/frontend/scripts/localization-browser-locale-diagnostic.mjs';
  const overlayBytes = fs.readFileSync(path.join(here, overlayPath));
  fs.mkdirSync(path.join(root, 'frontend')); fs.writeFileSync(path.join(root, targetPath), original);
  const manifest = { immutableBaseCommit: commit, baseTree: 'b'.repeat(40),
    baselineFiles: [{ path: targetPath, sha256: sha(original), experimentalOverlayTarget: true }],
    overlayFiles: [{ overlayPath, targetPath, sha256: sha(overlayBytes) }] };
  try {
    const result = applyOverlay(root, manifest);
    assert.equal(result.diagnosticOverlay, true); assert.equal(result.releaseGitSourceParity, false);
    assert.equal(result.before[0].sha256, sha(original)); assert.equal(result.after[0].sha256, sha(overlayBytes));
    assert.deepEqual(fs.readFileSync(path.join(root, targetPath)), overlayBytes);
    assert.throws(() => applyOverlay(root, manifest), /baseline mismatch/);
    fs.writeFileSync(path.join(root, targetPath), original);
    assert.throws(() => applyOverlay(root, { ...manifest, overlayFiles: [{ ...manifest.overlayFiles[0], sha256: '0'.repeat(64) }] }));
    assert.deepEqual(fs.readFileSync(path.join(root, targetPath)), original);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});


test('only the actual generated yarn.lock delta is captured, bounded and source-bound', () => {
  const baselineBytes = Buffer.from('synthetic original lock\n'), postDependencyBytes = Buffer.from('synthetic installed lock\n');
  const diff = 'diff --git a/frontend/yarn.lock b/frontend/yarn.lock\nindex 123..456 100644\n--- a/frontend/yarn.lock\n+++ b/frontend/yarn.lock\n@@ -1 +1 @@\n-synthetic original lock\n+synthetic installed lock\n';
  const expected = { path: 'frontend/yarn.lock', sha256: sha(baselineBytes), bytes: baselineBytes.length };
  const options = { trackedPaths: ['frontend/yarn.lock'], baselineBytes, postDependencyBytes, diff, expected };
  const receipt = requireDependencyPreparation(options);
  assert.equal(receipt.changed, true); assert.equal(receipt.actualHeadBlobSha256, expected.sha256);
  assert.equal(receipt.postDependencySha256, sha(postDependencyBytes)); assert.equal(receipt.diffSha256, sha(diff));
  assert.equal(requireDependencyPreparation({ ...options, trackedPaths: [], postDependencyBytes: baselineBytes, diff: '' }).changed, false);
  for (const overrides of [
    { trackedPaths: ['frontend/package.json'] },
    { trackedPaths: ['frontend/yarn.lock', 'frontend/src/main.tsx'] },
    { baselineBytes: Buffer.from('wrong immutable source') },
    { expected: { ...expected, path: 'frontend/package-lock.json' } },
    { diff: 'diff --git a/frontend/package.json b/frontend/package.json\n' },
    { diff: '' }, { postDependencyBytes: baselineBytes },
    { trackedPaths: [], diff: '' },
    { diff: 'x'.repeat(2 * 1024 * 1024 + 1) },
  ]) assert.throws(() => requireDependencyPreparation({ ...options, ...overrides }));
});
