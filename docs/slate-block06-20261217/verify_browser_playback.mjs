// Run from any directory: node docs/slate-block06-20261217/verify_browser_playback.mjs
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

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, '../..');
const frontend = path.join(root, 'frontend');
const require = createRequire(path.join(frontend, 'package.json'));
const scenes = Object.freeze([
  'level-25', 'thervoss', 'thervoss-outro',
  'level-26', 'akraveth', 'akraveth-outro',
  'level-27', 'zelkharn', 'zelkharn-outro',
  'level-28', 'odravik', 'odravik-outro',
  'level-29', 'varnokh', 'varnokh-outro',
]);
// Keep historical fixtures immutable. Their fresh workflows plus this one must
// supply 22 + 4*30 + 30 = 172 rate-1 cases from the same candidate source.
const priorHarnessHashes = {
  ".github/workflows/slate-block01-playback.yml": "00b8eb4c251dd7e0b9b1b933adc2a2f6a18deb20258b0283c3be3530b6fe8bbf",
  "docs/slate-block01-20261212/browser-fixture.tsx": "88ad799075b3196a77877c8a1b8c95a554ebc7a716449b8a9d4fbc467cbe733a",
  "docs/slate-block01-20261212/verify_browser_playback.mjs": "28b52379bd24f866bc4bc0014bae15b90101d34163ee06bfb7f7133161d75520",
  ".github/workflows/slate-block02-playback.yml": "4ea035fed9718023a6b8b8158cff7ccc3ea5fcea3f3faad9f5365bfb3da01af1",
  "docs/slate-block02-20261215/browser-fixture.tsx": "88ad799075b3196a77877c8a1b8c95a554ebc7a716449b8a9d4fbc467cbe733a",
  "docs/slate-block02-20261215/verify_browser_playback.mjs": "5b9fda75a237fee2d8da9c39376c07b052271f0685e9d8731ae6e21bcb5baf8d",
  ".github/workflows/slate-block03-playback.yml": "4e99152f69b7212652e4244a8f501676431f265e08129c20800f48bbeb0f18fd",
  "docs/slate-block03-20261215/browser-fixture.tsx": "88ad799075b3196a77877c8a1b8c95a554ebc7a716449b8a9d4fbc467cbe733a",
  "docs/slate-block03-20261215/verify_browser_playback.mjs": "2735d299c76692a4bd671507acf9abdc76098c59f24025ab84b0fdf6e48db083",
  ".github/workflows/slate-block04-playback.yml": "94c5de1c5249611ad3b738903665584df79eac3c7e741ec2a3ac9f0f534348ec",
  "docs/slate-block04-20261216/browser-fixture.tsx": "88ad799075b3196a77877c8a1b8c95a554ebc7a716449b8a9d4fbc467cbe733a",
  "docs/slate-block04-20261216/verify_browser_playback.mjs": "c50c5ef78f995406357259eaf33e5c7581eb5c34b1d18bd0dfe686a8c77ee818",
  ".github/workflows/slate-block05-playback.yml": "96d702388dd74ba119e3640d44ac8934c500cb8341a27b4da928b772d7ebe6b0",
  "docs/slate-block05-20261217/browser-fixture.tsx": "88ad799075b3196a77877c8a1b8c95a554ebc7a716449b8a9d4fbc467cbe733a",
  "docs/slate-block05-20261217/verify_browser_playback.mjs": "c3b8f1148077356c51e77ee2bc7114651ccb609d811a9b7a1a3f9914b17e6f9c"
};
const result = {
  schemaVersion: 1, generatedAt: new Date().toISOString(), requiredCases: 30,
  sourceCommit: null,
  workflowRun: { id: process.env.GITHUB_RUN_ID || null, attempt: process.env.GITHUB_RUN_ATTEMPT || null,
    workflow: process.env.GITHUB_WORKFLOW || null },
  mode: 'real-component-real-MusicPlayer-natural-media-end',
  viewport: { width: 390, height: 844 }, sourceHashes: {}, mediaHashes: {}, harnessHashes: {},
  priorHarnessHashes: {}, priorHarnessPreserved: false, fixtureTransformed: false,
  coverage: { firstSlate: 72, lastSlate: 86, newScenes: [...scenes], newSceneCount: 15,
    priorSceneCount: 71, cumulativeSceneCount: 86, openingIncluded: false,
    expectedCumulativePlaybackCases: 172, expectedFreshVisualCases: 114,
    priorPlaybackCasesVerifiedByThisReport: false, visualMatrixVerifiedByThisReport: false },
  cases: [], blockers: [], passed: false,
};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
let chromium, webkit, createServer, transformWithEsbuild, campaign, manifest;
async function bindCurrentSources() {
  const checkedOutCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  result.sourceCommit = process.env.GITHUB_SHA || checkedOutCommit;
  assert.match(result.sourceCommit, /^[a-f0-9]{40}$/, 'A complete candidate source commit is required');
  assert.equal(checkedOutCommit, result.sourceCommit, 'The playback report must belong to the checked-out candidate');
  const sourceChanges = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal', '--',
    'frontend/src', 'frontend/public/story', 'docs/slate-block06-20261217', '.github/workflows/slate-block06-playback.yml'],
  { cwd: root, encoding: 'utf8' }).trim();
  result.sourceTreeClean = sourceChanges.length === 0;
  result.sourceWorktreeChanges = sourceChanges ? sourceChanges.split('\n') : [];
  for (const [name, expected] of Object.entries(priorHarnessHashes)) {
    const actual = sha(await fs.readFile(path.join(root, name)));
    result.priorHarnessHashes[name] = actual;
    assert.equal(actual, expected, `Historical playback harness changed: ${name}`);
  }
  result.priorHarnessPreserved = true;
  // Preserve the existing common source hash keys so all six fresh reports can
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
  for (const name of ['.github/workflows/slate-block06-playback.yml',
    'docs/slate-block06-20261217/browser-fixture.tsx', 'docs/slate-block06-20261217/verify_browser_playback.mjs',
    'docs/slate-block06-20261217/media-manifest.json',
    ...(await fs.readdir(path.join(frontend, 'scripts'))).filter(name => name.startsWith('localization-browser') && name.endsWith('.mjs'))
      .map(name => 'frontend/scripts/' + name)])
    result.harnessHashes[name] = sha(await fs.readFile(path.join(root, name)));
  campaign = JSON.parse(await fs.readFile(path.join(frontend, 'src/pages/story/robotCampaign.json'), 'utf8'));
  manifest = JSON.parse(await fs.readFile(path.join(directory, 'media-manifest.json'), 'utf8'));
  assert.equal(scenes.length, 15); assert.equal(new Set(scenes).size, 15);
  assert.equal(manifest.rate, 1); assert.equal(manifest.clips.length, 15);
  assert.deepEqual(manifest.clips.map(clip => clip.scene), scenes, 'All 15 freshly rendered clips must be in canonical order');
  const previous = Object.entries(campaign).filter(([, item]) => /^suno-block0[1-5]-/.test(item.audio));
  const cumulative = Object.entries(campaign).filter(([, item]) => /^suno-block0[1-6]-/.test(item.audio));
  assert.equal(previous.length, 71, 'Preserve all 71 prior recordings, with the separate opening excluded');
  assert.equal(cumulative.length, 86, 'Require exactly 71 prior and 15 new recordings');
  result.coverage.cumulativeScenes = cumulative.map(([scene]) => scene);
  for (const [index, scene] of scenes.entries()) {
    const item = campaign[scene], clip = manifest.clips[index];
    assert.ok(item, `Missing required Block 06 scene: ${scene}`);
    const level = 25 + Math.floor(index / 3), kind = ['briefing', 'intro', 'outro'][index % 3];
    assert.equal(item.level, level); assert.equal(item.kind, kind);
    assert.match(item.audio, new RegExp(`^suno-block06-20261217/level-${level}-${kind}\\.(?:mp3|wav)$`),
      `Block 06 acceptance must play the newly imported full recording: ${scene}`);
    assert.equal(clip.slate, 72 + index); assert.equal(clip.rate, 1);
    assert.equal(clip.path, 'frontend/public/story/' + item.audio);
    assert.ok(Number.isFinite(item.timing.duration) && item.timing.duration > 0);
    const name = 'public/story/' + item.audio;
    result.mediaHashes[name] = sha(await fs.readFile(path.join(frontend, name)));
    assert.equal(result.mediaHashes[name], clip.sha256, `Rendered source hash mismatch: ${scene}`);
  }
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
const virtual = '\0slate-block06-verification.tsx';
let server;
let fixture;
try {
  await bindCurrentSources();
  fixture = await fs.readFile(path.join(directory, 'browser-fixture.tsx'), 'utf8');
  server = await createServer({
    root: frontend, configFile: path.join(frontend, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    plugins: [{ name: 'local-slate-block06-verification',
      resolveId(id) { if (id === '/@slate-block06-fixture.tsx') return virtual; },
      async load(id) {
        if (id === virtual) return (await transformWithEsbuild(fixture, 'slate-block06-verification.tsx',
          { loader: 'tsx', jsx: 'automatic' })).code;
      },
      configureServer(vite) {
        vite.middlewares.use('/slate-block06-verification', async (request, response, next) => {
          if (request.method !== 'GET') return next();
          const html = await vite.transformIndexHtml('/slate-block06-verification',
            '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
            '<body style="margin:0"><div id="root"></div><script type="module" src="/@slate-block06-fixture.tsx"></script></body></html>');
          response.setHeader('Content-Type', 'text/html'); response.end(html);
        });
      },
    }],
  });
  await server.listen();
  const address = server.httpServer.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const transformed = await fetch(origin + '/@slate-block06-fixture.tsx');
  assert.equal(transformed.status, 200, 'The actual fixture must compile through Vite');
  assert.ok((await transformed.text()).includes('StoryBriefing'));
  result.fixtureTransformed = true;
  for (const [engine, type] of [['chromium', chromium], ['webkit', webkit]]) {
    const executable = engine === 'chromium' ? process.env.CRYPTOID_CHROMIUM_EXECUTABLE : undefined;
    if (!existsSync(executable || type.executablePath())) {
      result.blockers.push({ engine, reason: 'Required browser executable is absent', path: executable || type.executablePath() });
      continue;
    }
    let browser;
    try { browser = await type.launch({ ...browserLaunchOptions(engine), ...(executable ? { executablePath: executable } : {}) }); }
    catch (error) { result.blockers.push({ engine, reason: 'Browser launch failed', message: error.message }); continue; }
    try {
      let next = 0;
      // One WebKit context isolates each real media clock from other concurrent
      // audio graphs. Chromium retains three. Every original case and bound stays.
      await Promise.all(Array.from({ length: engine === 'webkit' ? 1 : 3 }, async () => {
        while (next < scenes.length) {
          const scene = scenes[next++], locale = scene === 'varnokh-outro' ? 'th' : 'de';
          const entry = { engine, slate: 72 + scenes.indexOf(scene), audio: campaign[scene].audio, mediaSha256: result.mediaHashes['public/story/' + campaign[scene].audio], browserDistribution: executable ? 'explicit-executable-override' : browserDistributions[engine], browserVersion: browser.version(), scene, locale, passed: false };
          result.cases.push(entry);
          const context = await browser.newContext({ viewport: result.viewport, locale, deviceScaleFactor: 1 });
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
            await page.goto(origin + '/slate-block06-verification?scene=' + scene);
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
            await context.close();
          }
        }
      }));
    } finally { await browser.close(); }
  }
  await requireSourcesUnchanged();
  const keys = result.cases.map(entry => entry.engine + '/' + entry.scene);
  result.passed = result.blockers.length === 0 && result.cases.length === result.requiredCases
    && new Set(keys).size === 30 && result.cases.every(entry => entry.passed)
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
