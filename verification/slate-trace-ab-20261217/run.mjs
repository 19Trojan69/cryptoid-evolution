import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { traceCollectorPolicies, resolveTraceCollectorPolicy } from './overlay/frontend/scripts/localization-browser-stall-diagnostic.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const digest = value => createHash('sha256').update(value).digest('hex');
const trackedChanges = root => {
  const result = spawnSync('git', ['diff', '--name-only'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, 'Tracked working-tree delta must be observable');
  return result.stdout.trim().split('\n').filter(Boolean).sort();
};
const readJson = filename => JSON.parse(fs.readFileSync(filename, 'utf8'));
const hashFile = filename => digest(fs.readFileSync(filename));
const ordered = (...values) => {
  const times = values.map(value => { assert.equal(typeof value, 'string'); const time = Date.parse(value); assert.ok(Number.isFinite(time)); return time; });
  for (let i = 1; i < times.length; i++) assert.ok(times[i] >= times[i - 1], 'Host diagnostic scope ordering');
};

export function requireNativeSettlement(value) {
  assert.equal(value.callbackBudget, 32);
  assert.equal(value.frames.length, 2);
  const [first, second] = value.frames;
  assert.ok(Number.isFinite(first.timestamp) && Number.isFinite(second.timestamp) && second.timestamp > first.timestamp);
  assert.ok(Number.isFinite(first.timeOrigin) && Number.isFinite(second.timeOrigin));
  for (const frame of value.frames) for (const state of [frame.before, frame]) {
    assert.equal(state.sameDocument, true); assert.equal(state.visibilityState, 'visible');
    assert.equal(state.hidden, false); assert.equal(state.hasFocus, true);
    assert.ok(Number.isFinite(state.timeOrigin));
  }
  assert.ok(value.attempts.length >= 2 && value.attempts.length <= 32);
  assert.equal(value.documentIdentity.method, 'retained-document-reference/current-page-context');
  for (const flag of ['acquired', 'disposeRequested', 'disposed']) assert.equal(value.documentIdentity[flag], true);
  for (const group of ['fonts', 'transitions']) for (const when of ['before', 'after']) assert.equal(value.documentIdentity[group][when], true);
}

export function verifyReport(report, collectorProfile, sourceCommit) {
  const policy = resolveTraceCollectorPolicy(collectorProfile);
  assert.equal(report.sourceCommit, sourceCommit); assert.match(sourceCommit, /^[0-9a-f]{40}$/);
  assert.equal(report.network, 'testnet'); assert.equal(report.engine, 'chromium');
  assert.equal(report.mode, 'smoke'); assert.equal(report.profileFilter, 'desktop');
  assert.equal(report.expectedCases, 1); assert.equal(report.cases.length, 1);
  assert.deepEqual(report.languages, ['en']);
  assert.equal(report.profiles.length, 1); assert.equal(report.profiles[0].name, 'desktop');
  assert.deepEqual(report.profiles[0].viewport, { width: 1365, height: 900 });
  assert.equal(report.profiles[0].isMobile, false); assert.equal(report.profiles[0].hasTouch, false);
  assert.equal(report.passed, true); assert.equal(report.profileMatrixPassed, false); assert.equal(report.all19LanguageMatrixPassed, false);
  for (const field of ['errors', 'originalFontFailures', 'originalFontEvidenceErrors']) assert.deepEqual(report[field], []);
  assert.equal(report.productionWebFontMetricsVerified, true);
  const negativeNames = [
    'retained-native-document-rejects-navigation-disposal-context-and-identity-change',
    'ancestor-clipping-detected-with-visible-and-native-scroll-positive-controls',
    'aria-hidden-prose-still-fails-with-binary-and-zero-area-label-positive-controls',
    'glyph-clipping-detected-with-empty-pseudo-decoration-positive-control',
    'content-visibility-auto-preserves-visible-glyph-coverage',
    'collection-file-unavailable-no-English-fallback-and-retry',
    'traditional-Chinese-is-not-Simplified-support',
  ];
  assert.deepEqual(report.negativeTests.map(value => value.name), negativeNames);
  for (const control of report.negativeTests) assert.equal(control.passed, true);
  requireNativeSettlement(report.negativeTests[0].evidence.positive.settlement);
  const entry = report.cases[0];
  assert.equal(entry.locale, 'en'); assert.equal(entry.profile, 'desktop'); assert.equal(entry.passed, true);
  for (const field of ['pageErrors', 'failures']) assert.deepEqual(entry[field], []);
  assert.equal(entry.lifecycle.passed, true); assert.deepEqual(entry.lifecycle.failures, []);
  assert.ok(entry.lifecycle.elapsedMs < 180000);
  assert.equal(entry.fonts.length, 4); for (const font of entry.fonts) assert.equal(font.loaded, true);
  assert.ok(entry.checks.length >= 23);
  const requiredViews = ['home', 'game', 'guide', 'galaxy', 'ship', 'card-boss', 'card-ship', 'dossier', 'nft', 'nft-platinum', 'nft-diamond', 'cloaked', 'legal-terms', 'legal-terms-page', 'legal-privacy', 'settings', 'admin-receipts-list-mainnet', 'admin-receipts-list-testnet', 'admin-receipts-list-unknown', 'admin-checks', 'admin-scenes', 'story-campaign', 'story-boss', 'standalone-mobile', 'standalone-galaxy'];
  for (const name of requiredViews) assert.ok(entry.layouts.some(layout => layout.view === name), `Original view missing: ${name}`);
  for (const layout of entry.layouts) {
    assert.deepEqual(layout.issues, []);
    assert.equal(layout.documentIdentity.sameDocumentBefore, true); assert.equal(layout.documentIdentity.sameDocumentAfter, true);
    requireNativeSettlement(layout.nativeFrameSettlement);
  }
  assert.equal(entry.nativeInputCapability.home, true); assert.equal(entry.nativeInputCapability.end, true);
  assert.equal(entry.nativeInputCapability.wheelSupportedByPlaywright, true);
  const diagnostic = entry.localeTraceDiagnostic, trace = diagnostic.trace, coverage = diagnostic.traceCoverage;
  assert.equal(diagnostic.scope, 'whole-locale'); assert.equal(diagnostic.kind, 'chromium-whole-locale-diagnostic-v1');
  assert.equal(diagnostic.diagnosticOnly, true); assert.equal(diagnostic.changesVerdict, false);
  assert.equal(diagnostic.capturePolicy, 'failure-or-finish'); assert.equal(diagnostic.collectorProfile, collectorProfile);
  assert.deepEqual(diagnostic.errors, []); assert.equal(diagnostic.failure, undefined); assert.equal(coverage.finishError, undefined);
  for (const flag of ['requested', 'enabled', 'started', 'discarded']) assert.equal(trace[flag], true);
  assert.equal(trace.saved, false); assert.equal(trace.compressedBytes, 0);
  assert.equal(trace.stopReason, 'scan-complete');
  assert.equal(trace.dataLossOccurred, false);
  assert.equal(trace.completionReceipt.dataLossOccurred, false, 'Missing or lost-data receipt is nonqualifying');
  assert.equal(trace.completionReceipt.streamProvided, true);
  assert.deepEqual(trace.categories, policy.categories); assert.equal(trace.bufferKiB, policy.bufferKiB);
  assert.equal(trace.flushBudgetMs, policy.flushMs); assert.equal(trace.maxTraceBytes, 16 * 1024 * 1024);
  assert.ok(Number.isFinite(trace.flushElapsedMs) && trace.flushElapsedMs >= 0 && trace.flushElapsedMs < policy.flushMs);
  assert.equal(trace.bufferUsage.reportingIntervalMs, 1000); assert.ok(trace.bufferUsage.samples > 0);
  assert.ok(Number.isFinite(trace.bufferUsage.peakPercentFull) && trace.bufferUsage.peakPercentFull >= 0 && trace.bufferUsage.peakPercentFull <= 1);
  assert.equal(coverage.clock, 'host-ISO-diagnostic-only');
  assert.equal(coverage.nativeTraceStartedAt, trace.startedAt);
  assert.equal(coverage.layoutCallsStarted, entry.layouts.length); assert.equal(coverage.layoutCallsCompleted, entry.layouts.length);
  assert.equal(coverage.layoutCallsFailed, 0);
  ordered(trace.startedAt, coverage.nativeStartSettledAt, coverage.firstLayoutAt, coverage.lastLayoutAt,
    coverage.lastLayoutFinishedAt, coverage.localeChecksCompletedAt, coverage.finishRequestedAt,
    trace.stopRequestedAt, trace.completedAt, coverage.finishedAt);
  ordered(coverage.lastPhaseAt, coverage.localeChecksCompletedAt);
  return { diagnosticOnly: true, releaseQualification: false, passed: true, collectorProfile,
    sourceCommit, cases: 1, locale: 'en', profile: 'desktop', layouts: entry.layouts.length,
    nativeSettlements: entry.layouts.length + 1, negativeControls: negativeNames.length,
    trace: { categories: trace.categories, bufferKiB: trace.bufferKiB, bufferUsage: trace.bufferUsage,
      dataLossOccurred: trace.dataLossOccurred, completionReceipt: trace.completionReceipt,
      flushBudgetMs: trace.flushBudgetMs, flushElapsedMs: trace.flushElapsedMs, traceCoverage: coverage } };
}

export function requireDependencyPreparation({ trackedPaths, baselineBytes, postDependencyBytes, diff,
  expected }) {
  assert.equal(expected.path, 'frontend/yarn.lock');
  assert.ok(trackedPaths.length === 0 || (trackedPaths.length === 1 && trackedPaths[0] === expected.path),
    'Only the explicitly captured generated frontend/yarn.lock mutation is permitted before overlay');
  assert.ok(Buffer.isBuffer(baselineBytes) && Buffer.isBuffer(postDependencyBytes));
  assert.ok(baselineBytes.length <= 2 * 1024 * 1024 && postDependencyBytes.length <= 2 * 1024 * 1024,
    'Dependency lock receipts remain bounded');
  assert.equal(digest(baselineBytes), expected.sha256, 'Actual HEAD dependency lock must be the immutable C47 blob');
  assert.equal(baselineBytes.length, expected.bytes);
  assert.equal(typeof diff, 'string');
  assert.ok(Buffer.byteLength(diff) <= 2 * 1024 * 1024, 'Dependency lock diff remains bounded');
  const changed = trackedPaths.length === 1;
  if (changed) {
    assert.notEqual(digest(postDependencyBytes), expected.sha256);
    assert.ok(diff.startsWith('diff --git a/frontend/yarn.lock b/frontend/yarn.lock\n'));
    assert.ok(diff.includes('--- a/frontend/yarn.lock\n') && diff.includes('+++ b/frontend/yarn.lock\n'));
  } else {
    assert.equal(digest(postDependencyBytes), expected.sha256); assert.equal(diff, '');
  }
  return { path: expected.path, changed, immutableC47BlobSha256: expected.sha256,
    actualHeadBlobSha256: digest(baselineBytes), actualHeadBlobBytes: baselineBytes.length,
    postDependencySha256: digest(postDependencyBytes), postDependencyBytes: postDependencyBytes.length,
    diffSha256: digest(diff), diffBytes: Buffer.byteLength(diff), diffArtifact: 'dependency-lock.diff',
    sourceChangeAllowance: 'captured generated frontend/yarn.lock only; no other tracked path' };
}

export function applyOverlay(root, manifest = readJson(path.join(here, 'overlay-manifest.json'))) {
  const overlay = { diagnosticOnly: true, diagnosticOverlay: true, releaseGitSourceParity: false,
    releaseQualification: false, immutableBaseCommit: manifest.immutableBaseCommit,
    immutableBaseTree: manifest.baseTree, manifestSha256: hashFile(path.join(here, 'overlay-manifest.json')),
    before: [], after: [], protected: [] };
  for (const row of manifest.routeFiles ?? []) assert.equal(hashFile(path.join(root, row.path)), row.sha256, `Reviewed isolated route mismatch: ${row.path}`);
  for (const row of manifest.baselineFiles) {
    const sha256 = hashFile(path.join(root, row.path)); assert.equal(sha256, row.sha256, `Immutable c47 baseline mismatch: ${row.path}`);
    overlay.before.push({ path: row.path, sha256 });
  }
  for (const row of manifest.overlayFiles) assert.equal(hashFile(path.join(here, row.overlayPath)), row.sha256);
  for (const row of manifest.overlayFiles) fs.copyFileSync(path.join(here, row.overlayPath), path.join(root, row.targetPath));
  for (const row of manifest.overlayFiles) {
    const sha256 = hashFile(path.join(root, row.targetPath)); assert.equal(sha256, row.sha256);
    overlay.after.push({ path: row.targetPath, sha256 });
  }
  for (const row of manifest.baselineFiles.filter(row => !row.experimentalOverlayTarget)) {
    const sha256 = hashFile(path.join(root, row.path)); assert.equal(sha256, row.sha256); overlay.protected.push({ path: row.path, sha256 });
  }
  return overlay;
}

function main() {
  const collectorProfile = process.argv[2]; resolveTraceCollectorPolicy(collectorProfile);
  const root = path.resolve(here, '../..');
  const output = path.join(here, 'results', collectorProfile); fs.mkdirSync(output, { recursive: true });
  const receipt = { diagnosticOnly: true, releaseQualification: false, releaseAcceptance: false, mediaAcceptance: false, collectorProfile,
    runId: process.env.GITHUB_RUN_ID ?? null, runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
    sourceCommit: process.env.GITHUB_SHA ?? null, startedAt: new Date().toISOString(), passed: false };
  const save = () => fs.writeFileSync(path.join(output, 'diagnostic-result.json'), JSON.stringify(receipt, null, 2) + '\n');
  try {
    receipt.beforeOverlayTrackedChanges = trackedChanges(root);
    const manifest = readJson(path.join(here, 'overlay-manifest.json'));
    const lockBlob = spawnSync('git', ['show', 'HEAD:frontend/yarn.lock'], { cwd: root, maxBuffer: 2 * 1024 * 1024 });
    assert.equal(lockBlob.status, 0, 'Original checkout dependency lock blob must be readable');
    const lockDiff = spawnSync('git', ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/', '--', 'frontend/yarn.lock'],
      { cwd: root, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
    assert.equal(lockDiff.status, 0, 'Exact generated dependency lock diff must be readable');
    receipt.dependencyPreparation = requireDependencyPreparation({ trackedPaths: receipt.beforeOverlayTrackedChanges,
      baselineBytes: lockBlob.stdout, postDependencyBytes: fs.readFileSync(path.join(root, 'frontend/yarn.lock')),
      diff: lockDiff.stdout, expected: manifest.dependencyLock });
    fs.writeFileSync(path.join(output, 'dependency-lock.diff'), lockDiff.stdout);
    save();
    receipt.overlay = applyOverlay(root, manifest);
    receipt.overlay.dirtyWorktree = trackedChanges(root);
    assert.deepEqual(receipt.overlay.dirtyWorktree,
      [...receipt.beforeOverlayTrackedChanges, ...receipt.overlay.after.map(row => row.path)].sort());
    receipt.executedSourceHashes = receipt.overlay.after;
    save();
    const tests = spawnSync(process.execPath, ['--test', 'scripts/localization-browser-stall-diagnostic.test.mjs', 'scripts/localization-browser-locale-diagnostic.test.mjs'], { cwd: path.join(root, 'frontend'), encoding: 'utf8', timeout: 30000 });
    fs.writeFileSync(path.join(output, 'overlay-host-tests.log'), (tests.stdout ?? '') + (tests.stderr ?? ''));
    assert.equal(tests.status, 0, 'Overlay host tests must pass before the native run');
    const environment = { ...process.env, CRYPTOID_BROWSER_ENGINE: 'chromium', CRYPTOID_BROWSER_PROFILE: 'desktop',
      CRYPTOID_BROWSER_SMOKE: '1', CRYPTOID_BROWSER_SMOKE_LOCALE: 'en', CRYPTOID_BROWSER_NETWORK: 'testnet',
      CRYPTOID_BROWSER_GALAXY_TRACE: '1', CRYPTOID_BROWSER_TRACE_COLLECTOR_PROFILE: collectorProfile,
      CRYPTOID_BROWSER_OUTPUT: path.join(output, 'browser') };
    receipt.harness = { command: ['npm', 'run', 'test:browser:i18n', '--prefix', 'frontend'],
      timeoutMs: 300000, environment: Object.fromEntries(Object.entries(environment).filter(([key]) => key.startsWith('CRYPTOID_BROWSER_'))) };
    save();
    const native = spawnSync('npm', ['run', 'test:browser:i18n', '--prefix', 'frontend'], { cwd: root, env: environment, encoding: 'utf8', timeout: 300000, maxBuffer: 8 * 1024 * 1024 });
    fs.writeFileSync(path.join(output, 'native-harness.log'), (native.stdout ?? '') + (native.stderr ?? ''));
    receipt.harness.exitStatus = native.status; receipt.harness.signal = native.signal;
    receipt.harness.error = native.error ? String(native.error) : null;
    const finalLock = fs.readFileSync(path.join(root, 'frontend/yarn.lock'));
    receipt.dependencyPreparation.afterHarnessSha256 = digest(finalLock);
    receipt.dependencyPreparation.afterHarnessBytes = finalLock.length;
    assert.equal(receipt.dependencyPreparation.afterHarnessSha256, receipt.dependencyPreparation.postDependencySha256,
      'Captured dependency lock must remain unchanged throughout overlay tests and actual native harness');
    assert.equal(receipt.dependencyPreparation.afterHarnessBytes, receipt.dependencyPreparation.postDependencyBytes);
    assert.deepEqual(trackedChanges(root), receipt.overlay.dirtyWorktree,
      'No further tracked file may change during the diagnostic');
    const reportPath = path.join(output, 'browser/results.json');
    receipt.reportSha256 = hashFile(reportPath);
    const report = readJson(reportPath);
    receipt.observedCollector = report.cases?.[0]?.localeTraceDiagnostic ?? null;
    assert.equal(native.status, 0, 'The unchanged actual native English desktop harness failed');
    receipt.verification = verifyReport(report, collectorProfile, process.env.GITHUB_SHA);
    for (const row of receipt.overlay.after) assert.equal(hashFile(path.join(root, row.path)), row.sha256, 'Executed overlay changed');
    receipt.passed = true;
  } catch (error) { receipt.error = String(error); receipt.errorStack = error.stack; process.exitCode = 1; }
  finally { receipt.finishedAt = new Date().toISOString(); save(); }
  console.log(JSON.stringify({ diagnosticOnly: true, releaseQualification: false, collectorProfile, passed: receipt.passed, error: receipt.error ?? null }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
