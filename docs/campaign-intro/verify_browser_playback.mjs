// Exercise the real preview, including its tap, caption changes, fade and cleanup.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { browserLaunchOptions } from '../../frontend/scripts/localization-browser-aggregate.mjs';
import { outputFixture, checkResumeOutput } from './check_resume_output.mjs';

const frontend = path.resolve(import.meta.dirname, '../../frontend');
const require = createRequire(path.join(frontend, 'package.json'));
const { chromium, webkit } = require('playwright');
const { createServer, transformWithEsbuild } = await import(pathToFileURL(require.resolve('vite')));
const fixture = await readFile(new URL('../slate-block01-20261212/browser-fixture.tsx', import.meta.url), 'utf8');
// Separate, local-only mount of the real Admin controls. Use the iPhone
// branch with synthetic lifecycle events but real browser media and clicks.
const returnFixture = `
  import { createRoot } from 'react-dom/client';
  import AdminStoryScenes from '/src/pages/AdminStoryScenes';
  import { MusicPlayer } from '/src/pages/musicPlayback';
  Object.defineProperty(navigator, 'userAgent', { value: 'iPhone ' + navigator.userAgent });
  const players = window.previewPlayers = [];
  const play = MusicPlayer.prototype.play;
  MusicPlayer.prototype.play = function () {
    players.push(this);
    return play.call(this);
  };
  createRoot(document.getElementById('root')).render(<AdminStoryScenes onStartPreview={() => {}} />);
`;
const media = '/story/campaign-intro-phrased-v5.mp3';
const duration = 67.92;
const expected = require('./src/pages/story/subtitles/de.json').campaign;
assert.equal(expected.length, 12);
assert.match(expected.at(-1), /^Pilot,/);
assert.equal(require('./src/pages/story/storyTiming.json').campaign.duration, duration);
const report = {
  sourceCommit: process.env.GITHUB_SHA, media, duration, cases: [],
  sha256: createHash('sha256').update(await readFile(path.join(frontend, 'public', media))).digest('hex'),
};

// Serve the existing Block 01 fixture only on loopback, outside the production build.
const server = await createServer({
  root: frontend, configFile: path.join(frontend, 'vite.config.ts'),
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{
    name: 'campaign-opening-check',
    resolveId(id) {
      if (id === '/@opening.tsx') return '\0opening.tsx';
      if (id === '/@preview-return.tsx') return '\0preview-return.tsx';
      if (id === '/@resume-output.tsx') return '\0resume-output.tsx';
    },
    async load(id) {
      if (id === '\0resume-output.tsx') return (await transformWithEsbuild(outputFixture, 'resume-output.tsx',
        { loader: 'tsx', jsx: 'automatic' })).code;
      if (id === '\0preview-return.tsx') return (await transformWithEsbuild(returnFixture, 'preview-return.tsx',
        { loader: 'tsx', jsx: 'automatic' })).code;
      if (id === '\0opening.tsx') return (await transformWithEsbuild(fixture, 'opening.tsx',
        { loader: 'tsx', jsx: 'automatic' })).code;
    },
    configureServer(vite) {
      vite.middlewares.use('/opening', async (request, response) => {
        const module = request.url.includes('output=1') ? 'resume-output' : request.url.includes('retry=1') ? 'preview-return' : 'opening';
        response.setHeader('Content-Type', 'text/html');
        response.end(await vite.transformIndexHtml('/opening',
          '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div>' +
          '<script type="module" src="/@' + module + '.tsx"></script></body></html>'));
      });
    },
  }],
});

function check(entry) {
  const { events, started, captureClosed, cleanup } = entry.probe;
  assert.deepEqual(entry.errors, []);
  assert.ok(entry.responses.some(status => status === 200 || status === 206), 'Missing campaign audio response');
  assert.equal(entry.retryOffered, false);
  assert.deepEqual(entry.cues.map(cue => cue.text), expected);
  assert.deepEqual(events.filter(e => ['start', 'ended', 'fade-start', 'return', 'finish'].includes(e.type))
    .map(e => e.type), ['start', 'ended', 'fade-start', 'return', 'finish']);
  const ended = events.find(e => e.type === 'ended');
  const fade = events.find(e => e.type === 'fade-start');
  assert.ok(ended.ended && Math.abs(ended.duration - duration) <= .096);
  assert.ok(ended.mediaTime >= ended.duration - .05 && ended.at <= fade.at);
  assert.ok(fade.at - started >= (ended.duration - .25) * 1000, 'Early fade');
  assert.ok(events.every(e => e.rate === 1 && !e.error && e.type !== 'error' && e.type !== 'seeked'));
  const times = events.filter(e => e.type === 'timeupdate').map(e => e.mediaTime);
  assert.ok(times.length > 10 && times.every((t, i) => !i || t >= times[i - 1]));
  assert.ok(captureClosed && cleanup.unmountedObserved && cleanup.playerCloseReturned && !cleanup.error);
}

async function checkReturns(page, origin, entry) {
  await page.goto(origin + '/opening?retry=1');
  await page.locator('.admin-story-scene').first().click();
  await page.waitForFunction(() => window.previewPlayers[0]?.audio.currentTime >= 4);
  entry.returns = [];
  const retry = page.locator('.story-briefing-audio');
  for (let i = 1; i <= 3; i++) {
    const held = await page.evaluate(() => {
      window.dispatchEvent(new Event('pagehide'));
      return window.previewPlayers.at(-1).audio.currentTime;
    });
    await page.waitForTimeout(3300);
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await retry.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.evaluate(() => window.previewPlayers.length), i);
    await retry.click();
    await page.waitForFunction(n => window.previewPlayers[n]?.playing && window.previewPlayers[n].audio.readyState >= 2 && !window.previewPlayers[n].audio.seeking,
      i, { timeout: 12000 });
    const start = await page.evaluate(() => window.previewPlayers.at(-1).audio.currentTime);
    // The pre-switch decoded buffer may lead the visible position by about one second.
    assert.ok(start >= held - 1.6 && start <= held + 1, JSON.stringify({ held, start }));
    await page.waitForFunction(t => window.previewPlayers.at(-1).audio.currentTime >= t + 4,
      start, { timeout: 12000 });
    const result = await page.evaluate(() => {
      const p = window.previewPlayers.at(-1);
      return { direct: p.directPreview, unbound: p.renderTime === undefined,
        position: p.audio.currentTime, muted: p.audio.muted, rate: p.audio.playbackRate,
        error: p.audio.error?.code, live: window.previewPlayers.filter(t => !t.audio.paused).length };
    });
    entry.returns.push({ held, start, ...result });
    assert.ok(result.direct && result.unbound && !result.muted && !result.error);
    assert.equal(result.live, 1);
    assert.equal(result.rate, 1);
    assert.equal(await retry.count(), 0);
  }
  await page.locator('.story-briefing-skip').click();
  await page.locator('.admin-story-preview').waitFor({ state: 'detached' });
  assert.ok(await page.evaluate(() => window.previewPlayers.every(p => p.audio.paused)));
  assert.deepEqual(entry.errors, []);
}

async function play(engine, type, origin) {
  const entry = { engine, errors: [], responses: [], passed: false };
  report.cases.push(entry);
  let browser;
  try {
    browser = await type.launch(browserLaunchOptions(engine));
    entry.browserVersion = browser.version();
    const page = await browser.newPage({ locale: 'de', viewport: { width: 390, height: 844 } });
    page.on('pageerror', error => entry.errors.push(error.message));
    page.on('response', r => { if (r.url() === origin + media) entry.responses.push(r.status()); });
    let checkingOutput = false;
    await page.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === origin && ['GET', 'HEAD'].includes(request.method())
        && !url.pathname.startsWith('/api/') && (!url.pathname.endsWith('.mp3') || url.pathname === media
          || (checkingOutput && /^\/audio\/[a-z0-9-]+\.mp3$/.test(url.pathname))))
        return route.continue();
      entry.errors.push('Unexpected request outside the local preview');
      return route.abort();
    });
    await page.addInitScript(() => {
      localStorage.setItem('cryptoid_language', 'de');
      localStorage.setItem('cryptoid-story-subtitles', 'off');
    });
    await page.goto(origin + '/opening?scene=campaign');
    const start = page.getByRole('button', { name: 'Start recording verification', exact: true });
    await start.waitFor();
    await page.evaluate(() => {
      const state = window.openingCheck = { cues: [], retryOffered: false };
      new MutationObserver(() => {
        const text = document.querySelector('.story-briefing-frame p[data-translated][lang="de"]')?.textContent;
        if (text && text !== state.cues.at(-1)?.text) state.cues.push({ at: performance.now(), text });
        if (document.querySelector('.story-briefing-audio')) state.retryOffered = true;
      }).observe(document.body, { childList: true, characterData: true, subtree: true });
    });
    await start.click();
    try {
      await page.waitForSelector('.story-briefing-frame[data-ready="true"] canvas[data-crawl-language="de"]');
      await page.waitForFunction(() => window.slatePlaybackProbe.done, null, { timeout: 90000 });
    } finally {
      Object.assign(entry, await page.evaluate(() => ({ ...window.openingCheck, probe: window.slatePlaybackProbe })));
    }
    check(entry);
    await checkReturns(page, origin, entry);
    checkingOutput = true;
    await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', {value: 'iPhone ' + navigator.userAgent}));
    await checkResumeOutput(page, origin, engine, entry);
    entry.passed = true;
  } catch (error) {
    entry.failure = error.message;
    if (entry.output) console.error(error.stack, entry.errors);
  } finally {
    await browser?.close();
    console.log(JSON.stringify({ engine, passed: entry.passed, cues: entry.cues?.length, returns: entry.returns, output: entry.output, failure: entry.failure }));
  }
}

try {
  await server.listen();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  for (const [engine, type] of Object.entries({ chromium, webkit })) await play(engine, type, origin);
  report.passed = report.cases.length === 2 && report.cases.every(c => c.passed);
  if (!report.passed) process.exitCode = 1;
} finally {
  await writeFile(new URL('browser-playback.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  server.httpServer?.closeAllConnections();
  await server.close();
}
