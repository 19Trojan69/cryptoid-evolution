import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidateRoot = path.resolve(here, '../../..');
const repository = path.resolve(process.env.QA_ISOLATION_REPOSITORY ||
  (existsSync(path.join(candidateRoot, 'frontend/package.json')) ? candidateRoot : path.join(candidateRoot, 'cryptoid-block06')));
const privateProposal = path.resolve(here, '../proposed');
const proposal = path.resolve(process.env.QA_ISOLATION_PROPOSAL ||
  (existsSync(privateProposal) ? privateProposal : repository));
// Audited original assertion block from all six published/candidate checkers.
// The tests below execute that actual proposed source, rather than reimplement
// the decision predicates in a second validator.
const ORIGINAL_ASSERTION_SHA256 = 'be3e130e7a560f703319428ffaf3faea01973bea1692dae839bec0a85851a65c';
async function checkers(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await checkers(filename));
    else if (entry.name === 'verify_browser_playback.mjs' && /slate-block0[1-6]-/.test(filename)) files.push(filename);
  }
  return files.sort();
}
function acceptanceBlock(source) {
  const start = source.indexOf('            assert.ok(ended && fade && finish && returning');
  assert.ok(start >= 0, 'Actual producer-ended assertion must remain in the checker');
  const endText = '            entry.passed = true;';
  const end = source.indexOf(endText, start);
  assert.ok(end > start);
  return source.slice(start, end + endText.length);
}
function makeProbe() {
  const event = (type, at, mediaTime, extra = {}) => ({ type, at, wallAt: 1_000_000 + at,
    mediaTime, audioClockMs: at - 1000, duration: 10, rate: 1, paused: false,
    ended: type === 'ended', error: null, ...extra });
  const events = [event('start', 1000, 0)];
  for (let index = 1; index <= 11; index++) events.push(event('timeupdate', 1000 + index * 800, index * .8));
  events.push(event('ended', 10_600, 10), event('fade-start', 10_750, 10),
    event('return', 11_500, 10), event('finish', 12_500, 10));
  return { started: 1000, startedWall: 1_001_000, events };
}
function execute(block, probe, errors = [], violations = []) {
  const entry = { passed: false };
  const pick = name => probe.events.find(event => event.type === name);
  Function('assert', 'probe', 'ended', 'fade', 'finish', 'returning', 'errors', 'violations', 'entry', block)(
    assert, probe, pick('ended'), pick('fade-start'), pick('finish'), pick('return'), errors, violations, entry);
  return entry;
}

const files = await checkers(path.join(proposal, 'docs'));
test('Exactly six required checkers retain the original acceptance predicate source', async () => {
  assert.equal(files.length, 6);
  assert.deepEqual(files.map(file => file.match(/slate-block(0[1-6])-/)[1]).sort(), ['01','02','03','04','05','06']);
  for (const filename of files) {
    const block = acceptanceBlock(await fs.readFile(filename, 'utf8'));
    assert.equal(createHash('sha256').update(block).digest('hex'), ORIGINAL_ASSERTION_SHA256,
      `Original acceptance predicates changed in ${filename}`);
  }
});

for (const filename of files) {
  const source = await fs.readFile(filename, 'utf8');
  const block = acceptanceBlock(source);
  const name = path.relative(proposal, filename);
  test(`${name}: exact250ms fade boundary passes; one millisecond earlier fails`, () => {
    assert.equal(execute(block, makeProbe()).passed, true);
    const probe = makeProbe();
    probe.events.find(event => event.type === 'fade-start').at--;
    assert.throws(() => execute(block, probe), /cannot fade early/);
  });
  test(`${name}: missing producer end, DOM fade or transition callbacks cannot pass`, () => {
    for (const omitted of ['ended', 'fade-start', 'return', 'finish']) {
      const probe = makeProbe();
      probe.events = probe.events.filter(event => event.type !== omitted);
      assert.throws(() => execute(block, probe), /mandatory/);
    }
  });
  test(`${name}: producer completion and fade/return/finish ordering remain strict`, () => {
    const wrongOrder = makeProbe();
    wrongOrder.events.find(event => event.type === 'return').at = 10_749;
    assert.throws(() => execute(block, wrongOrder), /retained through fade/);
    const incomplete = makeProbe();
    incomplete.events.find(event => event.type === 'ended').mediaTime = 9.949;
    assert.throws(() => execute(block, incomplete), /complete declared source duration/);
  });
  test(`${name}: rate changes, missing rates, seeks and media errors reject`, () => {
    for (const badRate of [undefined, 0, 1.000001, 2]) {
      const probe = makeProbe();
      probe.events[1].rate = badRate;
      assert.throws(() => execute(block, probe), /rate must be exactly 1/);
    }
    const seeking = makeProbe(); seeking.events.push({ ...seeking.events[1], type: 'seeked' });
    assert.throws(() => execute(block, seeking), /No seek may skip speech/);
    const mediaError = makeProbe(); mediaError.events[1].error = 3;
    assert.throws(() => execute(block, mediaError), /Media playback errors/);
  });
  test(`${name}: stalled or reversed progress, page errors and network violations reject`, () => {
    const sparse = makeProbe();
    sparse.events = sparse.events.filter(event => event.type !== 'timeupdate').concat(
      makeProbe().events.filter(event => event.type === 'timeupdate').slice(0, 10));
    assert.throws(() => execute(block, sparse));
    const reversed = makeProbe();
    reversed.events.filter(event => event.type === 'timeupdate')[5].mediaTime = 0;
    assert.throws(() => execute(block, reversed));
    assert.throws(() => execute(block, makeProbe(), ['actual page error']));
    assert.throws(() => execute(block, makeProbe(), [], [{ method: 'POST' }]));
  });
  test(`${name}: request overflow appearing during final async observations cannot remain passed`, async () => {
    const start = source.indexOf('            for (const [event, listener] of requestObservers) page.off(event, listener);');
    const end = source.indexOf('            console.log(', start);
    assert.ok(start >= 0 && end > start, 'Final async request observations must remain qualified');
    const actualFinalizer = source.slice(start, end);
    const finalize = Function('entry', 'overflow', `return (async () => {
      let nativeRequestOverflow = false;
      let nativeRequestsFrozen = false;
      const nativeRequests = [];
      const requestObservers = ['request', 'response', 'requestfinished', 'requestfailed'].map(event => [event, () => {}]);
      const detached = [];
      const page = { off: event => detached.push(event) };
      const nativeRequestTasks = [Promise.resolve().then(() => {
        nativeRequests.push({ type: 'late-response-observation' });
        nativeRequestOverflow = overflow;
      })];
      ${actualFinalizer}
      if (detached.length !== 4 || !nativeRequestsFrozen) throw Error('Native request window was not frozen');
      return entry;
    })();`);
    const healthy = await finalize({ passed: true }, false);
    assert.equal(healthy.passed, true);
    assert.equal(healthy.nativeRequestOverflow, false);
    const failed = await finalize({ passed: true }, true);
    assert.equal(failed.passed, false);
    assert.equal(failed.nativeRequestOverflow, true);
    assert.match(failed.failure, /overflowed after pending observations/);
    const originalFailure = await finalize({ passed: false, failure: 'original producer failure' }, true);
    assert.equal(originalFailure.passed, false);
    assert.equal(originalFailure.failure, 'original producer failure');
  });
  test(`${name}: actual HTTP observers detach before pending sizes settle and frozen diagnostics reject late callbacks`, async () => {
    const setupStart = source.indexOf('          const nativeRequests = [], nativeRequestTasks = [], requestObservers = [];');
    const setupEnd = source.indexOf("          await context.route('**/*'", setupStart);
    const finalizeStart = source.indexOf('            for (const [event, listener] of requestObservers) page.off(event, listener);');
    const finalizeEnd = source.indexOf('            console.log(', finalizeStart);
    assert.ok(setupStart >= 0 && setupEnd > setupStart && finalizeStart > setupEnd && finalizeEnd > finalizeStart);
    const page = new EventEmitter();
    const entry = { passed: true };
    const host = Function('page', 'entry', `${source.slice(setupStart, setupEnd)}
      return { finalize: async () => { ${source.slice(finalizeStart, finalizeEnd)} },
        snapshot: () => ({ frozen: nativeRequestsFrozen, rows: [...nativeRequests],
          taskCount: nativeRequestTasks.length, overflow: nativeRequestOverflow }) };`)(page, entry);
    let resolveSizes;
    const sizes = new Promise(resolve => { resolveSizes = resolve; });
    const request = { url: () => 'http://127.0.0.1/story/real-clip.mp3', method: () => 'GET',
      resourceType: () => 'media', headers: () => ({ range: 'bytes=0-' }),
      sizes: () => sizes, failure: () => ({ errorText: 'native host teardown' }) };
    const response = { request: () => request, url: request.url, status: () => 206,
      headers: () => ({ 'content-type': 'audio/mpeg', 'content-range': 'bytes0-999/1000' }) };
    page.emit('request', request); page.emit('response', response); page.emit('requestfinished', request);
    assert.equal(host.snapshot().rows.length, 3);
    const staleFailureCallback = page.listeners('requestfailed')[0];
    const finalizing = host.finalize();
    for (const event of ['request', 'response', 'requestfinished', 'requestfailed']) {
      assert.equal(page.listenerCount(event), 0, `${event} listener must detach before native size promise settles`);
    }
    assert.equal(host.snapshot().frozen, false, 'Already observed size result must be retained before freeze');
    resolveSizes({ responseBodySize: 1000 });
    await finalizing;
    assert.equal(host.snapshot().frozen, true);
    assert.equal(host.snapshot().rows.length, 4);
    assert.equal(entry.nativeRequestCapture.observersDetached, true);
    assert.equal(entry.nativeRequestCapture.frozen, true);
    assert.equal(entry.nativeRequestCapture.endedBeforeHostTeardown, true);
    const accepted = JSON.stringify(entry.nativeRequests);
    page.emit('requestfailed', request);
    staleFailureCallback(request);
    assert.equal(JSON.stringify(entry.nativeRequests), accepted, 'Frozen native evidence must ignore late host events');
    assert.equal(host.snapshot().rows.length, 4);
    assert.equal(entry.passed, true);
  });
}
