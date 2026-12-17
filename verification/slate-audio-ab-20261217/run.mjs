// Diagnostic only. All raw attempts are retained; this never accepts a release.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browserLaunchOptions, browserDistributions } from '../../frontend/scripts/localization-browser-aggregate.mjs';
import { runPlaybackCases } from '../../docs/slate-block06-20261217/qaPlaybackHost.mjs';
import { installRichRequests } from './rich-requests.mjs';
const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, '../..'), frontend = path.join(root, 'frontend');
const require = createRequire(path.join(frontend, 'package.json'));
const pins = JSON.parse(await fs.readFile(path.join(directory, 'expected-inputs.json'), 'utf8'));
const variantName = process.env.CRYPTOID_AUDIO_AB_VARIANT;
const variant = pins.variants[variantName];
assert.ok(variant, 'One of the five fixed diagnostic variants is required');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const planned = pins.plannedCases;
assert.equal(planned.length, 6);
assert.deepEqual(planned.map(item => item.key), [1, 2].flatMap(round =>
  ['varneth-outro', 'level-10', 'level-24'].map(scene => `round-${round}/${scene}`)));
const casesByKey = new Map(planned.map(item => [item.key, item]));
const result = { schemaVersion: 1, diagnosticOnly: true, releaseAcceptance: false, mediaAcceptance: false,
  variant: variantName, factors: variant, startedAt: new Date().toISOString(),
  sourceCommit: process.env.GITHUB_SHA || null,
  workflowRun: { id: process.env.GITHUB_RUN_ID || null, attempt: process.env.GITHUB_RUN_ATTEMPT || null },
  browserPin: '1.65.2', engine: 'webkit', viewport: { width: 390, height: 844 },
  plannedCases: planned, requiredCases: 6, retries: 0, adaptiveCases: false,
  sourcePins: {}, diagnosticSourceHashes: {}, diagnosticManifestSha256: null, fixtureSha256: null, nativeDurationGuardSeconds: pins.additionalNativeDurationDeviationLimitSeconds,
  cases: [], blockers: [], lifecycle: null, collectionComplete: false, mediaChecksPassed: false };
const output = path.join(directory, `diagnostic-${variantName}.json`);
const save = () => fs.writeFile(output, JSON.stringify(result, null, 2) + '\n');
let server;
try {
  result.sourceCommit ??= execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), result.sourceCommit);
  assert.equal(require('playwright/package.json').version, result.browserPin);
  const diagnosticManifestBytes = await fs.readFile(path.join(directory, 'diagnostic-source-manifest.json'));
  result.diagnosticManifestSha256 = sha(diagnosticManifestBytes);
  const diagnosticManifest = JSON.parse(diagnosticManifestBytes);
  for (const item of diagnosticManifest.files) {
    const actual = sha(await fs.readFile(path.join(root, item.path)));
    assert.equal(actual, item.sha256, `Diagnostic source differs from reviewed manifest: ${item.path}`);
    result.diagnosticSourceHashes[item.path] = actual;
  }
  for (const [name, expected] of Object.entries(pins.sourceHashes)) {
    const actual = sha(await fs.readFile(path.join(root, name)));
    assert.equal(actual, expected, `Pinned product/host source differs: ${name}`); result.sourcePins[name] = actual;
  }
  const campaign = JSON.parse(await fs.readFile(path.join(frontend, 'src/pages/story/robotCampaign.json'), 'utf8'));
  for (const source of pins.media) {
    assert.equal(sha(await fs.readFile(path.join(root, source.path))), source.sha256);
    assert.equal(campaign[source.scene].audio, source.audio);
    assert.equal(campaign[source.scene].timing.duration, source.authoredDurationSeconds);
    assert.ok(Math.abs(source.decodedFrames / 48000 - source.authoredDurationSeconds) <= 1 / 48000);
  }
  const fixture = await fs.readFile(path.join(directory, variant.fixture), 'utf8');
  result.fixtureSha256 = sha(fixture);
  assert.equal(result.fixtureSha256, pins.fixtureHashes[variant.fixture]);
  result.sourcePinsMatched = true;
  // Persist the complete predeclared plan and source identities before any launch.
  await save();
  const { createServer, transformWithEsbuild } = await import(pathToFileURL(require.resolve('vite')));
  const transformed = await transformWithEsbuild(fixture, variant.fixture, { loader: 'tsx', jsx: 'automatic' });
  assert.ok(transformed.code.includes('StoryBriefing'));
  server = await createServer({ root: frontend, configFile: path.join(frontend, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 0, strictPort: false }, plugins: [{ name: 'slate-audio-ab-diagnostic',
      resolveId(id) { if (id === '/@slate-audio-ab.tsx') return '\0slate-audio-ab.tsx'; },
      load(id) { if (id === '\0slate-audio-ab.tsx') return transformed.code; },
      configureServer(vite) { vite.middlewares.use('/slate-audio-ab', async (request, response, next) => {
        if (request.method !== 'GET') return next();
        const html = await vite.transformIndexHtml('/slate-audio-ab', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module" src="/@slate-audio-ab.tsx"></script></body></html>');
        response.setHeader('Content-Type', 'text/html'); response.end(html);
      }); },
    }] });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const { webkit } = require('playwright');
  const launch = () => webkit.launch(browserLaunchOptions('webkit'));
  const createEntry = key => {
    const plan = casesByKey.get(key);
    const source = pins.media.find(item => item.scene === plan.scene);
    const entry = { ...plan, engine: 'webkit', browserDistribution: browserDistributions.webkit,
      source, passed: false, diagnosticOnly: true };
    result.cases.push(entry); return entry;
  };
  const runCase = async (key, browser, entry) => {
    const scene = entry.scene, locale = 'de';
    const context = await browser.newContext({ viewport: result.viewport, locale, deviceScaleFactor: 1 });
    try {
      const page = await context.newPage();
      const errors = [], violations = [];
      page.on('pageerror', error => errors.push(error.message));
      // Deliberately absent in legacy/minimal variants: extra Playwright HTTP observers.
      const finishRichRequests = variant.rich ? installRichRequests(page, entry) : null;
      await context.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (!['GET', 'HEAD'].includes(request.method()) || url.origin !== origin) {
          violations.push({ url: request.url(), method: request.method() }); return route.abort();
        }
        return route.continue();
      });
      await page.addInitScript(language => {
        localStorage.setItem('cryptoid_language', language);
        localStorage.setItem('cryptoid-story-subtitles', 'off');
      }, locale);
      try {
        await page.goto(origin + '/slate-audio-ab?scene=' + scene);
        await page.getByRole('button', { name: 'Start recording verification', exact: true }).click();
        await page.waitForSelector('.story-briefing-frame[data-ready="true"]', { timeout: 15000 });
        assert.equal(await page.locator('canvas[data-crawl-language]').getAttribute('data-crawl-language'), locale);
        assert.equal(await page.locator('.story-briefing-subtitles').getAttribute('aria-pressed'), 'false');
        assert.equal(await page.locator('.story-briefing-subtitle').count(), 0);
        await page.waitForFunction(() => document.querySelector('.story-briefing-transcript')?.textContent?.trim(), null, { timeout: 15000 });
        entry.localizedTranscript = await page.locator('.story-briefing-transcript').textContent();
        await page.waitForFunction(() => window.slatePlaybackProbe.done, null,
          { timeout: Math.ceil(campaign[scene].timing.duration * 1000) + 20000 });
        const probe = await page.evaluate(() => window.slatePlaybackProbe);
        const ended = probe.events.find(event => event.type === 'ended');
        const fade = probe.events.find(event => event.type === 'fade-start');
        const finish = probe.events.find(event => event.type === 'finish');
        const returning = probe.events.find(event => event.type === 'return');
        entry.events = probe.events; entry.started = probe.started; entry.startedWall = probe.startedWall;
        entry.mediaDuration = ended?.duration; entry.authoredDuration = campaign[scene].timing.duration;
        entry.decodedSourceDuration = entry.source.decodedFrames / 48000;
        entry.elapsedToEndMs = ended ? ended.at - probe.started : null;
        entry.elapsedWallToEndMs = ended ? ended.wallAt - probe.startedWall : null;
        entry.elapsedToFadeMs = fade ? fade.at - probe.started : null; entry.fadeStart = fade;
        entry.fixtureCleanup = probe.cleanup ?? null;
        if (variant.cleanup) {
          assert.equal(probe.cleanup.error, null);
          assert.ok(probe.captureClosed && probe.cleanup.finishObserved && probe.cleanup.observersDetached
            && probe.cleanup.playerCloseReturned && probe.cleanup.unmountRequested && probe.cleanup.unmountedObserved);
        }
        if (variant.rich) assert.equal(probe.eventOverflow, false);
        if (ended) {
          assert.ok(Number.isFinite(ended.duration) && ended.duration > 0, 'Producer must expose a finite complete duration');
          entry.nativeDecodedDurationDifference = ended.duration - entry.decodedSourceDuration;
          entry.nativeAuthoredDurationDifference = ended.duration - entry.authoredDuration;
          assert.ok(Math.abs(entry.nativeDecodedDurationDifference) <= pins.additionalNativeDurationDeviationLimitSeconds,
            'Native producer duration differs from the full decoded source beyond0.096s');
          assert.ok(Math.abs(entry.nativeAuthoredDurationDifference) <= pins.additionalNativeDurationDeviationLimitSeconds,
            'Native producer duration differs from the complete authored source beyond0.096s');
        }
            assert.ok(ended && fade && finish && returning, 'Producer end, actual DOM fade start and both transition callbacks are mandatory');
            assert.ok(ended.at <= fade.at && fade.at <= returning.at && returning.at <= finish.at,
              'The queued recording must be retained through fade start before return and finish');
            assert.ok(ended.mediaTime >= ended.duration - 0.05, 'The producer must report its complete declared source duration');
            // Independent rendered-PCM controls establish that Web Audio's EOS
            // may lead audible output. Keep that raw event for diagnosis; apply
            // the original exact bound to the observed beginning of the fade.
            assert.ok(fade.at - probe.started >= (ended.duration - 0.25) * 1000,
              `The recording cannot fade early: ${fade.at - probe.started} ms observed, ${ended.duration * 1000} ms media, exact 250 ms bound`);
            assert.ok(probe.events.every(event => event.rate === 1), 'Every observed media rate must be exactly 1');
            assert.ok(probe.events.every(event => event.type !== 'seeked'), 'No seek may skip speech');
            assert.ok(probe.events.every(event => !event.error), 'Media playback errors are not accepted');
            const positions = probe.events.filter(event => event.type === 'timeupdate').map(event => event.mediaTime);
            assert.ok(positions.length > 10 && positions.every((value, index) => !index || value >= positions[index - 1]));
            assert.deepEqual(errors, []); assert.deepEqual(violations, []);
            entry.passed = true;
      } catch (error) { entry.passed = false; entry.failure = error.message; entry.errors = errors; entry.networkViolations = violations; }
      finally {
        if (!entry.events) {
          try { entry.incompleteProbe = await page.evaluate(() => window.slatePlaybackProbe); }
          catch (error) { entry.probeReadFailure = String(error); }
        }
        if (finishRichRequests) await finishRichRequests();
        console.log(JSON.stringify({ variant: variantName, key, passed: entry.passed, failure: entry.failure,
          duration: entry.mediaDuration, fullDecodedDuration: entry.source.decodedDurationSeconds }));
      }
    } finally {
      entry.contextClose = { requested: true, fulfilled: false };
      await context.close(); entry.contextClose.fulfilled = true;
    }
  };
  if (variant.fresh) {
    result.lifecycle = await runPlaybackCases({ engine: 'webkit', scenes: planned.map(item => item.key),
      launch, createEntry, runCase });
    if (!result.lifecycle.passed) result.blockers.push({ reason: 'Fresh native lifecycle failed', lifecycle: result.lifecycle });
  } else {
    const lifecycle = result.lifecycle = { mode: 'legacy-shared-webkit-sequential', launchAttempts: 1,
      launchFulfilled: false, closeAttempts: 0, closeFulfilled: false, assignedKeys: [] };
    let browser;
    try {
      browser = await launch(); lifecycle.launchFulfilled = true;
      for (const plan of planned) {
        const entry = createEntry(plan.key); lifecycle.assignedKeys.push(plan.key);
        try { entry.browserVersion = browser.version(); await runCase(plan.key, browser, entry); }
        catch (error) { entry.passed = false; entry.failure ??= String(error); entry.hostFailure = String(error); }
      }
    } finally {
      if (browser) { lifecycle.closeAttempts = 1; await browser.close(); lifecycle.closeFulfilled = true;
        lifecycle.connectedAfterClose = browser.isConnected(); assert.equal(lifecycle.connectedAfterClose, false); }
    }
  }
  for (const [name, expected] of Object.entries(pins.sourceHashes))
    assert.equal(sha(await fs.readFile(path.join(root, name))), expected, `Pinned source changed during diagnostic: ${name}`);
  for (const [name, expected] of Object.entries(result.diagnosticSourceHashes))
    assert.equal(sha(await fs.readFile(path.join(root, name))), expected, `Diagnostic source changed during playback: ${name}`);
  const keys = result.cases.map(item => item.key);
  result.collectionComplete = result.blockers.length === 0 && result.cases.length === 6 && new Set(keys).size === 6
    && planned.every(item => keys.includes(item.key)) && result.cases.every(item => item.events || item.incompleteProbe || item.failure);
  result.mediaChecksPassed = result.collectionComplete && result.cases.every(item => item.passed);
} catch (error) { result.blockers.push({ reason: 'Diagnostic setup/lifecycle failure', error: String(error.stack || error) }); }
finally {
  result.completedAt = new Date().toISOString();
  await save();
  if (server) {
    server.httpServer?.closeAllConnections();
    await new Promise(resolve => {
      const deadline = setTimeout(resolve, 2000);
      void server.close().then(() => { clearTimeout(deadline); resolve(); }, () => { clearTimeout(deadline); resolve(); });
    });
  }
  console.log(JSON.stringify({ diagnosticOnly: true, releaseAcceptance: false, mediaAcceptance: false, variant: variantName,
    collectionComplete: result.collectionComplete, mediaChecksPassed: result.mediaChecksPassed,
    required: 6, completed: result.cases.length, blockers: result.blockers }));
}
if (!result.collectionComplete) process.exitCode = 1;
