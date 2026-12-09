import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createOriginalFontCache, originalFontUrl } from './localization-browser-fonts.mjs';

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
