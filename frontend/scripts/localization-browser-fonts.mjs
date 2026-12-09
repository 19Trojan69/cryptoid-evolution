import { createHash } from 'node:crypto';

export const originalFontUrl = value => {
  const url = new URL(value);
  return url.protocol === 'https:' && (url.hostname === 'fonts.googleapis.com' && url.pathname === '/css2'
    || url.hostname === 'fonts.gstatic.com' && url.pathname.startsWith('/s/'));
};

/** Retry only the existing public font GETs; cache their original decoded bytes. */
export function createOriginalFontCache(records, failures) {
  const cache = new Map();
  return async route => {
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
    catch { await route.abort('failed'); }
  };
}
