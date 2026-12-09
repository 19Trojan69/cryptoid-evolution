import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { supportedLocaleCodes, documentLanguage } from '../src/locales/config.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = process.env.CRYPTOID_BROWSER_ENGINE || 'chromium';
const network = process.env.CRYPTOID_BROWSER_NETWORK || 'mainnet';
assert.ok(['chromium', 'webkit'].includes(engine));
assert.ok(['mainnet', 'testnet'].includes(network));
const output = path.resolve(process.env.CRYPTOID_BROWSER_OUTPUT || path.join(root, '../localization-results/browser', network, engine));
fs.mkdirSync(output, { recursive: true });
const legalSources = JSON.parse(fs.readFileSync(path.join(root, 'src/locales/legal/sources.json'), 'utf8'));
const fixture = fs.readFileSync(path.join(root, 'scripts/fixtures/localization-browser.tsx'), 'utf8');
const main = fs.readFileSync(path.join(root, 'src/main.tsx'), 'utf8');
function verifyStylesheetOrder() {
  const appStylesheets = [...main.matchAll(/import\s+['"]\.\/(.+\.css)['"]/g)].map(match => match[1]);
  const fixtureStylesheets = [...fixture.matchAll(/import\s+['"]\.\.\/\.\.\/src\/(.+\.css)['"]/g)];
  assert.deepEqual(fixtureStylesheets.map(match => match[1]).filter(name => name !== 'pages/admin.css'), appStylesheets,
    'Fixture must preserve the real global stylesheet order');
  const firstRouteImport = [...fixture.matchAll(/^import[^\n]+from ['"]\.\.\/\.\.\/src\/(?:pages|components)\//gm)][0]?.index;
  assert.ok(firstRouteImport > fixtureStylesheets.at(-1).index,
    'Global CSS must load before route/component CSS, as in the production lazy routes');
}

const regions = { en: 'en-GB', de: 'de-AT', es: 'es-ES', fr: 'fr-CA', pt: 'pt-BR', it: 'it-IT', pl: 'pl-PL', tr: 'tr-TR', ru: 'ru-RU', hr: 'hr-HR', cs: 'cs-CZ', sk: 'sk-SK', hu: 'hu-HU', ro: 'ro-RO', sr: 'sr-Cyrl-RS', uk: 'uk-UA', th: 'th-TH', zh: 'zh-Hans-CN', vi: 'vi-VN' };
const profiles = [
  { name: 'portrait', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: 'landscape', viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
  { name: 'desktop', viewport: { width: 1365, height: 900 }, isMobile: false, hasTouch: false },
];
const smoke = process.env.CRYPTOID_BROWSER_SMOKE === '1';
const selectedProfiles = smoke ? profiles.slice(0, 1) : profiles;
const selectedLocales = smoke ? ['en'] : supportedLocaleCodes;
const reportStarted = Date.now();
const report = { schemaVersion: 2, network, engine, sourceCommit: process.env.GITHUB_SHA || null,
  startedAt: new Date(reportStarted).toISOString(), elapsedMs: null,
  mode: smoke ? 'smoke' : 'full-matrix', expectedCases: selectedProfiles.length * selectedLocales.length,
  all19LanguageMatrixPassed: false,
  fixtureOnly: true, productionPayments: false, productionDatabaseWrites: false,
  physicalIPhone: false, physicalAndroid: false, realPiBrowser: false,
  permittedExternalFontHosts: ['fonts.googleapis.com', 'fonts.gstatic.com'], productionWebFontMetricsVerified: false,
  cinematicFrames: { scenes: ['campaign', 'drazevorn'], selection: 'longest-localized-cue-midpoint', actualRenderer: true, audioPlayed: false },
  nftPackTextsChecked: 354, nftStandaloneVisualSamples: 14, premiumNftLayouts: ['platinum', 'diamond'],
  standaloneWrapperPages: { paths: ['/mobile-layout-check.html', '/galaxy-layout-check.html'],
    embeddedFrames: 'synthetic empty documents; wrapper language, controls and layout only; no claim about embedded game coverage' },
  profiles: selectedProfiles, languages: [...selectedLocales], supportedLanguages: [...supportedLocaleCodes],
  cases: [], negativeTests: [], errors: [], passed: false };
const save = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n');
save();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  report.passed = false;
  report.errors.push({ infrastructure: 'Browser verification interrupted before completion', signal });
  save(); process.exit(signal === 'SIGINT' ? 130 : 143);
});
let server, browser, origin, url;

async function contextFor(locale, profile) {
  const context = await browser.newContext({ ...profile, locale, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    localStorage.setItem('cryptoid-story-briefings', 'off');
    localStorage.setItem('cryptoid_home_music', 'off');
    localStorage.setItem('cryptoid_music_volume', '0');
    localStorage.setItem('cryptoid_effects_volume', '0');
  });
  context.localizationSafety = { blockedWrites: [], unexpectedApi: [] };
  await context.route('**/*', route => {
    const request = route.request(), address = new URL(request.url());
    if (!['GET', 'HEAD'].includes(request.method())) {
      context.localizationSafety.blockedWrites.push({ method: request.method(), path: address.pathname });
      return route.abort('blockedbyclient');
    }
    if (address.origin === origin) {
      // Every application API read must go through the synthetic Axios adapter.
      // Even a future raw-fetch write cannot reach a local proxy or deployment.
      if (/^\/api(?:\/|$)/.test(address.pathname)) {
        context.localizationSafety.unexpectedApi.push(address.pathname);
        return route.abort('blockedbyclient');
      }
      return route.continue();
    }
    if (['data:', 'blob:'].includes(address.protocol)) return route.continue();
    if (address.protocol === 'https:' && (address.hostname === 'fonts.googleapis.com' && address.pathname === '/css2'
      || address.hostname === 'fonts.gstatic.com' && address.pathname.startsWith('/s/'))) return route.continue();
    return route.abort('blockedbyclient');
  });
  return context;
}

async function boot(page, navigate = true) {
  let rejectCrash;
  const crashed = new Promise((_, reject) => { rejectCrash = reject; });
  const onError = error => rejectCrash(new Error('Application render failed: ' + error.message));
  page.on('pageerror', onError);
  try {
    await Promise.race([crashed, (async () => {
      if (navigate) await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.localizationQA), undefined, { timeout: 60000 });
      await page.locator('.cinematic-home-content').waitFor();
      await page.evaluate(() => document.fonts.ready);
    })()]);
  } finally { page.off('pageerror', onError); }
}

async function verifyFonts(page) {
  const fonts = await page.evaluate(async () => {
    const requested = ['400 16px "DM Mono"', '600 16px "Oxanium"', '600 16px "Rajdhani"', '400 16px "Space Grotesk"'];
    return Promise.all(requested.map(async font => {
      try {
        const faces = await document.fonts.load(font, 'Cryptoid Evolution');
        return { font, loaded: faces.length > 0 && faces.every(face => face.status === 'loaded') };
      } catch (error) { return { font, loaded: false, error: String(error) }; }
    }));
  });
  assert.ok(fonts.every(font => font.loaded), `Production webfonts unavailable: ${JSON.stringify(fonts)}`);
  return fonts;
}

async function choose(page, locale) {
  await page.evaluate(() => window.localizationQA.openLanguage());
  await page.locator('.language-picker[open]').waitFor();
  const options = page.locator('.language-picker-options > button[lang]');
  assert.equal(await options.count(), 19, 'All and only the active 19 languages must be selectable');
  await page.locator(`.language-picker-options > button[lang="${documentLanguage(locale)}"]`).click();
  await page.waitForFunction(({ code, tag }) => document.documentElement.lang === tag && window.localizationQA.locale === code, { code: locale, tag: documentLanguage(locale) });
  await page.locator('.language-picker[open]').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => localStorage.getItem('cryptoid_language')), locale);
}

async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Match Playwright screenshots: settle finite entry transitions before measuring.
    for (const animation of document.getAnimations()) {
      if (animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime)) {
        try { animation.finish(); } catch { /* Non-finishable effects retain their normal lifecycle. */ }
      }
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function layout(page) {
  await settle(page);
  return page.evaluate(() => {
    const exclusions = { decorativeBinary: new Set(), screenReaderOnly: new Set() };
    const clippedAccessibleLabel = element => {
      for (let node = element; node; node = node.parentElement) {
        const style = getComputedStyle(node), box = node.getBoundingClientRect();
        // A one-pixel accessibility label with a zero-area clip has no painted
        // glyphs. A class name or aria-hidden alone is never sufficient.
        if (['absolute', 'fixed'].includes(style.position) && box.width <= 1 && box.height <= 1
          && ['hidden', 'clip'].includes(style.overflow) && /^inset\(50%(?:\s+50%){0,3}\)$/.test(style.clipPath)) {
          exclusions.screenReaderOnly.add(node); return true;
        }
      }
      return false;
    };
    const decorativeBinary = element => {
      if (/^[01]{16,}$/.test(element.textContent.trim()) && element.closest('[aria-hidden="true"]')) {
        exclusions.decorativeBinary.add(element); return true;
      }
      return false;
    };
    const displayed = element => {
      const box = element.getBoundingClientRect(), style = getComputedStyle(element);
      if (box.width <= 0 || box.height <= 0 || box.bottom <= 0 || box.top >= innerHeight
        || box.right <= 0 || box.left >= innerWidth || style.visibility === 'hidden' || style.display === 'none'
        || element.checkVisibility && !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        || clippedAccessibleLabel(element) || decorativeBinary(element)) return false;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const bounds = parent.getBoundingClientRect(), clipping = getComputedStyle(parent);
        if (/(hidden|clip|auto|scroll)/.test(clipping.overflowY) && (box.bottom <= bounds.top || box.top >= bounds.bottom)) return false;
        if (/(hidden|clip|auto|scroll)/.test(clipping.overflowX) && (box.right <= bounds.left || box.left >= bounds.right)) return false;
      }
      return true;
    };
    const dialogs = [...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')].filter(displayed);
    const root = dialogs.at(-1) || document.body;
    const issues = [];
    // A child may report visible overflow while a fixed-height ancestor cuts off its glyphs.
    // Native scroll ranges count only when they can reveal both ends of the clipped text.
    const ancestorClips = (element, text) => {
      const found = [], emitted = new Set();
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.textContent.trim() || getComputedStyle(node.parentElement).visibility === 'hidden'
          || clippedAccessibleLabel(node.parentElement) || decorativeBinary(node.parentElement)) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue;
          const movement = { x: { min: 0, max: 0 }, y: { min: 0, max: 0 } };
          for (let parent = node.parentElement; parent; parent = parent.parentElement) {
            const style = getComputedStyle(parent), box = parent.getBoundingClientRect();
            for (const [axis, overflow, start, end, scroll, maximum] of [
              ['x', style.overflowX, box.left + parent.clientLeft, box.left + parent.clientLeft + parent.clientWidth,
                parent.scrollLeft, parent.scrollWidth - parent.clientWidth],
              ['y', style.overflowY, box.top + parent.clientTop, box.top + parent.clientTop + parent.clientHeight,
                parent.scrollTop, parent.scrollHeight - parent.clientHeight],
            ]) {
              if (/(auto|scroll)/.test(overflow) && maximum > 3) {
                movement[axis].min -= scroll; movement[axis].max += maximum - scroll;
              }
              if (!['hidden', 'clip'].includes(overflow) || (axis === 'x' ? parent.clientWidth : parent.clientHeight) <= 0) continue;
              const first = axis === 'x' ? rect.left : rect.top, last = axis === 'x' ? rect.right : rect.bottom;
              if (first >= start - 3 && last <= end + 3) continue;
              if (first - movement[axis].min >= start - 3 && last - movement[axis].max <= end + 3) continue;
              const key = axis + ':' + parent.tagName + ':' + parent.id + ':' + parent.className;
              if (emitted.has(key)) continue;
              emitted.add(key);
              found.push({ type: 'text-clipped-by-ancestor', axis, tag: element.tagName, elementId: element.id,
                text, ancestor: parent.tagName, ancestorId: parent.id, ancestorClass: String(parent.className),
                textStart: first, textEnd: last, clipStart: start, clipEnd: end });
            }
          }
        }
      }
      return found;
    };
    let visibleTextElements = 0;
    for (const element of root.querySelectorAll('button,h1,h2,h3,h4,h5,h6,p,li,dt,dd,figcaption,label,summary,strong,small,b,span,a')) {
      if (!displayed(element) || !element.textContent.trim()) continue;
      visibleTextElements++;
      const style = getComputedStyle(element), box = element.getBoundingClientRect();
      const text = element.textContent.trim().slice(0, 160);
      issues.push(...ancestorClips(element, text));
      if (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 3
        && ['hidden', 'clip'].includes(style.overflowX))
        issues.push({ type: 'clipped-horizontal', tag: element.tagName, text, width: box.width, scrollWidth: element.scrollWidth });
      if (element.clientHeight > 0 && element.scrollHeight > element.clientHeight + 3
        && ['hidden', 'clip'].includes(style.overflowY))
        issues.push({ type: 'clipped-vertical', tag: element.tagName, text, height: box.height, scrollHeight: element.scrollHeight });
      let horizontalScroller = false;
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement)
        if (/(auto|scroll)/.test(getComputedStyle(parent).overflowX) && parent.scrollWidth > parent.clientWidth + 3) horizontalScroller = true;
      if (!horizontalScroller && (box.left < -3 || box.right > innerWidth + 3))
        issues.push({ type: 'text-outside-viewport', tag: element.tagName, text, left: box.left, right: box.right });
    }
    if (document.documentElement.scrollWidth > innerWidth + 3)
      issues.push({ type: 'document-horizontal-overflow', width: innerWidth, documentWidth: document.documentElement.scrollWidth });
    return { width: innerWidth, documentWidth: document.documentElement.scrollWidth, issues, visibleTextElements,
      language: document.documentElement.lang, fontFamily: getComputedStyle(root).fontFamily,
      nonPaintedOrDecorativeNodes: { screenReaderOnly: exclusions.screenReaderOnly.size, decorativeBinary: exclusions.decorativeBinary.size },
      replacementCharacter: root.textContent.includes('\uFFFD') };
  });
}

/** Visit every scroll interval, including paragraphs below the first screen and nested drawers. */
async function scanScrollAreas(page, view, entry, capture) {
  const areas = await page.evaluate(() => {
    document.querySelectorAll('[data-localization-scroll]').forEach(node => node.removeAttribute('data-localization-scroll'));
    const dialogs = [...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')].filter(node => node.getBoundingClientRect().width > 0);
    const root = dialogs.at(-1) || document.body;
    const nodes = [...new Set([root === document.body ? document.scrollingElement : root, ...root.querySelectorAll('*')])].filter(Boolean);
    return nodes.flatMap((node, index) => {
      const style = getComputedStyle(node), box = node.getBoundingClientRect();
      if (!box.width || !box.height || style.display === 'none' || style.visibility === 'hidden') return [];
      if (node.scrollHeight <= node.clientHeight + 3 || node !== document.scrollingElement && !/(auto|scroll)/.test(style.overflowY)) return [];
      const id = `scroll-${index}`; node.setAttribute('data-localization-scroll', id);
      return [{ id, document: node === document.scrollingElement, height: node.clientHeight }];
    });
  });
  for (const area of areas) {
    const target = page.locator(`[data-localization-scroll="${area.id}"]`);
    if (!area.document) await target.scrollIntoViewIfNeeded();
    const maximum = await target.evaluate(node => node.scrollHeight - node.clientHeight);
    const positions = [];
    for (let top = 0; top < maximum; top += Math.max(100, Math.floor(area.height * .8))) positions.push(top);
    positions.push(maximum);
    for (const [index, top] of positions.entries()) {
      await target.evaluate((node, top) => { node.scrollTop = top; }, top);
      entry.layouts.push({ view: `${view}/${area.id}/${index}`, ...await layout(page) });
    }
    await capture(`${view}-${area.id}-bottom`);
    await target.evaluate(node => { node.scrollTop = 0; });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function verifyAncestorClippingGuard() {
  const context = await contextFor('en-GB', { viewport: { width: 500, height: 600 } });
  const page = await context.newPage();
  try {
    await page.setContent('<!doctype html><html lang="en"><body style="margin:20px;font:16px/20px sans-serif">'
      + '<div style="height:30px;width:180px;overflow:hidden"><p id="clip-negative" style="margin:0">Clipped first<br>Clipped second<br>Clipped last</p></div>'
      + '<div style="height:40px;width:180px;overflow:hidden;margin-top:20px"><p id="clip-positive" style="margin:0">Fully visible</p></div>'
      + '<div style="height:40px;width:180px;overflow:hidden;margin-top:20px"><div style="height:40px;overflow:auto"><p id="scroll-positive" style="margin:0">Scroll first<br>Scroll second<br>Scroll third<br>Scroll last</p></div></div>'
      + '<div style="height:40px;width:120px;overflow:hidden;margin-top:20px"><div style="height:40px;overflow:auto"><p id="horizontal-scroll-positive" style="margin:0;white-space:nowrap">A long line reachable by horizontal native scrolling</p></div></div>'
      + '<div aria-hidden="true" style="height:30px;width:180px;overflow:hidden;margin-top:20px"><p id="aria-hidden-negative" style="margin:0">Still visible<br>Still clipped<br>Must fail</p></div>'
      + '<div aria-hidden="true" style="height:25px;width:80px;overflow:hidden;margin-top:20px"><span id="binary-positive">01010111010101110101011101010111</span></div>'
      + '<p id="accessible-price-positive">Visible price <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap">Accessible currency label</span></p>'
      + '</body></html>');
    const measured = await layout(page);
    const clips = measured.issues.filter(issue => issue.type === 'text-clipped-by-ancestor');
    assert.ok(clips.some(issue => issue.elementId === 'clip-negative' && issue.axis === 'y'),
      'A paragraph clipped only by its ancestor must fail the layout guard');
    assert.ok(!clips.some(issue => ['clip-positive', 'scroll-positive', 'horizontal-scroll-positive'].includes(issue.elementId)),
      'Visible text and text fully reachable through native scrolling must pass');
    assert.ok(clips.some(issue => issue.elementId === 'aria-hidden-negative'),
      'aria-hidden removes accessibility exposure, not painted text: genuine clipping must still fail');
    assert.ok(!measured.issues.some(issue => ['binary-positive', 'accessible-price-positive'].includes(issue.elementId)),
      'Pure binary decoration and genuinely zero-area accessibility labels have no clipped user-facing glyphs');
    assert.ok(measured.nonPaintedOrDecorativeNodes.screenReaderOnly > 0 && measured.nonPaintedOrDecorativeNodes.decorativeBinary > 0);
    report.negativeTests.push({ name: 'ancestor-clipping-detected-with-visible-and-native-scroll-positive-controls', passed: true });
    report.negativeTests.push({ name: 'aria-hidden-prose-still-fails-with-binary-and-zero-area-label-positive-controls', passed: true });
  } finally { await context.close(); }
}

async function verifyStandaloneDocuments(profile, locale, entry, capture) {
  const context = await contextFor(regions[locale], { viewport: profile.viewport, isMobile: profile.isMobile, hasTouch: profile.hasTouch });
  // The real wrappers are tested, while iframe navigations are replaced with an
  // explicit empty read-only document. Actual game UI has its separate fixture.
  await context.route('**/*', route => route.request().isNavigationRequest() && route.request().frame().parentFrame()
    ? route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><head><title>Isolated verification frame</title></head><body></body></html>' })
    : route.fallback());
  const page = await context.newPage();
  page.on('pageerror', error => entry.pageErrors.push(error.message));
  entry.standaloneWrappers = [];
  try {
    for (const name of ['mobile', 'galaxy']) {
      entry.phase = `standalone-${name}`;
      await page.goto(`${origin}/${name}-layout-check.html`, { waitUntil: 'domcontentloaded' });
      const ready = expected => page.waitForFunction(code => document.documentElement.dataset.layoutLocaleReady === code,
        expected, { timeout: 15000 });
      const inspect = expected => page.evaluate(async expected => {
        const { translate, getLocalizationFailures } = await import('/src/i18n.ts');
        const texts = [...document.querySelectorAll('[data-i18n]')].map(element => {
          const source = element.dataset.i18n;
          const params = JSON.parse(element.dataset.i18nParams || '{}');
          return { source, params, actual: element.textContent, expected: translate(expected, source, params) };
        });
        const titles = [...document.querySelectorAll('[data-i18n-title]')].map(element => ({
          source: element.dataset.i18nTitle, actual: element.title, expected: translate(expected, element.dataset.i18nTitle),
        }));
        return { locale: document.documentElement.dataset.layoutLocaleReady, language: document.documentElement.lang,
          texts, titles, failures: getLocalizationFailures(), preference: localStorage.getItem('cryptoid_language') };
      }, expected);
      const verify = result => {
        assert.equal(result.language, documentLanguage(result.locale));
        assert.ok(result.texts.length > 0 && result.titles.length === 1, `${name}: actual localized wrapper nodes and iframe title required`);
        assert.deepEqual([...result.texts, ...result.titles].filter(item => item.actual !== item.expected), [], `${name}: untranslated wrapper text or title`);
        assert.deepEqual(result.failures, [], `${name}: runtime fallback`);
      };
      await ready(locale);
      const initial = await inspect(locale); verify(initial);
      const alternate = supportedLocaleCodes[(supportedLocaleCodes.indexOf(locale) + 1) % supportedLocaleCodes.length];
      const select = code => page.evaluate(async code => {
        const { languagePreferences } = await import('/src/locales/preferences.ts');
        languagePreferences.write(code);
        window.dispatchEvent(new Event('cryptoid-language'));
      }, code);
      await select(alternate); await ready(alternate);
      verify(await inspect(alternate));
      await page.reload({ waitUntil: 'domcontentloaded' }); await ready(alternate);
      const persisted = await inspect(alternate); verify(persisted);
      assert.equal(persisted.preference, alternate, 'Wrapper manual preference must survive reload despite device language');
      await select(locale); await ready(locale); verify(await inspect(locale));
      if (name === 'mobile') {
        await page.locator('#size').selectOption('320,568');
        const status = await page.evaluate(async () => {
          const { translate } = await import('/src/i18n.ts');
          const locale = document.documentElement.dataset.layoutLocaleReady;
          const frame = document.querySelector('#game');
          return { text: document.querySelector('#result').textContent,
            expected: translate(locale, 'View changed. Measure the layout again if needed.'),
            width: frame.style.width, height: frame.style.height };
        });
        assert.equal(status.text, status.expected); assert.equal(status.width, '320px'); assert.equal(status.height, '568px');
        await page.locator('#size').selectOption('390,844');
      } else {
        await page.locator('#viewport').selectOption('375');
        assert.equal(await page.locator('#galaxy-check').evaluate(node => node.style.width), '375px');
        await page.locator('#viewport').selectOption('320');
      }
      await capture(`standalone-${name}`, page);
      await scanScrollAreas(page, `standalone-${name}`, entry, name => capture(name, page));
      entry.standaloneWrappers.push({ page: `${name}-layout-check.html`, embeddedFramesSynthetic: true,
        localizedTexts: initial.texts.length, localizedTitles: initial.titles.length, manualPreferenceAndReload: true, controls: true });
    }
    assert.deepEqual(context.localizationSafety, { blockedWrites: [], unexpectedApi: [] }, 'Wrapper checks must never contact application APIs');
    entry.checks.push('both-public-wrapper-pages-localized-including-titles-parameters-controls-and-manual-persistence');
  } catch (error) {
    await capture(`${entry.phase}-failure`, page).catch(() => {});
    throw error;
  } finally { await context.close(); }
}

try {
  verifyStylesheetOrder();
  server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  url = `${origin}/scripts/fixtures/localization-browser.html?network=${network}`;
  browser = await ({ chromium, webkit })[engine].launch({ headless: true });
  await verifyAncestorClippingGuard();
  for (const profile of selectedProfiles) for (const locale of selectedLocales) {
    const caseStarted = Date.now();
    const entry = { locale, profile: profile.name, startedAt: new Date(caseStarted).toISOString(), elapsedMs: null,
      timings: [], checks: [], layouts: [], screenshots: [], failures: [], pageErrors: [], passed: false };
    entry.phase = 'boot'; report.cases.push(entry); save();
    const context = await contextFor(regions[locale], { viewport: profile.viewport, isMobile: profile.isMobile, hasTouch: profile.hasTouch });
    const page = await context.newPage();
    page.on('pageerror', error => entry.pageErrors.push(error.message));
    const directory = path.join(output, profile.name, locale); fs.mkdirSync(directory, { recursive: true });
    async function capture(view, target = page) {
      const result = await layout(target); entry.layouts.push({ view, ...result });
      assert.equal(result.language, documentLanguage(locale));
      assert.equal(result.replacementCharacter, false, `${view}: replacement character`);
      assert.ok(result.visibleTextElements > 0, `${view}: no visible text to inspect`);
      const filename = `${view}.png`;
      await target.screenshot({ path: path.join(directory, filename), animations: 'disabled' });
      entry.screenshots.push(`${profile.name}/${locale}/${filename}`);
    }
    try {
      await boot(page);
      entry.phase = 'font-readiness';
      entry.fonts = await verifyFonts(page);
      assert.equal(await page.evaluate(() => window.localizationQA.locale), locale, 'regional device locale');
      assert.equal(await page.evaluate(() => window.localizationQA.automatic), true);
      assert.equal(await page.evaluate(() => window.localizationQA.network), network);
      entry.checks.push('first-start-regional-device-language');
      entry.phase = 'language-selection-and-persistence';
      const alternate = supportedLocaleCodes[(supportedLocaleCodes.indexOf(locale) + 1) % 19];
      await choose(page, alternate);
      await page.reload(); await boot(page, false);
      assert.equal(await page.evaluate(() => window.localizationQA.locale), alternate, 'manual language wins after restart');
      await choose(page, locale);
      await page.evaluate(() => { window.dispatchEvent(new Event('languagechange')); window.dispatchEvent(new Event('pageshow')); window.dispatchEvent(new Event('focus')); });
      assert.equal(await page.evaluate(() => window.localizationQA.locale), locale);
      entry.checks.push('manual-picker-all19-persistence-and-return-events');
      entry.timings.push({ phase: 'boot-fonts-and-language-persistence', elapsedMs: Date.now() - caseStarted });
      entry.phase = 'home';
      await capture('home');
      await scanScrollAreas(page, 'home', entry, capture);
      await page.evaluate(() => window.localizationQA.openLanguage());
      await page.locator('.language-picker[open]').waitFor(); await capture('language-picker');
      await scanScrollAreas(page, 'language-picker', entry, capture);
      await page.locator(`.language-picker-options > button[lang="${documentLanguage(locale)}"]`).click();

      for (const view of ['game', 'guide', 'ship', 'card-boss', 'card-ship', 'dossier', 'nft', 'nft-platinum', 'nft-diamond', 'legal-terms', 'legal-terms-page', 'legal-privacy', 'settings', 'admin-scenes', 'story-campaign', 'story-boss']) {
        const viewStarted = Date.now();
        entry.phase = view;
        await page.evaluate(view => window.localizationQA.setView(view), view);
        await page.waitForFunction(view => window.localizationQA.view === view && document.querySelector('[data-qa-view]')?.getAttribute('data-qa-view') === view, view);
        await page.evaluate(() => window.scrollTo(0, 0));
        if (view === 'game') {
          await page.locator('.game-shell').waitFor();
          await page.waitForFunction(() => document.querySelector('.mission-shop-access')?.disabled === false, undefined, { timeout: 60000 });
          await capture('game-hud');
          entry.gameDiagnostics = await page.evaluate(() => window.localizationQA.gameDiagnostics());
          assert.ok(entry.gameDiagnostics.every(item => ['performance', 'loop-stall'].includes(item.reason)),
            `Actual guest mission reported an application error: ${JSON.stringify(entry.gameDiagnostics)}`);
          // Slow screenshot capture can activate the existing 2.5 s stall guard.
          // Use the real paused-menu action in that state, retaining diagnostics;
          // never disable the guard or force a disabled production button.
          entry.phase = 'game/open-weapon-drawer';
          await page.locator('.mission-shop-access:enabled, .pause-weapon-shop-button:enabled').first().click();
          await page.locator('.weapon-selection-dialog').waitFor();
          await capture('game-weapon-dialog');
          const drawer = page.locator('.mission-shop-scroll');
          await drawer.evaluate(node => { node.scrollTop = node.scrollHeight; });
          await capture('game-weapon-dialog-bottom');
          entry.checks.push('actual-guest-hud-and-paused-weapon-drawer');
        } else if (view === 'guide') {
          await page.locator('.guide-detail').waitFor();
          const options = await page.locator('.guide-topic-picker select option').evaluateAll(nodes => nodes.map(node => node.value));
          assert.ok(options.length > 0, 'Guide topics must exist');
          for (const [index, topic] of options.entries()) {
            const selector = page.locator('.guide-topic-picker select');
            if (await selector.isVisible()) await selector.selectOption(topic);
            else await page.locator('.guide-topics .guide-topic').nth(index).click();
            await page.waitForFunction(topic => document.querySelector('.guide-topic-picker select')?.value === topic, topic);
            await capture(`guide-${topic}`);
            await scanScrollAreas(page, `guide-${topic}`, entry, capture);
          }
          entry.checks.push(`all-${options.length}-guide-topics`);
        } else if (view.startsWith('card-')) {
          await page.locator('[data-card-ready]').waitFor();
          if (profile.name === 'portrait') {
            await page.waitForFunction(() => typeof window.localizationQA.exportCard === 'function');
            const exported = await page.evaluate(() => window.localizationQA.exportCard());
            assert.equal(exported.type, 'image/png'); assert.ok(exported.bytes > 5000);
            assert.ok(exported.width > 0 && exported.height > exported.width);
            entry.checks.push({ export: view, ...exported });
          }
        } else if (view === 'dossier') {
          await page.locator('.boss-dossier[open]').waitFor();
          await page.waitForFunction(() => !document.querySelector('.boss-dossier [role="status"]'));
        } else if (view === 'nft') {
          await page.locator('[data-nft-ready="true"]').waitFor();
          assert.equal(await page.locator('[data-nft-count]').getAttribute('data-nft-count'), '354');
          assert.equal(await page.locator('[data-nft-visual-samples]').getAttribute('data-nft-visual-samples'), '14');
          await page.waitForFunction(() => document.querySelectorAll('[data-nft-ready] [role="status"]').length === 0);
          entry.checks.push('all-354-nft-texts-loaded-and-14-visual-examples');
        } else if (view === 'nft-platinum' || view === 'nft-diamond') {
          await page.locator('.premium-battle-preview').waitFor();
          await page.waitForFunction(() => document.querySelectorAll('.premium-battle-preview [role="status"]').length === 0);
          assert.equal(await page.locator('.premium-battle-preview [role="alert"]').count(), 0);
          const images = await page.locator('.premium-battle-preview img').evaluateAll(async images => {
            await Promise.all(images.map(image => image.decode()));
            return images.map(image => ({ source: new URL(image.currentSrc).pathname,
              width: image.naturalWidth, height: image.naturalHeight, complete: image.complete }));
          });
          assert.ok(images.length > 0 && images.every(image => image.complete && image.width > 0 && image.height > 0),
            `${view}: premium artwork must be decoded before layout measurement`);
          entry.checks.push({ view, decodedArtwork: images });
          entry.checks.push(`${view}-real-component-synthetic-read-only-response`);
        } else if (view.startsWith('legal-')) {
          await page.locator('.legal-document-content').waitFor();
          const key = view === 'legal-privacy' ? 'privacy' : network === 'testnet' ? 'testnetTerms' : 'mainnetTerms';
          assert.equal(await page.locator('.legal-document-content > *').count(), legalSources.documents[key].length);
          assert.equal(await page.locator('.legal-document-content').getAttribute('lang'), documentLanguage(locale));
          entry.checks.push(`${key}-all-paragraphs`);
          if (view === 'legal-terms') {
            const legalContent = page.locator('.terms-dialog > .legal-document-content');
            await settle(page);
            const state = () => legalContent.evaluate(node => {
              const box = node.getBoundingClientRect(), last = node.lastElementChild.getBoundingClientRect();
              return { top: node.scrollTop, height: node.clientHeight, contentHeight: node.scrollHeight,
                overflow: getComputedStyle(node).overflowY, focused: document.activeElement === node,
                bounds: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
                last: { top: last.top, bottom: last.bottom }, viewportHeight: innerHeight };
            });
            entry.termsScroll = { before: await state(), wheel: [], keyboard: [] };
            assert.ok(['auto', 'scroll'].includes(entry.termsScroll.before.overflow), 'Terms content must expose native scrolling');
            const bounds = entry.termsScroll.before.bounds;
            await page.mouse.move((Math.max(0, bounds.left) + Math.min(profile.viewport.width, bounds.right)) / 2,
              (Math.max(0, bounds.top) + Math.min(profile.viewport.height, bounds.bottom)) / 2);
            entry.phase = 'legal-terms/wheel';
            for (let step = 0; step < 40; step++) {
              const before = await state();
              if (before.top + before.height >= before.contentHeight - 3) break;
              // Exercise native wheel inputs at a visible content point and
              // retain each position instead of assuming a large delta is final.
              await page.mouse.wheel(0, Math.max(250, Math.round(before.height * .85)));
              await page.waitForFunction(previous => document.querySelector('.terms-dialog > .legal-document-content').scrollTop > previous + 1,
                before.top, { timeout: 5000 });
              entry.termsScroll.wheel.push(await state());
            }
            const wheelEnd = await state();
            assert.ok(wheelEnd.top + wheelEnd.height >= wheelEnd.contentHeight - 3, `Terms wheel did not reach the end: ${JSON.stringify(wheelEnd)}`);
            entry.phase = 'legal-terms/keyboard-home';
            await legalContent.focus(); await page.keyboard.press('Control+Home');
            await page.waitForFunction(() => document.querySelector('.terms-dialog > .legal-document-content').scrollTop <= 3, undefined, { timeout: 5000 });
            entry.termsScroll.keyboard.push({ key: 'Control+Home', ...await state() });
            entry.phase = 'legal-terms/keyboard-end';
            await page.keyboard.press('Control+End');
            await page.waitForFunction(() => {
              const content = document.querySelector('.terms-dialog > .legal-document-content');
              const last = content.lastElementChild.getBoundingClientRect(), bounds = content.getBoundingClientRect();
              return content.scrollTop + content.clientHeight >= content.scrollHeight - 3
                && last.bottom <= Math.min(bounds.bottom, innerHeight) + 3 && last.bottom > Math.max(bounds.top, 0);
            }, undefined, { timeout: 5000 });
            entry.termsScroll.keyboard.push({ key: 'Control+End', ...await state() });
            await capture('legal-terms-last-paragraph');
            entry.checks.push('actual-terms-dialog-last-paragraph-reached-by-wheel-and-keyboard');
            await page.keyboard.press('Control+Home');
          }
        } else if (view === 'ship') {
          await page.locator('.ship-one-screen').waitFor();
          for (const stage of [1, 2, 3]) {
            await page.locator('.ship-version-tabs button').nth(stage - 1).click();
            await page.locator(`.ship-one-screen[data-stage="${stage}"]`).waitFor();
            await page.locator('.ship-configuration-details').evaluate(node => { node.open = true; });
            await capture(`ship-stage-${stage}`);
            await scanScrollAreas(page, `ship-stage-${stage}`, entry, capture);
          }
          entry.checks.push('all-three-ship-stages-and-expanded-details');
        } else if (view === 'settings') {
          for (const section of ['language', 'controls', 'audio', 'display']) {
            if (section !== 'language') {
              await page.locator('.mobile-settings-back').click();
              await page.locator(`[aria-controls="localization-settings-${section}"]`).click();
            }
            await page.locator(`#localization-settings-${section}`).waitFor();
            await capture(`settings-${section}`);
            await scanScrollAreas(page, `settings-${section}`, entry, capture);
          }
          entry.checks.push('all-four-settings-sections');
        } else if (view.startsWith('story-')) {
          await page.locator('[data-story-frame-ready="true"]').waitFor();
          assert.equal(await page.locator('[data-story-language]').getAttribute('data-story-language'), documentLanguage(locale));
          assert.equal(await page.locator('[data-story-audio]').getAttribute('data-story-audio'), 'not-played');
          assert.ok((await page.locator('.story-briefing-subtitle').textContent()).trim());
          const dimensions = await page.locator('.story-briefing canvas').evaluate(canvas => ({ width: canvas.width, height: canvas.height }));
          assert.ok(dimensions.width > 0 && dimensions.height > 0);
          entry.checks.push({ view, deterministicCinematicFrame: true, ...dimensions });
        } else if (view === 'admin-scenes') {
          await page.locator('.admin-story-scene').first().waitFor();
          assert.equal(await page.locator('.admin-story-scene').count(), 150);
          await page.waitForFunction(() => [...document.querySelectorAll('.admin-story-scene strong')].every(node => node.getAttribute('lang') === document.documentElement.lang && node.textContent.trim().length > 0));
        }
        await capture(view);
        await scanScrollAreas(page, view, entry, capture);
        entry.timings.push({ phase: view, elapsedMs: Date.now() - viewStarted });
      }
      entry.failures = await page.evaluate(() => window.localizationQA.failures());
      assert.deepEqual(entry.failures, [], `${locale}: runtime localization fallback`);
      assert.deepEqual(entry.pageErrors, [], `${locale}: browser exceptions`);
      entry.transport = await page.evaluate(() => window.localizationQA.transport());
      assert.ok(entry.transport.every(request => request.method === 'GET'));
      entry.networkSafety = context.localizationSafety;
      assert.deepEqual(entry.networkSafety, { blockedWrites: [], unexpectedApi: [] }, 'No write attempts or real API requests');
      const wrappersStarted = Date.now();
      await verifyStandaloneDocuments(profile, locale, entry, capture);
      entry.timings.push({ phase: 'both-standalone-wrappers', elapsedMs: Date.now() - wrappersStarted });
      assert.deepEqual(entry.pageErrors, [], `${locale}: browser exceptions including standalone wrappers`);
      const issues = entry.layouts.flatMap(result => result.issues.map(issue => ({ view: result.view, ...issue })));
      assert.deepEqual(issues, [], `${locale}/${profile.name}: clipped visible text`);
      entry.passed = true;
    } catch (error) {
      entry.error = String(error); entry.failures = await page.evaluate(() => window.localizationQA?.failures() ?? []).catch(() => []);
      entry.errorStack = error?.stack;
      entry.failureState = await page.evaluate(() => {
        const content = document.querySelector('.terms-dialog > .legal-document-content');
        const box = content?.getBoundingClientRect();
        return { gameDiagnostics: window.localizationQA?.gameDiagnostics() ?? [],
          terms: content ? { top: content.scrollTop, height: content.clientHeight, contentHeight: content.scrollHeight,
            overflow: getComputedStyle(content).overflowY, focused: document.activeElement === content,
            bounds: { top: box.top, bottom: box.bottom, left: box.left, right: box.right },
            activeElement: document.activeElement?.tagName, viewportHeight: innerHeight,
            bodyClass: document.body.className, htmlClass: document.documentElement.className } : null };
      }).catch(() => null);
      await page.screenshot({ path: path.join(directory, 'failure.png') }).catch(() => {});
      report.errors.push({ locale, profile: profile.name, phase: entry.phase, error: String(error) });
      console.error(JSON.stringify({ event: 'localization-browser-failure', mode: report.mode, locale, profile: profile.name,
        phase: entry.phase, error: String(error), pageErrors: entry.pageErrors }));
    } finally { entry.networkSafety = context.localizationSafety; await context.close(); entry.elapsedMs = Date.now() - caseStarted; save(); }
    console.log(`${network} ${engine} ${profile.name} ${locale}: ${entry.passed ? 'PASS' : 'FAIL'}`);
  }
  // Failure injection affects only synthetic browser requests, never repository files or a live account.
  const failedContext = await contextFor('fr-FR', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const failedPage = await failedContext.newPage();
  await failedContext.route('**/collection-lore/fr.json', route => route.abort('failed'));
  await boot(failedPage); await failedPage.evaluate(() => window.localizationQA.setView('card-boss'));
  await failedPage.getByRole('alert').waitFor();
  assert.ok((await failedPage.evaluate(() => window.localizationQA.failures())).some(failure => failure.source === 'collection-lore/fr'));
  assert.equal(await failedPage.locator('[data-card-ready]').count(), 0);
  await failedContext.unroute('**/collection-lore/fr.json');
  await failedPage.getByRole('alert').getByRole('button').click();
  await failedPage.locator('[data-card-ready]').waitFor();
  report.negativeTests.push({ name: 'collection-file-unavailable-no-English-fallback-and-retry', passed: true });
  await failedContext.close();
  const traditional = await contextFor('zh-Hant-TW', { viewport: { width: 390, height: 844 } });
  const traditionalPage = await traditional.newPage(); await boot(traditionalPage);
  assert.equal(await traditionalPage.evaluate(() => window.localizationQA.locale), 'en');
  assert.equal(await traditionalPage.evaluate(() => document.documentElement.lang), 'en');
  report.negativeTests.push({ name: 'traditional-Chinese-is-not-Simplified-support', passed: true });
  await traditional.close();
  report.productionWebFontMetricsVerified = report.cases.length === report.expectedCases
    && report.cases.every(entry => entry.fonts?.length === 4 && entry.fonts.every(font => font.loaded));
  report.passed = report.errors.length === 0 && report.productionWebFontMetricsVerified;
  report.all19LanguageMatrixPassed = !smoke && report.passed;
} catch (error) { report.errors.push({ infrastructure: String(error) }); console.error(JSON.stringify({ event: 'localization-browser-infrastructure-failure', mode: report.mode, error: String(error) })); }
finally { await browser?.close(); await server?.close(); report.elapsedMs = Date.now() - reportStarted; save(); }
console.log(JSON.stringify({ network, engine, mode: report.mode, passed: report.passed, all19LanguageMatrixPassed: report.all19LanguageMatrixPassed, cases: report.cases.length, expectedCases: report.expectedCases, failures: report.errors.length }));
if (!report.passed) process.exitCode = 1;
