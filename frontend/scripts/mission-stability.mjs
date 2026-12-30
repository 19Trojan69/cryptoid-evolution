import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Model a classic cross-origin script without contacting the provider. The
// non-CORS promise may be muted by the engine. A same-origin control must be
// delivered before interpreting that absence. Only aggregate booleans leave QA.
async function inspectRejectionDelivery(context, origin) {
  const page = await context.newPage();
  const url = origin + '/guest-bridge-check.html';
  const bridge = 'https://sdk.minepi.com/pi-sdk.js';
  const message = 'Messaging promise with id 0 timed out after 120000ms.';
  const unexpected = [];
  page.on('pageerror', error => {
    if (error.message !== message) unexpected.push(error.name);
  });
  try {
    await page.route(url, route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><script src="' + bridge + '"></script>' }));
    await page.route(bridge, route => route.fulfill({ contentType: 'text/javascript',
      body: 'window.rejectFromBridge = () => setTimeout(() => { window.bridgeFailure = new Error(' +
        JSON.stringify(message) + '); Promise.reject(window.bridgeFailure); }, 0);' }));
    await page.goto(url);
    const delivery = await page.evaluate(async () => {
      const control = new Error('local positive control');
      let external = false, local = false, visibleFrame = false;
      window.addEventListener('unhandledrejection', event => {
        if (event.reason === control) local = true;
        else if (event.reason === window.bridgeFailure) {
          external = true;
          visibleFrame = (event.reason.stack ?? '').includes('https://sdk.minepi.com/pi-sdk.js:');
        } else return;
        event.preventDefault();
      });
      window.rejectFromBridge();
      await new Promise(resolve => setTimeout(resolve, 50));
      Promise.reject(control);
      for (let i = 0; i < 50 && !local; i++) await new Promise(resolve => setTimeout(resolve, 20));
      return { external, local, visibleFrame, executed: !!window.bridgeFailure };
    });
    assert.ok(delivery.local && delivery.executed, 'both rejection controls ran');
    assert.deepEqual(unexpected, []);
    return delivery;
  } finally { await page.close(); }
}

// Additional Testnet checks in a fresh guest context. Keep the 114 full
// localization cases and the natural-end media qualifications independent.
export async function inspectMission({ context, boot, engine, phase, origin }) {
  phase('guest-bridge-delivery');
  const bridgeDelivery = await inspectRejectionDelivery(context, origin);
  console.log('BRIDGE_DELIVERY ' + JSON.stringify({engine, ...bridgeDelivery}));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // The UI can become interactive before the initial document finishes
  // loading. Its native pageshow would end a simulated absence prematurely.
  await page.addInitScript(() => {
    window.addEventListener('pageshow', event => {
      if (event.isTrusted) window.__missionInitialShow = performance.now();
    }, { once: true });
  });
  const stats = { engine, locale: 'hu', viewport: page.viewportSize(), heap: [], mapPassesMs: [], regions: [] };
  const cdp = engine === 'chromium' ? await context.newCDPSession(page) : null;
  const sample = async view => {
    if (!cdp) return;
    const { usedSize, totalSize } = await cdp.send('Runtime.getHeapUsage');
    stats.heap.push({ view, usedSize, totalSize });
  };
  phase('guest-start');
  const start = Date.now();
  await boot(page);
  stats.bootWithFontsMs = Date.now() - start;
  assert.equal(await page.evaluate(() => window.localizationQA.locale), 'hu');
  await sample('home');
  phase('guest-initial-pageshow');
  await page.waitForFunction(() => Number.isFinite(window.__missionInitialShow));
  stats.initialPageShowMs = await page.evaluate(() => window.__missionInitialShow);
  phase('guest-play');
  await page.evaluate(() => window.localizationQA.setView('game'));
  await page.locator('.mission-shop-access:enabled').waitFor();
  await sample('game');
  phase('guest-pagehide');
  const hiddenAt = await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return performance.now();
  });
  // The actual return handler pauses after an absence exceeding 1 s.
  await page.waitForTimeout(1200);
  stats.syntheticAbsenceMs = await page.evaluate(start => {
    const elapsed = performance.now() - start;
    window.dispatchEvent(new Event('pageshow'));
    return elapsed;
  }, hiddenAt);
  assert.ok(stats.syntheticAbsenceMs > 1000, 'Return must exceed the one-second threshold');
  await page.locator('.pause-resume-button:enabled').waitFor();
  assert.equal(await page.locator('.pause-fault-code').count(), 0, 'Background pause has no fault code');
  await page.locator('.pause-resume-button:enabled').click();
  await page.locator('.pause-settings-overlay').waitFor({ state: 'hidden' });
  await page.locator('.weapon-resume-countdown').waitFor({ state: 'hidden' });
  await page.locator('.mission-shop-access:enabled').waitFor();
  stats.syntheticReturnResumed = true;
  await sample('resumed');

  phase('guest-bridge-rejection');
  // Exercise the guest handler even on browsers that mute third-party rejections.
  const forwarded = await page.evaluate(async () => {
    const error = new Error('Messaging promise with id 0 timed out after 120000ms.');
    error.stack = '@https://sdk.minepi.com/pi-sdk.js:1:42';
    const event = new Event('unhandledrejection', {cancelable:true});
    Object.defineProperty(event, 'reason', {value:error});
    window.dispatchEvent(event);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return !event.defaultPrevented;
  });
  assert.equal(forwarded, true);
  assert.equal(await page.locator('.pause-settings-overlay').count(), 0);
  assert.equal(await page.locator('.mission-shop-access:enabled').count(), 1);
  stats.bridgeDelivery = bridgeDelivery;
  stats.sdkTimeoutKeptPlaying = true;

  // Exercise the real recovery handler in this isolated guest only. A
  // dispatched ErrorEvent does not throw an uncaught error in the runner.
  phase('guest-technical-pause');
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', {
    error: new TypeError('private-test-message'),
  })));
  const code = page.locator('.pause-fault-code');
  await code.waitFor();
  assert.equal(await code.textContent(), 'javascript-error');
  const summary = page.locator('.pause-history summary');
  await summary.click();
  const record = page.locator('.pause-history li').first();
  await record.waitFor();
  assert.match(await record.textContent(), /javascript-error.*TypeError/);
  assert.doesNotMatch(await record.textContent(), /private-test-message/);
  assert.ok(await record.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  await summary.click();
  await page.locator('.pause-resume-button:enabled').click();
  await page.locator('.pause-settings-overlay').waitFor({ state: 'hidden' });
  await page.locator('.weapon-resume-countdown').waitFor({ state: 'hidden' });
  await page.locator('.mission-shop-access:enabled').waitFor();
  await page.locator('.pause-control:enabled').click();
  await page.locator('.pause-resume-button:enabled').waitFor();
  assert.equal(await code.count(), 0, 'Manual pause does not repeat the technical alert');
  await summary.click();
  assert.match(await record.textContent(), /javascript-error/);
  await summary.click();
  await page.locator('.pause-resume-button:enabled').click();
  await page.locator('.mission-shop-access:enabled').waitFor();
  stats.technicalPauseRecovery = true;
  await page.evaluate(() => window.localizationQA.setView('galaxy'));
  await page.locator('.galaxy-page[data-progress-status="ready"]').waitFor();
  assert.equal(await page.locator('.galaxy-level').count(), 500);
  for (let pass = 0; pass < 3; pass++) {
    const start = Date.now();
    for (let step = 0; step < 10; step++) {
      const index = pass % 2 ? 9 - step : step;
      phase('hu-map-' + pass + '-' + index);
      // A section can still be skipped by content-visibility when the scan
      // changes direction. Scroll the real map by section offset, then verify
      // the heading itself is in the viewport AND the observer acknowledged it.
      const target = await page.evaluate(i => {
        const scroller = document.querySelector('.galaxy-scroll');
        const sector = document.querySelector('.galaxy-sector[data-region="' + (i + 1) + '"]');
        const top = sector.offsetTop;
        scroller.scrollTo({ top, behavior: 'instant' });
        return top;
      }, index);
      await page.evaluate(() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const region = await page.waitForFunction(({ index, target }) => {
        const scroller = document.querySelector('.galaxy-scroll');
        const heading = document.querySelector('#galaxy-region-' + index);
        const box = heading.getBoundingClientRect();
        const view = scroller.getBoundingClientRect();
        if (Math.abs(scroller.scrollTop - target) > 1 || !box.height || box.top < view.top - 1
          || box.bottom > view.bottom + 1 || heading.closest('.galaxy-sector').dataset.visible !== 'true') return false;
        return { index, target, actual: scroller.scrollTop, top: Math.round(box.top), bottom: Math.round(box.bottom) };
      }, { index, target });
      stats.regions.push({ pass, ...await region.jsonValue() });
      await region.dispose();
    }
    assert.equal(stats.regions.length, (pass + 1) * 10);
    stats.mapPassesMs.push(Date.now() - start);
    await sample('map-' + pass);
  }
  await page.evaluate(() => window.localizationQA.setView('home'));
  await page.locator('.cinematic-home-content').waitFor();
  await sample('return');
  await cdp?.detach();
  assert.deepEqual(errors, []);
  assert.deepEqual(context.localizationSafety, { blockedWrites: [], unexpectedApi: [] });
  console.log('MISSION_QA ' + JSON.stringify(stats));
  return stats;
}

// Native element probes only. Never count them as complete story playbacks.
// Use a fresh element and an actual button click for each first-start sample.
export async function inspectStarts({ context, origin, phase }) {
  const campaign = JSON.parse(readFileSync(new URL('../src/pages/story/robotCampaign.json', import.meta.url), 'utf8'));
  const page = await context.newPage();
  const records = [];
  const host = origin + '/__qa_audio_starts__';
  await page.route(host, route => route.fulfill({ contentType: 'text/html', body: '<button>Play</button>' }));
  await page.goto(host);
  for (let round = 1; round <= 3; round++) for (const slate of [17, 19, 72, 86]) {
    const file = Object.values(campaign)[slate - 1].audio;
    phase('webkit-start-' + round + '-' + slate);
    await page.evaluate(file => {
      const button = document.querySelector('button');
      window.observation = new Promise(resolve => {
        button.onclick = () => {
          const audio = new Audio('/story/' + file);
          const started = performance.now();
          const events = [];
          for (const name of ['playing', 'waiting', 'stalled', 'error']) {
            audio.addEventListener(name, () => events.push([name, Math.round(performance.now() - started)]));
          }
          let rejected;
          audio.play().catch(error => { rejected = error.name; });
          const timer = setInterval(() => {
            const ms = Math.round(performance.now() - started);
            if (!audio.error && !rejected && audio.currentTime < .5 && ms < 5000) return;
            clearInterval(timer);
            resolve({ ms, events, rate: audio.playbackRate, seconds: audio.currentTime,
              error: rejected || audio.error?.code || null, readyState: audio.readyState });
            audio.pause(); audio.removeAttribute('src'); audio.load();
          }, 50);
        };
      });
    }, file);
    await page.locator('button').click();
    const result = await page.evaluate(() => window.observation);
    records.push({ round, slate, file, ...result });
    console.log('WEBKIT_START ' + JSON.stringify(records.at(-1)));
  }
  assert.deepEqual(context.localizationSafety, { blockedWrites: [], unexpectedApi: [] });
  return records;
}
