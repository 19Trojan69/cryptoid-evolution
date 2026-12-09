import { createHash } from 'node:crypto';
import { extractDeclaredOriginalFontUrls, requireDeclaredOriginalFontUrl } from './localization-browser-font-sources.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const stylesheetUrl = value => {
  if (typeof value !== 'string' || !/^https:\/\/fonts\.googleapis\.com\/css2(?:\?[^#]*)?$/.test(value)
    || /[\u0000-\u0020\u007f\\]/.test(value)) return false;
  try { return new URL(value).href === value; } catch { return false; }
};
export const originalFontUrl = (value, declaredUrls = []) => {
  if (stylesheetUrl(value)) return true;
  try { return requireDeclaredOriginalFontUrl(value, declaredUrls) === value; } catch { return false; }
};
const headerProof = headers => ({ originalContentType: headers['content-type'] ?? null,
  originalContentEncoding: headers['content-encoding'] ?? null, originalContentLength: headers['content-length'] ?? null,
  deliveredContentType: headers['content-type'] ?? null, deliveredContentEncoding: null, deliveredContentLength: null });
const sourceIdentity = source => ({ url: source.url, sha256: source.sha256, requestVariantSha256: source.requestVariantSha256 });

/** Preserve original CSS/font bytes; only CSS-declared dependencies become eligible GETs. */
export function createOriginalFontCache(records, failures, stylesheets = []) {
  const cache = new Map(), pending = new Set(), declared = new Map();
  const block = async (route, reason = 'Font request was not declared by an original stylesheet') => {
    const request = route.request(), original = request.url();
    let url = original, credentialsRejected = false;
    try { const parsed = new URL(original); credentialsRejected = Boolean(parsed.username || parsed.password); parsed.username = ''; parsed.password = ''; url = parsed.href; } catch { url = '[invalid URL]'; }
    failures.push({ stage: 'blocked-font-request', url, method: request.method(), resourceType: request.resourceType?.() ?? 'unknown', reason, credentialsRejected });
    await route.abort('blockedbyclient');
  };
  const handle = async route => {
    const request = route.request(), url = request.url(), css = stylesheetUrl(url);
    if (request.method() !== 'GET' || !originalFontUrl(url, [...declared.keys()])) return block(route);
    const bindings = css ? [] : declared.get(url).map(sourceIdentity);
    const requestHeaders = request.headers();
    const variant = JSON.stringify(Object.entries(requestHeaders).sort(([a], [b]) => a.localeCompare(b)));
    const requestVariantSha256 = sha256(variant), cacheKey = url + '\n' + variant;
    if (!cache.has(cacheKey)) cache.set(cacheKey, (async () => {
      const attempts = [];
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const response = await route.fetch({ timeout: 10000, maxRedirects: 0, maxRetries: 0 });
          const status = response.status();
          if (status !== 200) throw Error(`Original font HTTP ${status}`);
          const body = await response.body();
          if (!body.length) throw Error('Original font body is empty');
          const originalHeaders = response.headers(), headers = { ...originalHeaders }, hash = sha256(body);
          const transport = headerProof(originalHeaders);
          // APIResponse.body() already contains decoded bytes. Their exact bytes
          // are served without stale transport encoding/length metadata.
          delete headers['content-encoding']; delete headers['content-length'];
          if (css) {
            if (!/^text\/css(?:;|$)/i.test(headers['content-type'] ?? '')) throw Error('Original stylesheet did not return CSS');
            const cssText = new TextDecoder('utf-8', { fatal: true }).decode(body);
            if (!Buffer.from(cssText, 'utf8').equals(body)) throw Error('Original CSS bytes cannot round-trip through UTF-8');
            const fontUrls = extractDeclaredOriginalFontUrls(cssText);
            if (!fontUrls.length) throw Error('Original CSS declares no eligible font source');
            const source = { url, method: 'GET', status, bytes: body.length, sha256: hash, requestVariantSha256,
              cssText, fontUrls, transport };
            stylesheets.push(source);
            // Registration precedes fulfillment, so the browser's immediate
            // dependent requests are bound to this very response's bytes.
            for (const fontUrl of fontUrls) {
              if (!declared.has(fontUrl)) declared.set(fontUrl, []);
              declared.get(fontUrl).push(source);
            }
          }
          records.push({ url, method: 'GET', status, bytes: body.length, sha256: hash, requestVariantSha256,
            kind: css ? 'stylesheet' : 'font', sourceCssBindings: bindings, transport,
            vary: headers.vary ?? null, attempts: [...attempts, { attempt, passed: true }] });
          return { status, headers, body, noReuse: headers.vary?.split(',').some(value => value.trim() === '*') ?? false };
        } catch (error) { attempts.push({ attempt, passed: false, error: String(error) }); }
      }
      failures.push({ url, attempts, exhausted: true });
      throw Error(`Original font unavailable after three bounded attempts: ${url}`);
    })());
    try {
      const { noReuse, ...response } = await cache.get(cacheKey);
      await route.fulfill(response);
      if (noReuse) cache.delete(cacheKey);
    } catch (error) {
      if (!failures.some(failure => failure.url === url && failure.exhausted)) failures.push({ url, stage: 'route-delivery', error: String(error) });
      await route.abort('failed');
    }
  };
  const track = task => {
    pending.add(task);
    task.then(() => pending.delete(task), () => pending.delete(task)); return task;
  };
  const serve = route => track(handle(route));
  serve.allowed = value => originalFontUrl(value, [...declared.keys()]);
  serve.block = (route, reason) => track(block(route, reason));
  serve.drain = async (timeoutMs = 35000) => {
    let timer;
    try {
      await Promise.race([(async () => { while (pending.size) await Promise.allSettled([...pending]); })(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Original font transfers did not settle before context close')), timeoutMs); })]);
    } finally { clearTimeout(timer); }
  };
  return serve;
}

/** Recompute CSS hashes and exact source memberships when aggregating remote reports. */
export function originalFontEvidenceErrors(records, stylesheets) {
  const errors = [], isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const transportValid = value => isRecord(value) && typeof value.originalContentType === 'string'
    && value.originalContentType.length > 0 && value.deliveredContentType === value.originalContentType
    && value.deliveredContentEncoding === null && value.deliveredContentLength === null;
  if (!Array.isArray(records) || !records.length) errors.push('Original font GET evidence is missing');
  else if (!records.some(asset => asset?.kind === 'font')) errors.push('No original font-body GET was recorded');
  if (!Array.isArray(stylesheets) || !stylesheets.length) errors.push('Original CSS bytes and source bindings are missing');
  const validSources = [];
  for (const source of Array.isArray(stylesheets) ? stylesheets : []) {
    try {
      if (!isRecord(source) || !stylesheetUrl(source.url) || source.method !== 'GET' || source.status !== 200
        || typeof source.cssText !== 'string' || !hash(source.sha256) || !hash(source.requestVariantSha256)
        || !Number.isSafeInteger(source.bytes) || source.bytes <= 0 || !transportValid(source.transport)) throw Error('Invalid original CSS identity');
      const bytes = Buffer.from(source.cssText, 'utf8'), urls = extractDeclaredOriginalFontUrls(source.cssText);
      if (bytes.length !== source.bytes || sha256(bytes) !== source.sha256 || !urls.length
        || JSON.stringify(urls) !== JSON.stringify(source.fontUrls)) throw Error('CSS bytes, hash, or exact declared sources mismatch');
      validSources.push(source);
    } catch (error) { errors.push(String(error)); }
  }
  for (const asset of Array.isArray(records) ? records : []) {
    try {
      if (!isRecord(asset) || asset.method !== 'GET' || asset.status !== 200 || !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0
        || !hash(asset.sha256) || !hash(asset.requestVariantSha256) || !transportValid(asset.transport)
        || !Array.isArray(asset.attempts) || asset.attempts.length < 1 || asset.attempts.length > 3
        || !asset.attempts.every((attempt, index) => isRecord(attempt) && attempt.attempt === index + 1
          && attempt.passed === (index === asset.attempts.length - 1))) throw Error('Invalid original font transfer evidence');
      if (asset.kind === 'stylesheet') {
        if (!validSources.some(source => source.url === asset.url && source.sha256 === asset.sha256
          && source.bytes === asset.bytes && source.requestVariantSha256 === asset.requestVariantSha256)) throw Error('CSS asset has no matching original bytes');
      } else if (asset.kind === 'font') {
        if (!Array.isArray(asset.sourceCssBindings) || !asset.sourceCssBindings.length
          || !asset.sourceCssBindings.every(binding => isRecord(binding) && validSources.some(source => source.url === binding.url
            && source.sha256 === binding.sha256 && source.requestVariantSha256 === binding.requestVariantSha256
            && requireDeclaredOriginalFontUrl(asset.url, source.fontUrls) === asset.url))) throw Error('Font GET lacks its exact original CSS source binding');
      } else throw Error('Unknown font asset kind');
    } catch (error) { errors.push(String(error)); }
  }
  for (const source of validSources) if (!(Array.isArray(records) && records.some(asset => asset?.kind === 'stylesheet'
    && asset.url === source.url && asset.sha256 === source.sha256 && asset.requestVariantSha256 === source.requestVariantSha256))) errors.push('Original CSS source has no corresponding successful GET');
  return errors;
}

/** Self-contained so Playwright evaluates this against the real FontFaceSet. */
export async function loadRegisteredProductionFonts({ requested, timeoutMs = 35000, pollMs = 25 }, fontSet = document.fonts) {
  const started = Date.now(), deadline = started + timeoutMs;
  const normalize = family => String(family).trim().replace(/^(['"])(.*)\1$/, '$2').toLowerCase();
  const expected = requested.map(font => {
    const match = /["']([^"']+)["']\s*$/.exec(font);
    if (!match) throw Error(`Expected an explicit production font family: ${font}`);
    return { font, family: normalize(match[1]) };
  });
  const families = () => new Set([...fontSet].map(face => normalize(face.family)));
  // fonts.ready can resolve while a stylesheet @import has not yet registered
  // any faces. fonts.check also succeeds for absent families via fallback.
  let present = families();
  while (expected.some(({ family }) => !present.has(family))) {
    if (Date.now() >= deadline) {
      throw Error(`Production font families were not registered: ${JSON.stringify({ missing: expected.filter(({ family }) => !present.has(family)).map(({ family }) => family), registered: [...present] })}`);
    }
    await new Promise(resolve => setTimeout(resolve, Math.min(pollMs, Math.max(1, deadline - Date.now()))));
    present = families();
  }
  const bounded = async (promise, label) => {
    let timer;
    try {
      return await Promise.race([promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(`Production font ${label} timed out`)), Math.max(1, deadline - Date.now()));
      })]);
    } finally { clearTimeout(timer); }
  };
  const fonts = await Promise.all(expected.map(async ({ font, family }) => {
    try {
      const faces = await bounded(fontSet.load(font, 'Cryptoid Evolution'), `load ${font}`);
      return { font, registered: true, faceCount: faces.length,
        loaded: faces.length > 0 && faces.every(face => normalize(face.family) === family && face.status === 'loaded') };
    } catch (error) { return { font, registered: true, loaded: false, error: String(error) }; }
  }));
  await bounded(fontSet.ready, 'readiness');
  if (!fonts.every(font => font.loaded)) throw Error(`Production webfonts unavailable: ${JSON.stringify(fonts)}`);
  return fonts;
}
