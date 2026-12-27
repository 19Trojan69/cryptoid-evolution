// Run from any directory: node docs/slate-block11-20261222/verify_browser_playback.mjs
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
import { runPlaybackCases, bindFullSourceDurations, assertNativeFullSourceDuration } from '../slate-block11-20261222/qaPlaybackHost.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, '../..');
const frontend = path.join(root, 'frontend');
const qaPolicyBytes = await fs.readFile(path.resolve(directory, '../slate-block11-20261222/qa-playback-policy.json'));
const qaPolicy = JSON.parse(qaPolicyBytes);
assert.equal(qaPolicy.status, 'reviewed-fixed-mode', 'A fixed mode must be selected from actual A/B evidence before qualification');
assert.equal(qaPolicy.webkitMode, 'shared-browser-sequential-webkit', 'Keep the explicitly selected cleanup-shared mode');
assert.equal(qaPolicy.chromiumWorkers, 3); assert.equal(qaPolicy.adaptiveRetries, 0);
assert.equal(qaPolicy.nativeDurationToleranceSamples, 4608);
const require = createRequire(path.join(frontend, 'package.json'));
const scenes = Object.freeze([
  'level-49', 'vorthaz', 'vorthaz-outro',
  'level-50', 'drazevorn', 'drazevorn-outro',
]);
// Pin the explicitly reviewed QA revision of prior fixtures/checkers; all ten
// prior workflows stay unchanged. Fresh reports must supply all 298 rate-1 cases.
const priorHarnessHashes = {
  ".github/workflows/slate-block01-playback.yml": "00b8eb4c251dd7e0b9b1b933adc2a2f6a18deb20258b0283c3be3530b6fe8bbf",
  "docs/slate-block01-20261212/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block01-20261212/verify_browser_playback.mjs": "c457ad2a4e0b4500e6752cf15c663f641e9e8570fc6e65e8ba4567193b042c04",
  ".github/workflows/slate-block02-playback.yml": "4ea035fed9718023a6b8b8158cff7ccc3ea5fcea3f3faad9f5365bfb3da01af1",
  "docs/slate-block02-20261215/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block02-20261215/verify_browser_playback.mjs": "9f27f8ebbc7719ed4c5e204d8ca342a706701e07f2572fad2540899568981ca8",
  ".github/workflows/slate-block03-playback.yml": "4e99152f69b7212652e4244a8f501676431f265e08129c20800f48bbeb0f18fd",
  "docs/slate-block03-20261215/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block03-20261215/verify_browser_playback.mjs": "1d66521cba5c86d184fc0e6def117ca919553ea06c1f18885e35ab577caaff9a",
  ".github/workflows/slate-block04-playback.yml": "94c5de1c5249611ad3b738903665584df79eac3c7e741ec2a3ac9f0f534348ec",
  "docs/slate-block04-20261216/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block04-20261216/verify_browser_playback.mjs": "3effbc1cdda2442f6517f808a3ee17c4b1718ec725e079f2f5a60d48108e1278",
  ".github/workflows/slate-block05-playback.yml": "96d702388dd74ba119e3640d44ac8934c500cb8341a27b4da928b772d7ebe6b0",
  "docs/slate-block05-20261217/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block05-20261217/verify_browser_playback.mjs": "e2305769758dae820997a572265827fb934886e3e6b0d7dd53f129fe87dbe0b8",
  ".github/workflows/slate-block06-playback.yml": "18dbca23a4121d9882abff58a6fa04fa35d04d13a05aac2da2e433e147275f65",
  "docs/slate-block06-20261217/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block06-20261217/verify_browser_playback.mjs": "9e9902423f33530e4df8eade4551aa86efc5744c5d24d87d356378f88e1787d9",
  ".github/workflows/slate-block07-playback.yml": "f83e24d126c3292ac8a5b8698f6c247574c1e280fda841dfc976a03e884463c8",
  "docs/slate-block07-20261218/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block07-20261218/verify_browser_playback.mjs": "1a3e0e6f383851345d4c0757512fdcc78a5c9aae5a1a741a9ba87b8747d85ab5",
  ".github/workflows/slate-block08-playback.yml": "2e18b63b2f08ac5f9a8641457c4a744269ffdae12dc0c49dbd228e46a1b9258b",
  "docs/slate-block08-20261218/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block08-20261218/verify_browser_playback.mjs": "2a13ca9ccdd3227f966a8caba24a142828ff2292d87e53e98798ec9dc7d7d8a9",
  ".github/workflows/slate-block09-playback.yml": "9ea352d7eb60c6857fe6c38a4bdcd64d7fbd70bd824d4e62aa3190530d13c231",
  "docs/slate-block09-20261219/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block09-20261219/verify_browser_playback.mjs": "ca57c192deee9112357afe629c65255521a9989964a76887a57fd96972744a20",
  ".github/workflows/slate-block10-playback.yml": "a4e4dd74aefda82080e8c686daa1f9d98d4426ab1c85d3c6a2fabcce6e302049",
  "docs/slate-block10-20261219/browser-fixture.tsx": "a3ad2261b182321bc56a131afdb479feb8b50661bf3213ef63345d89f5ff6bfd",
  "docs/slate-block10-20261219/verify_browser_playback.mjs": "031d836578c3558c0247bdbb3d66a035a5906dd5a8fd4459a36460a84ffc4650"
};
const result = {
  schemaVersion: 1, generatedAt: new Date().toISOString(), requiredCases: 12,
  sourceCommit: null,
  workflowRun: { id: process.env.GITHUB_RUN_ID || null, attempt: process.env.GITHUB_RUN_ATTEMPT || null,
    workflow: process.env.GITHUB_WORKFLOW || null },
  mode: 'real-component-real-MusicPlayer-natural-media-end',
  viewport: { width: 390, height: 844 }, sourceHashes: {}, mediaHashes: {}, harnessHashes: {},
  priorHarnessHashes: {}, priorHarnessReviewedPatchVerified: false, fixtureTransformed: false,
  coverage: { firstSlate: 144, lastSlate: 149, newScenes: [...scenes], newSceneCount: 6,
    priorSceneCount: 143, cumulativeSceneCount: 149, openingIncluded: false,
    expectedCumulativePlaybackCases: 298, expectedFreshVisualCases: 114,
    priorPlaybackCasesVerifiedByThisReport: false, visualMatrixVerifiedByThisReport: false },
  qaIsolation: { revision: 'minimal-observer-source-duration-v1', webkitMode: qaPolicy.webkitMode,
    chromiumMode: 'shared-browser-three-workers', chromiumWorkers: 3, retries: 0, engines: [] },
  cases: [], blockers: [], passed: false,
};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
let chromium, webkit, createServer, transformWithEsbuild, campaign, manifest, fullSourceDurations;
async function bindCurrentSources() {
  const checkedOutCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  result.sourceCommit = process.env.GITHUB_SHA || checkedOutCommit;
  assert.match(result.sourceCommit, /^[a-f0-9]{40}$/, 'A complete candidate source commit is required');
  assert.equal(checkedOutCommit, result.sourceCommit, 'The playback report must belong to the checked-out candidate');
  const sourceChanges = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal', '--',
    'frontend/src', 'frontend/public/story', 'docs/slate-block11-20261222', '.github/workflows/slate-block11-playback.yml'],
  { cwd: root, encoding: 'utf8' }).trim();
  result.sourceTreeClean = sourceChanges.length === 0;
  result.sourceWorktreeChanges = sourceChanges ? sourceChanges.split('\n') : [];
  for (const [name, expected] of Object.entries(priorHarnessHashes)) {
    const actual = sha(await fs.readFile(path.join(root, name)));
    result.priorHarnessHashes[name] = actual;
    assert.equal(actual, expected, `Reviewed prior QA playback harness changed: ${name}`);
  }
  result.priorHarnessReviewedPatchVerified = true;
  result.priorHarnessQaPatch = { revision: 'minimal-observer-source-duration-v1',
    baselineCommit: '348644d8cb9431b65ac638ffc6d23c124e1e3652',
    publishedBaselineCommit: '348644d8cb9431b65ac638ffc6d23c124e1e3652',
    workflowsUnchanged: true, priorFixturesAndCheckersUnchanged: true, inheritedMinimalObserverPolicy: true };
  // Preserve the existing common source hash keys so all eleven fresh reports can
  // be compared, and bind the complete current story/title/audio implementation.
  const sourceFiles = [
    ...(await fs.readdir(path.join(frontend, 'src/pages/story'), { recursive: true }))
      .filter(name => /\.(?:ts|tsx|js|json|css)$/.test(name)).map(name => 'src/pages/story/' + name),
    ...(await fs.readdir(path.join(frontend, 'src/locales/storyTitles'), { recursive: true }))
      .filter(name => /\.(?:ts|tsx|js|json|css)$/.test(name)).map(name => 'src/locales/storyTitles/' + name),
    'src/pages/musicPlayback.ts', 'src/pages/musicPreferences.ts', 'src/pages/ownerAudioAudit.ts',
    'src/pages/audioClockRecovery.ts', 'src/lib/frameScheduler.ts', 'src/i18n.ts',
    'src/locales/config.ts', 'src/locales/storyTitles.ts', 'src/locales/typography.css',
  ];
  for (const name of [...new Set(sourceFiles)].sort())
    result.sourceHashes[name] = sha(await fs.readFile(path.join(frontend, name)));
  for (const name of ['.github/workflows/slate-block11-playback.yml',
    'docs/slate-block11-20261222/browser-fixture.tsx', 'docs/slate-block11-20261222/verify_browser_playback.mjs',
    'docs/slate-block11-20261222/media-manifest.json',
    'docs/slate-block11-20261222/qaPlaybackHost.mjs',
  'docs/slate-block11-20261222/qa-playback-policy.json', 'docs/slate-block11-20261222/qa-source-durations.json',
    'docs/slate-block11-20261222/decode_source_durations.py', 'docs/slate-block11-20261222/qa-derivation.json',
    ...(await fs.readdir(path.join(frontend, 'scripts'))).filter(name => name.startsWith('localization-browser') && name.endsWith('.mjs'))
      .map(name => 'frontend/scripts/' + name)])
    result.harnessHashes[name] = sha(await fs.readFile(path.join(root, name)));
  campaign = JSON.parse(await fs.readFile(path.join(frontend, 'src/pages/story/robotCampaign.json'), 'utf8'));
  manifest = JSON.parse(await fs.readFile(path.join(directory, 'media-manifest.json'), 'utf8'));
  assert.equal(scenes.length, 6); assert.equal(new Set(scenes).size, 6);
  assert.equal(manifest.rate, 1); assert.equal(manifest.clips.length, 6);
  assert.deepEqual(manifest.clips.map(clip => clip.scene), scenes, 'All 6 freshly rendered clips must be in canonical order');
  const previous = Object.entries(campaign).filter(([, item]) => /^suno-block(?:0[1-9]|10)-/.test(item.audio));
  const cumulative = Object.entries(campaign).filter(([, item]) => /^suno-block(?:0[1-9]|1[01])-/.test(item.audio));
  assert.equal(previous.length, 143, 'Preserve all 143 prior recordings, with the separate opening excluded');
  assert.equal(cumulative.length, 149, 'Require exactly 143 prior and 6 new recordings');
  result.coverage.cumulativeScenes = cumulative.map(([scene]) => scene);
  for (const [index, scene] of scenes.entries()) {
    const item = campaign[scene], clip = manifest.clips[index];
    assert.ok(item, `Missing required Block 11 scene: ${scene}`);
    const level = 49 + Math.floor(index / 3), kind = ['briefing', 'intro', 'outro'][index % 3];
    assert.equal(item.level, level); assert.equal(item.kind, kind);
    assert.match(item.audio, new RegExp(`^suno-block11-20261222/level-${level}-${kind}\\.(?:mp3|wav)$`),
      `Block 11 acceptance must play the newly imported full recording: ${scene}`);
    assert.equal(clip.slate, 144 + index); assert.equal(clip.rate, 1);
    assert.equal(clip.path, 'frontend/public/story/' + item.audio);
    assert.ok(Number.isFinite(item.timing.duration) && item.timing.duration > 0);
    const name = 'public/story/' + item.audio;
    result.mediaHashes[name] = sha(await fs.readFile(path.join(frontend, name)));
    assert.equal(result.mediaHashes[name], clip.sha256, `Rendered source hash mismatch: ${scene}`);
  }
  fullSourceDurations = await bindFullSourceDurations(root, scenes, campaign);
  result.fullSourceDurations = fullSourceDurations;
  ({ chromium, webkit } = require('playwright'));
  result.playwrightVersion = require('playwright/package.json').version;
  assert.equal(result.playwrightVersion, '1.65.2', 'Keep the reviewed browser pin');
  ({ createServer, transformWithEsbuild } = await import(pathToFileURL(require.resolve('vite'))));
}
async function requireSourcesUnchanged() {
  for (const [base, hashes] of [[frontend, result.sourceHashes], [frontend, result.mediaHashes],
    [root, result.harnessHashes], [root, result.priorHarnessHashes]]) {
    for (const [name, expected] of Object.entries(hashes))
      assert.equal(sha(await fs.readFile(path.join(base, name))), expected, `Source changed during playback: ${name}`);
  }
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), result.sourceCommit,
    'The candidate commit cannot change during playback');
}
const virtual = '\0slate-block11-verification.tsx';
let server;
let fixture;
try {
  await bindCurrentSources();
  fixture = await fs.readFile(path.join(directory, 'browser-fixture.tsx'), 'utf8');
  server = await createServer({
    root: frontend, configFile: path.join(frontend, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    plugins: [{ name: 'local-slate-block11-verification',
      resolveId(id) { if (id === '/@slate-block11-fixture.tsx') return virtual; },
      async load(id) {
        if (id === virtual) return (await transformWithEsbuild(fixture, 'slate-block11-verification.tsx',
          { loader: 'tsx', jsx: 'automatic' })).code;
      },
      configureServer(vite) {
        vite.middlewares.use('/slate-block11-verification', async (request, response, next) => {
          if (request.method !== 'GET') return next();
          const html = await vite.transformIndexHtml('/slate-block11-verification',
            '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
            '<body style="margin:0"><div id="root"></div><script type="module" src="/@slate-block11-fixture.tsx"></script></body></html>');
          response.setHeader('Content-Type', 'text/html'); response.end(html);
        });
      },
    }],
  });
  await server.listen();
  const address = server.httpServer.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const transformed = await fetch(origin + '/@slate-block11-fixture.tsx');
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
        const locale = scene === 'drazevorn-outro' ? 'th' : 'de';
        const entry = { engine, slate: 144 + scenes.indexOf(scene), audio: campaign[scene].audio, mediaSha256: result.mediaHashes['public/story/' + campaign[scene].audio], browserDistribution: executable ? 'explicit-executable-override' : browserDistributions[engine], browserVersion: null, scene, locale, passed: false };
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
            await page.goto(origin + '/slate-block11-verification?scene=' + scene);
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
  await requireSourcesUnchanged();
  const keys = result.cases.map(entry => entry.engine + '/' + entry.scene);
  result.passed = result.blockers.length === 0 && result.cases.length === result.requiredCases
    && new Set(keys).size === 12 && result.cases.every(entry => entry.passed)
    && ['chromium', 'webkit'].every(engine => scenes.every(scene => keys.includes(engine + '/' + scene)));
  result.completedAt = new Date().toISOString();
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
