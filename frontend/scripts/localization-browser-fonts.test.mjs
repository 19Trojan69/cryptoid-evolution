import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createOriginalFontCache, loadRegisteredProductionFonts, originalFontUrl, originalFontEvidenceErrors } from './localization-browser-fonts.mjs';

const fontUrl = 'https://fonts.gstatic.com/s/oxanium/v1/original.woff2';
const cssUrl = 'https://fonts.googleapis.com/css2?family=Oxanium';
const cssText = (urls = [fontUrl]) => urls.map(url => `@font-face { font-family: "Oxanium"; src: url("${url}") format("woff2"); }`).join('\n');
function mockRoute(responses, url = fontUrl, method = 'GET', headers = { 'user-agent': 'test-browser' }) {
  const calls = [], fulfilled = [], aborted = [];
  return { calls, fulfilled, aborted, request: () => ({ url: () => url, method: () => method, headers: () => headers,
    resourceType: () => url.startsWith('https://fonts.googleapis.com/') ? 'stylesheet' : 'font' }),
    fetch: async options => { calls.push(options); const result = responses.shift(); if (result instanceof Error) throw result; return result; },
    fulfill: async response => fulfilled.push(response), abort: async reason => aborted.push(reason) };
}
const response = (body, status = 200, type = 'font/woff2') => ({ status: () => status, body: async () => Buffer.from(body),
  headers: () => ({ 'content-type': type, 'content-encoding': 'gzip', 'content-length': '999', 'access-control-allow-origin': '*' }) });
const seed = async (serve, urls = [fontUrl]) => { const route = mockRoute([response(cssText(urls), 200, 'text/css')], cssUrl); await serve(route); return route; };

test('font qualification requires its exact CSS declaration; no host or path prefix grants permission', () => {
  assert.equal(originalFontUrl(cssUrl), true); assert.equal(originalFontUrl(fontUrl), false); assert.equal(originalFontUrl(fontUrl, [fontUrl]), true);
  for (const url of ['http://fonts.googleapis.com/css2', 'https://user:password@fonts.googleapis.com/css2',
    'https://fonts.googleapis.com:443/css2', 'https://fonts.googleapis.com/css2#fragment',
    'https://fonts.googleapis.com/css2?x=\n', 'https://fonts.gstatic.com/s/unrelated.woff2', 'https://fonts.googleapis.com/other'])
    assert.equal(originalFontUrl(url, [fontUrl]), false);
});
test('retries preserve original decoded bytes and transport metadata; later requests reuse them', async () => {
  const records = [], failures = [], sources = [], serve = createOriginalFontCache(records, failures, sources);
  await seed(serve);
  const route = mockRoute([new Error('ECONNRESET'), response('font bytes', 503), response('font bytes')]); await serve(route);
  const record = records.find(item => item.kind === 'font');
  assert.equal(route.calls.length, 3); assert.deepEqual(route.fulfilled[0].body, Buffer.from('font bytes'));
  assert.equal(route.fulfilled[0].headers['content-encoding'], undefined); assert.equal(route.fulfilled[0].headers['content-length'], undefined);
  assert.equal(record.sha256, createHash('sha256').update('font bytes').digest('hex'));
  assert.equal(record.transport.originalContentEncoding, 'gzip'); assert.equal(record.transport.deliveredContentEncoding, null);
  assert.equal(record.attempts.length, 3); assert.deepEqual(failures, []); assert.deepEqual(originalFontEvidenceErrors(records, sources), []);
  const repeat = mockRoute([]); await serve(repeat); assert.equal(repeat.calls.length, 0); assert.deepEqual(repeat.fulfilled[0].body, Buffer.from('font bytes'));
});
test('exhaustion aborts and remains a failure without a replacement font or wider retry budget', async () => {
  const records = [], failures = [], serve = createOriginalFontCache(records, failures); await seed(serve);
  const route = mockRoute([new Error('network'), response('', 200), response('', 404)]); await serve(route);
  assert.equal(route.calls.length, 3); assert.deepEqual(route.fulfilled, []); assert.deepEqual(route.aborted, ['failed']);
  assert.equal(failures[0].exhausted, true); assert.equal(records.filter(item => item.kind === 'font').length, 0);
  assert.ok(route.calls.every(options => options.timeout === 10000 && options.maxRedirects === 0 && options.maxRetries === 0));
});
test('writes, foreign hosts, and undeclared source paths are logged and aborted before fetch', async () => {
  for (const route of [mockRoute([], fontUrl, 'POST'), mockRoute([], 'https://example.com/font'), mockRoute([])]) {
    const failures = [], serve = createOriginalFontCache([], failures); await serve(route);
    assert.equal(route.calls.length, 0); assert.deepEqual(route.aborted, ['blockedbyclient']);
    assert.equal(failures[0].stage, 'blocked-font-request'); assert.equal(failures[0].resourceType, 'font');
  }
});
test('a newly declared explicit source URL is allowed only after its exact original CSS bytes arrive', async () => {
  const declared = 'https://fonts.gstatic.com/l/font?kit=synthetic-exact&skey=fixture&v=1';
  const records = [], failures = [], sources = [], serve = createOriginalFontCache(records, failures, sources);
  assert.equal(serve.allowed(declared), false); const css = await seed(serve, [declared]); assert.equal(serve.allowed(declared), true);
  assert.equal(serve.allowed(declared.replace('v=1', 'v=2')), false);
  const route = mockRoute([response('unchanged source bytes')], declared); await serve(route);
  assert.deepEqual(css.fulfilled[0].body, Buffer.from(cssText([declared]))); assert.equal(sources[0].cssText, cssText([declared]));
  assert.equal(records[1].sourceCssBindings[0].sha256, sources[0].sha256); assert.deepEqual(originalFontEvidenceErrors(records, sources), []);
});
test('the same declared font URL is not reused across different request header variants', async () => {
  const records = [], serve = createOriginalFontCache(records, []); await seed(serve);
  const first = mockRoute([response('engine A')]), second = mockRoute([response('engine B')], undefined, 'GET', { 'user-agent': 'other-browser' });
  await serve(first); await serve(second); assert.equal(second.calls.length, 1); assert.deepEqual(second.fulfilled[0].body, Buffer.from('engine B'));
  const fonts = records.filter(item => item.kind === 'font'); assert.notEqual(fonts[0].requestVariantSha256, fonts[1].requestVariantSha256);
});
test('CSS proof must contain the original bytes, exact source membership, and safe decoded transport', async () => {
  const records = [], sources = [], serve = createOriginalFontCache(records, [], sources); await seed(serve); await serve(mockRoute([response('font bytes')]));
  for (const mutate of [
    (r, s) => { s[0].cssText += ' '; },
    (r, s) => { s[0].fontUrls = [fontUrl + '?different']; },
    (r, s) => { r[1].sourceCssBindings = []; },
    (r, s) => { r[1].sourceCssBindings[0].sha256 = '0'.repeat(64); },
    (r, s) => { r[1].url = fontUrl + '?unlisted'; },
    (r, s) => { r[1].transport.deliveredContentEncoding = 'gzip'; },
    (r, s) => { r[1].transport.deliveredContentLength = '999'; },
  ]) {
    const assets = structuredClone(records), styles = structuredClone(sources); mutate(assets, styles);
    assert.ok(originalFontEvidenceErrors(assets, styles).length > 0);
  }
  assert.ok(originalFontEvidenceErrors(records, []).length > 0);
  assert.ok(originalFontEvidenceErrors(records.filter(item => item.kind === 'stylesheet'), sources).length > 0);
});
test('an invalid or non-CSS source response never grants a dependent font URL', async () => {
  for (const css of ['<html>Error</html>', '@font-face{src:url("https://foreign.example/font.woff2")}']) {
    const records = [], failures = [], sources = [], serve = createOriginalFontCache(records, failures, sources);
    const route = mockRoute(Array.from({ length: 3 }, () => response(css, 200, css.startsWith('<') ? 'text/html' : 'text/css')), cssUrl);
    await serve(route); assert.equal(serve.allowed(fontUrl), false); assert.equal(sources.length, 0); assert.equal(records.length, 0);
    assert.equal(failures[0].exhausted, true); assert.equal(route.calls.length, 3);
  }
});
test('blocked font delivery is logged and drained before its context can close', async () => {
  const failures = [], serve = createOriginalFontCache([], failures), route = mockRoute([]);
  let release;
  route.abort = () => new Promise(resolve => { release = resolve; });
  const blocked = serve.block(route, 'Undeclared stylesheet dependency');
  assert.equal(failures[0].stage, 'blocked-font-request');
  await assert.rejects(serve.drain(10), /did not settle/);
  release(); await blocked; await serve.drain(100);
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
  const css = mockRoute([response(cssText(), 200, 'text/css')], 'https://fonts.googleapis.com/css2?family=Oxanium');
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
  await seed(serve);
  let release;
  route.fulfill = () => new Promise(resolve => { release = resolve; });
  const task = serve(route);
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(serve.drain(10), /did not settle before context close/);
  release(); await task; await serve.drain(100);
});
