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

const traceSummary = events => summarizeBrowserTrace(gzipSync(JSON.stringify({ traceEvents: events })));
const nativeScroll = (ph, ts, { pid = 1, tid = 10, nodeId = 66, ...rest } = {}) => ({
  name: 'ScrollLayer', ph, ts, pid, tid,
  args: { data: { frame: 'actual-frame', nodeId, nodeName: "DIV class='galaxy-scroll'" } }, ...rest,
});

test('native scroll summaries match nested B/E scopes per thread and retain exact open targets', () => {
  const summary = traceSummary([
    { name: 'process_name', ph: 'M', pid: 1, args: { name: 'Renderer' } },
    nativeScroll('X', 0, { dur: 2 }),
    { name: 'FunctionCall', ph: 'B', ts: 3, pid: 1, tid: 10 },
    nativeScroll('B', 4),
    { name: 'Layout', ph: 'B', ts: 5, pid: 1, tid: 10 },
    { name: 'Layout', ph: 'E', ts: 6, pid: 1, tid: 10 },
    { ph: 'E', ts: 7, pid: 1, tid: 10 },
    { name: 'FunctionCall', ph: 'E', ts: 8, pid: 1, tid: 10 },
    nativeScroll('B', 10),
    { name: 'Layout', ph: 'B', ts: 11, pid: 1, tid: 10 },
    { ph: 'E', ts: 12, pid: 1, tid: 10 },
    // These ends and histories belong to different threads/processes, even
    // though their node IDs and the interleaved JSON timestamps are identical.
    nativeScroll('X', 1, { tid: 20, dur: 1 }),
    { ph: 'E', ts: 9, pid: 1, tid: 20 },
    nativeScroll('B', 15, { tid: 20 }),
    nativeScroll('X', 1, { pid: 2, dur: 1 }),
    nativeScroll('B', 20, { pid: 2 }),
  ]);
  assert.equal(summary.nativeScroll.completedOperations, 4);
  assert.equal(summary.nativeScroll.openOperationCount, 3);
  assert.deepEqual(summary.nativeScroll.openAtTraceEnd.map(record => ({
    pid: record.pid, tid: record.tid, ts: record.ts, nodeId: record.nodeId,
    previousCompletedCount: record.previousCompletedCount, matchingReliable: record.matchingReliable,
  })), [
    { pid: 1, tid: 10, ts: 10, nodeId: 66, previousCompletedCount: 2, matchingReliable: true },
    { pid: 1, tid: 20, ts: 15, nodeId: 66, previousCompletedCount: 1, matchingReliable: false },
    { pid: 2, tid: 10, ts: 20, nodeId: 66, previousCompletedCount: 1, matchingReliable: true },
  ]);
  const open = summary.nativeScroll.openAtTraceEnd[0];
  assert.equal(open.nodeName, "DIV class='galaxy-scroll'");
  assert.equal(open.frame, 'actual-frame'); assert.equal(open.processName, 'Renderer');
  assert.equal(open.recordedStack, false); assert.equal(summary.exactNativeDomNodeProven, true);
  assert.equal(summary.nativeScroll.unmatchedEnds, 1);
  assert.equal(summary.nativeScroll.observationScope, 'retained-trace-only');
  assert.equal(summary.nativeScroll.callerProven, false);
  assert.equal(summary.nativeScroll.blockingCauseProven, false);
  assert.equal(summary.v8SamplingEnabled, false);
});

test('previous native completions exclude X events that had not finished when an open scope began', () => {
  const summary = traceSummary([
    nativeScroll('X', 1, { dur: 20 }),
    nativeScroll('B', 10),
    nativeScroll('B', 30),
  ]);
  assert.equal(summary.nativeScroll.completedOperations, 1);
  assert.deepEqual(summary.nativeScroll.openAtTraceEnd.map(record => record.previousCompletedCount), [0, 1]);
});

test('native node histories do not conflate sectors, frames or unidentified targets', () => {
  const otherFrame = nativeScroll('X', 1, { dur: 1 });
  otherFrame.args.data.frame = 'other-frame';
  const summary = traceSummary([
    otherFrame, nativeScroll('X', 3, { nodeId: 67, dur: 1 }), nativeScroll('B', 5),
    nativeScroll('B', 6, { nodeId: null }),
  ]);
  assert.deepEqual(summary.nativeScroll.openAtTraceEnd.map(record => record.previousCompletedCount), [0, null]);
  const unidentified = traceSummary([nativeScroll('B', 1, { nodeId: null })]);
  assert.equal(unidentified.exactNativeDomNodeProven, false);
  assert.equal(unidentified.nativeScroll.openAtTraceEnd[0].nodeId, null);
});

test('malformed named ends do not silently close a different nested scope or prove the blocking cause', () => {
  const summary = traceSummary([
    nativeScroll('B', 1),
    { name: 'Layout', ph: 'B', ts: 2, pid: 1, tid: 10 },
    { name: 'ScrollLayer', ph: 'E', ts: 3, pid: 1, tid: 10 },
  ]);
  assert.equal(summary.nativeScroll.completedOperations, 0);
  assert.equal(summary.nativeScroll.mismatchedEnds, 1);
  assert.equal(summary.nativeScroll.openAtTraceEnd[0].matchingReliable, false);
  assert.equal(summary.nativeScroll.blockingCauseProven, false);
  const completed = traceSummary([nativeScroll('B', 1), { ph: 'E', ts: 2, pid: 1, tid: 10 }]);
  assert.equal(completed.nativeScroll.completedOperations, 1);
  assert.deepEqual(completed.nativeScroll.openAtTraceEnd, []);
  const incompleteX = traceSummary([nativeScroll('X', 1), nativeScroll('X', 2, { dur: -1 })]);
  assert.equal(incompleteX.nativeScroll.completedOperations, 0);
  assert.equal(incompleteX.exactNativeDomNodeProven, false);
});

test('open native scroll output is bounded without hiding the total or claiming omitted scopes', () => {
  const summary = traceSummary(Array.from({ length: 70 }, (_, index) => nativeScroll('B', index, { tid: index })));
  assert.equal(summary.nativeScroll.openOperationCount, 70);
  assert.equal(summary.nativeScroll.openAtTraceEnd.length, 64);
  assert.equal(summary.nativeScroll.openOperationsTruncated, true);
  assert.equal(summary.nativeScroll.openAtTraceEnd[0].ts, 6);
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
