// Diagnostic only. One page, synthetic guest, real components, no deployed endpoints.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { browserLaunchOptions } from './localization-browser-aggregate.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const viewport = { width: 390, height: 844 };
const result = {
  sourceCommit: process.env.GITHUB_SHA ?? null, run: process.env.GITHUB_RUN_ID ?? null,
  viewport, locale: 'hu-HU', fixture: 'local guest, mainnet UI, no remote webfonts',
  background: 'synthetic pagehide/pageshow', units: 'bytes and milliseconds',
  warmup: 2, measured: 60, samples: [], violations: [], errors: [], passed: false,
};
const save = () => writeFileSync('mission-memory-235.json', JSON.stringify(result, null, 2) + '\n');
let server, browser;
try {
  save();
  server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch(browserLaunchOptions('chromium'));
  result.browser = browser.version();
  const context = await browser.newContext({ viewport, locale: result.locale, deviceScaleFactor: 1,
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', route => {
    const req = route.request(), address = new URL(req.url());
    if (!['GET', 'HEAD'].includes(req.method()) || /^\/api(?:\/|$)/.test(address.pathname)) {
      result.violations.push(req.method() + ' ' + address.pathname);
      return route.abort('blockedbyclient');
    }
    if (address.origin === origin || ['blob:', 'data:'].includes(address.protocol)) return route.continue();
    if (req.resourceType() === 'stylesheet') return route.fulfill({ contentType: 'text/css', body: '' });
    return route.abort('blockedbyclient');
  });
  await context.addInitScript(() => {
    localStorage.setItem('cryptoid-story-briefings', 'off');
    localStorage.setItem('cryptoid_home_music', 'off');
    localStorage.setItem('cryptoid_music_volume', '0');
    localStorage.setItem('cryptoid_effects_volume', '0');
  });
  const page = await context.newPage();
  page.on('pageerror', error => result.errors.push(error.message));
  page.on('crash', () => result.errors.push('page crash'));
  const session = await context.newCDPSession(page);
  const started = Date.now();
  const sample = async (round, phase) => {
    const heap = await session.send('Runtime.getHeapUsage');
    const dom = await session.send('Memory.getDOMCounters');
    result.samples.push({ round, phase, elapsed: Date.now() - started, ...heap, ...dom });
  };
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const home = async round => {
    await page.locator('.cinematic-home-content').waitFor();
    await page.waitForTimeout(500);
    await settle();
    assert.equal(await page.locator('.game-shell, .galaxy-page').count(), 0);
    await sample(round, 'home-before-gc');
    await session.send('HeapProfiler.collectGarbage');
    await settle();
    await session.send('HeapProfiler.collectGarbage');
    await sample(round, 'home-after-gc');
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.violations, []);
    save();
  };
  const setView = view => page.evaluate(v => window.localizationQA.setView(v), view);
  await page.goto(origin + '/scripts/fixtures/localization-browser.html?network=mainnet', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.localizationQA?.locale === 'hu', undefined, { timeout: 60000 });
  assert.equal(await page.evaluate(() => window.localizationQA.network), 'mainnet');
  await home(0);
  for (let round = 1; round <= result.warmup + result.measured; round++) {
    await setView('game');
    const ready = page.locator('.mission-shop-access:enabled');
    await ready.waitFor();
    await page.waitForTimeout(800);
    await sample(round, 'game');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.waitForTimeout(1200);
    await sample(round, 'pagehide');
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await page.locator('.pause-resume-button:enabled').click();
    await page.locator('.pause-settings-overlay').waitFor({ state: 'hidden' });
    await page.locator('.weapon-resume-countdown').waitFor({ state: 'hidden' });
    await ready.waitFor();
    await sample(round, 'resumed');
    await setView('galaxy');
    await page.locator('.galaxy-page[data-progress-status="ready"]').waitFor();
    assert.equal(await page.locator('.galaxy-level').count(), 500);
    for (let step = 0; step < 10; step++) {
      const index = round % 2 ? step : 9 - step;
      await page.evaluate(i => {
        const heading = document.querySelector('#galaxy-region-' + i);
        const area = document.querySelector('.galaxy-scroll');
        area.scrollTo({ top: heading.closest('.galaxy-sector').offsetTop, behavior: 'instant' });
      }, index);
      await settle();
      await page.waitForFunction(i => {
        const heading = document.querySelector('#galaxy-region-' + i);
        const box = heading.getBoundingClientRect();
        const view = document.querySelector('.galaxy-scroll').getBoundingClientRect();
        return heading.closest('.galaxy-sector').dataset.visible === 'true'
          && box.height > 0 && box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
      }, index);
    }
    await sample(round, 'map');
    await setView('home');
    await home(round);
    console.log(JSON.stringify(result.samples.at(-1)));
  }
  result.diagnostics = await page.evaluate(() => window.localizationQA.gameDiagnostics());
  const transport = await page.evaluate(() => window.localizationQA.transport().map(r => r.method));
  assert.ok(transport.every(method => method === 'GET'));
  result.syntheticReads = transport.length;
  assert.ok(result.diagnostics.every(d => ['performance', 'loop-stall'].includes(d.reason)));
  assert.equal(result.samples.filter(s => s.phase === 'resumed').length, result.warmup + result.measured);
  result.passed = true;
} catch (error) {
  result.errors.push(String(error));
  throw error;
} finally {
  save();
  await browser?.close();
  await server?.close();
}
