import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { supportedLocaleCodes, documentLanguage } from '../src/locales/config.ts';
import { browserViewportProfiles, productionFontSpecs, selectBrowserProfiles, selectBrowserLocales } from './localization-browser-aggregate.mjs';
import { createOriginalFontCache, loadRegisteredProductionFonts, originalFontEvidenceErrors } from './localization-browser-fonts.mjs';
import { nativeDialogClick } from './localization-browser-input.mjs';
import { openProductionLanguagePicker, closeProductionLanguageSettings } from './localization-browser-language-route.mjs';
import { inspectStandaloneViewport, requireStandaloneViewportEvidence, requireStandaloneReachability } from './localization-browser-wrapper-scope.mjs';
import { BrowserHostTimeout, runBrowserLifecycle, withBrowserHostDeadline } from './localization-browser-lifecycle.mjs';
import { verifyAdminReceipts, verifyAdminAudio, adminBrowserEvidenceErrors } from './localization-browser-admin.mjs';
import { scanMarkedScrollArea } from './localization-browser-scroll.mjs';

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
const profiles = browserViewportProfiles;
const smoke = process.env.CRYPTOID_BROWSER_SMOKE === '1';
const profileFilter = process.env.CRYPTOID_BROWSER_PROFILE;
const selectedProfiles = selectBrowserProfiles(profiles, profileFilter, smoke);
const selectedLocales = selectBrowserLocales(smoke, process.env.CRYPTOID_BROWSER_SMOKE_LOCALE);
const reportStarted = Date.now();
const report = { schemaVersion: 2, network, engine, sourceCommit: process.env.GITHUB_SHA || null,
  startedAt: new Date(reportStarted).toISOString(), elapsedMs: null,
  mode: smoke ? 'smoke' : profileFilter ? 'profile-matrix' : 'full-matrix',
  profileFilter: profileFilter || null, profileMatrixPassed: false, expectedCases: selectedProfiles.length * selectedLocales.length,
  all19LanguageMatrixPassed: false,
  fixtureOnly: true, productionPayments: false, productionDatabaseWrites: false,
  physicalIPhone: false, physicalAndroid: false, realPiBrowser: false,
  permittedExternalFontHosts: ['fonts.googleapis.com', 'fonts.gstatic.com'], productionWebFontMetricsVerified: false,
  originalFontAssets: [], originalFontFailures: [], originalFontStylesheets: [], originalFontEvidenceErrors: [], nativeInputProbes: [],
  touchGestureVerified: false,
  termsInputScope: 'All profiles inspect native DOM scroll positions. Wheel and keyboard are additionally exercised on the actual Terms UI in a desktop-input context at the same CSS dimensions; mobile gestures are not claimed.',
  cinematicFrames: { scenes: ['campaign', 'drazevorn'], selection: 'longest-localized-cue-midpoint', actualRenderer: true, audioPlayed: false },
  nftPackTextsChecked: 354, nftStandaloneVisualSamples: 14, premiumNftLayouts: ['platinum', 'diamond'],
  standaloneWrapperPages: { paths: ['/mobile-layout-check.html', '/galaxy-layout-check.html'],
    embeddedFrames: 'synthetic empty documents; wrapper language, controls and layout only; no claim about embedded game coverage' },
  profiles: selectedProfiles, languages: [...selectedLocales], supportedLanguages: [...supportedLocaleCodes],
  cases: [], negativeTests: [], errors: [], passed: false };
const save = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n');
save();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  report.passed = report.profileMatrixPassed = report.all19LanguageMatrixPassed = false;
  report.errors.push({ infrastructure: 'Browser verification interrupted before completion', signal });
  save(); process.exit(signal === 'SIGINT' ? 130 : 143);
});
let server, browser, origin, url, activeLifecycle;
const serveOriginalFont = createOriginalFontCache(report.originalFontAssets, report.originalFontFailures, report.originalFontStylesheets);
const nativeProbeCache = new Map();

function setPhase(entry, phase) {
  entry.phase = phase;
  activeLifecycle.setPhase(phase);
}

async function browserScope(name, entry, run, { cleanup, diagnose } = {}) {
  const result = await runBrowserLifecycle({
    launch: () => ({ chromium, webkit })[engine].launch({ headless: true }),
    onPhase: phase => {
      if (entry) entry.phase = phase;
      // Frequent checkpoints stay small; the complete report is saved at each
      // completed case and immediately on failure, before diagnostics/cleanup.
      const progress = { network, engine, scope: name, locale: entry?.locale ?? null,
        profile: entry?.profile ?? null, phase, scrollScan: entry?.activeScrollScan ?? null,
        languageRoute: entry?.activeLanguageRoute ?? null,
        updatedAt: new Date().toISOString() };
      fs.writeFileSync(path.join(output, 'progress.json.tmp'), JSON.stringify(progress) + '\n');
      fs.renameSync(path.join(output, 'progress.json.tmp'), path.join(output, 'progress.json'));
    },
    onFailure: (error, evidence) => {
      report.passed = report.profileMatrixPassed = report.all19LanguageMatrixPassed = false;
      if (entry) {
        entry.passed = false;
        entry.error ??= String(error); entry.errorStack ??= error?.stack;
        entry.failurePhase ??= evidence.phase;
      }
      const failure = { scope: name, locale: entry?.locale ?? null, profile: entry?.profile ?? null, ...evidence };
      report.errors.push(failure); save();
      console.error(JSON.stringify({ event: 'localization-browser-failure', mode: report.mode, ...failure }));
    },
    run: async scope => {
      browser = scope.browser; activeLifecycle = scope;
      scope.setPhase(name);
      await run(scope);
    },
    cleanup, diagnose,
  });
  browser = undefined; activeLifecycle = undefined;
  return result;
}

async function contextFor(locale, profile) {
  const context = await browser.newContext({ ...profile, locale, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  activeLifecycle.watchContext(context);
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
      if (request.resourceType() === 'font' || ['fonts.googleapis.com', 'fonts.gstatic.com'].includes(address.hostname))
        return serveOriginalFont.block(route, 'Only original font GET requests are permitted');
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
    if (request.method() === 'GET' && serveOriginalFont.allowed(address.href)) return serveOriginalFont(route);
    if (request.resourceType() === 'font' || ['fonts.googleapis.com', 'fonts.gstatic.com'].includes(address.hostname))
      return serveOriginalFont.block(route, 'Request was not declared by an original CSS response');
    return route.abort('blockedbyclient');
  });
  return context;
}

async function boot(page, navigate = true) {
  const lifecycle = activeLifecycle, previousPhase = lifecycle.phase;
  let rejectCrash;
  const crashed = new Promise((_, reject) => { rejectCrash = reject; });
  const onError = error => rejectCrash(new Error('Application render failed: ' + error.message));
  page.on('pageerror', onError);
  try {
    await Promise.race([crashed, (async () => {
      if (navigate) {
        lifecycle.setPhase(`${previousPhase}/navigation`);
        await page.goto(url, { waitUntil: 'domcontentloaded' });
      }
      lifecycle.setPhase(`${previousPhase}/application-ready`);
      await page.waitForFunction(() => Boolean(window.localizationQA), undefined, { timeout: 60000 });
      await page.locator('.cinematic-home-content').waitFor();
      lifecycle.setPhase(`${previousPhase}/production-fonts`);
      await verifyFonts(page);
    })()]);
    lifecycle.setPhase(previousPhase);
  } finally { page.off('pageerror', onError); }
}

async function verifyFonts(page) {
  const fonts = await page.evaluate(loadRegisteredProductionFonts, { requested: productionFontSpecs });
  assert.ok(fonts.every(font => font.loaded), `Production webfonts unavailable: ${JSON.stringify(fonts)}`);
  return fonts;
}

async function closeContext(context) {
  if (!context) return;
  const lifecycle = activeLifecycle, previousPhase = lifecycle.phase;
  lifecycle.setPhase(`${previousPhase}/context-close`);
  try {
    // Route fetches belong to their receiving context. Finish them before
    // closing it; otherwise disposal itself creates a false network failure.
    await serveOriginalFont.drain();
    for (const page of context.pages()) {
      // A crashed page cannot prove font readiness; its failure was already
      // persisted by the lifecycle observer. Never query it during teardown.
      if (page.isClosed() || lifecycle.failed) continue;
      await page.evaluate(async () => {
        let timer;
        try {
          await Promise.race([document.fonts.ready, new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error('FontFaceSet did not settle before context close')), 35000);
          })]);
        } finally { clearTimeout(timer); }
      });
    }
    await serveOriginalFont.drain();
  } finally {
    await context.close();
    lifecycle.setPhase(previousPhase);
  }
}

async function clickControl(page, locator, entry) {
  if (await locator.evaluate(element => Boolean(element.closest('dialog[open]')))) {
    const evidence = await nativeDialogClick(page, locator);
    if (entry) (entry.nativeDialogInteractions ??= []).push(evidence);
    return evidence;
  }
  await locator.click();
}

async function openLanguage(page, entry) {
  const route = {}, previousPhase = entry.phase;
  (entry.languageRoutes ??= []).push(route);
  await openProductionLanguagePicker(page, { evidence: route, onStep: (step, geometry) => {
    entry.activeLanguageRoute = { attempt: entry.languageRoutes.length, step,
      ...(geometry ? { geometry: { document: geometry.document, panel: geometry.panel, target: geometry.target,
        viewport: geometry.viewport, activeElement: geometry.activeElement, hit: geometry.hit,
        hitWithinTarget: geometry.hitWithinTarget, ancestorsChecked: geometry.ancestors?.length } } : {}),
    };
    setPhase(entry, `language-route/${entry.languageRoutes.length}/${step}`);
  } });
  entry.activeLanguageRoute = null;
  setPhase(entry, previousPhase);
  return route;
}

async function choose(page, locale, entry) {
  const route = await openLanguage(page, entry);
  await page.locator('.language-picker[open]').waitFor();
  const options = page.locator('.language-picker-options > button[lang]');
  assert.equal(await options.count(), 19, 'All and only the active 19 languages must be selectable');
  await clickControl(page, page.locator(`.language-picker-options > button[lang="${documentLanguage(locale)}"]`), entry);
  await page.waitForFunction(({ code, tag }) => document.documentElement.lang === tag && window.localizationQA.locale === code, { code: locale, tag: documentLanguage(locale) });
  await page.locator('.language-picker[open]').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => localStorage.getItem('cryptoid_language')), locale);
  route.closed = await closeProductionLanguageSettings(page);
}

const readScrollState = node => node.evaluate(element => {
  const box = element.getBoundingClientRect(), last = element.lastElementChild?.getBoundingClientRect();
  return { top: element.scrollTop, height: element.clientHeight, contentHeight: element.scrollHeight,
    overflow: getComputedStyle(element).overflowY, focused: document.activeElement === element,
    bounds: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
    last: last ? { top: last.top, bottom: last.bottom } : null, viewportHeight: innerHeight };
});

// Native keyboard scrolling may still be animating on the first boundary sample.
// Require the target and the same scroll offset over four subsequent frames.
async function settledScroll(node, target, timeout = 5000) {
  await node.evaluate(async (element, { target, timeout }) => {
    const deadline = performance.now() + timeout;
    let previous = NaN, stable = 0;
    while (performance.now() < deadline) {
      const position = element.scrollTop, maximum = element.scrollHeight - element.clientHeight;
      const atTarget = target === 'start' ? position <= 3 : target === 'end' ? position >= maximum - 3 : true;
      stable = atTarget && Math.abs(position - previous) < .1 ? stable + 1 : 0;
      if (stable >= 4) return;
      previous = position;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    throw Error(`Native scroll did not settle at ${target}: ${element.scrollTop}/${element.scrollHeight - element.clientHeight}`);
  }, { target, timeout });
  return readScrollState(node);
}

function lastParagraphVisible(state) {
  return state.top + state.height >= state.contentHeight - 3 && state.last
    && state.last.bottom <= Math.min(state.bounds.bottom, state.viewportHeight) + 3
    && state.last.bottom > Math.max(state.bounds.top, 0);
}

async function nativeInputProbe(profile) {
  const key = `${profile.name}:${profile.isMobile ? 'mobile' : 'desktop'}`;
  if (nativeProbeCache.has(key)) return nativeProbeCache.get(key);
  const context = await contextFor('en-GB', { viewport: profile.viewport, isMobile: profile.isMobile, hasTouch: profile.hasTouch });
  const page = await context.newPage();
  const result = { profile, wheelSupportedByPlaywright: !(engine === 'webkit' && profile.isMobile),
    keys: { home: 'Home', end: 'End' }, home: false, end: false, observations: [], keyboardEvents: [] };
  try {
    await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="native-scroll-control" tabindex="0" style="height:160px;width:240px;overflow:auto"><div style="height:4000px">0</div></div>');
    await page.bringToFront();
    const control = page.locator('#native-scroll-control');
    await control.evaluate(element => {
      element.scrollTop = 1000; element.focus({ preventScroll: true });
      window.nativeInputEvents = [];
      element.addEventListener('keydown', event => queueMicrotask(() => window.nativeInputEvents.push({
        key: event.key, code: event.code, ctrlKey: event.ctrlKey, defaultPrevented: event.defaultPrevented })));
    });
    await settledScroll(control);
    for (const [key, target, field] of [['Home', 'start', 'home'], ['End', 'end', 'end']]) {
      await page.keyboard.press(key);
      try { result.observations.push({ key, ...await settledScroll(control, target, 2000) }); result[field] = true; }
      catch (error) { result.observations.push({ key, error: String(error), ...await readScrollState(control) }); }
    }
    result.keyboardEvents = await page.evaluate(() => window.nativeInputEvents);
  } finally { await closeContext(context); }
  nativeProbeCache.set(key, result); report.nativeInputProbes.push(result); save();
  return result;
}

async function verifyTermsInput(page, profile, locale, entry, capture) {
  const content = page.locator('.terms-dialog > .legal-document-content');
  await settle(page);
  const before = await readScrollState(content);
  assert.ok(['auto', 'scroll'].includes(before.overflow), 'Terms must expose a native scroll range');
  await content.evaluate(element => { element.scrollTop = element.scrollHeight; });
  const geometryEnd = await settledScroll(content, 'end');
  assert.ok(lastParagraphVisible(geometryEnd), `Terms final paragraph is not reachable: ${JSON.stringify(geometryEnd)}`);
  entry.termsScroll = { geometry: { method: 'native-dom-scroll-position', userGestureVerified: false,
    before, end: geometryEnd, lastParagraphVisible: true } };
  await capture('legal-terms-geometry-last-paragraph');
  await content.evaluate(element => { element.scrollTop = 0; }); await settledScroll(content, 'start');
  entry.nativeInputCapability = await nativeInputProbe(profile);
  const desktopProfile = { ...profile, isMobile: false, hasTouch: false };
  const probe = await nativeInputProbe(desktopProfile);
  assert.ok(probe.home && probe.end, `Desktop input control failed independently of the app: ${JSON.stringify(probe)}`);
  let extraContext, nativePage = page;
  const input = { profile: desktopProfile, keys: { home: 'Home', end: 'End' }, nativeControl: probe, wheel: [], keyboard: [], wheelReachedEnd: false,
    keyboardHomeReached: false, keyboardEndReached: false, lastParagraphVisible: false,
    localizationFailures: [], pageErrors: [], networkSafety: { blockedWrites: [], unexpectedApi: [] } };
  entry.termsScroll.nativeDesktopInput = input;
  const onNativePageError = error => {
    input.pageErrors.push(error.message);
    if (nativePage !== page) entry.pageErrors.push(error.message);
  };
  try {
    if (profile.isMobile || profile.hasTouch) {
      extraContext = await contextFor(regions[locale], { viewport: profile.viewport, isMobile: false, hasTouch: false });
      nativePage = await extraContext.newPage();
    }
    nativePage.on('pageerror', onNativePageError);
    if (extraContext) {
      await boot(nativePage); await verifyFonts(nativePage);
      await nativePage.evaluate(() => window.localizationQA.setView('legal-terms'));
      await nativePage.locator('.terms-dialog > .legal-document-content').waitFor();
    }
    const nativeContent = nativePage.locator('.terms-dialog > .legal-document-content');
    await nativePage.bringToFront();
    input.actualViewport = await nativePage.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    input.configuredViewport = nativePage.viewportSize();
    assert.deepEqual(input.actualViewport, profile.viewport, 'Native Terms must use the same actual CSS viewport');
    assert.deepEqual(input.configuredViewport, profile.viewport, 'Native Terms must use the same configured viewport');
    assert.equal(await nativeContent.getAttribute('lang'), documentLanguage(locale));
    await settle(nativePage);
    await nativeContent.evaluate(element => { element.scrollTop = 0; });
    input.before = await settledScroll(nativeContent, 'start');
    assert.ok(['auto', 'scroll'].includes(input.before.overflow));
    const bounds = input.before.bounds;
    await nativePage.mouse.move((Math.max(0, bounds.left) + Math.min(profile.viewport.width, bounds.right)) / 2,
      (Math.max(0, bounds.top) + Math.min(profile.viewport.height, bounds.bottom)) / 2);
    setPhase(entry, 'legal-terms/desktop-native-wheel');
    const wheelDelta = Math.max(250, Math.round(input.before.height * .85));
    const maxSteps = Math.ceil((input.before.contentHeight - input.before.height) / wheelDelta) + 4;
    for (let step = 0; step < maxSteps; step++) {
      const state = await readScrollState(nativeContent);
      if (state.top + state.height >= state.contentHeight - 3) break;
      await nativePage.mouse.wheel(0, wheelDelta);
      await nativePage.waitForFunction(previous => document.querySelector('.terms-dialog > .legal-document-content').scrollTop > previous + 1,
        state.top, { timeout: 5000 });
      input.wheel.push(await settledScroll(nativeContent));
    }
    const wheelEnd = await settledScroll(nativeContent, 'end');
    assert.ok(lastParagraphVisible(wheelEnd)); input.wheelReachedEnd = true;
    await nativeContent.evaluate(element => {
      element.focus({ preventScroll: true });
      window.termsKeyboardEvents = [];
      element.addEventListener('keydown', event => queueMicrotask(() => window.termsKeyboardEvents.push({
        key: event.key, code: event.code, ctrlKey: event.ctrlKey, defaultPrevented: event.defaultPrevented })));
    });
    assert.equal(await nativeContent.evaluate(element => document.activeElement === element), true);
    await settledScroll(nativeContent);
    setPhase(entry, 'legal-terms/desktop-keyboard-home');
    await nativePage.keyboard.press('Home');
    input.keyboard.push({ key: 'Home', ...await settledScroll(nativeContent, 'start') });
    input.keyboardHomeReached = true;
    setPhase(entry, 'legal-terms/desktop-keyboard-end');
    await nativePage.keyboard.press('End');
    const keyboardEnd = await settledScroll(nativeContent, 'end');
    input.keyboard.push({ key: 'End', ...keyboardEnd });
    input.keyboardEvents = await nativePage.evaluate(() => window.termsKeyboardEvents);
    assert.ok(lastParagraphVisible(keyboardEnd)); input.keyboardEndReached = true; input.lastParagraphVisible = true;
    await capture('legal-terms-desktop-native-last-paragraph', nativePage);
    input.localizationFailures = await nativePage.evaluate(() => window.localizationQA.failures());
    input.networkSafety = nativePage.context().localizationSafety;
    assert.deepEqual(input.localizationFailures, []); assert.deepEqual(input.pageErrors, []);
    assert.deepEqual(input.networkSafety, { blockedWrites: [], unexpectedApi: [] });
    await nativePage.keyboard.press('Home'); await settledScroll(nativeContent, 'start');
    entry.checks.push('terms-geometry-and-desktop-native-wheel-keyboard-scopes-verified');
  } catch (error) {
    input.failure = String(error);
    activeLifecycle.fail(error);
    await activeLifecycle.diagnose(async () => {
      input.keyboardEvents = await nativePage.evaluate(() => window.termsKeyboardEvents ?? []).catch(() => []);
      input.failureState = await readScrollState(nativePage.locator('.terms-dialog > .legal-document-content')).catch(() => null);
      await capture('legal-terms-desktop-input-failure', nativePage).catch(() => {});
    });
    throw error;
  } finally {
    input.networkSafety = nativePage.context().localizationSafety;
    nativePage.off('pageerror', onNativePageError);
    await closeContext(extraContext);
    if (!activeLifecycle.failed) await page.bringToFront();
  }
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
    const issues = [], scrollBoxMeasurements = [];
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
      // Empty pseudo-element effects can enlarge scrollHeight even while all
      // text glyphs are inside their clip. Record box overflow, but decide DOM
      // text clipping only from the actual Range/ancestor geometry above.
      if (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 3
        && ['hidden', 'clip'].includes(style.overflowX)
        || element.clientHeight > 0 && element.scrollHeight > element.clientHeight + 3
        && ['hidden', 'clip'].includes(style.overflowY)) {
        scrollBoxMeasurements.push({ tag: element.tagName, elementId: element.id, text,
          width: element.clientWidth, height: element.clientHeight, scrollWidth: element.scrollWidth, scrollHeight: element.scrollHeight,
          beforeContent: getComputedStyle(element, '::before').content, afterContent: getComputedStyle(element, '::after').content });
      }
      let horizontalScroller = false;
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement)
        if (/(auto|scroll)/.test(getComputedStyle(parent).overflowX) && parent.scrollWidth > parent.clientWidth + 3) horizontalScroller = true;
      if (!horizontalScroller && (box.left < -3 || box.right > innerWidth + 3))
        issues.push({ type: 'text-outside-viewport', tag: element.tagName, text, left: box.left, right: box.right });
    }
    if (document.documentElement.scrollWidth > innerWidth + 3)
      issues.push({ type: 'document-horizontal-overflow', width: innerWidth, documentWidth: document.documentElement.scrollWidth });
    return { width: innerWidth, documentWidth: document.documentElement.scrollWidth, issues, scrollBoxMeasurements, visibleTextElements,
      language: document.documentElement.lang, fontFamily: getComputedStyle(root).fontFamily,
      nonPaintedOrDecorativeNodes: { screenReaderOnly: exclusions.screenReaderOnly.size, decorativeBinary: exclusions.decorativeBinary.size },
      replacementCharacter: root.textContent.includes('\uFFFD') };
  });
}

/** Visit every scroll interval, including paragraphs below the first screen and nested drawers. */
async function scanScrollAreas(page, view, entry, capture, { observe } = {}) {
  setPhase(entry, `${view}/scroll-discovery`);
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
      return [{ id, elementId: node.id, tag: node.tagName, className: String(node.className),
        document: node === document.scrollingElement, height: node.clientHeight }];
    });
  });
  for (const area of areas) {
    const evidence = { view, ...area };
    (entry.scrollScans ??= []).push(evidence);
    await scanMarkedScrollArea({ page, area, evidence,
      onStep: step => {
        entry.activeScrollScan = { view, ...area, ...step };
        setPhase(entry, `${view}/${area.id}/${step.index ?? 'area'}/${step.operation}${step.top === null ? '' : `@${step.top}`}`);
      },
      inspect: async index => { entry.layouts.push({ view: `${view}/${area.id}/${index}`, ...await layout(page) }); },
      captureBottom: () => capture(`${view}-${area.id}-bottom`), observe,
    });
  }
  entry.activeScrollScan = null;
  setPhase(entry, `${view}/document-scroll-reset`);
  await page.evaluate(() => { if (!document.querySelector('dialog:modal')) window.scrollTo(0, 0); });
  setPhase(entry, view);
}

async function verifyAncestorClippingGuard() {
  const context = await contextFor('en-GB', { viewport: { width: 500, height: 1000 } });
  const page = await context.newPage();
  try {
    await page.setContent('<!doctype html><html lang="en"><head><style>'
      + '.glyph-decoration-control{position:relative;display:block;overflow:hidden;width:90px;height:48px;margin-top:20px;padding:0;border:0;font:12px/16px sans-serif}'
      + '.glyph-decoration-control::before{content:"";position:absolute;left:0;top:-20px;width:60px;height:120px;opacity:0;pointer-events:none}'
      + '</style></head><body style="margin:20px;font:16px/20px sans-serif">'
      + '<div style="height:30px;width:180px;overflow:hidden"><p id="clip-negative" style="margin:0">Clipped first<br>Clipped second<br>Clipped last</p></div>'
      + '<div style="height:40px;width:180px;overflow:hidden;margin-top:20px"><p id="clip-positive" style="margin:0">Fully visible</p></div>'
      + '<div style="height:40px;width:180px;overflow:hidden;margin-top:20px"><div style="height:40px;overflow:auto"><p id="scroll-positive" style="margin:0">Scroll first<br>Scroll second<br>Scroll third<br>Scroll last</p></div></div>'
      + '<div style="height:40px;width:120px;overflow:hidden;margin-top:20px"><div style="height:40px;overflow:auto"><p id="horizontal-scroll-positive" style="margin:0;white-space:nowrap">A long line reachable by horizontal native scrolling</p></div></div>'
      + '<div aria-hidden="true" style="height:30px;width:180px;overflow:hidden;margin-top:20px"><p id="aria-hidden-negative" style="margin:0">Still visible<br>Still clipped<br>Must fail</p></div>'
      + '<div aria-hidden="true" style="height:25px;width:80px;overflow:hidden;margin-top:20px"><span id="binary-positive">01010111010101110101011101010111</span></div>'
      + '<p id="accessible-price-positive">Visible price <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap">Accessible currency label</span></p>'
      + '<button id="decoration-overflow-positive" class="glyph-decoration-control">NFTs</button>'
      + '<button id="glyph-vertical-negative" class="glyph-decoration-control">Required first<br>Required second<br>Required third<br>Required last</button>'
      + '<button id="glyph-horizontal-negative" class="glyph-decoration-control" style="white-space:nowrap">Required text wider than the control</button>'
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
    const decoration = measured.scrollBoxMeasurements.find(item => item.elementId === 'decoration-overflow-positive');
    assert.ok(decoration && decoration.scrollHeight > decoration.height + 3,
      'The positive empty decoration must actually enlarge the scroll box');
    assert.ok(!measured.issues.some(issue => issue.elementId === 'decoration-overflow-positive'),
      'Fully visible glyphs must pass even when empty decoration enlarges their scroll box');
    for (const [id, axis] of [['glyph-vertical-negative', 'y'], ['glyph-horizontal-negative', 'x']])
      assert.ok(clips.some(issue => issue.elementId === id && issue.axis === axis),
        'Real clipped glyphs must still fail with the identical empty decoration present');
    report.negativeTests.push({ name: 'ancestor-clipping-detected-with-visible-and-native-scroll-positive-controls', passed: true });
    report.negativeTests.push({ name: 'aria-hidden-prose-still-fails-with-binary-and-zero-area-label-positive-controls', passed: true });
    report.negativeTests.push({ name: 'glyph-clipping-detected-with-empty-pseudo-decoration-positive-control', passed: true });
  } finally { await closeContext(context); }
}

async function verifyStandaloneDocuments(profile, locale, entry, capture) {
  const context = await contextFor(regions[locale], { viewport: profile.viewport, isMobile: profile.isMobile, hasTouch: profile.hasTouch });
  // The real wrappers are tested, while iframe navigations are replaced with an
  // explicit empty read-only document. Actual game UI has its separate fixture.
  await context.route('**/*', route => route.request().isNavigationRequest() && route.request().frame().parentFrame()
    ? route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html data-localization-synthetic-frame="cryptoid-empty-read-only"><head><title>Isolated verification frame</title></head><body></body></html>' })
    : route.fallback());
  const page = await context.newPage();
  page.on('pageerror', error => entry.pageErrors.push(error.message));
  entry.standaloneWrappers = [];
  try {
    for (const name of ['mobile', 'galaxy']) {
      setPhase(entry, `standalone-${name}`);
      const viewportSamples = [];
      const observe = async () => {
        const evidence = await page.evaluate(inspectStandaloneViewport, name);
        viewportSamples.push(evidence); return evidence;
      };
      const captureWrapper = async view => capture(view, page, await observe());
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
      await captureWrapper(`standalone-${name}-initial`);
      await scanScrollAreas(page, `standalone-${name}-initial`, entry, captureWrapper, { observe });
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
        await page.locator('#measure').click();
        const measurement = await page.locator('#result').textContent();
        assert.equal(typeof JSON.parse(measurement).horizontalOverflow, 'boolean');
        await page.evaluate(() => { for (const event of ['focus', 'pageshow', 'languagechange', 'cryptoid-language']) window.dispatchEvent(new Event(event)); });
        await settle(page);
        assert.equal(await page.locator('#result').textContent(), measurement, 'Measurement JSON must survive unchanged-locale focus and return events');
        await select(alternate); await ready(alternate); await select(locale); await ready(locale);
        assert.equal(await page.locator('#result').textContent(), measurement, 'Machine-readable measurement data must survive language changes');
      } else {
        await page.locator('#viewport').selectOption('375');
        assert.equal(await page.locator('#galaxy-check').evaluate(node => node.style.width), '375px');
        await page.locator('#viewport').selectOption('320');
      }
      await captureWrapper(`standalone-${name}`);
      await scanScrollAreas(page, `standalone-${name}`, entry, captureWrapper, { observe });
      const reachability = requireStandaloneReachability(viewportSamples);
      entry.standaloneWrappers.push({ page: `${name}-layout-check.html`, embeddedFramesSynthetic: true,
        localizedTexts: initial.texts.length, localizedTitles: initial.titles.length, manualPreferenceAndReload: true, controls: true,
        viewportSamples, reachability });
    }
    assert.deepEqual(context.localizationSafety, { blockedWrites: [], unexpectedApi: [] }, 'Wrapper checks must never contact application APIs');
    entry.checks.push('both-public-wrapper-pages-localized-including-titles-parameters-controls-and-manual-persistence');
  } catch (error) {
    activeLifecycle.fail(error);
    await activeLifecycle.diagnose(() => capture(`${entry.phase}-failure`, page));
    throw error;
  } finally { await closeContext(context); }
}

try {
  verifyStylesheetOrder();
  server = await withBrowserHostDeadline(() => createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } }), 60000, 'Vite server creation');
  await withBrowserHostDeadline(() => server.listen(), 60000, 'Vite server startup');
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  url = `${origin}/scripts/fixtures/localization-browser.html?network=${network}`;
  await browserScope('negative-clipping-controls', null, verifyAncestorClippingGuard);
  for (const profile of selectedProfiles) for (const locale of selectedLocales) {
    const caseStarted = Date.now();
    const entry = { locale, profile: profile.name, startedAt: new Date(caseStarted).toISOString(), elapsedMs: null,
      timings: [], checks: [], layouts: [], screenshots: [], failures: [], pageErrors: [], passed: false };
    entry.phase = 'boot'; report.cases.push(entry); save();
    let context, page;
    const directory = path.join(output, profile.name, locale); fs.mkdirSync(directory, { recursive: true });
    async function capture(view, target = page, standaloneEvidence = null) {
      const result = await layout(target); entry.layouts.push({ view, ...result });
      // Preserve the actual page at failure, including an intentionally empty
      // wrapper frame endpoint, before any verification can throw.
      const filename = `${view}.png`;
      await target.screenshot({ path: path.join(directory, filename), animations: 'disabled' });
      entry.screenshots.push(`${profile.name}/${locale}/${filename}`);
      assert.equal(result.language, documentLanguage(locale));
      assert.equal(result.replacementCharacter, false, `${view}: replacement character`);
      if (standaloneEvidence) {
        result.standaloneScope = requireStandaloneViewportEvidence(standaloneEvidence, result.visibleTextElements);
        entry.layouts.at(-1).standaloneScope = result.standaloneScope;
      } else assert.ok(result.visibleTextElements > 0, `${view}: no visible text to inspect`);
    }
    const lifecycle = await browserScope('locale', entry, async () => {
      setPhase(entry, 'context-create');
      context = await contextFor(regions[locale], { viewport: profile.viewport, isMobile: profile.isMobile, hasTouch: profile.hasTouch });
      setPhase(entry, 'page-create');
      page = await context.newPage();
      page.on('pageerror', error => entry.pageErrors.push(error.message));
      setPhase(entry, 'boot');
      await boot(page);
      setPhase(entry, 'font-readiness');
      entry.fonts = await verifyFonts(page);
      assert.equal(await page.evaluate(() => window.localizationQA.locale), locale, 'regional device locale');
      assert.equal(await page.evaluate(() => window.localizationQA.automatic), true);
      assert.equal(await page.evaluate(() => window.localizationQA.network), network);
      entry.checks.push('first-start-regional-device-language');
      setPhase(entry, 'language-selection-and-persistence');
      const alternate = supportedLocaleCodes[(supportedLocaleCodes.indexOf(locale) + 1) % 19];
      await choose(page, alternate, entry);
      await page.reload(); await boot(page, false);
      assert.equal(await page.evaluate(() => window.localizationQA.locale), alternate, 'manual language wins after restart');
      await choose(page, locale, entry);
      await page.evaluate(() => { window.dispatchEvent(new Event('languagechange')); window.dispatchEvent(new Event('pageshow')); window.dispatchEvent(new Event('focus')); });
      assert.equal(await page.evaluate(() => window.localizationQA.locale), locale);
      entry.checks.push('manual-picker-all19-persistence-and-return-events');
      entry.timings.push({ phase: 'boot-fonts-and-language-persistence', elapsedMs: Date.now() - caseStarted });
      setPhase(entry, 'home');
      await capture('home');
      await scanScrollAreas(page, 'home', entry, capture);
      const pickerRoute = await openLanguage(page, entry);
      await page.locator('.language-picker[open]').waitFor(); await capture('language-picker');
      await scanScrollAreas(page, 'language-picker', entry, capture);
      await clickControl(page, page.locator(`.language-picker-options > button[lang="${documentLanguage(locale)}"]`), entry);
      pickerRoute.closed = await closeProductionLanguageSettings(page);
      entry.checks.push('actual-shop-settings-route-pauses-home-during-language-selection');

      for (const view of ['game', 'guide', 'galaxy', 'ship', 'card-boss', 'card-ship', 'dossier', 'nft', 'nft-platinum', 'nft-diamond', 'cloaked', 'legal-terms', 'legal-terms-page', 'legal-privacy', 'settings', 'admin-receipts', ...(network === 'testnet' ? ['admin-checks'] : []), 'admin-scenes', 'story-campaign', 'story-boss']) {
        const viewStarted = Date.now();
        setPhase(entry, view);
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
          setPhase(entry, 'game/open-weapon-drawer');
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
        } else if (view === 'galaxy') {
          await page.locator('.galaxy-page[data-progress-status="ready"]').waitFor();
          const regionTitles = await page.evaluate(async () => {
            const { galaxyRegions } = await import('/src/pages/galaxyModel.ts');
            const { translate } = await import('/src/i18n.ts');
            return galaxyRegions.map(([source], index) => ({ source,
              expected: translate(window.localizationQA.locale, source),
              actual: document.querySelector(`#galaxy-region-${index}`)?.textContent }));
          });
          assert.equal(regionTitles.length, 10);
          assert.deepEqual(regionTitles.filter(item => item.actual !== item.expected), [], 'All ten actual Galaxy region titles must be localized');
          assert.equal(await page.locator('.galaxy-level').count(), 500);
          entry.galaxy = { actualComponent: true, guest: true, regionTitles, levelButtons: 500, stationDialogs: [], launchesAttempted: 0 };
          for (let index = 0; index < 10; index++) {
            await page.locator(`#galaxy-region-${index}`).scrollIntoViewIfNeeded();
            await page.waitForFunction(index => document.querySelector(`#galaxy-region-${index}`).closest('.galaxy-sector').dataset.visible === 'true', index);
            await capture(`galaxy-region-${index + 1}`);
          }
          for (const [kind, selector] of [
            ['stage', '.galaxy-level[data-level="1"]'], ['mini', '.galaxy-mini[data-mini-level="5"]'],
            ['boss', '.galaxy-boss[data-boss-level="10"]'], ['trade', '.galaxy-trade[data-trade-level="50"]'],
          ]) {
            await page.locator(selector).scrollIntoViewIfNeeded(); await page.locator(selector).click();
            await page.locator('.galaxy-dialog[open]').waitFor();
            await capture(`galaxy-${kind}-info`); await scanScrollAreas(page, `galaxy-${kind}-info`, entry, capture);
            entry.galaxy.stationDialogs.push(kind);
            await clickControl(page, page.locator('.galaxy-dialog-close'), entry); await page.locator('.galaxy-dialog[open]').waitFor({ state: 'detached' });
          }
          if (profile.name === 'portrait') {
            await page.setViewportSize({ width: 320, height: profile.viewport.height }); await settle(page);
            entry.galaxy.narrow320 = await page.locator('.galaxy-toolbar h1').evaluate(element => {
              const box = element.getBoundingClientRect();
              const node = element.firstChild, text = element.textContent;
              const words = [...new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }).segment(text)]
                .filter(part => part.isWordLike).map(part => {
                  const range = document.createRange(); range.setStart(node, part.index); range.setEnd(node, part.index + part.segment.length);
                  return { text: part.segment, lines: [...new Set([...range.getClientRects()].map(rect => Math.round(rect.top)))] };
                });
              return { width: innerWidth, titleWidth: box.width, documentWidth: document.documentElement.scrollWidth,
                title: text, words, splitWords: words.filter(word => word.lines.length > 1) };
            });
            assert.ok(entry.galaxy.narrow320.titleWidth >= 280, '320px Galaxy header must provide full title width');
            assert.ok(entry.galaxy.narrow320.documentWidth <= 323, '320px Galaxy page must not overflow horizontally');
            assert.deepEqual(entry.galaxy.narrow320.splitWords, [], 'Galaxy title words must not break into isolated letters');
            await capture('galaxy-narrow-320');
            await page.setViewportSize(profile.viewport); await settle(page);
          }
          entry.checks.push('actual-guest-galaxy-map-all10-region-titles-and-read-only-station-dialogs');
        } else if (view.startsWith('card-')) {
          await page.locator('[data-card-ready]').waitFor();
          if (profile.name === 'portrait') {
            await page.waitForFunction(() => typeof window.localizationQA.exportCard === 'function');
            setPhase(entry, `${view}/export-png`);
            const exported = await page.evaluate(() => window.localizationQA.exportCard());
            setPhase(entry, view);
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
        } else if (view === 'cloaked') {
          await page.locator('[data-qa-cloaked-label]').waitFor();
          entry.phaseLabel = await page.locator('[data-qa-cloaked-label]').evaluate(async element => {
            const { translate } = await import('/src/i18n.ts');
            const expected = translate(window.localizationQA.locale, 'PHASED');
            const style = getComputedStyle(element, '::before'), box = element.getBoundingClientRect();
            const content = style.content;
            return { source: 'PHASED', value: element.dataset.phaseLabel, expected, content,
              localized: element.dataset.phaseLabel === expected && (content.includes(expected) || content === 'attr(data-phase-label)'),
              usesActualProductionCss: element.classList.contains('cryptoid-cloaked') && style.position === 'absolute'
                && Number.parseFloat(style.maxWidth) === 160 && style.overflowWrap === 'anywhere',
              language: document.documentElement.lang, width: Number.parseFloat(style.width), height: Number.parseFloat(style.height),
              font: style.font, fontSize: Number.parseFloat(style.fontSize), maxWidth: style.maxWidth,
              parentBounds: { top: box.top, bottom: box.bottom, left: box.left, right: box.right } };
          });
          assert.equal(entry.phaseLabel.localized, true); assert.equal(entry.phaseLabel.usesActualProductionCss, true);
          assert.equal(entry.phaseLabel.language, documentLanguage(locale));
          assert.ok(entry.phaseLabel.width > 0 && entry.phaseLabel.width <= 160 && entry.phaseLabel.height > 0);
          assert.ok(entry.phaseLabel.fontSize >= 12);
          entry.checks.push('actual-cloaked-pseudo-label-localized');
        } else if (view.startsWith('legal-')) {
          await page.locator('.legal-document-content').waitFor();
          const key = view === 'legal-privacy' ? 'privacy' : network === 'testnet' ? 'testnetTerms' : 'mainnetTerms';
          assert.equal(await page.locator('.legal-document-content > *').count(), legalSources.documents[key].length);
          assert.equal(await page.locator('.legal-document-content').getAttribute('lang'), documentLanguage(locale));
          entry.checks.push(`${key}-all-paragraphs`);
          if (view === 'legal-terms') await verifyTermsInput(page, profile, locale, entry, capture);
        } else if (view === 'ship') {
          await page.locator('.ship-one-screen').waitFor();
          for (const stage of [1, 2, 3]) {
            await clickControl(page, page.locator('.ship-version-tabs button').nth(stage - 1), entry);
            await page.locator(`.ship-one-screen[data-stage="${stage}"]`).waitFor();
            await page.locator('.ship-configuration-details').evaluate(node => { node.open = true; });
            await capture(`ship-stage-${stage}`);
            await scanScrollAreas(page, `ship-stage-${stage}`, entry, capture);
          }
          entry.checks.push('all-three-ship-stages-and-expanded-details');
        } else if (view === 'settings') {
          for (const section of ['language', 'controls', 'audio', 'display']) {
            if (section !== 'language') {
              await clickControl(page, page.locator('.mobile-settings-back'), entry);
              await clickControl(page, page.locator(`[aria-controls="localization-settings-${section}"]`), entry);
            }
            await page.locator(`#localization-settings-${section}`).waitFor();
            await capture(`settings-${section}`);
            await scanScrollAreas(page, `settings-${section}`, entry, capture);
          }
          entry.checks.push('all-four-settings-sections');
        } else if (view === 'admin-receipts') {
          await verifyAdminReceipts({ page, network, entry, capture, scanScrollAreas, phase: value => setPhase(entry, value) });
        } else if (view === 'admin-checks') {
          await verifyAdminAudio({ page, network, profile, entry, capture, scanScrollAreas, phase: value => setPhase(entry, value) });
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
        if (!['admin-receipts', 'admin-checks'].includes(view)) {
          await capture(view);
          await scanScrollAreas(page, view, entry, capture);
        }
        entry.timings.push({ phase: view, elapsedMs: Date.now() - viewStarted });
      }
      assert.deepEqual(adminBrowserEvidenceErrors(entry, { network, profile }), [], 'Complete actual AdminPage observations');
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
    }, { diagnose: async () => {
      if (!page) return;
      entry.failures = await page.evaluate(() => window.localizationQA?.failures() ?? []).catch(() => []);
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
    }, cleanup: async () => {
      entry.networkSafety = context?.localizationSafety ?? { blockedWrites: [], unexpectedApi: [] };
      await closeContext(context);
    } });
    entry.lifecycle = lifecycle;
    entry.passed = entry.passed && lifecycle.passed;
    entry.elapsedMs = Date.now() - caseStarted; save();
    console.log(`${network} ${engine} ${profile.name} ${locale}: ${entry.passed ? 'PASS' : 'FAIL'}`);
  }
  // Failure injection affects only synthetic browser requests, never repository files or a live account.
  await browserScope('negative-collection-unavailable-and-retry', null, async scope => {
    scope.setPhase('collection-unavailable-and-retry');
    const failedContext = await contextFor('fr-FR', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const failedPage = await failedContext.newPage();
    await failedContext.route('**/collection-lore/fr.json', route => route.abort('failed'));
    await boot(failedPage); await failedPage.evaluate(() => window.localizationQA.setView('card-boss'));
    await failedPage.getByRole('alert').waitFor();
    assert.ok((await failedPage.evaluate(() => window.localizationQA.failures())).some(failure => failure.source === 'collection-lore/fr'));
    assert.equal(await failedPage.locator('[data-card-ready]').count(), 0);
    await failedContext.unroute('**/collection-lore/fr.json');
    await clickControl(failedPage, failedPage.getByRole('alert').getByRole('button'));
    await failedPage.locator('[data-card-ready]').waitFor();
    report.negativeTests.push({ name: 'collection-file-unavailable-no-English-fallback-and-retry', passed: true });
    await closeContext(failedContext);
  });
  await browserScope('negative-traditional-Chinese', null, async scope => {
    scope.setPhase('traditional-Chinese-fallback');
    const traditional = await contextFor('zh-Hant-TW', { viewport: { width: 390, height: 844 } });
    const traditionalPage = await traditional.newPage(); await boot(traditionalPage);
    assert.equal(await traditionalPage.evaluate(() => window.localizationQA.locale), 'en');
    assert.equal(await traditionalPage.evaluate(() => document.documentElement.lang), 'en');
    report.negativeTests.push({ name: 'traditional-Chinese-is-not-Simplified-support', passed: true });
    await closeContext(traditional);
  });
  report.productionWebFontMetricsVerified = report.cases.length === report.expectedCases
    && report.cases.every(entry => entry.fonts?.length === 4 && entry.fonts.every(font => font.loaded));
  report.originalFontEvidenceErrors = originalFontEvidenceErrors(report.originalFontAssets, report.originalFontStylesheets);
  report.passed = report.errors.length === 0 && report.originalFontFailures.length === 0
    && report.originalFontEvidenceErrors.length === 0 && report.productionWebFontMetricsVerified;
  report.profileMatrixPassed = !smoke && Boolean(profileFilter) && report.passed;
  report.all19LanguageMatrixPassed = !smoke && !profileFilter && report.passed;
} catch (error) {
  report.errors.push({ infrastructure: String(error) }); save();
  console.error(JSON.stringify({ event: 'localization-browser-infrastructure-failure', mode: report.mode, error: String(error) }));
  if (error instanceof BrowserHostTimeout) process.exit(1);
}
finally {
  try { await withBrowserHostDeadline(() => server?.close(), 10000, 'Vite server close'); }
  catch (error) {
    report.passed = report.profileMatrixPassed = report.all19LanguageMatrixPassed = false;
    report.errors.push({ infrastructure: String(error) }); save(); process.exit(1);
  }
  // Closing additional contexts may deliver a final asynchronous page/font
  // failure. A previously computed pass must never survive that late evidence.
  report.originalFontEvidenceErrors = originalFontEvidenceErrors(report.originalFontAssets, report.originalFontStylesheets);
  report.passed = report.passed && report.errors.length === 0 && report.originalFontFailures.length === 0
    && report.originalFontEvidenceErrors.length === 0 && report.cases.every(entry => entry.passed && entry.pageErrors.length === 0 && entry.failures.length === 0);
  report.profileMatrixPassed = !smoke && Boolean(profileFilter) && report.passed;
  report.all19LanguageMatrixPassed = !smoke && !profileFilter && report.passed;
  report.elapsedMs = Date.now() - reportStarted; save();
}
console.log(JSON.stringify({ network, engine, mode: report.mode, passed: report.passed, all19LanguageMatrixPassed: report.all19LanguageMatrixPassed, cases: report.cases.length, expectedCases: report.expectedCases, failures: report.errors.length }));
if (!report.passed) process.exitCode = 1;
