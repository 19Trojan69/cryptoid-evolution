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
  viewport, locale: 'hu-HU', fixture: 'local guest, testnet UI, no remote webfonts',
  background: 'synthetic pagehide/pageshow', units: 'bytes and milliseconds',
  variant: process.env.PROBE, samples: [], violations: [], errors: [], passed: false,
};
const save = () => writeFileSync('return-probe.json', JSON.stringify(result, null, 2) + '\n');
let server, browser;
try {
  save();
  // One in-memory lifecycle change in the comparison job only.
  assert.ok(['original', 'layout'].includes(result.variant));
  const plugins = result.variant === 'original' ? [] : [{
    name: 'early-guest-listeners', enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/pages/GamePage.tsx')) return;
      const before = 'useEffect(() => {\n    const controls = new Set(["ArrowLeft"';
      assert.equal(code.split(before).length, 2);
      result.transformed = true;
      return code.replace(before, before.replace('useEffect', 'useLayoutEffect'));
    },
  }];
  server = await createServer({ root, plugins, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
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
  await context.addInitScript(() => {
    const add = window.addEventListener, remove = window.removeEventListener;
    const active = new Set();
    window.addEventListener = function (type, cb, options) {
      if (type === 'pagehide' && cb) active.add(cb);
      return add.call(this, type, cb, options);
    };
    window.removeEventListener = function (type, cb, options) {
      if (type === 'pagehide') active.delete(cb);
      return remove.call(this, type, cb, options);
    };
    window.returnState = () => ({
      at: Math.round(performance.now()), visibility: document.visibilityState,
      handlers: Array.from(active, cb => cb.name || 'anonymous'),
      ready: !!document.querySelector('.mission-shop-access:enabled'),
      resume: !!document.querySelector('.pause-resume-button:enabled'),
      paused: !!document.querySelector('.pause-settings-overlay'),
    });
  });
  const page = await context.newPage();
  page.on('pageerror', error => result.errors.push(error.message));
  page.on('crash', () => result.errors.push('page crash'));
  const session = await context.newCDPSession(page);
  await page.goto(origin + '/scripts/fixtures/localization-browser.html?network=testnet', {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.localizationQA?.locale === 'hu', undefined, {timeout:60000});
  assert.equal(await page.evaluate(() => window.localizationQA.network), 'testnet');
  assert.equal(!!result.transformed, result.variant === 'layout');
  for (let round=1; round<=5; round++) {
    for (const mode of ['first-dom', 'first-frame', 'selector', 'settled']) {
      await page.locator('.cinematic-home-content').waitFor();
      await page.waitForTimeout(120);
      await page.evaluate(mode => {
        window.returnSample = { mode, start: window.returnState() };
        window.hideGuest = () => {
          window.returnSample.hide = window.returnState();
          window.dispatchEvent(new Event('pagehide'));
        };
        const obs = new MutationObserver(() => {
          if (!document.querySelector('.mission-shop-access:enabled')) return;
          obs.disconnect();
          window.returnSample.firstDOM = window.returnState();
          if (mode === 'first-dom') window.hideGuest();
          if (mode === 'first-frame') requestAnimationFrame(window.hideGuest);
        });
        obs.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['disabled']});
        window.localizationQA.setView('game');
      },mode);
      if (mode === 'selector' || mode === 'settled') {
        await page.locator('.mission-shop-access:enabled').waitFor();
        await session.send('Runtime.getHeapUsage');
        if (mode === 'settled') await page.waitForTimeout(800);
        await page.evaluate(() => window.hideGuest());
      } else {
        await page.waitForFunction(() => !!window.returnSample.hide);
      }
      await page.waitForTimeout(1200);
      await page.evaluate(() => {
        window.returnSample.show = window.returnState();
        window.dispatchEvent(new Event('pageshow'));
      });
      await page.waitForTimeout(500);
      const row = await page.evaluate(() => ({...window.returnSample, after:window.returnState()}));
      row.round = round;
      if (row.after.resume && round === 1) {
        await page.locator('.pause-resume-button:enabled').click();
        await page.locator('.pause-settings-overlay').waitFor({state:'hidden'});
        await page.locator('.weapon-resume-countdown').waitFor({state:'hidden'});
        await page.locator('.mission-shop-access:enabled').waitFor();
        row.returned = true;
      }
      result.samples.push(row);
      save();
      console.log(mode, round, row.hide.handlers, row.show.handlers, row.after.resume);
      await page.evaluate(() => window.localizationQA.setView('home'));
    }
  }
  assert.equal(result.samples.length,20);
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.violations,[]);
  result.resumeObserved = result.samples.filter(s=>s.after.resume).length;
  result.observationComplete = true;
  result.passed = result.resumeObserved === 20;
  if (result.variant === 'layout') assert.equal(result.passed,true);
} catch(error) {
  result.errors.push(String(error));
  throw error;
} finally {
  save();
  await browser?.close();
  await server?.close();
}
