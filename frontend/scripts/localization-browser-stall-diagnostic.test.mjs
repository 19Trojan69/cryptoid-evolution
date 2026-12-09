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
  const browser = { newBrowserCDPSession: options.newSession ?? (async () => client) };
  const evidence = {};
  const diagnostic = createChromiumStallDiagnostic({ browser, directory, evidence,
    stallMs: 10000, commandMs: 30, flushMs: 70, sampleMs: 10000,
    sampleProcesses: () => ({ supported: true, processes: [{ pid: 10, residentBytes: 1000 }] }), ...options.config });
  try { await run({ diagnostic, evidence, client, commands, directory, bytes }); }
  finally { await diagnostic.finish(); fs.rmSync(directory, { recursive: true, force: true }); }
}

test('ordinary completion closes and discards the trace without changing any test verdict', () => fixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('galaxy/layout-measurement@0');
  await f.diagnostic.finish();
  assert.equal(f.evidence.changesVerdict, false);
  assert.equal(f.evidence.trace.discarded, true); assert.equal(f.evidence.trace.saved, false);
  assert.equal(f.commands.filter(item => item.name === 'IO.read').length, 0);
  assert.equal(fs.existsSync(path.join(f.directory, 'chromium-trace.json.gz')), false);
  assert.deepEqual(f.commands.find(item => item.name === 'Tracing.start').args.traceConfig.includedCategories, galaxyTraceCategories);
  assert.deepEqual(f.evidence.errors, []);
}));

test('a pending phase saves host evidence before requesting an independent trace flush', () => fixture(async f => {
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

test('a scope failure preserves its original phase during browser teardown', () => fixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('galaxy/layout-measurement@11970');
  f.diagnostic.noteFailure(Error('original scope deadline'));
  f.diagnostic.setPhase('browser-close');
  await f.diagnostic.finish();
  assert.equal(f.evidence.phase, 'galaxy/layout-measurement@11970');
  assert.match(f.evidence.failure.error, /original scope deadline/);
  assert.equal(f.evidence.trace.saved, true);
}));

test('phase changes replace the pending timer and finished observers cannot rearm it', () => fixture(async f => {
  await f.diagnostic.start(); f.diagnostic.setPhase('first');
  await delay(15); f.diagnostic.setPhase('second');
  await delay(15); await f.diagnostic.finish();
  f.diagnostic.setPhase('after-finish'); await delay(45);
  assert.equal(f.evidence.pending, undefined); assert.equal(f.evidence.phase, 'second');
  assert.equal(f.commands.filter(item => item.name === 'Tracing.end').length, 1);
}, { config: { stallMs: 40 } }));

for (const command of ['Tracing.end', 'IO.read']) test(`a blocked ${command} cannot prevent bounded observer cleanup`, () => fixture(async f => {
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

test('absent tracingComplete remains bounded and is not mislabeled as a captured trace', () => fixture(async f => {
  await f.diagnostic.start(); f.diagnostic.noteFailure(Error('case failure')); await f.diagnostic.finish();
  assert.equal(f.evidence.trace.saved, false);
  assert.ok(f.evidence.errors.some(error => error.stage === 'trace-flush'));
  assert.equal(f.client.listenerCount('Tracing.tracingComplete'), 0);
}, { send: async () => ({}) }));

test('unbounded trace bytes cannot exceed the configured storage limit', () => fixture(async f => {
  await f.diagnostic.start(); f.diagnostic.noteFailure(Error('case failure')); await f.diagnostic.finish();
  assert.equal(f.evidence.trace.saved, false);
  assert.ok(f.evidence.errors.some(error => /bounded byte limit/.test(error.error)));
  assert.equal(fs.existsSync(path.join(f.directory, 'chromium-trace.json.gz')), false);
}, { config: { maxTraceBytes: 1 } }));

test('a blocked trace start preserves host observations and returns within its own bound', () => fixture(async f => {
  const began = Date.now(); await f.diagnostic.start(); f.diagnostic.setPhase('unaltered-case');
  await f.diagnostic.finish();
  assert.ok(Date.now() - began < 1500);
  assert.ok(f.evidence.errors.some(error => error.stage === 'trace-start'));
  assert.equal(f.evidence.phase, 'unaltered-case'); assert.equal(f.evidence.trace.started, false);
}, { send: async name => name === 'Tracing.start' ? never() : {} }));

test('an unavailable process sampler is recorded without replacing the case error', () => fixture(async f => {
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

test('later pending phases never relabel the already captured trace', () => fixture(async f => {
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

test('a failure during diagnostic finish remains recorded even if discarding has begun', () => fixture(async f => {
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
