import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const directory = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(directory, '../..'), frontend = path.join(root, 'frontend');
const require = createRequire(path.join(frontend, 'package.json')), { webkit } = require('playwright');
const { createServer, transformWithEsbuild } = await import(pathToFileURL(require.resolve('vite')));
const campaign = JSON.parse(await fs.readFile(path.join(frontend, 'src/pages/story/robotCampaign.json'), 'utf8'));
const source = '/story/' + campaign.drelvorn.audio, sourceFile = path.join(frontend, 'public', source);
const fullCapture = process.env.CRYPTOID_FULL_OUTPUT === '1';
const report = { diagnosticOnly: true, mode: 'parallel-gain-tap-original-route-retained',
  generatedAt: new Date().toISOString(), sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  sourceMp3Sha256: createHash('sha256').update(await fs.readFile(sourceFile)).digest('hex'),
  productHashes: {}, fullCapture, requiredCaptures: fullCapture ? 2 : 6, captures: [], errors: [], collected: false };
for (const name of ['src/pages/musicPlayback.ts', 'src/pages/story/StoryBriefing.tsx']) {
  report.productHashes[name] = createHash('sha256').update(await fs.readFile(path.join(frontend, name))).digest('hex');
}
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'cryptoid-output-tap-'));
let server, browser;
try {
  const fixture = await fs.readFile(path.join(directory, 'output-fixture.ts'), 'utf8');
  const worklet = await fs.readFile(path.join(directory, 'output-worklet.js'), 'utf8');
  server = await createServer({ root: frontend, configFile: path.join(frontend, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'output-pcm-diagnostic',
      resolveId(id) { if (id === '/@startup-output-fixture.ts') return '\0startup-output-fixture.ts'; },
      async load(id) { if (id === '\0startup-output-fixture.ts') return (await transformWithEsbuild(fixture, 'startup-output-fixture.ts', { loader: 'ts' })).code; },
      configureServer(vite) { vite.middlewares.use(async (request, response, next) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        if (pathname === '/@startup-output-worklet.js') { response.setHeader('Content-Type', 'text/javascript'); response.end(worklet); return; }
        if (pathname !== '/startup-output-tap') return next();
        response.setHeader('Content-Type', 'text/html');
        response.end(await vite.transformIndexHtml(pathname, '<!doctype html><html><body><button id="start" disabled>Capture rendered output</button>' +
          '<script type="module" src="/@startup-output-fixture.ts"></script></body></html>'));
      }); },
    }] });
  await server.listen(); const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  for (const method of fullCapture ? ['immediate-script'] : ['immediate-script', 'preloaded-worklet']) {
  browser = await webkit.launch({ headless: true });
  const captures = fullCapture ? [{ capture: 'drelvorn-full', scene: 'drelvorn' }, { capture: 'talvrek-outro-full', scene: 'talvrek-outro' }]
    : ['first-browser-context', 'warm-browser-context', 'second-warm-browser-context'].map(capture => ({ capture, scene: 'drelvorn' }));
  for (const { capture, scene } of captures) {
    const caseSource = '/story/' + campaign[scene].audio, caseFile = path.join(frontend, 'public', caseSource);
    const targetSamples = fullCapture ? Math.ceil((campaign[scene].timing.duration + 0.5) * 16000) : 80000;
    const context = await browser.newContext(); const page = await context.newPage();
    const entry = { capture, method, scene, targetSamples, sourceNominalDuration: campaign[scene].timing.duration,
      sourceMp3Sha256: createHash('sha256').update(await fs.readFile(caseFile)).digest('hex'),
      browserVersion: browser.version(), errors: [], probe: null, collected: false };
    report.captures.push(entry); page.on('pageerror', error => entry.errors.push(error.message));
    try {
      await page.goto(origin + '/startup-output-tap?method=' + method + '&samples=' + targetSamples + '&source=' + encodeURIComponent(caseSource));
      await page.waitForFunction(() => !document.getElementById('start').disabled || window.outputTapProbe.done, null, { timeout: 15000 });
      const setupError = await page.evaluate(() => window.outputTapProbe.error);
      assert.equal(setupError, '');
      await page.getByRole('button', { name: 'Capture rendered output', exact: true }).click();
      await page.waitForFunction(() => window.outputTapProbe.done, null, { timeout: Math.ceil(targetSamples / 16) + 15000 });
      entry.probe = await page.evaluate(() => window.outputTapProbe);
      assert.equal(entry.probe.error, ''); assert.equal(entry.probe.capturedSamples, targetSamples);
      assert.ok(entry.probe.chunks.at(-1).complete);
      assert.ok(entry.probe.events.every(event => event.rate === 1 && event.type !== 'seeked' && !event.error));
      assert.deepEqual(entry.errors, []);
      const pcm = Buffer.concat(entry.probe.chunks.map(chunk => Buffer.from(chunk.pcmBase64, 'base64')));
      assert.equal(pcm.length, targetSamples * 2);
      const pcmPath = path.join(temporary, method + capture + '.s16'); await fs.writeFile(pcmPath, pcm);
      const reference = path.join(temporary, method + capture + '.f32');
      entry.renderedPcmSha256 = createHash('sha256').update(pcm).digest('hex'); entry.collected = true;
      try {
        execFileSync('ffmpeg', ['-v', 'error', '-i', caseFile, '-f', 'f32le', '-ac', '1', '-ar', String(entry.probe.sampleRate), '-y', reference]);
        const alignment = execFileSync('python3', [path.join(directory, 'compare_output.py'), pcmPath, reference,
          String(entry.probe.sampleRate)], { encoding: 'utf8' });
        entry.outputAlignment = JSON.parse(alignment);
        if (fullCapture) {
          const f32 = Buffer.alloc(targetSamples * 4);
          for (let index = 0; index < targetSamples; index++) f32.writeFloatLE(pcm.readInt16LE(index * 2) / 32767, index * 4);
          const captureFile = path.join(temporary, capture + '-capture.f32'), comparisonReport = path.join(temporary, capture + '-comparison.json');
          await fs.writeFile(captureFile, f32);
          try {
            execFileSync('python3', [path.join(root, 'verification/slate-rendered-output-20261212/compare_pcm.py'),
              '--reference', caseFile, '--capture', captureFile, '--sample-rate', '16000', '--full-capture', '--report', comparisonReport],
              { stdio: ['ignore', 'pipe', 'pipe'] });
          } catch (error) { entry.fullComparisonError = error.message; }
          try { entry.fullComparison = JSON.parse(await fs.readFile(comparisonReport, 'utf8')); }
          catch (error) { entry.fullComparisonError ??= error.message; }
        }
      } catch (error) { entry.comparisonFailure = error.message; }
    } catch (error) { entry.failure = error.stack;
      if (!entry.probe) { try { entry.probe = await page.evaluate(() => window.outputTapProbe); } catch { /* Preserve setup failure. */ } }
    } finally { await context.close(); }
    console.log(JSON.stringify({ capture, method, collected: entry.collected, alignment: entry.outputAlignment, failure: entry.failure }));
  }
  await browser.close(); browser = undefined;
  }
  report.collected = report.captures.length === report.requiredCaptures && report.captures.every(entry => entry.collected);
  if (fullCapture) report.fullNarrationVerified = report.collected && report.captures.every(entry => entry.fullComparison?.fullNarrationVerified === true);
} catch (error) { report.errors.push(error.stack); }
finally {
  await browser?.close();
  await fs.writeFile(path.join(directory, 'output-results.json'), JSON.stringify(report, null, 2) + '\n');
  if (server) { server.httpServer?.closeAllConnections(); await new Promise(resolve => {
    const timeout = setTimeout(resolve, 2000); void server.close().then(() => { clearTimeout(timeout); resolve(); }, () => { clearTimeout(timeout); resolve(); });
  }); }
  await fs.rm(temporary, { recursive: true, force: true });
}
if (!report.collected || (fullCapture && !report.fullNarrationVerified)) process.exitCode = 1;
