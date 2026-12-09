/** Actual LanguagePicker and production CSS, diagnostic only; no forced clicks. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const engine = process.env.CRYPTOID_DIAGNOSTIC_ENGINE || 'chromium';
if (!['chromium', 'webkit'].includes(engine)) throw Error('Unsupported diagnostic engine');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.resolve(process.env.CRYPTOID_PICKER_DIAGNOSTIC_OUTPUT || `localization-results/native-picker/${engine}`);
fs.mkdirSync(output, { recursive: true });
const fonts = ['400 16px "DM Mono"', '600 16px "Oxanium"', '600 16px "Rajdhani"', '400 16px "Space Grotesk"'];
const profiles = [
  { name: 'desktop', viewport: { width: 1365, height: 900 }, isMobile: false, hasTouch: false },
  { name: 'portrait-control', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];
const started = Date.now();
const report = { schemaVersion: 1, kind: 'actual-language-picker-diagnostic', engine,
  sourceCommit: process.env.GITHUB_SHA || null, appSource: 'existing safe localization-browser fixture',
  startedAt: new Date(started).toISOString(), network: 'mainnet', profiles, cases: [], errors: [],
  productionPayments: false, productionDatabaseWrites: false, physicalDevice: false, releaseAcceptance: false,
  forcedClicks: false, productionStylesMutated: false, syntheticGlyphControls: true, diagnosticCompleted: false };
const save = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n');
save();
let server, browser, origin;
const fontSnapshot = page => page.evaluate(async requested => ({
  status: document.fonts.status,
  faces: [...document.fonts].map(face => ({ family: face.family, weight: face.weight, status: face.status })),
  requested: await Promise.all(requested.map(async font => {
    try { const faces = await Promise.race([document.fonts.load(font, 'Cryptoid Evolution'),
        new Promise((_, reject) => setTimeout(() => reject(Error('Font-load diagnostic deadline exceeded')), 10000))]);
      return { font, returnedFaces: faces.length, statuses: faces.map(face => face.status) }; }
    catch (error) { return { font, error: String(error) }; }
  })),
}), fonts);
const pickerSnapshot = (page, phase) => page.evaluate(phase => {
  const dialog = document.querySelector('dialog.language-picker');
  const option = document.querySelector('.language-picker-options > button[lang="de"]');
  const styles = element => {
    if (!element) return null;
    const s = getComputedStyle(element), b = element.getBoundingClientRect();
    return { tag: element.tagName, id: element.id, class: element.className,
      rect: { x: b.x, y: b.y, width: b.width, height: b.height, right: b.right, bottom: b.bottom },
      position: s.position, zIndex: s.zIndex, display: s.display, visibility: s.visibility, opacity: s.opacity,
      pointerEvents: s.pointerEvents, overflow: s.overflow, top: s.top, bottom: s.bottom,
      transform: s.transform, clipPath: s.clipPath, contain: s.contain, inert: element.inert ?? null };
  };
  const b = option?.getBoundingClientRect();
  const point = b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null;
  const top = point ? document.elementFromPoint(point.x, point.y) : null;
  let modal = null; try { modal = dialog?.matches(':modal') ?? null; } catch (error) { modal = String(error); }
  const backdrop = dialog ? getComputedStyle(dialog, '::backdrop') : null;
  return { phase, at: performance.now(), locale: window.localizationQA?.locale, language: document.documentElement.lang,
    viewport: { width: innerWidth, height: innerHeight }, userAgent: navigator.userAgent, platform: navigator.platform,
    documentHasFocus: document.hasFocus(), visibilityState: document.visibilityState,
    dialog: { ...styles(dialog), open: dialog?.open ?? null, modal }, option: styles(option), clickPoint: point,
    hitTest: styles(top), hitWithinOption: Boolean(option && top && option.contains(top)),
    stackAtPoint: point ? document.elementsFromPoint(point.x, point.y).slice(0, 12).map(styles) : [],
    activeElement: styles(document.activeElement), body: styles(document.body), root: styles(document.getElementById('root')),
    backdrop: backdrop ? { display: backdrop.display, position: backdrop.position, zIndex: backdrop.zIndex,
      visibility: backdrop.visibility, opacity: backdrop.opacity, pointerEvents: backdrop.pointerEvents,
      backgroundColor: backdrop.backgroundColor } : null,
    fontEvents: window.nativePickerFontEvents ?? [],
  };
}, phase);
// Separate geometry controls under the real .button CSS. No application node
// or stylesheet is changed; only these disposable diagnostic nodes are added.
const inspectGlyphControls = page => page.evaluate(() => {
  const root = document.createElement('section');
  root.id = 'native-glyph-controls'; root.className = 'landing-shell app-shell';
  root.style.cssText = 'position:fixed;inset:12px auto auto 12px;width:300px;height:auto;min-height:0;z-index:2147483647;padding:8px;background:#081828;display:block';
  const panel = document.createElement('div'); panel.className = 'guide-panel-content';
  panel.style.cssText = 'display:grid;gap:12px;width:270px;height:auto;min-height:0;max-height:none;padding:8px;overflow:visible';
  root.append(panel); document.body.append(root);
  const specs = [
    { id: 'visible-glyphs-with-original-decoration', text: 'NFTs', width: 180, nowrap: false, expectedFullyVisible: true },
    { id: 'real-vertical-glyph-overflow', text: 'Required words remain visible on every separate line', width: 90, nowrap: false, expectedFullyVisible: false },
    { id: 'real-horizontal-glyph-overflow', text: 'Required text that exceeds the available button width', width: 90, nowrap: true, expectedFullyVisible: false },
  ];
  for (const spec of specs) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'button';
    button.id = spec.id; button.textContent = spec.text;
    button.style.cssText = `box-sizing:border-box;width:${spec.width}px;min-width:${spec.width}px;height:48px;min-height:48px;max-height:48px;padding:6px 8px;flex:none;overflow:hidden;white-space:${spec.nowrap ? 'nowrap' : 'normal'}`;
    panel.append(button);
  }
  const rect = value => ({ left: value.left, right: value.right, top: value.top, bottom: value.bottom, width: value.width, height: value.height });
  const result = specs.map(spec => {
    const button = document.getElementById(spec.id), box = button.getBoundingClientRect();
    const contentBounds = { left: box.left + button.clientLeft, top: box.top + button.clientTop,
      right: box.left + button.clientLeft + button.clientWidth, bottom: box.top + button.clientTop + button.clientHeight };
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT), glyphRects = [];
    let node;
    while ((node = walker.nextNode())) {
      const range = document.createRange(); range.selectNodeContents(node);
      for (const box of range.getClientRects()) glyphRects.push(rect(box));
    }
    const pseudo = name => {
      const style = getComputedStyle(button, name);
      return { content: style.content, position: style.position, opacity: style.opacity, visibility: style.visibility,
        top: style.top, bottom: style.bottom, left: style.left, right: style.right, width: style.width, height: style.height,
        transform: style.transform, pointerEvents: style.pointerEvents, clipPath: style.clipPath };
    };
    return { ...spec, rect: rect(box), contentBounds, glyphRects,
      allGlyphRectsInside: glyphRects.length > 0 && glyphRects.every(g => g.left >= contentBounds.left - 1
        && g.right <= contentBounds.right + 1 && g.top >= contentBounds.top - 1 && g.bottom <= contentBounds.bottom + 1),
      clientWidth: button.clientWidth, clientHeight: button.clientHeight,
      scrollWidth: button.scrollWidth, scrollHeight: button.scrollHeight,
      before: pseudo('::before'), after: pseudo('::after'), computedFont: getComputedStyle(button).font };
  });
  root.remove();
  return { phase: 'separate-real-button-css-glyph-controls', applicationStylesChanged: false,
    syntheticNodesRemoved: !document.getElementById('native-glyph-controls'), controls: result,
    glyphControlsBehavedAsExpected: result.every(row => row.allGlyphRectsInside === row.expectedFullyVisible),
    interpretation: 'Client/scroll overflow alone is compared with actual text Range rectangles. No production exception is added.' };
});
try {
  server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await ({ chromium, webkit })[engine].launch({ headless: true });
  report.browserVersion = browser.version();
  for (const profile of profiles) {
    const entry = { profile, snapshots: [], fontRequests: [], pageErrors: [], networkSafety: { blockedWrites: [], unexpectedApi: [] },
      blockedExternalRequests: [], actualClickAttempted: false, actualClickSucceeded: false, screenshots: [] };
    report.cases.push(entry);
    const context = await browser.newContext({ ...profile, locale: 'en-GB', reducedMotion: 'reduce', deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      localStorage.setItem('cryptoid-story-briefings', 'off'); localStorage.setItem('cryptoid_home_music', 'off');
      localStorage.setItem('cryptoid_music_volume', '0'); localStorage.setItem('cryptoid_effects_volume', '0');
      window.nativePickerFontEvents = [];
      for (const type of ['loading', 'loadingdone', 'loadingerror']) document.fonts.addEventListener(type, event => {
        window.nativePickerFontEvents.push({ type, at: performance.now(), status: document.fonts.status,
          faces: event.fontfaces?.map(face => ({ family: face.family, status: face.status })) ?? [] });
      });
    });
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (!['GET', 'HEAD'].includes(request.method())) { entry.networkSafety.blockedWrites.push({ method: request.method(), path: url.pathname }); return route.abort('blockedbyclient'); }
      if (url.origin === origin) {
        if (/^\/api(?:\/|$)/.test(url.pathname)) { entry.networkSafety.unexpectedApi.push(url.pathname); return route.abort('blockedbyclient'); }
        return route.continue();
      }
      if (['data:', 'blob:'].includes(url.protocol)) return route.continue();
      if (request.method() === 'GET' && url.protocol === 'https:' && (url.hostname === 'fonts.googleapis.com' && url.pathname === '/css2' || url.hostname === 'fonts.gstatic.com' && url.pathname.startsWith('/s/'))) return route.continue();
      entry.blockedExternalRequests.push({ method: request.method(), origin: url.origin, path: url.pathname });
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    page.on('pageerror', error => entry.pageErrors.push(error.message));
    const isFont = value => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(value);
    page.on('request', request => { if (isFont(request.url())) entry.fontRequests.push({ event: 'request', url: request.url(), at: Date.now() }); });
    page.on('requestfinished', request => { if (isFont(request.url())) entry.fontRequests.push({ event: 'finished', url: request.url(), at: Date.now() }); });
    page.on('requestfailed', request => { if (isFont(request.url())) entry.fontRequests.push({ event: 'failed', url: request.url(), at: Date.now(), error: request.failure()?.errorText }); });
    try {
      await page.goto(`${origin}/scripts/fixtures/localization-browser.html?network=mainnet`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.localizationQA), undefined, { timeout: 60000 });
      await page.locator('.cinematic-home-content').waitFor();
      await page.evaluate(() => document.fonts.ready);
      entry.fontsAtOriginalReadinessBoundary = await fontSnapshot(page);
      // Diagnostics continue even if face registration has not happened yet;
      // the original boundary is preserved separately, not silently relabelled.
      try {
        await page.waitForFunction(() => ['DM Mono', 'Oxanium', 'Rajdhani', 'Space Grotesk'].every(name => [...document.fonts]
          .some(face => face.family.replace(/["']/g, '') === name)), undefined, { timeout: 10000 });
        entry.fontsAfterFaceRegistration = await fontSnapshot(page);
      } catch (error) { entry.fontReadinessError = String(error); }
      await page.bringToFront();
      await page.evaluate(() => window.localizationQA.openLanguage());
      await page.locator('.language-picker[open]').waitFor();
      entry.snapshots.push(await pickerSnapshot(page, 'immediately-after-open'));
      const option = page.locator('.language-picker-options > button[lang="de"]');
      await option.scrollIntoViewIfNeeded();
      entry.snapshots.push(await pickerSnapshot(page, 'after-option-scroll-before-screenshot'));
      const directory = path.join(output, profile.name); fs.mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: path.join(directory, 'before-real-click.png'), animations: 'disabled' });
      entry.screenshots.push(`${profile.name}/before-real-click.png`);
      entry.snapshots.push(await pickerSnapshot(page, 'after-screenshot-before-real-click'));
      entry.actualClickAttempted = true;
      try {
        await option.click({ timeout: 5000 });
        await page.waitForFunction(() => window.localizationQA.locale === 'de', undefined, { timeout: 3000 });
        entry.actualClickSucceeded = true;
      } catch (error) { entry.clickError = String(error); }
      entry.snapshots.push(await pickerSnapshot(page, 'after-real-click-attempt'));
      await page.screenshot({ path: path.join(directory, 'after-real-click.png'), animations: 'disabled' });
      entry.screenshots.push(`${profile.name}/after-real-click.png`);
      // Close any still-open real picker before examining independent controls.
      // This is not used to satisfy the recorded language selection attempt.
      await page.evaluate(() => document.querySelector('dialog.language-picker')?.close());
      await page.mouse.move(0, 0);
      entry.glyphGeometryControls = await inspectGlyphControls(page);
      if (!entry.glyphGeometryControls.glyphControlsBehavedAsExpected)
        report.errors.push({ profile: profile.name, phase: 'separate-glyph-controls', error: 'Positive or negative text-Range control did not behave as expected' });
    } catch (error) { entry.error = String(error); report.errors.push({ profile: profile.name, error: String(error) }); }
    finally { await context.close(); save(); }
  }
  report.diagnosticCompleted = report.cases.length === profiles.length && report.errors.length === 0;
} catch (error) { report.errors.push({ infrastructure: String(error) }); }
finally { await browser?.close(); await server?.close(); report.elapsedMs = Date.now() - started; save(); }
console.log(JSON.stringify({ engine, diagnosticCompleted: report.diagnosticCompleted, actualClickResults: report.cases.map(c => ({ profile: c.profile.name, attempted: c.actualClickAttempted, succeeded: c.actualClickSucceeded })), releaseAcceptance: false }));
if (!report.diagnosticCompleted) process.exitCode = 1;
