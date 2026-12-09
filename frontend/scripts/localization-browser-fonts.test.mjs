import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createOriginalFontCache, loadRegisteredProductionFonts, originalFontUrl } from './localization-browser-fonts.mjs';

function mockRoute(responses, url = 'https://fonts.gstatic.com/s/oxanium/v1/original.woff2', method = 'GET', headers = { 'user-agent': 'test-browser' }) {
  const calls = [], fulfilled = [], aborted = [];
  return { calls, fulfilled, aborted, request: () => ({ url: () => url, method: () => method, headers: () => headers }),
    fetch: async options => { calls.push(options); const result = responses.shift(); if (result instanceof Error) throw result; return result; },
    fulfill: async response => fulfilled.push(response), abort: async reason => aborted.push(reason) };
}
const response = (body, status = 200) => ({ status: () => status, body: async () => Buffer.from(body),
  headers: () => ({ 'content-type': 'font/woff2', 'content-encoding': 'gzip', 'content-length': '999', 'access-control-allow-origin': '*' }) });

test('only exact original font hosts and paths qualify', () => {
  assert.equal(originalFontUrl('https://fonts.googleapis.com/css2?family=Oxanium'), true);
  assert.equal(originalFontUrl('https://fonts.gstatic.com/s/oxanium/v1/font.woff2'), true);
  for (const url of ['http://fonts.gstatic.com/s/font', 'https://fonts.gstatic.com/other', 'https://fonts.gstatic.com.evil.test/s/font', 'https://fonts.googleapis.com/other']) assert.equal(originalFontUrl(url), false);
});
test('retries return unchanged original bytes and record their hash; later requests reuse them', async () => {
  const records = [], failures = [], serve = createOriginalFontCache(records, failures);
  const route = mockRoute([new Error('ECONNRESET'), response('font bytes', 503), response('font bytes')]);
  await serve(route);
  assert.equal(route.calls.length, 3); assert.deepEqual(route.fulfilled[0].body, Buffer.from('font bytes'));
  assert.equal(route.fulfilled[0].headers['content-encoding'], undefined);
  assert.equal(records[0].sha256, createHash('sha256').update('font bytes').digest('hex'));
  assert.equal(records[0].attempts.length, 3); assert.deepEqual(failures, []);
  const repeat = mockRoute([]); await serve(repeat);
  assert.equal(repeat.calls.length, 0); assert.deepEqual(repeat.fulfilled[0].body, Buffer.from('font bytes'));
});
test('exhaustion aborts and remains a recorded failure instead of supplying a substitute font', async () => {
  const records = [], failures = [], route = mockRoute([new Error('network'), response('', 200), response('', 404)]);
  await createOriginalFontCache(records, failures)(route);
  assert.equal(route.calls.length, 3); assert.deepEqual(route.fulfilled, []); assert.deepEqual(route.aborted, ['failed']);
  assert.equal(failures[0].exhausted, true); assert.deepEqual(records, []);
  assert.ok(route.calls.every(options => options.timeout === 10000 && options.maxRedirects === 0 && options.maxRetries === 0));
});
test('write methods and unrelated hosts are rejected before any fetch', async () => {
  for (const route of [mockRoute([], 'https://fonts.gstatic.com/s/test', 'POST'), mockRoute([], 'https://example.com/font')]) {
    await assert.rejects(createOriginalFontCache([], [])(route)); assert.equal(route.calls.length, 0);
  }
});
test('the same font URL is never reused across differing request variants', async () => {
  const records = [], serve = createOriginalFontCache(records, []);
  const first = mockRoute([response('engine A')]);
  const second = mockRoute([response('engine B')], undefined, 'GET', { 'user-agent': 'other-browser' });
  await serve(first); await serve(second);
  assert.equal(second.calls.length, 1); assert.deepEqual(second.fulfilled[0].body, Buffer.from('engine B'));
  assert.notEqual(records[0].requestVariantSha256, records[1].requestVariantSha256);
});

const requested = ['400 16px "DM Mono"', '600 16px "Oxanium"', '600 16px "Rajdhani"', '400 16px "Space Grotesk"'];
const family = font => /"([^"]+)"$/.exec(font)[1];
function fakeFontSet(registered, load) {
  return {
    ready: Promise.resolve(),
    // This reproduces why fonts.check is not a registration test: fallback can
    // make it true even while the requested face does not exist in the set.
    check: () => true,
    [Symbol.iterator]: () => registered[Symbol.iterator](),
    load: load ?? (async font => [{ family: family(font), status: 'loaded' }]),
  };
}

test('a resolved fonts.ready cannot skip delayed stylesheet family registration', async () => {
  const registered = [], calls = [];
  const fonts = fakeFontSet(registered, async font => {
    assert.equal(registered.length, 4, 'No load call may run against the empty pre-import set');
    calls.push(font); return [{ family: family(font), status: 'loaded' }];
  });
  await fonts.ready;
  const timer = setTimeout(() => registered.push(...requested.map(font => ({ family: family(font), status: 'unloaded' }))), 20);
  try {
    const result = await loadRegisteredProductionFonts({ requested, timeoutMs: 1000, pollMs: 1 }, fonts);
    assert.deepEqual(calls, requested);
    assert.ok(result.every(font => font.registered && font.loaded && font.faceCount === 1));
  } finally { clearTimeout(timer); }
});

test('a missing registered family fails even when fonts.check and fonts.ready succeed', async () => {
  const registered = requested.slice(0, 3).map(font => ({ family: family(font) }));
  let loads = 0;
  await assert.rejects(loadRegisteredProductionFonts({ requested, timeoutMs: 20, pollMs: 1 }, fakeFontSet(registered, async () => { loads++; return []; })), /not registered.*space grotesk/);
  assert.equal(loads, 0);
});

test('registration never makes an empty result or a substitute face count as the requested font', async () => {
  const registered = requested.map(font => ({ family: family(font) }));
  for (const faces of [[], [{ family: 'Unrequested substitute', status: 'loaded' }]]) {
    await assert.rejects(loadRegisteredProductionFonts({ requested, timeoutMs: 100 }, fakeFontSet(registered, async () => faces)), /Production webfonts unavailable/);
  }
});

test('a registered face with a real transfer/load failure remains a blocking failure', async () => {
  const registered = requested.map(font => ({ family: family(font) }));
  await assert.rejects(loadRegisteredProductionFonts({ requested, timeoutMs: 100 }, fakeFontSet(registered, async () => { throw Error('Font transfer failed'); })), /Production webfonts unavailable.*Font transfer failed/);
});

test('context drain waits for delivery and font requests created by the completed CSS response', async () => {
  const records = [], failures = [], serve = createOriginalFontCache(records, failures);
  let releaseCss, releaseFont, fontTask;
  const cssReleased = new Promise(resolve => { releaseCss = resolve; });
  const fontReleased = new Promise(resolve => { releaseFont = resolve; });
  const font = mockRoute([response('original font bytes')]);
  font.fulfill = async () => { await fontReleased; };
  const css = mockRoute([response('original CSS bytes')], 'https://fonts.googleapis.com/css2?family=Oxanium');
  css.fulfill = async () => { await cssReleased; fontTask = serve(font); };
  const cssTask = serve(css);
  let drained = false;
  const waiting = serve.drain(1000).then(() => { drained = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(drained, false);
  releaseCss(); await cssTask;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(drained, false, 'The stylesheet response must not leave its spawned font request behind');
  releaseFont(); await fontTask; await waiting;
  assert.equal(drained, true); assert.equal(records.length, 2); assert.deepEqual(failures, []);
});

test('an unsettled font delivery cannot hold context shutdown without a bounded failure', async () => {
  const serve = createOriginalFontCache([], []), route = mockRoute([response('bytes')]);
  let release;
  route.fulfill = () => new Promise(resolve => { release = resolve; });
  const task = serve(route);
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(serve.drain(10), /did not settle before context close/);
  release(); await task; await serve.drain(100);
});
