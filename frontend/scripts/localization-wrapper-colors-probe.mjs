/** Focused native-select paint comparison on the two original wrapper documents.
 * Does not modify repository source, authenticate, run the game, or claim release acceptance.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = process.env.CRYPTOID_DIAGNOSTIC_ENGINE || 'chromium';
assert.ok(['chromium', 'webkit'].includes(engine));
const output = path.resolve(process.env.CRYPTOID_WRAPPER_COLORS_OUTPUT || `localization-results/wrapper-colors/${engine}`);
fs.mkdirSync(output, { recursive: true });
const pages = [
  { name: 'mobile', file: 'mobile-layout-check.html', selectors: ['#size', '#route'] },
  { name: 'galaxy', file: 'galaxy-layout-check.html', selectors: ['#viewport'] },
].map(row => {
  const bytes = fs.readFileSync(path.join(root, row.file));
  return { ...row, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
});
const profiles = [
  { name: 'portrait', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'landscape', width: 844, height: 390, isMobile: true, hasTouch: true },
  { name: 'desktop', width: 1365, height: 900, isMobile: false, hasTouch: false },
];
const trialCss = 'select { color-scheme: dark; }';
const report = {
  schemaVersion: 1, kind: 'original-wrapper-native-select-paint-comparison', engine,
  sourceCommit: process.env.GITHUB_SHA || null, startedAt: new Date().toISOString(),
  sourceFiles: pages.map(({ file, bytes, sha256 }) => ({ path: `frontend/${file}`, bytes: bytes.length, sha256 })),
  trialCss, sourceEdited: false, nativeAppearanceChanged: false,
  embeddedFrameAndApplicationScripts: 'Blocked and replaced with empty no-op resources; only the original outer wrapper CSS and native select paint are under examination.',
  actualGameCoverage: false, physicalDevice: false, releaseAcceptance: false,
  productionPayments: false, productionDatabaseWrites: false, cases: [], errors: [], completed: false
};
const save = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n');
save();
let browser;
const server = http.createServer((request, response) => {
  const target = pages.find(row => request.url === '/' + row.file);
  if (!target) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  response.end(target.bytes);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
try {
  browser = await ({ chromium, webkit })[engine].launch({ headless: true });
  for (const profile of profiles) for (const target of pages) for (const variant of ['original', 'dark-native-select']) {
    const context = await browser.newContext({ viewport: { width: profile.width, height: profile.height }, isMobile: profile.isMobile, hasTouch: profile.hasTouch, deviceScaleFactor: 1, locale: 'en-GB' });
    const page = await context.newPage();
    const row = { profile, wrapper: target.name, variant, blockedResources: [], controls: [], screenshots: [] };
    report.cases.push(row);
    await context.route('**/*', async route => {
      const request = route.request();
      if (request.method() === 'GET' && request.url() === origin + '/' + target.file) return route.continue();
      row.blockedResources.push({ url: request.url(), method: request.method(), resourceType: request.resourceType() });
      if (request.resourceType() === 'document') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>' });
      if (request.resourceType() === 'script') return route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* Diagnostic: no application scripts are run. */' });
      return route.abort('blockedbyclient');
    });
    try {
      await page.goto(origin + '/' + target.file, { waitUntil: 'load' });
      if (variant !== 'original') await page.addStyleTag({ content: trialCss });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      for (const selector of target.selectors) {
        const control = await page.locator(selector).evaluate(el => {
          const s = getComputedStyle(el), b = el.getBoundingClientRect();
          return { id: el.id, tag: el.tagName, disabled: el.disabled, selectedValue: el.value,
            selectedLabel: el.selectedOptions[0]?.textContent, optionCount: el.options.length,
            color: s.color, background: s.backgroundColor, colorScheme: s.colorScheme,
            appearance: s.appearance, webkitAppearance: s.webkitAppearance,
            fontSize: s.fontSize, opacity: s.opacity,
            bounds: { x: b.x, y: b.y, width: b.width, height: b.height } };
        });
        assert.equal(control.tag, 'SELECT');
        assert.equal(control.disabled, false);
        assert.ok(control.optionCount > 1 && control.selectedLabel?.trim());
        if (variant !== 'original') assert.equal(control.colorScheme, 'dark');
        row.controls.push(control);
        const file = `${profile.name}-${target.name}-${variant}-${control.id}.png`;
        await page.locator(selector).screenshot({ path: path.join(output, file) });
        row.screenshots.push({ kind: 'native-select', selector, file });
      }
      const file = `${profile.name}-${target.name}-${variant}.png`;
      await page.screenshot({ path: path.join(output, file) });
      row.screenshots.push({ kind: 'original-wrapper-viewport', file });
      row.observed = true;
    } catch (error) { row.error = String(error?.stack || error); report.errors.push({ profile: profile.name, wrapper: target.name, variant, error: row.error }); }
    finally { await context.close(); save(); }
  }
  report.completed = report.cases.length === 12 && report.cases.every(row => row.observed) && report.errors.length === 0;
} catch (error) { report.errors.push({ infrastructure: String(error?.stack || error) }); }
finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
  report.finishedAt = new Date().toISOString(); save();
}
console.log(JSON.stringify({ engine, completed: report.completed, cases: report.cases.length, errors: report.errors.length }));
if (!report.completed) process.exitCode = 1;

