import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { gzipSync } from 'node:zlib';
import { measureBrowserLayout, measureLayoutDom, observeNativeLayoutFrame, readLayoutVisibility,
  settleLayoutFonts, finishFiniteLayoutTransitions } from './localization-browser-layout.mjs';
import { createChromiumStallDiagnostic, galaxyTraceCategories, traceCollectorPolicies, resolveTraceCollectorPolicy, summarizeBrowserTrace } from './localization-browser-stall-diagnostic.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const never = () => new Promise(() => {});
async function fixture(run, options = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-stall-observer-'));
  const client = new EventEmitter(), commands = [];
  const bytes = gzipSync(JSON.stringify({ traceEvents: [
    { name: 'Layout', args: { beginData: { stackTrace: [{ functionName: 'layoutControl' }] } } },
    { name: 'UpdateLayoutTree', args: {} },
  ] }));
  client.send = async (name, args) => {
    commands.push({ name, args });
    if (options.send) return options.send(name, args, { client, bytes, directory });
    if (name === 'Tracing.end') queueMicrotask(() => client.emit('Tracing.tracingComplete', { stream: 'bounded-test-trace' }));
    if (name === 'IO.read') return { data: bytes.toString('base64'), base64Encoded: true, eof: true };
    return {};
  };
  client.detach = async () => { commands.push({ name: 'detach' }); };
  let sessionRequests = 0;
  const browser = { newBrowserCDPSession: async () => {
    sessionRequests++;
    return options.newSession ? options.newSession() : client;
  } };
  const evidence = {};
  const diagnostic = createChromiumStallDiagnostic({ browser, directory, evidence,
    stallMs: 10000, commandMs: 30, flushMs: 70, sampleMs: 10000,
    sampleProcesses: () => ({ supported: true, processes: [{ pid: 10, residentBytes: 1000 }] }), ...options.config });
  try { await run({ diagnostic, evidence, client, commands, directory, bytes, sessions: () => sessionRequests }); }
  finally { await diagnostic.finish(); fs.rmSync(directory, { recursive: true, force: true }); }
}

const tracedFixture = (run, options = {}) => fixture(run, { ...options,
  config: { ...options.config, traceRequested: true } });

test('the default observer records host phases and processes without creating a CDP session', () => fixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('galaxy/layout-measurement@0');
  await f.diagnostic.finish();
  assert.equal(f.sessions(), 0); assert.deepEqual(f.commands, []);
  assert.equal(f.evidence.mode, 'host-only');
  assert.equal(f.evidence.trace.requested, false); assert.equal(f.evidence.trace.enabled, false);
  assert.equal(f.evidence.trace.started, false); assert.equal(f.evidence.trace.saved, false);
  assert.deepEqual(f.evidence.trace.categories, []); assert.equal(f.evidence.trace.bufferKiB, 0);
  assert.equal(f.evidence.changesVerdict, false);
  assert.equal(f.evidence.phases[0].phase, 'galaxy/layout-measurement@0');
  assert.ok(f.evidence.processSamples.some(sample => sample.label === 'start'));
  assert.ok(f.evidence.processSamples.some(sample => sample.label === 'finish'));
  assert.ok(f.evidence.finishedAt);
  assert.equal(fs.existsSync(path.join(f.directory, 'chromium-trace.json.gz')), false);
  assert.deepEqual(f.evidence.errors, []);
}, { newSession: () => { throw Error('Default mode must never request CDP'); } }));

test('default pending and failed phases retain host checkpoints and the original failure without CDP', () => fixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('galaxy/actual-frame-pending');
  await delay(30);
  assert.equal(f.evidence.pending.phase, 'galaxy/actual-frame-pending');
  assert.equal(f.evidence.failure, undefined, 'A diagnostic stall hint is not an acceptance failure');
  f.diagnostic.noteFailure(Error('original 180-second host deadline'));
  f.diagnostic.setPhase('browser-close'); await f.diagnostic.finish();
  const saved = JSON.parse(fs.readFileSync(path.join(f.directory, 'diagnostic.json')));
  assert.match(saved.failure.error, /original 180-second host deadline/);
  assert.equal(saved.failure.phase, 'galaxy/actual-frame-pending');
  assert.equal(saved.phase, 'galaxy/actual-frame-pending');
  assert.ok(saved.processSamples.some(sample => sample.label === 'heartbeat'));
  assert.ok(saved.processSamples.some(sample => sample.label === 'phase-pending'));
  assert.ok(saved.processSamples.some(sample => sample.label === 'scope-failure'));
  assert.ok(fs.readFileSync(path.join(f.directory, 'host-observations.jsonl'), 'utf8').includes('actual-frame-pending'));
  assert.equal(saved.trace.enabled, false); assert.equal(f.sessions(), 0); assert.deepEqual(f.commands, []);
}, { config: { stallMs: 10, sampleMs: 5 } }));

test('default host-only process sampling failures do not replace the actual case failure', () => fixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('original-host-phase');
  f.diagnostic.noteFailure(Error('case remains failed')); await f.diagnostic.finish();
  assert.equal(f.sessions(), 0); assert.deepEqual(f.commands, []);
  assert.ok(f.evidence.errors.some(error => error.stage === 'process-sample'));
  assert.match(f.evidence.failure.error, /case remains failed/);
}, { config: { sampleProcesses: () => { throw Error('proc unavailable'); } } }));

test('non-boolean native tracing requests are rejected before starting observation', () => {
  for (const traceRequested of ['1', 1, null])
    assert.throws(() => createChromiumStallDiagnostic({ traceRequested }), /explicit boolean/);
});

test('ordinary completion closes and discards the trace without changing any test verdict', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('galaxy/layout-measurement@0');
  await f.diagnostic.finish();
  assert.equal(f.evidence.changesVerdict, false);
  assert.equal(f.evidence.mode, 'host-with-native-trace-requested');
  assert.equal(f.evidence.trace.requested, true); assert.equal(f.evidence.trace.enabled, true);
  assert.equal(f.evidence.trace.discarded, true); assert.equal(f.evidence.trace.saved, false);
  assert.equal(f.commands.filter(item => item.name === 'IO.read').length, 0);
  assert.equal(fs.existsSync(path.join(f.directory, 'chromium-trace.json.gz')), false);
  assert.deepEqual(f.commands.find(item => item.name === 'Tracing.start').args.traceConfig.includedCategories, galaxyTraceCategories);
  assert.deepEqual(f.evidence.errors, []);
}));

test('a pending phase saves host evidence before requesting an independent trace flush', () => tracedFixture(async f => {
  const send = f.client.send;
  f.client.send = async (name, args) => {
    if (name === 'Tracing.end') {
      const saved = JSON.parse(fs.readFileSync(path.join(f.directory, 'diagnostic.json')));
      assert.equal(saved.pending.phase, 'galaxy/set-scroll@45675');
      assert.equal(saved.trace.stopReason, 'phase-pending');
      assert.ok(saved.processSamples.length > 0);
    }
    return send(name, args);
  };
  await f.diagnostic.start(); f.diagnostic.setPhase('galaxy/set-scroll@45675');
  await delay(25); await f.diagnostic.finish();
  assert.equal(f.evidence.trace.saved, true);
  assert.equal(f.evidence.failure, undefined, 'Slow observation is not a failure verdict');
  assert.equal(f.evidence.trace.summary.layoutEventsWithStack, 1);
  assert.equal(f.evidence.trace.summary.allLayoutEventsHaveStacks, false);
  assert.equal(f.evidence.trace.summary.exactNativeDomNodeProven, false);
  assert.equal(f.client.listenerCount('Tracing.tracingComplete'), 0);
}, { config: { stallMs: 10 } }));

test('a scope failure preserves its original phase during browser teardown', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('galaxy/layout-measurement@11970');
  f.diagnostic.noteFailure(Error('original scope deadline'));
  f.diagnostic.setPhase('browser-close');
  await f.diagnostic.finish();
  assert.equal(f.evidence.phase, 'galaxy/layout-measurement@11970');
  assert.match(f.evidence.failure.error, /original scope deadline/);
  assert.equal(f.evidence.trace.saved, true);
}));

test('phase changes replace the pending timer and finished observers cannot rearm it', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('first');
  await delay(15); f.diagnostic.setPhase('second');
  await delay(15); await f.diagnostic.finish();
  f.diagnostic.setPhase('after-finish'); await delay(45);
  assert.equal(f.evidence.pending, undefined); assert.equal(f.evidence.phase, 'second');
  assert.equal(f.commands.filter(item => item.name === 'Tracing.end').length, 1);
}, { config: { stallMs: 40 } }));

for (const command of ['Tracing.end', 'IO.read']) test(`a blocked ${command} cannot prevent bounded observer cleanup`, () => tracedFixture(async f => {
  const began = Date.now(); await f.diagnostic.start(); f.diagnostic.setPhase('blocked-native-call');
  f.diagnostic.noteFailure(Error('preserved original error')); await f.diagnostic.finish();
  assert.ok(Date.now() - began < 1500, 'Observer must finish independently of the blocked command');
  assert.equal(f.evidence.trace.saved, false);
  assert.ok(f.evidence.errors.some(error => error.stage === 'trace-flush' && /exceeded/.test(error.error)));
  assert.match(f.evidence.failure.error, /preserved original error/);
  assert.equal(f.client.listenerCount('Tracing.tracingComplete'), 0);
}, { send: async (name, args, { client }) => {
  if (name === command) return never();
  if (name === 'Tracing.end') queueMicrotask(() => client.emit('Tracing.tracingComplete', { stream: 'stalled' }));
  return {};
} }));

test('absent tracingComplete remains bounded and is not mislabeled as a captured trace', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.noteFailure(Error('case failure')); await f.diagnostic.finish();
  assert.equal(f.evidence.trace.saved, false);
  assert.ok(f.evidence.errors.some(error => error.stage === 'trace-flush'));
  assert.equal(f.client.listenerCount('Tracing.tracingComplete'), 0);
}, { send: async () => ({}) }));

test('unbounded trace bytes cannot exceed the configured storage limit', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.noteFailure(Error('case failure')); await f.diagnostic.finish();
  assert.equal(f.evidence.trace.saved, false);
  assert.ok(f.evidence.errors.some(error => /bounded byte limit/.test(error.error)));
  assert.equal(fs.existsSync(path.join(f.directory, 'chromium-trace.json.gz')), false);
}, { config: { maxTraceBytes: 1 } }));

test('a blocked trace start preserves host observations and returns within its own bound', () => tracedFixture(async f => {
  const began = Date.now(); await f.diagnostic.start(); f.diagnostic.setPhase('unaltered-case');
  await f.diagnostic.finish();
  assert.ok(Date.now() - began < 1500);
  assert.ok(f.evidence.errors.some(error => error.stage === 'trace-start'));
  assert.equal(f.evidence.phase, 'unaltered-case'); assert.equal(f.evidence.trace.started, false);
}, { send: async name => name === 'Tracing.start' ? never() : {} }));

test('an unavailable process sampler is recorded without replacing the case error', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.noteFailure(Error('case stays failed')); await f.diagnostic.finish();
  assert.ok(f.evidence.errors.some(error => error.stage === 'process-sample'));
  assert.match(f.evidence.failure.error, /case stays failed/);
}, { config: { sampleProcesses: () => { throw Error('proc unavailable'); } } }));

test('trace summaries report absent stacks and reject malformed trace data', () => {
  const summary = summarizeBrowserTrace(gzipSync(JSON.stringify({ traceEvents: [{ name: 'Layout', args: {} }] })));
  assert.equal(summary.layoutEventsWithStack, 0); assert.equal(summary.allLayoutEventsHaveStacks, false);
  assert.equal(summary.exactNativeDomNodeProven, false); assert.equal(summary.v8SamplingEnabled, false);
  assert.throws(() => summarizeBrowserTrace(gzipSync('{}')), /event array/);
  assert.throws(() => summarizeBrowserTrace(Buffer.from('invalid gzip')));
});

test('later pending phases never relabel the already captured trace', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('first-slow-native-call');
  await delay(25);
  f.diagnostic.setPhase('later-slow-native-call'); await delay(25);
  await f.diagnostic.finish();
  assert.equal(f.evidence.pending.phase, 'first-slow-native-call');
  assert.equal(f.evidence.trace.firstCaptureRequest.phase, 'first-slow-native-call');
  assert.equal(f.evidence.trace.firstCaptureRequest.pending.phase, 'first-slow-native-call');
  assert.equal(f.evidence.laterPending.at(-1).phase, 'later-slow-native-call');
  assert.equal(f.commands.filter(item => item.name === 'Tracing.end').length, 1);
}, { config: { stallMs: 10 } }));

test('a failure during diagnostic finish remains recorded even if discarding has begun', () => tracedFixture(async f => {
  const send = f.client.send;
  f.client.send = async (name, args) => {
    if (name === 'IO.close') f.diagnostic.noteFailure(Error('scope failed during diagnostic finish'));
    return send(name, args);
  };
  await f.diagnostic.start(); f.diagnostic.setPhase('last-scan-step'); await f.diagnostic.finish();
  assert.match(f.evidence.failure.error, /scope failed during diagnostic finish/);
  assert.equal(f.evidence.failure.duringDiagnosticFinish, true);
  assert.equal(f.evidence.trace.discarded, true);
  assert.equal(f.evidence.trace.unavailableForFailure, 'discard-started-before-this-failure');
}));

test('the actual entrypoint observes the complete locale operation, not only the Galaxy scan', () => {
  const source = fs.readFileSync(new URL('./localization-browser.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('async function browserScope(');
  const end = source.indexOf('\nasync function contextFor(', start);
  const scope = source.slice(start, end);
  assert.match(scope, /await runWithLocaleTraceDiagnostic\(\{/);
  assert.match(scope, /operation: async \(\) => \{ scope\.setPhase\(name\); await run\(scope\); \}/);
  assert.match(scope, /traceRequested: process\.env\.CRYPTOID_BROWSER_GALAXY_TRACE === '1'/);
  assert.match(scope, /collectorProfile: 'timeline-32m-8s'/);
  assert.doesNotMatch(scope, /CRYPTOID_BROWSER_TRACE_COLLECTOR_PROFILE/);
  const scanStart = source.indexOf('async function scanScrollAreas(');
  const scanEnd = source.indexOf('\nasync function verifyAncestorClippingGuard()', scanStart);
  const scan = source.slice(scanStart, scanEnd);
  assert.doesNotMatch(scan, /createChromiumStallDiagnostic|\.finish\(|galaxyScanDiagnostic/);
  assert.match(source, /coverage\.firstLayoutAt \?\?= startedAt; coverage\.lastLayoutAt = startedAt/);
  assert.match(source, /coverage\.layoutCallsCompleted\+\+/);
  assert.match(source, /coverage\.layoutCallsFailed\+\+/);
});

test('whole-locale pending observations keep native tracing active until the actual later failure', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('galaxy/earlier-slow-step');
  await delay(25);
  assert.equal(f.evidence.pending.phase, 'galaxy/earlier-slow-step');
  assert.equal(f.commands.filter(item => item.name === 'Tracing.end').length, 0);
  f.diagnostic.setPhase('admin-scenes/scroll-3/26/layout-settle-animation-frame-2@17550');
  f.diagnostic.noteFailure(Error('original locale host deadline')); await f.diagnostic.finish();
  assert.match(f.evidence.failure.phase, /^admin-scenes\//);
  assert.equal(f.evidence.trace.stopReason, 'scope-failure');
  assert.equal(f.commands.filter(item => item.name === 'Tracing.end').length, 1);
  assert.equal(f.evidence.trace.saved, true);
  assert.ok(f.evidence.trace.startedAt);
}, { config: { captureOnPending: false, stallMs: 10 } }));

test('a successful whole locale discards native tracing after retaining slow-phase host checkpoints', () => tracedFixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('home/slow-observation'); await delay(25);
  assert.ok(f.evidence.pending); assert.equal(f.commands.filter(item => item.name === 'Tracing.end').length, 0);
  f.diagnostic.setPhase('standalone/final-layout'); await f.diagnostic.finish();
  assert.equal(f.evidence.trace.discarded, true); assert.equal(f.evidence.trace.saved, false);
  assert.equal(f.commands.filter(item => item.name === 'IO.read').length, 0);
  assert.equal(f.commands.filter(item => item.name === 'Tracing.end').length, 1);
  assert.equal(f.evidence.capturePolicy, 'failure-or-finish');
}, { config: { captureOnPending: false, stallMs: 10 } }));

test('pending capture policy accepts only an explicit boolean', () => {
  for (const captureOnPending of ['0', 'false', 0, null])
    assert.throws(() => createChromiumStallDiagnostic({ captureOnPending }), /explicit boolean/);
});

for (const [collectorProfile, policy] of Object.entries(traceCollectorPolicies))
  test(`fixed collector ${collectorProfile} sends only the reviewed finite policy`, () => tracedFixture(async f => {
    await f.diagnostic.start();
    const args = f.commands.find(item => item.name === 'Tracing.start').args;
    assert.deepEqual(args.traceConfig.includedCategories, policy.categories);
    assert.equal(args.traceConfig.traceBufferSizeInKb, policy.bufferKiB);
    assert.equal(args.traceConfig.recordMode, 'recordContinuously');
    assert.equal(args.bufferUsageReportingInterval, 1000);
    assert.equal(f.evidence.trace.flushBudgetMs, policy.flushMs);
    assert.equal(f.evidence.trace.maxTraceBytes, 16 * 1024 * 1024);
    f.client.emit('Tracing.bufferUsage', { percentFull: 0.25, eventCount: 42, value: 0.25 });
    f.client.emit('Tracing.bufferUsage', { percentFull: 0.5, eventCount: 84, value: 0.5 });
    await f.diagnostic.finish();
    assert.equal(f.evidence.trace.bufferUsage.samples, 2);
    assert.equal(f.evidence.trace.bufferUsage.peakPercentFull, 0.5);
    assert.equal(f.evidence.trace.bufferUsage.peakEventCount, 84);
    assert.ok(f.evidence.trace.flushElapsedMs >= 0);
    assert.equal(f.evidence.trace.completionReceipt.dataLossOccurred, false);
    assert.equal(f.evidence.trace.discarded, true);
    assert.equal(f.commands.filter(item => item.name === 'IO.read').length, 0);
  }, { config: { collectorProfile, captureOnPending: false }, send: async (name, args, { client }) => {
    if (name === 'Tracing.end') queueMicrotask(() => client.emit('Tracing.tracingComplete', { stream: 'reviewed', dataLossOccurred: false }));
    return {};
  } }));

test('fixed diagnostic collector names are an exact finite allowlist', () => {
  assert.deepEqual(Object.keys(traceCollectorPolicies), ['legacy-stacks-8m-3s', 'timeline-8m-3s', 'timeline-32m-8s']);
  for (const name of ['', null, 1, 'timeline-64m-60s', '__proto__', 'constructor']) {
    assert.throws(() => resolveTraceCollectorPolicy(name), /Unknown fixed/);
    assert.throws(() => createChromiumStallDiagnostic({ collectorProfile: name }), /Unknown fixed/);
  }
  assert.ok(Object.isFrozen(traceCollectorPolicies));
  for (const policy of Object.values(traceCollectorPolicies)) {
    assert.ok(Object.isFrozen(policy)); assert.ok(Object.isFrozen(policy.categories));
    assert.ok(policy.flushMs <= 8000); assert.ok(policy.bufferKiB <= 32768);
  }
});

test('an unset profile preserves legacy categories, buffer, custom flush and no buffer subscription', () => tracedFixture(async f => {
  await f.diagnostic.start(); await f.diagnostic.finish();
  const args = f.commands.find(item => item.name === 'Tracing.start').args;
  assert.deepEqual(args.traceConfig.includedCategories, galaxyTraceCategories);
  assert.equal(args.traceConfig.traceBufferSizeInKb, 8192);
  assert.equal('bufferUsageReportingInterval' in args, false);
  assert.equal(f.evidence.trace.flushBudgetMs, 70);
  assert.equal(f.evidence.trace.bufferUsage, null);
}));

const framePhase = 'galaxy/scroll-186/6/layout-settle-animation-frame-2@3078';
const screenshotFixture = (run, config = {}) => fixture(run, { config: {
  traceRequested: true, captureOnPending: false, stallMs: 5, ...config,
} });
const frameTarget = (overrides = {}) => {
  const commands = [];
  const session = {
    async send(method, params) {
      commands.push({ method, params });
      return { data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' };
    },
    async detach() { commands.push('detach'); },
  };
  const page = { context: () => ({ newCDPSession: async target => {
    assert.equal(target, page); commands.push('attach'); return session;
  } }) };
  const sample = { index: 6, actualTop: 3078, requestedTop: 3078, layoutChecked: false,
    nativeFrames: [{ timestamp: 16 }], nativeFrameAttempts: [
    { disposition: 'qualified' },
    { disposition: 'pending', foreground: { visibilityState: 'visible', hidden: false, hasFocus: true } },
  ] };
  return { commands, session, network: 'testnet', engine: 'chromium', profileFilter: 'portrait',
    smoke: false, page, view: 'galaxy', area: { id: 'scroll-186', className: 'galaxy-scroll', document: false },
    sample, ...overrides };
};

test('a pending screenshot cannot deliver, replace or retry the second callback', () => screenshotFixture(async f => {
  const target = frameTarget(), { page, sample } = target;
  let frames = 0, measured = false, release;
  const visible = { visibilityState: 'visible', hidden: false, hasFocus: true };
  const receipt = timestamp => ({ ...visible, timeOrigin: 1, sameDocument: true, timestamp,
    before: { ...visible, timeOrigin: 1, sameDocument: true } });
  page.evaluateHandle = async () => ({ async dispose() {} });
  page.evaluate = async fn => {
    if (fn === readLayoutVisibility) return visible;
    if (fn === settleLayoutFonts || fn === finishFiniteLayoutTransitions) return { before: true, after: true };
    if (fn === observeNativeLayoutFrame) {
      if (++frames === 1) return receipt(16);
      return new Promise(resolve => { release = resolve; });
    }
    assert.equal(fn, measureLayoutDom); measured = true;
    return { documentIdentity: { sameDocumentBefore: true, sameDocumentAfter: true } };
  };
  await f.diagnostic.start();
  const result = measureBrowserLayout(page, { evidence: sample, onPhase: phase => {
    f.diagnostic.setPhase(`galaxy/scroll-186/6/layout-${phase}@3078`);
    if (phase === 'settle-animation-frame-2') f.diagnostic.watchGalaxyFrame(target);
  } });
  await delay(30);
  const record = f.evidence.pendingFrameScreenshot;
  assert.equal(record.status, 'saved');
  assert.equal(record.phase, framePhase);
  assert.ok(Date.parse(record.startedAt) >= Date.parse(f.evidence.pending.observedAt));
  assert.ok(Date.parse(record.requestedAt) >= Date.parse(record.startedAt));
  assert.equal(record.replacesNativeFrame, false); assert.equal(record.mayStimulateRendering, true);
  assert.equal(record.originalCallbackObservedAt, undefined);
  assert.deepEqual(target.commands, ['attach', { method: 'Page.captureScreenshot',
    params: { format: 'png', fromSurface: true, captureBeyondViewport: false } }, 'detach']);
  assert.ok(fs.existsSync(path.join(f.directory, record.file)));
  assert.equal(f.commands.some(item => item.name === 'Tracing.end'), false);
  assert.equal(measured, false); assert.equal(frames, 2); assert.equal(sample.nativeFrames.length, 1);
  release(receipt(32));
  assert.deepEqual((await result).nativeFrameSettlement.frames.map(frame => frame.timestamp), [16, 32]);
  assert.equal(measured, true); assert.equal(frames, 2);
  assert.equal(record.originalCallbackDisposition, 'qualified');
  const repeat = frameTarget();
  f.diagnostic.setPhase(framePhase); f.diagnostic.watchGalaxyFrame(repeat); await delay(25);
  assert.deepEqual(repeat.commands, []); assert.equal(target.commands.length, 3);
  await f.diagnostic.finish();
  assert.equal(f.evidence.trace.saved, true); assert.equal(f.evidence.changesVerdict, false);
}));

test('the screenshot is scoped to an existing traced Testnet portrait Galaxy stall', async () => {
  for (const [options, config, phase] of [
    [{ network: 'mainnet' }], [{ engine: 'webkit' }], [{ profileFilter: 'landscape' }], [{ smoke: true }],
    [{ view: 'admin-scenes' }], [{ area: { className: 'other' } }], [{}, { traceRequested: false }],
    [{}, { captureOnPending: true }], [{}, {}, 'galaxy/scroll-186/6/layout-settle-animation-frame-1@3078'],
  ]) await screenshotFixture(async f => {
    const target = frameTarget(options);
    await f.diagnostic.start(); f.diagnostic.setPhase(phase ?? framePhase); f.diagnostic.watchGalaxyFrame(target);
    await delay(15);
    assert.deepEqual(target.commands, []); assert.equal(f.evidence.pendingFrameScreenshot, undefined);
  }, config);
});

test('phase changes before the host hint or during attach prevent late capture', () => screenshotFixture(async f => {
  await f.diagnostic.start();
  const target = frameTarget();
  f.diagnostic.setPhase(framePhase); f.diagnostic.watchGalaxyFrame(target);
  f.diagnostic.setPhase('measurement'); await delay(20);
  assert.deepEqual(target.commands, []); assert.equal(f.evidence.pendingFrameScreenshot, undefined);
  let attached;
  target.page.context = () => ({ newCDPSession: () => new Promise(resolve => { attached = resolve; }) });
  f.diagnostic.setPhase(framePhase); f.diagnostic.watchGalaxyFrame(target); await delay(20);
  f.diagnostic.setPhase('measurement'); attached(target.session); await delay(1);
  assert.deepEqual(target.commands, ['detach']);
  assert.equal(f.evidence.pendingFrameScreenshot.status, 'skipped');
}));

test('only a visible matching scroll sample awaiting its second native callback is eligible', () => screenshotFixture(async f => {
  await f.diagnostic.start();
  for (const change of [
    sample => { sample.actualTop = 3000; },
    sample => { sample.nativeFrames = []; },
    sample => { sample.nativeFrameAttempts[0].disposition = 'pending'; },
    sample => { sample.nativeFrameAttempts[1].disposition = 'qualified'; },
    sample => { sample.nativeFrameAttempts[1].foreground.hasFocus = false; },
    sample => { sample.layoutChecked = true; },
  ]) {
    const target = frameTarget(); change(target.sample);
    f.diagnostic.setPhase(framePhase); f.diagnostic.watchGalaxyFrame(target);
    await delay(15);
    assert.deepEqual(target.commands, []); assert.equal(f.evidence.pendingFrameScreenshot, undefined);
  }
}));

for (const mode of ['blocked', 'error', 'invalid']) test(`the original failure survives a capture problem (${mode})`,
  () => screenshotFixture(async f => {
    const target = frameTarget();
    target.session.send = async () => {
      if (mode === 'blocked') return never();
      if (mode === 'invalid') return { data: 'invalid' };
      throw Error('diagnostic screenshot failed');
    };
    await f.diagnostic.start(); f.diagnostic.setPhase(framePhase); f.diagnostic.watchGalaxyFrame(target);
    await delay(20);
    assert.equal(f.evidence.failure, undefined);
    f.diagnostic.noteFailure(Error('original scope deadline')); await f.diagnostic.finish();
    assert.match(f.evidence.failure.error, /original scope deadline/);
    assert.equal(f.evidence.trace.stopReason, 'scope-failure'); assert.equal(f.evidence.trace.saved, true);
    assert.equal(f.evidence.pendingFrameScreenshot.file, undefined);
    assert.equal(f.evidence.pendingFrameScreenshot.originalCallbackObservedAt, undefined);
    if (mode === 'blocked') assert.equal(f.evidence.pendingFrameScreenshot.status, 'incomplete');
    else assert.equal(f.evidence.errors.at(-1).stage, 'pending-frame-screenshot');
  }));
