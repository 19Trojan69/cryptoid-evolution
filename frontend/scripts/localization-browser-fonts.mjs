import { createHash } from 'node:crypto';

export const originalFontUrl = value => {
  const url = new URL(value);
  return url.protocol === 'https:' && (url.hostname === 'fonts.googleapis.com' && url.pathname === '/css2'
    || url.hostname === 'fonts.gstatic.com' && url.pathname.startsWith('/s/'));
};

/** Retry only the existing public font GETs; cache their original decoded bytes. */
export function createOriginalFontCache(records, failures) {
  const cache = new Map(), pending = new Set();
  const handle = async route => {
    const request = route.request(), url = request.url();
    if (request.method() !== 'GET' || !originalFontUrl(url)) throw Error('Not an approved original font GET');
    // Google Fonts can vary CSS by engine, request capabilities and locale.
    // Identical URLs alone are not sufficient cache identities.
    const requestHeaders = request.headers();
    const variant = JSON.stringify(Object.entries(requestHeaders).sort(([a], [b]) => a.localeCompare(b)));
    const cacheKey = url + '\n' + variant;
    if (!cache.has(cacheKey)) cache.set(cacheKey, (async () => {
      const attempts = [];
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const response = await route.fetch({ timeout: 10000, maxRedirects: 0, maxRetries: 0 });
          const status = response.status();
          if (status !== 200) throw Error(`Original font HTTP ${status}`);
          const body = await response.body();
          if (!body.length) throw Error('Original font body is empty');
          const headers = { ...response.headers() };
          // APIResponse.body() is decoded. Send exactly those original font/CSS
          // bytes, without stale transport compression or length metadata.
          delete headers['content-encoding']; delete headers['content-length'];
          const record = { url, method: 'GET', status, bytes: body.length,
            sha256: createHash('sha256').update(body).digest('hex'),
            requestVariantSha256: createHash('sha256').update(variant).digest('hex'), vary: headers.vary ?? null,
            attempts: [...attempts, { attempt, passed: true }] };
          records.push(record);
          return { status, headers, body, noReuse: headers.vary?.split(',').some(value => value.trim() === '*') ?? false };
        } catch (error) {
          attempts.push({ attempt, passed: false, error: String(error) });
        }
      }
      const failure = { url, attempts, exhausted: true };
      failures.push(failure);
      throw Error(`Original font unavailable after three bounded attempts: ${url}`);
    })());
    try {
      const { noReuse, ...response } = await cache.get(cacheKey);
      await route.fulfill(response);
      if (noReuse) cache.delete(cacheKey);
    }
    catch (error) {
      // A delivery failure is also blocking; a successful HTTP response alone
      // must not turn a closed or failed receiving page into a font pass.
      if (!failures.some(failure => failure.url === url && failure.exhausted)) {
        failures.push({ url, stage: 'route-delivery', error: String(error) });
      }
      await route.abort('failed');
    }
  };
  const serve = route => {
    const task = handle(route);
    pending.add(task);
    task.then(() => pending.delete(task), () => pending.delete(task));
    return task;
  };
  serve.drain = async (timeoutMs = 35000) => {
    let timer;
    try {
      await Promise.race([
        (async () => { while (pending.size) await Promise.allSettled([...pending]); })(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Original font transfers did not settle before context close')), timeoutMs); }),
      ]);
    } finally { clearTimeout(timer); }
  };
  return serve;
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
