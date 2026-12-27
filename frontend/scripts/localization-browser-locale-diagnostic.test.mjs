import test from 'node:test';
import assert from 'node:assert/strict';
import { runWithLocaleTraceDiagnostic } from './localization-browser-locale-diagnostic.mjs';

const never = () => new Promise(() => {});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function setup({ finish = async () => {}, start = async () => {} } = {}) {
  const events = [], entry = {}, options = [], failures = [];
  let active;
  const createDiagnostic = config => {
    options.push(config);
    const evidence = config.evidence;
    evidence.trace = { started: false };
    return { evidence,
      async start() {
        events.push('native-start-requested'); await start();
        evidence.trace.started = true; evidence.trace.startedAt = new Date().toISOString();
        events.push('native-start-settled');
      },
      noteFailure(error) { failures.push(error); events.push('failure'); },
      async finish() { events.push('finish-requested'); await finish(); events.push('finish-settled'); },
    };
  };
  const run = operation => runWithLocaleTraceDiagnostic({ scopeName: 'locale', engine: 'chromium',
    entry, browser: {}, directory: '/synthetic-only', traceRequested: true, operation,
    createDiagnostic, activate: value => { active = value; }, save: () => events.push('saved') });
  return { run, entry, events, options, failures, active: () => active, createDiagnostic };
}

test('native tracing settles before the first layout and remains owned through all later locale views', async () => {
  const f = setup();
  await f.run(async () => {
    assert.deepEqual(f.events, ['native-start-requested', 'native-start-settled']);
    assert.ok(f.active());
    for (const phase of ['home', 'galaxy', 'admin-scenes', 'story-campaign', 'standalone/final-layout']) {
      f.events.push(phase);
      assert.ok(f.active(), phase);
      assert.equal(f.entry.localeTraceDiagnostic.traceCoverage.finishRequestedAt, null);
    }
  });
  assert.equal(f.options.length, 1);
  assert.equal(f.options[0].captureOnPending, false);
  assert.equal(f.entry.localeTraceDiagnostic.scope, 'whole-locale');
  assert.equal(f.entry.localeTraceDiagnostic.kind, 'chromium-whole-locale-diagnostic-v1');
  const coverage = f.entry.localeTraceDiagnostic.traceCoverage;
  assert.ok(coverage.nativeTraceStartedAt && coverage.nativeStartSettledAt);
  assert.ok(Date.parse(coverage.nativeTraceStartedAt) <= Date.parse(coverage.nativeStartSettledAt));
  assert.ok(Date.parse(coverage.localeChecksCompletedAt) <= Date.parse(coverage.finishRequestedAt));
  assert.ok(Date.parse(coverage.finishRequestedAt) <= Date.parse(coverage.finishedAt));
  assert.ok(f.events.indexOf('standalone/final-layout') < f.events.indexOf('finish-requested'));
  assert.ok(f.events.indexOf('finish-settled') < f.events.indexOf('saved'));
  assert.equal(f.active(), undefined);
  assert.deepEqual(f.failures, []);
});

test('an actual late Admin error escapes immediately even when diagnostic cleanup never resolves', async () => {
  const f = setup({ finish: never });
  const original = Error('actual admin-scenes native callback remained pending');
  let timer;
  try {
    await assert.rejects(Promise.race([
      f.run(async () => { f.events.push('home', 'galaxy', 'admin-scenes'); throw original; }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error('cleanup masked actual failure')), 200); }),
    ]), error => error === original);
  } finally { clearTimeout(timer); }
  assert.deepEqual(f.failures, [original]);
  assert.ok(f.events.indexOf('admin-scenes') < f.events.indexOf('failure'));
  assert.ok(f.events.indexOf('failure') < f.events.indexOf('finish-requested'));
  assert.equal(f.entry.localeTraceDiagnostic.traceCoverage.localeChecksCompletedAt, null);
  assert.equal(f.active(), undefined);
});

test('late diagnostic cleanup rejection never replaces the actual locale failure', async () => {
  const f = setup({ finish: async () => { throw Error('diagnostic-only failure'); } });
  const original = Error('preserved original locale error');
  await assert.rejects(f.run(async () => { throw original; }), error => error === original);
  await delay(0);
  assert.match(f.entry.localeTraceDiagnostic.traceCoverage.finishError, /diagnostic-only failure/);
  assert.deepEqual(f.failures, [original]);
});

test('the scope wrapper does not run any layout or manufacture native frame evidence', async () => {
  const f = setup();
  await f.run(async () => {});
  const coverage = f.entry.localeTraceDiagnostic.traceCoverage;
  assert.equal(coverage.firstLayoutAt, null);
  assert.equal(coverage.lastLayoutAt, null);
  assert.equal(coverage.layoutCallsStarted, 0);
  assert.equal(coverage.layoutCallsCompleted, 0);
  assert.equal(coverage.layoutCallsFailed, 0);
  assert.equal('nativeFrames' in f.entry.localeTraceDiagnostic, false);
});

test('every explicit trace request value is passed unchanged by the wrapper', async () => {
  for (const traceRequested of [false, true]) {
    const f = setup();
    await runWithLocaleTraceDiagnostic({ scopeName: 'locale', engine: 'chromium', entry: f.entry,
      browser: {}, directory: '/synthetic-only', traceRequested, operation: async () => {},
      activate() {}, createDiagnostic: f.createDiagnostic });
    assert.equal(f.options[0].traceRequested, traceRequested);
  }
});

for (const [scopeName, engine] of [['locale', 'webkit'], ['negative-native-document-identity', 'chromium']])
  test(`${engine}/${scopeName} keeps its complete original operation without Chromium instrumentation`, async () => {
    let called = 0;
    await runWithLocaleTraceDiagnostic({ scopeName, engine, operation: async () => { called++; },
      createDiagnostic: () => { throw Error('unexpected diagnostic'); } });
    assert.equal(called, 1);
  });


test('whole-locale ownership forwards the explicit collector profile without changing the operation', async () => {
  for (const collectorProfile of [undefined, 'legacy-stacks-8m-3s', 'timeline-8m-3s', 'timeline-32m-8s']) {
    const f = setup(); let operations = 0;
    await runWithLocaleTraceDiagnostic({ scopeName: 'locale', engine: 'chromium', entry: f.entry,
      browser: {}, directory: '/synthetic-only', traceRequested: true, collectorProfile,
      operation: async () => { operations++; }, activate() {}, createDiagnostic: f.createDiagnostic });
    assert.equal(operations, 1); assert.equal(f.options[0].collectorProfile, collectorProfile);
    assert.equal(f.options[0].captureOnPending, false);
  }
});
