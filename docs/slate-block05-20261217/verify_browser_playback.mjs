// Run from any directory: node docs/slate-block05-20261217/verify_browser_playback.mjs
// Requires the repository's frontend dependencies and pinned Playwright browsers.
// Never changes playback speed, seeks audio, mocks media, calls APIs, or mutates accounts.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { browserLaunchOptions, browserDistributions } from '../../frontend/scripts/localization-browser-aggregate.mjs';
import { runPlaybackCases, bindFullSourceDurations, assertNativeFullSourceDuration } from '../slate-block06-20261217/qaPlaybackHost.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, '../..');
const frontend = path.join(root, 'frontend');
const qaPolicyBytes = await fs.readFile(path.resolve(directory, '../slate-block06-20261217/qa-playback-policy.json'));
const qaPolicy = JSON.parse(qaPolicyBytes);
assert.equal(qaPolicy.status, 'reviewed-fixed-mode', 'A fixed mode must be selected from actual A/B evidence before qualification');
assert.equal(qaPolicy.webkitMode, 'shared-browser-sequential-webkit', 'Keep the explicitly selected cleanup-shared mode');
assert.equal(qaPolicy.chromiumWorkers, 3); assert.equal(qaPolicy.adaptiveRetries, 0);
assert.equal(qaPolicy.nativeDurationToleranceSamples, 4608);
const require = createRequire(path.join(frontend, 'package.json'));
const { chromium, webkit } = require('playwright');
assert.equal(require('playwright/package.json').version, '1.65.2', 'Keep the reviewed browser pin');
const { createServer, transformWithEsbuild } = await import(pathToFileURL(require.resolve('vite')));
const campaign = JSON.parse(await fs.readFile(path.join(frontend, 'src/pages/story/robotCampaign.json'), 'utf8'));
const scenes = Object.freeze([
  'level-20', 'vorathen', 'vorathen-outro',
  'level-21', 'drazkell', 'drazkell-outro',
  'level-22', 'nethrava', 'nethrava-outro',
  'level-23', 'valdrek', 'valdrek-outro',
  'level-24', 'korzeth', 'korzeth-outro',
]);
assert.equal(scenes.length, 15);
assert.equal(new Set(scenes).size, 15);
for (const scene of scenes) {
  assert.ok(campaign[scene], `Missing required Block 05 scene: ${scene}`);
  const { level, kind, audio } = campaign[scene];
  const extension = scene === 'valdrek-outro' ? 'wav' : 'mp3';
  assert.equal(audio, `suno-block05-20261217/level-${level}-${kind}.${extension}`,
    `Block 05 browser acceptance must play the newly imported recording: ${scene}`);
}
const result = {
  schemaVersion: 1, generatedAt: new Date().toISOString(), requiredCases: 30,
  mode: 'real-component-real-MusicPlayer-natural-media-end',
  viewport: { width: 390, height: 844 }, sourceHashes: {}, mediaHashes: {}, fixtureTransformed: false,
  qaIsolation: { revision: 'minimal-observer-source-duration-v1', webkitMode: qaPolicy.webkitMode,
    chromiumMode: 'shared-browser-three-workers', chromiumWorkers: 3, retries: 0, engines: [] },
  cases: [], blockers: [], passed: false,
};
const checkedOutCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
result.sourceCommit = process.env.GITHUB_SHA || checkedOutCommit;
assert.equal(result.sourceCommit, checkedOutCommit, 'Bind the actual checked-out candidate');
result.workflowRun = { id: process.env.GITHUB_RUN_ID || null, attempt: process.env.GITHUB_RUN_ATTEMPT || null,
  workflow: process.env.GITHUB_WORKFLOW || null };
result.harnessHashes = {};
for (const name of ['docs/slate-block05-20261217/browser-fixture.tsx', 'docs/slate-block05-20261217/verify_browser_playback.mjs',
  'docs/slate-block06-20261217/qaPlaybackHost.mjs',
  'docs/slate-block06-20261217/qa-playback-policy.json', 'docs/slate-block06-20261217/qa-source-durations.json', '.github/workflows/slate-block05-playback.yml'])
  result.harnessHashes[name] = createHash('sha256').update(await fs.readFile(path.join(root, name))).digest('hex');
const subtitleFiles = (await fs.readdir(path.join(frontend, 'src/pages/story/subtitles')))
  .filter(name => name.endsWith('.json')).sort().map(name => 'src/pages/story/subtitles/' + name);
for (const name of ['src/pages/musicPlayback.ts', 'src/pages/story/StoryBriefing.tsx', 'src/pages/story/robotCampaign.json',
  'src/pages/story/storyCaptions.ts', 'src/pages/story/storyFades.ts', ...subtitleFiles]) {
  result.sourceHashes[name] = createHash('sha256').update(await fs.readFile(path.join(frontend, name))).digest('hex');
}
for (const scene of scenes) {
  const name = 'public/story/' + campaign[scene].audio;
  result.mediaHashes[name] = createHash('sha256').update(await fs.readFile(path.join(frontend, name))).digest('hex');
}
const virtual = '\0slate-block05-verification.tsx';
let server;
let fullSourceDurations;
const fixture = await fs.readFile(path.join(directory, 'browser-fixture.tsx'), 'utf8');
try {
  fullSourceDurations = await bindFullSourceDurations(root, scenes, campaign);
  result.fullSourceDurations = fullSourceDurations;
  server = await createServer({
    root: frontend, configFile: path.join(frontend, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    plugins: [{ name: 'local-slate-block05-verification',
      resolveId(id) { if (id === '/@slate-block05-fixture.tsx') return virtual; },
      async load(id) {
        if (id === virtual) return (await transformWithEsbuild(fixture, 'slate-block05-verification.tsx',
          { loader: 'tsx', jsx: 'automatic' })).code;
      },
      configureServer(vite) {
        vite.middlewares.use('/slate-block05-verification', async (request, response, next) => {
          if (request.method !== 'GET') return next();
          const html = await vite.transformIndexHtml('/slate-block05-verification',
            '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
            '<body style="margin:0"><div id="root"></div><script type="module" src="/@slate-block05-fixture.tsx"></script></body></html>');
          response.setHeader('Content-Type', 'text/html'); response.end(html);
        });
      },
    }],
  });
  await server.listen();
  const address = server.httpServer.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const transformed = await fetch(origin + '/@slate-block05-fixture.tsx');
  assert.equal(transformed.status, 200, 'The actual fixture must compile through Vite');
  assert.ok((await transformed.text()).includes('StoryBriefing'));
  result.fixtureTransformed = true;
  for (const [engine, type] of [['chromium', chromium], ['webkit', webkit]]) {
    const executable = engine === 'chromium' ? process.env.CRYPTOID_CHROMIUM_EXECUTABLE : undefined;
    if (!existsSync(executable || type.executablePath())) {
      result.blockers.push({ engine, reason: 'Required browser executable is absent', path: executable || type.executablePath() });
      continue;
    }
    const lifecycle = await runPlaybackCases({ engine, scenes, chromiumConcurrency: 3, webkitMode: qaPolicy.webkitMode,
      launch: () => type.launch({ ...browserLaunchOptions(engine), ...(executable ? { executablePath: executable } : {}) }),
      createEntry: scene => {
        const locale = scene === 'korzeth-outro' ? 'th' : 'de';
        const entry = { engine, browserDistribution: executable ? 'explicit-executable-override' : browserDistributions[engine], browserVersion: null, scene, locale, passed: false };
        result.cases.push(entry);
        return entry;
      },
      runCase: async (scene, browser, entry) => {
        const locale = entry.locale;
        const context = await browser.newContext({ viewport: result.viewport, locale, deviceScaleFactor: 1 });
        try {
          const page = await context.newPage();
          const errors = [], violations = [];
          page.on('pageerror', error => errors.push(error.message));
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
            await page.goto(origin + '/slate-block05-verification?scene=' + scene);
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
            // Preserve raw observations before checking them: a failed case
            // must remain independently auditable rather than losing its clock.
            entry.events = probe.events;
            entry.started = probe.started;
            entry.startedWall = probe.startedWall;
            entry.mediaDuration = ended?.duration;
            entry.authoredDuration = campaign[scene].timing.duration;
            entry.elapsedToEndMs = ended ? ended.at - probe.started : null;
            entry.elapsedWallToEndMs = ended ? ended.wallAt - probe.startedWall : null;
            entry.elapsedToFadeMs = fade ? fade.at - probe.started : null;
            entry.fadeStart = fade;
            entry.fixtureCleanup = probe.cleanup;
            assert.equal(probe.captureClosed, true, 'Playback observations close only after the real finish');
            assert.equal(probe.cleanup.error, null, 'Real Admin-style close/unmount must succeed');
            assert.ok(probe.cleanup.finishObserved && probe.cleanup.observersDetached
              && probe.cleanup.playerCloseReturned && probe.cleanup.unmountRequested && probe.cleanup.unmountedObserved,
              'Observe finish, detach probes, close the real player and unmount StoryBriefing');
            if (ended) entry.sourceDurationCheck = assertNativeFullSourceDuration(ended.duration,
              campaign[scene].timing.duration, fullSourceDurations.bindings[scene]);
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
          } catch (error) { entry.failure = error.message; entry.errors = errors; entry.networkViolations = violations; }
          finally {
            if (!entry.events) {
              try { entry.incompleteProbe = await page.evaluate(() => window.slatePlaybackProbe); }
              catch { /* Page failures still retain their original error above. */ }
            }
            console.log(JSON.stringify({ engine, scene, passed: entry.passed, failure: entry.failure,
              mediaDuration: entry.mediaDuration, elapsedToEndMs: entry.elapsedToEndMs, elapsedToFadeMs: entry.elapsedToFadeMs }));
          }
        } finally {
          entry.contextCleanup = { requested: { hostMs: performance.now(), wallAt: Date.now() }, status: 'pending' };
          try {
            await context.close();
            entry.contextCleanup.status = 'fulfilled';
            entry.contextCleanup.fulfilled = { hostMs: performance.now(), wallAt: Date.now() };
          } catch (error) {
            entry.contextCleanup.status = 'rejected'; entry.contextCleanup.error = String(error);
            throw error;
          }
        }
      },
    });
    result.qaIsolation.engines.push(lifecycle);
    if (!lifecycle.passed) result.blockers.push({ engine, reason: 'Native browser isolation or cleanup failed', lifecycle });
  }
  for (const [name, expected] of Object.entries(result.harnessHashes))
    assert.equal(createHash('sha256').update(await fs.readFile(path.join(root, name))).digest('hex'), expected,
      `QA source changed during playback: ${name}`);
  result.passed = result.blockers.length === 0 && result.cases.length === result.requiredCases && result.cases.every(entry => entry.passed);
} catch (error) { result.blockers.push({ reason: 'Verification setup failed', message: error.stack }); }
finally {
  await fs.writeFile(path.join(directory, 'browser-playback.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ passed: result.passed, required: result.requiredCases,
    completed: result.cases.length, blockers: result.blockers }, null, 2));
  if (server) {
    server.httpServer?.closeAllConnections();
    await new Promise(resolve => {
      const deadline = setTimeout(resolve, 2000);
      void server.close().then(() => { clearTimeout(deadline); resolve(); }, () => { clearTimeout(deadline); resolve(); });
    });
  }
}
if (!result.passed) process.exitCode = 1;
