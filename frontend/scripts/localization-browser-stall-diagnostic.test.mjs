import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { gzipSync } from 'node:zlib';
import { createChromiumStallDiagnostic, galaxyTraceCategories, summarizeBrowserTrace } from './localization-browser-stall-diagnostic.mjs';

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

test('the actual scan function propagates its original error without awaiting diagnostic cleanup', async () => {
  const source = fs.readFileSync(new URL('./localization-browser.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('async function scanScrollAreas(');
  const end = source.indexOf('\nasync function verifyAncestorClippingGuard()', start);
  assert.ok(start >= 0 && end > start);
  const original = Error('actual scroll discovery failed');
  const recorded = [], pendingCleanup = never(); let finished = false;
  const create = () => ({ start: async () => {}, noteFailure: error => recorded.push(error),
    finish: () => { finished = true; return pendingCleanup; } });
  const build = new Function('createChromiumStallDiagnostic', 'path', `
    const engine = 'chromium', browser = {}, output = '/synthetic-diagnostic-output';
    let activeScanDiagnostic;
    const setPhase = () => {};
    ${source.slice(start, end)}
    return scanScrollAreas;
  `);
  const scan = build(create, path);
  let timer;
  try {
    await assert.rejects(Promise.race([
      scan({ evaluate: async () => { throw original; } }, 'galaxy', { profile: 'portrait', locale: 'en' }, () => {}),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error('diagnostic cleanup masked the original error')), 200); }),
    ]), error => error === original);
  } finally { clearTimeout(timer); }
  assert.deepEqual(recorded, [original]); assert.equal(finished, true);
});

test('the real scan caller enables heavy tracing only for the exact explicit environment flag', async () => {
  const source = fs.readFileSync(new URL('./localization-browser.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('async function scanScrollAreas(');
  const end = source.indexOf('\nasync function verifyAncestorClippingGuard()', start);
  const build = new Function('createChromiumStallDiagnostic', 'path', 'process', `
    const engine = 'chromium', browser = {}, output = '/synthetic-diagnostic-output';
    let activeScanDiagnostic;
    const setPhase = () => {};
    ${source.slice(start, end)}
    return scanScrollAreas;
  `);
  for (const value of [undefined, '', '0', 'true', '1']) {
    let requested;
    const original = Error('actual scan remains failed');
    const create = options => {
      requested = options.traceRequested;
      return { start: async () => {}, noteFailure() {}, finish: async () => {} };
    };
    const scan = build(create, path, { env: { CRYPTOID_BROWSER_GALAXY_TRACE: value } });
    await assert.rejects(scan({ evaluate: async () => { throw original; } }, 'galaxy',
      { profile: 'portrait', locale: 'en' }, () => {}), error => error === original);
    assert.equal(requested, value === '1');
  }
});
