/** Observe the original fullscreen lifecycle; never disable it or simulate its outcome. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { nativeDialogClick, inspectNativeDialogTarget } from './localization-browser-input.mjs';
import { createOriginalFontCache, loadRegisteredProductionFonts, originalFontUrl } from './localization-browser-fonts.mjs';
import { openProductionLanguagePicker, closeProductionLanguageSettings } from './localization-browser-language-route.mjs';
import { productionFontSpecs } from './localization-browser-aggregate.mjs';

const engine = process.env.CRYPTOID_DIAGNOSTIC_ENGINE || 'chromium';
assert.ok(['chromium', 'webkit'].includes(engine));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.resolve(process.env.CRYPTOID_PICKER_DIAGNOSTIC_OUTPUT || `localization-results/native-picker-v4/${engine}`);
fs.mkdirSync(output, { recursive: true });
const report = { schemaVersion: 4, kind: 'cold-start-original-fullscreen-and-production-language-route-diagnostic', engine,
  sourceCommit: process.env.GITHUB_SHA || null, startedAt: new Date().toISOString(), cases: [], errors: [],
  network: 'mainnet', fixtureOnly: true, productionPayments: false, productionDatabaseWrites: false,
  productionCssChanged: false, fullscreenBlockedOrStubbed: false, clockChanged: false, forcedClicks: false,
  retriesOrWarmupCases: false, releaseAcceptance: false, physicalDevice: false, diagnosticCompleted: false,
  expectedCases: 2, caseOrder: ['external-qa-control', 'actual-production-settings-route'],
  coldStartScope: 'Each case launches its own browser, context, original-font cache and Vite server with a separate temporary dependency cache. No case is retried.',
  instrumentation: 'Original fullscreen functions, returned promises, timers and clearTimeout are delegated unchanged. Only observations are added.',
  sourceFiles: ['scripts/localization-native-picker-probe-v4.mjs', 'scripts/localization-browser-input.mjs',
    'scripts/localization-browser-fonts.mjs', 'scripts/localization-browser-language-route.mjs',
    'scripts/fixtures/localization-browser.tsx', 'src/pages/CinematicHome.tsx', 'src/pages/gameFullscreen.ts',
    'src/pages/Shop.tsx', 'src/components/LanguagePicker.tsx'].map(file => {
    const bytes = fs.readFileSync(path.join(root, file));
    return { path: `frontend/${file}`, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }),
};
const save = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n');
save();

function installFullscreenObservation() {
  const identity = element => element ? { tag: element.tagName, id: element.id, className: String(element.className) } : null;
  const fullscreen = () => identity(document.fullscreenElement || document.webkitFullscreenElement || document.webkitCurrentFullScreenElement);
  const stamp = () => ({ at: performance.now(), epochMs: performance.timeOrigin + performance.now(), timeOrigin: performance.timeOrigin });
  const state = () => ({ ...stamp(), fullscreenElement: fullscreen(), fullscreenEnabled: document.fullscreenEnabled ?? null,
    homePaused: document.querySelector('.landing-shell[data-home-paused]')?.getAttribute('data-home-paused') ?? null,
    modalCount: document.querySelectorAll('dialog.language-picker[open]').length,
    userActivation: navigator.userActivation ? { isActive: navigator.userActivation.isActive, hasBeenActive: navigator.userActivation.hasBeenActive } : null,
    fontStatus: document.fonts.status, viewport: { width: innerWidth, height: innerHeight } });
  const probe = window.nativeFullscreenProbe = { installedAt: stamp(), methods: [], requests: [], promises: [], events: [], timers: [],
    homePausedChanges: [], fontEvents: [], phases: [], state, recordPhase: phase => { const row = { phase, ...state() }; probe.phases.push(row); return row; } };
  for (const name of ['requestFullscreen', 'webkitRequestFullscreen', 'webkitRequestFullScreen']) {
    let owner = document.documentElement ?? HTMLElement.prototype;
    while (owner && !Object.prototype.hasOwnProperty.call(owner, name)) owner = Object.getPrototypeOf(owner);
    const descriptor = owner && Object.getOwnPropertyDescriptor(owner, name);
    const original = descriptor?.value;
    if (typeof original !== 'function') { probe.methods.push({ name, observed: false, reason: 'not present' }); continue; }
    try {
      Object.defineProperty(owner, name, { ...descriptor, value: function (...args) {
        const id = probe.requests.length;
        probe.requests.push({ id, method: name, target: identity(this), ...state(), delegatedOriginal: true });
        let returned;
        try { returned = Reflect.apply(original, this, args); }
        catch (error) { probe.promises.push({ id, outcome: 'synchronous-throw', error: String(error), ...state() }); throw error; }
        if (returned && typeof returned.then === 'function') {
          // The exact original promise is returned to the app; these observers
          // do not settle, replace, retry, or suppress its native operation.
          returned.then(() => probe.promises.push({ id, outcome: 'resolved', ...state() }),
            error => probe.promises.push({ id, outcome: 'rejected', error: String(error), ...state() }));
        } else probe.promises.push({ id, outcome: 'non-promise-return', ...state() });
        return returned;
      } });
      probe.methods.push({ name, observed: true, originalArgumentsAndReturnPreserved: true });
    } catch (error) { probe.methods.push({ name, observed: false, error: String(error) }); }
  }
  for (const type of ['fullscreenchange', 'webkitfullscreenchange', 'fullscreenerror', 'webkitfullscreenerror'])
    document.addEventListener(type, () => probe.events.push({ type, ...state() }));
  const originalSetTimeout = window.setTimeout, originalClearTimeout = window.clearTimeout;
  const observedHandles = new Map();
  window.setTimeout = function (callback, delay, ...args) {
    const originalHandle = Reflect.apply(originalSetTimeout, this, [callback, delay, ...args]);
    if (Number(delay) === 3000 && typeof callback === 'function'
      && Function.prototype.toString.call(callback).includes('requestGameFullscreen')) {
      const row = { handle: String(originalHandle), callbackMarker: 'requestGameFullscreen', delay: Number(delay),
        ...state(), expectedAt: performance.now() + Number(delay), delegatedCallbackUnchanged: true, clearedAt: null };
      probe.timers.push(row); observedHandles.set(originalHandle, row);
    }
    return originalHandle;
  };
  window.clearTimeout = function (handle) {
    const row = observedHandles.get(handle);
    if (row && row.clearedAt === null) { row.clearedAt = performance.now(); row.clearState = state(); }
    return Reflect.apply(originalClearTimeout, this, [handle]);
  };
  let previousPaused;
  const observer = new MutationObserver(() => {
    const paused = document.querySelector('.landing-shell[data-home-paused]')?.getAttribute('data-home-paused') ?? null;
    if (paused !== previousPaused) { previousPaused = paused; probe.homePausedChanges.push(state()); }
  });
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-home-paused'] });
  for (const type of ['loading', 'loadingdone', 'loadingerror']) document.fonts.addEventListener(type, event => {
    probe.fontEvents.push({ type, ...state(), faces: event.fontfaces?.map(face => ({ family: face.family, weight: face.weight, status: face.status })) ?? [] });
  });
  localStorage.setItem('cryptoid-story-briefings', 'off'); localStorage.setItem('cryptoid_home_music', 'off');
  localStorage.setItem('cryptoid_music_volume', '0'); localStorage.setItem('cryptoid_effects_volume', '0');
}
const observation = page => page.evaluate(() => {
  const probe = window.nativeFullscreenProbe;
  return { ...probe.state(), methods: probe.methods, requests: probe.requests, promises: probe.promises, events: probe.events,
    timers: probe.timers, homePausedChanges: probe.homePausedChanges, fontEvents: probe.fontEvents, phases: probe.phases,
    fontFaces: [...document.fonts].map(face => ({ family: face.family, weight: face.weight, status: face.status })) };
});
const checkpoint = (page, phase) => page.evaluate(phase => window.nativeFullscreenProbe.recordPhase(phase), phase);
async function sample(page, option, phase) {
  return { phase, browser: await page.evaluate(() => window.nativeFullscreenProbe.state()),
    target: await option.evaluate(inspectNativeDialogTarget) };
}
async function capture(page, entry, name) {
  const rel = `${entry.name}/${name}.png`; fs.mkdirSync(path.dirname(path.join(output, rel)), { recursive: true });
  // Keep original animation behavior. No image is used to make an input pass.
  await page.screenshot({ path: path.join(output, rel), animations: 'allow' }); entry.screenshots.push(rel);
}
async function closeContext(context, serveOriginalFont, entry) {
  try {
    await serveOriginalFont.drain();
    for (const page of context.pages()) if (!page.isClosed()) await page.evaluate(async () => {
      let timer;
      try { await Promise.race([document.fonts.ready, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('FontFaceSet did not settle before close')), 35000);
      })]); } finally { clearTimeout(timer); }
    });
    await serveOriginalFont.drain();
    entry.localizationFailures = [];
    for (const page of context.pages()) if (!page.isClosed()) {
      entry.localizationFailures.push(...await page.evaluate(() => window.localizationQA?.failures() ?? []));
      entry.finalObservation = await observation(page);
    }
  } finally { await context.close(); }
}

for (const name of report.caseOrder) {
  const entry = { name, coldBrowser: true, coldContext: true, coldFontCache: true, freshViteCache: true,
    profile: { viewport: { width: 1365, height: 900 }, isMobile: false, hasTouch: false },
    screenshots: [], assetEvents: [], pageErrors: [], timeline: [], selections: [],
    originalFontAssets: [], originalFontFailures: [], networkSafety: { blockedWrites: [], unexpectedApi: [] },
    blockedExternalRequests: [], diagnosticObservationCompleted: false };
  report.cases.push(entry); save();
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-fullscreen-cold-vite-'));
  const serveOriginalFont = createOriginalFontCache(entry.originalFontAssets, entry.originalFontFailures);
  let server, browser, context, page;
  try {
    entry.viteStartedAt = new Date().toISOString();
    server = await createServer({ root, cacheDir, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
    await server.listen(); const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    entry.viteListeningAt = new Date().toISOString();
    browser = await ({ chromium, webkit })[engine].launch({ headless: true }); entry.browserVersion = browser.version();
    context = await browser.newContext({ ...entry.profile, locale: 'en-GB', reducedMotion: 'reduce', deviceScaleFactor: 1 });
    await context.addInitScript(installFullscreenObservation);
    await context.route('**/*', route => {
      const request = route.request(), address = new URL(request.url());
      if (!['GET', 'HEAD'].includes(request.method())) {
        entry.networkSafety.blockedWrites.push({ method: request.method(), path: address.pathname }); return route.abort('blockedbyclient');
      }
      if (address.origin === origin) {
        if (/^\/api(?:\/|$)/.test(address.pathname)) { entry.networkSafety.unexpectedApi.push(address.pathname); return route.abort('blockedbyclient'); }
        return route.continue();
      }
      if (['data:', 'blob:'].includes(address.protocol)) return route.continue();
      if (request.method() === 'GET' && originalFontUrl(address.href)) return serveOriginalFont(route);
      entry.blockedExternalRequests.push({ method: request.method(), origin: address.origin, path: address.pathname });
      return route.abort('blockedbyclient');
    });
    page = await context.newPage(); page.on('pageerror', error => entry.pageErrors.push(error.message));
    const ids = new WeakMap(); let nextId = 0;
    for (const event of ['request', 'requestfinished', 'requestfailed']) page.on(event, request => {
      const address = new URL(request.url());
      if (!['document', 'stylesheet', 'script', 'font', 'image'].includes(request.resourceType())) return;
      if (!ids.has(request)) ids.set(request, nextId++);
      entry.assetEvents.push({ id: ids.get(request), event, epochMs: Date.now(), type: request.resourceType(),
        origin: address.origin === origin ? 'local-fixture' : address.origin, path: address.pathname,
        ...(event === 'requestfailed' ? { error: request.failure()?.errorText } : {}) });
    });
    entry.navigationStartedAt = new Date().toISOString();
    await page.goto(`${origin}/scripts/fixtures/localization-browser.html?network=mainnet`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.localizationQA), undefined, { timeout: 60000 });
    await page.locator('.cinematic-home-content').waitFor();
    await page.waitForFunction(() => window.nativeFullscreenProbe.timers.length > 0, undefined, { timeout: 3000 });
    await page.bringToFront();
    entry.beforeActions = await checkpoint(page, 'home-visible-original-timer-observed-before-any-font-wait');
    assert.equal(entry.beforeActions.homePaused, 'false');
    const initial = await observation(page); entry.initialTimer = initial.timers[0];
    assert.equal(initial.methods.some(method => method.observed), true, 'At least one actual native fullscreen method must be observable');
    if (name === 'external-qa-control') {
      await page.evaluate(() => window.localizationQA.openLanguage());
      await page.locator('dialog.language-picker[open]').waitFor();
      entry.route = { route: 'external-fixture-QA.openLanguage', actualProductionControls: false };
    } else entry.route = await openProductionLanguagePicker(page);
    entry.modalOpened = await checkpoint(page, 'first-language-picker-open');
    entry.openedBeforeOriginalDeadline = entry.modalOpened.at < entry.initialTimer.expectedAt;
    const modalObservation = await observation(page);
    entry.originalTimerAtModalOpen = modalObservation.timers.find(timer =>
      timer.handle === entry.initialTimer.handle && timer.at === entry.initialTimer.at);
    const cancelledTimer = entry.originalTimerAtModalOpen;
    entry.originalTimerCancelledBeforeDeadline = Number.isFinite(cancelledTimer?.clearedAt)
      && cancelledTimer.clearedAt >= entry.initialTimer.at
      && cancelledTimer.clearedAt < entry.initialTimer.expectedAt
      && cancelledTimer.clearState?.homePaused === 'true';
    entry.timingPreconditionSatisfied = name === 'external-qa-control'
      ? entry.openedBeforeOriginalDeadline : entry.originalTimerCancelledBeforeDeadline;
    assert.equal(entry.timingPreconditionSatisfied, true, name === 'external-qa-control'
      ? 'The external control modal must open before the unchanged original timer deadline'
      : 'The actual route must cancel that original timer before its deadline while home is paused');
    const option = page.locator('.language-picker-options > button[lang="de"]');
    entry.timeline.push(await sample(page, option, 'first-modal-before-any-font-wait'));
    const observeUntil = Math.max(entry.initialTimer.expectedAt + 750, entry.modalOpened.at + 3500);
    entry.requiredObserveUntil = observeUntil;
    while (await page.evaluate(() => performance.now()) < observeUntil) {
      await page.waitForTimeout(100); entry.timeline.push(await sample(page, option, 'original-time-passes-no-readiness-or-style-intervention'));
    }
    entry.afterDeadline = await checkpoint(page, 'original-deadline-and-3500ms-modal-observation-complete');
    entry.beforeFontWait = await observation(page);
    entry.fonts = await page.evaluate(loadRegisteredProductionFonts, { requested: productionFontSpecs });
    entry.afterFontWait = await observation(page);
    entry.timeline.push(await sample(page, option, 'after-observing-deadline-then-font-readiness'));
    await capture(page, entry, 'after-original-timer-observation');
    const select = async locale => {
      const selection = { locale, attempted: true, passed: false }; entry.selections.push(selection);
      try {
        selection.nativePointer = await nativeDialogClick(page, page.locator(`.language-picker-options > button[lang="${locale}"]`));
        await page.waitForFunction(locale => window.localizationQA.locale === locale && document.documentElement.lang === locale,
          locale, { timeout: 3000 });
        await page.locator('dialog.language-picker[open]').waitFor({ state: 'detached' });
        selection.preference = await page.evaluate(() => localStorage.getItem('cryptoid_language'));
        assert.equal(selection.preference, locale); selection.passed = true;
      } catch (error) { selection.error = String(error); }
      selection.after = await checkpoint(page, `selection-${locale}-finished`);
      return selection;
    };
    const german = await select('de');
    if (german.passed) {
      if (name === 'actual-production-settings-route') {
        entry.firstSettingsClose = await closeProductionLanguageSettings(page);
        entry.secondRoute = await openProductionLanguagePicker(page);
      } else {
        await page.evaluate(() => window.localizationQA.openLanguage()); await page.locator('dialog.language-picker[open]').waitFor();
      }
      entry.secondModalOpened = await checkpoint(page, 'second-language-picker-open');
      const secondOption = page.locator('.language-picker-options > button[lang="vi"]');
      entry.secondTargetPreparation = await secondOption.evaluate(inspectNativeDialogTarget, { scroll: true });
      assert.deepEqual(entry.secondTargetPreparation.documentAfter, entry.secondTargetPreparation.documentBefore,
        'The distant VI option may use only its native inner dialog scroll range');
      // The actual settings route remains paused across another full timer interval.
      const secondUntil = entry.secondModalOpened.at + 3500; entry.secondTimeline = [];
      while (await page.evaluate(() => performance.now()) < secondUntil) {
        await page.waitForTimeout(100); entry.secondTimeline.push(await sample(page, secondOption, 'second-real-language-selection-interval'));
      }
      entry.secondTimeline.push(await sample(page, secondOption, 'second-real-language-selection-deadline-endpoint'));
      entry.secondFonts = await page.evaluate(loadRegisteredProductionFonts, { requested: productionFontSpecs });
      const vietnamese = await select('vi');
      if (vietnamese.passed && name === 'actual-production-settings-route') entry.finalSettingsClose = await closeProductionLanguageSettings(page);
      await capture(page, entry, 'after-actual-selection-sequence');
    }
    entry.endOfMeasurement = await checkpoint(page, 'measurement-complete-before-context-drain');
    entry.diagnosticObservationCompleted = true;
  } catch (error) { entry.error = String(error); await capture(page, entry, 'failure').catch(() => {}); }
  finally {
    try { if (context) await closeContext(context, serveOriginalFont, entry); }
    catch (error) { entry.closeError = String(error); }
    await browser?.close(); await server?.close(); fs.rmSync(cacheDir, { recursive: true, force: true });
    const observed = entry.finalObservation;
    const modalStart = entry.modalOpened?.at, modalEnd = entry.afterDeadline?.at;
    const scopedRequests = observed?.requests.filter(item => item.at >= modalStart && item.at <= modalEnd) ?? [];
    const transitionSamples = entry.timeline.filter(item => item.browser.fullscreenElement);
    const early = entry.timeline[0];
    const firstLoss = entry.timeline.find(item => item.target.hitWithinTarget === false);
    const originalTimerAtEnd = observed?.timers.find(timer => timer.handle === entry.initialTimer?.handle && timer.at === entry.initialTimer?.at);
    entry.comparison = { originalTimer: entry.initialTimer, originalTimerAtEnd, modalOpenedAt: modalStart, observedThrough: modalEnd,
      openedBeforeDeadline: entry.openedBeforeOriginalDeadline ?? false,
      originalTimerCancelledBeforeDeadline: entry.originalTimerCancelledBeforeDeadline ?? false,
      timingPreconditionSatisfied: entry.timingPreconditionSatisfied ?? false, requestsWhileFirstModalHeld: scopedRequests,
      fullscreenObservedWhileFirstModalHeld: transitionSamples.length > 0,
      initiallyHittable: early?.target.hitWithinTarget ?? false, firstTargetLoss: firstLoss ?? null,
      homePausedWhileFirstModalHeld: entry.timeline.map(item => item.browser.homePaused),
      diagnosticRequestsWereDelegatedUnchanged: observed?.requests.every(item => item.delegatedOriginal === true) ?? false };
    entry.validObservation = entry.diagnosticObservationCompleted && entry.timingPreconditionSatisfied === true
      && !entry.error && !entry.closeError && entry.pageErrors.length === 0 && entry.originalFontFailures.length === 0
      && entry.localizationFailures?.length === 0 && entry.networkSafety.blockedWrites.length === 0 && entry.networkSafety.unexpectedApi.length === 0;
    if (!entry.validObservation) report.errors.push({ case: name, error: entry.error ?? entry.closeError ?? 'Incomplete timing, native-font, runtime or safety evidence' });
    save();
  }
}
const control = report.cases[0], actual = report.cases[1];
report.actualProductionSecondHoldVerified = Boolean(actual?.secondTimeline?.length)
  && actual.secondTimeline.at(-1).browser.at >= actual.secondModalOpened.at + 3500
  && actual.secondTimeline.every(item => item.browser.homePaused === 'true'
    && item.target.modal && item.target.open && item.target.visible && item.target.fullyVisible && item.target.hitWithinTarget);
report.actualProductionRouteVerified = actual?.validObservation && actual.route?.actualProductionControls === true
  && actual.route.quickAccessPaused && actual.route.systemMenuPaused && actual.route.pickerPaused
  && actual.comparison.originalTimerAtEnd?.clearedAt !== null
  && actual.comparison.originalTimerAtEnd?.clearedAt < actual.initialTimer.expectedAt
  && actual.comparison.originalTimerAtEnd?.clearState?.homePaused === 'true'
  && actual.comparison.requestsWhileFirstModalHeld.length === 0
  && actual.timeline.every(item => item.browser.homePaused === 'true' && item.target.hitWithinTarget)
  && actual.selections.length === 2 && actual.selections.every(item => item.passed)
  && report.actualProductionSecondHoldVerified === true
  && actual.firstSettingsClose?.actualCloseControl === true && actual.firstSettingsClose?.systemMenuClosed === true
  && actual.firstSettingsClose?.homePaused === false && actual.finalSettingsClose?.actualCloseControl === true
  && actual.finalSettingsClose?.homePaused === false
  && actual.finalSettingsClose?.systemMenuClosed === true;
report.externalFixtureFullscreenInterferenceObserved = control?.validObservation && control.comparison.initiallyHittable
  && control.comparison.requestsWhileFirstModalHeld.length > 0 && control.comparison.fullscreenObservedWhileFirstModalHeld
  && Boolean(control.comparison.firstTargetLoss)
  && control.timeline.every(item => item.browser.homePaused === 'false');
report.diagnosticCompleted = report.cases.length === report.expectedCases && report.errors.length === 0
  && report.cases.every(entry => entry.validObservation) && report.actualProductionRouteVerified === true;
report.interpretationLimits = 'A host may reject the original external-control fullscreen request. Its unchanged native outcome is reported, not manufactured. Only the actual production route can establish its paused lifecycle; this is not the 114-case language matrix.';
save();
console.log(JSON.stringify({ engine, diagnosticCompleted: report.diagnosticCompleted,
  actualProductionRouteVerified: report.actualProductionRouteVerified,
  externalFixtureFullscreenInterferenceObserved: report.externalFixtureFullscreenInterferenceObserved,
  releaseAcceptance: false }));
if (!report.diagnosticCompleted) process.exitCode = 1;
