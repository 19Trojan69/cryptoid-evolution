import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const directory = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(directory, '../..');
const frontend = path.join(root, 'frontend'), require = createRequire(path.join(frontend, 'package.json'));
const { webkit } = require('playwright');
const { createServer, transformWithEsbuild } = await import(pathToFileURL(require.resolve('vite')));
const campaign = JSON.parse(await fs.readFile(path.join(frontend, 'src/pages/story/robotCampaign.json'), 'utf8'));
const original = path.join(frontend, 'public/story', campaign.drelvorn.audio);
const report = { diagnosticOnly: true, acceptanceGateUnchanged: true, generatedAt: new Date().toISOString(),
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  sourceMp3Sha256: createHash('sha256').update(await fs.readFile(original)).digest('hex'),
  productHashes: {}, cases: [], errors: [], requiredCases: 32, collected: false };
for (const name of ['src/pages/musicPlayback.ts', 'src/pages/story/StoryBriefing.tsx', 'src/pages/story/robotCampaign.json']) {
  report.productHashes[name] = createHash('sha256').update(await fs.readFile(path.join(frontend, name))).digest('hex');
}
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'cryptoid-startup-control-'));
const wav = path.join(temporary, 'drelvorn.wav'), noXing = path.join(temporary, 'drelvorn-no-xing.mp3');
const aac = path.join(temporary, 'drelvorn.m4a');
let server;
try {
  execFileSync('ffmpeg', ['-v', 'error', '-i', original, '-map_metadata', '-1', '-c:a', 'pcm_s16le', '-y', wav]);
  execFileSync('ffmpeg', ['-v', 'error', '-i', original, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '320k', '-write_xing', '0', '-y', noXing]);
  execFileSync('ffmpeg', ['-v', 'error', '-i', original, '-map_metadata', '-1', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-y', aac]);
  report.derivedCodecs = { wav: createHash('sha256').update(await fs.readFile(wav)).digest('hex'),
    noXing: createHash('sha256').update(await fs.readFile(noXing)).digest('hex'),
    aac: createHash('sha256').update(await fs.readFile(aac)).digest('hex') };
  const fixture = await fs.readFile(path.join(directory, 'fixture.tsx'), 'utf8');
  server = await createServer({ root: frontend, configFile: path.join(frontend, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'startup-clock-diagnostic',
      resolveId(id) { if (id === '/@startup-fixture.tsx') return '\0startup-fixture.tsx'; },
      async load(id) { if (id === '\0startup-fixture.tsx') return (await transformWithEsbuild(fixture, 'startup-fixture.tsx', { loader: 'tsx', jsx: 'automatic' })).code; },
      configureServer(vite) {
        vite.middlewares.use(async (request, response, next) => {
          const url = new URL(request.url, 'http://localhost');
          const file = url.pathname === '/@startup-pcm.wav' ? wav : url.pathname === '/@startup-no-xing.mp3' ? noXing
            : url.pathname === '/@startup-aac.m4a' ? aac : null;
          if (file) {
            const bytes = await fs.readFile(file), range = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
            response.setHeader('Content-Type', file.endsWith('.wav') ? 'audio/wav' : file.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg');
            response.setHeader('Accept-Ranges', 'bytes');
            let start = 0, end = bytes.length - 1;
            if (range) { start = Number(range[1]); end = Math.min(end, range[2] ? Number(range[2]) : end);
              response.statusCode = 206; response.setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`); }
            response.setHeader('Content-Length', end - start + 1); response.end(bytes.subarray(start, end + 1)); return;
          }
          if (url.pathname !== '/startup-clock-control') return next();
          response.setHeader('Content-Type', 'text/html');
          response.setHeader('Content-Security-Policy', "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'self' ws:; media-src 'self' blob:");
          response.end(await vite.transformIndexHtml(url.pathname,
            '<!doctype html><html><body><div id="root"></div><script type="module" src="/@startup-fixture.tsx"></script></body></html>'));
        });
      },
    }] });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  for (const lifetime of ['reused', 'fresh']) {
    for (const intercept of [true, false]) {
      let reused;
      try {
        if (lifetime === 'reused') reused = await webkit.launch({ headless: true });
        for (const mode of ['story', 'music', 'native', 'preload', 'native-wav', 'native-no-xing', 'native-aac', 'music-aac']) {
          const browser = reused || await webkit.launch({ headless: true });
          const entry = { lifetime, intercept, mode, engine: 'webkit', version: browser.version(), collected: false,
            requests: [], responses: [], pageErrors: [], probe: null };
          report.cases.push(entry);
          const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de' });
          const page = await context.newPage();
          page.on('pageerror', error => entry.pageErrors.push(error.message));
          page.on('request', request => {
            if (/\/story\/|\/@startup-(pcm|no-xing|aac)/.test(request.url())) entry.requests.push({ url: request.url(), method: request.method(), range: request.headers().range ?? null });
          });
          page.on('response', response => {
            if (/\/story\/|\/@startup-(pcm|no-xing|aac)/.test(response.url())) {
              const headers = response.headers(); entry.responses.push({ url: response.url(), status: response.status(),
                contentRange: headers['content-range'] ?? null, contentLength: headers['content-length'] ?? null,
                contentType: headers['content-type'] ?? null, acceptRanges: headers['accept-ranges'] ?? null });
            }
          });
          if (intercept) await context.route('**/*', route => {
            const request = route.request();
            return ['GET', 'HEAD'].includes(request.method()) && new URL(request.url()).origin === origin ? route.continue() : route.abort();
          });
          await page.addInitScript(() => { localStorage.setItem('cryptoid_language', 'de'); localStorage.setItem('cryptoid-story-subtitles', 'off'); });
          try {
            const source = mode === 'native-wav' ? '/@startup-pcm.wav' : mode === 'native-no-xing' ? '/@startup-no-xing.mp3'
              : mode.endsWith('-aac') ? '/@startup-aac.m4a' : '/story/' + campaign.drelvorn.audio;
            await page.goto(origin + '/startup-clock-control?mode=' + mode + '&source=' + encodeURIComponent(source));
            if (mode === 'preload') await page.waitForFunction(() => window.startupClockProbe.events.some(event => event.type === 'canplay'), null, { timeout: 15000 });
            await page.getByRole('button', { name: 'Start startup-clock control', exact: true }).click();
            await page.waitForFunction(() => window.startupClockProbe.done, null, { timeout: 15000 });
            entry.probe = await page.evaluate(() => window.startupClockProbe);
            const samples = entry.probe.events.filter(event => event.type === 'sample');
            assert.ok(samples.length >= 40 && samples.every(event => event.rate === 1));
            assert.ok(entry.probe.events.some(event => event.type === 'playing'));
            assert.ok(entry.probe.events.every(event => event.type !== 'seeked' && !event.error));
            assert.deepEqual(entry.pageErrors, []);
            entry.firstPlaying = entry.probe.events.find(event => event.type === 'playing');
            entry.lastSample = samples.at(-1);
            entry.startupMediaLeadMs = entry.firstPlaying.media * 1000 - (entry.firstPlaying.at - entry.probe.started);
            entry.collected = true;
          } catch (error) {
            entry.failure = error.message;
            try { entry.probe = await page.evaluate(() => window.startupClockProbe); } catch { /* Preserve original setup failure. */ }
          } finally { await context.close(); if (!reused) await browser.close(); }
          console.log(JSON.stringify({ lifetime, intercept, mode, collected: entry.collected,
            firstPlaying: entry.firstPlaying, lastSample: entry.lastSample, failure: entry.failure }));
        }
      } finally { await reused?.close(); }
    }
  }
  report.collected = report.cases.length === report.requiredCases && report.cases.every(entry => entry.collected);
} catch (error) { report.errors.push(error.stack); }
finally {
  await fs.writeFile(path.join(directory, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ diagnosticOnly: true, collected: report.collected, cases: report.cases.length, errors: report.errors }));
  if (server) { server.httpServer?.closeAllConnections(); await new Promise(resolve => {
    const deadline = setTimeout(resolve, 2000); void server.close().then(() => { clearTimeout(deadline); resolve(); }, () => { clearTimeout(deadline); resolve(); });
  }); }
  await fs.rm(temporary, { recursive: true, force: true });
}
if (!report.collected) process.exitCode = 1;
