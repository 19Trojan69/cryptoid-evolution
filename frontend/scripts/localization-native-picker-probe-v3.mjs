/** Isolated follow-up: exact real input/font helpers and reversible glyph diagnosis. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { nativeDialogClick, inspectNativeDialogTarget, requireNativeDialogTarget } from './localization-browser-input.mjs';
import { createOriginalFontCache, loadRegisteredProductionFonts, originalFontUrl } from './localization-browser-fonts.mjs';
import { productionFontSpecs } from './localization-browser-aggregate.mjs';

const engine = process.env.CRYPTOID_DIAGNOSTIC_ENGINE || 'chromium';
assert.ok(['chromium', 'webkit'].includes(engine), 'Unsupported diagnostic engine');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.resolve(process.env.CRYPTOID_PICKER_DIAGNOSTIC_OUTPUT || `localization-results/native-picker-v3/${engine}`);
fs.mkdirSync(output, { recursive: true });
const profiles = [
  { name: 'desktop', viewport: { width: 1365, height: 900 }, isMobile: false, hasTouch: false },
  { name: 'portrait-control', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: 'landscape-control', viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
];
const sourceFiles = ['scripts/localization-browser-input.mjs', 'scripts/localization-browser-fonts.mjs',
  'scripts/localization-native-picker-probe-v3.mjs', 'scripts/fixtures/localization-browser.tsx',
  'src/components/LanguagePicker.tsx', 'src/pages/GameGuide.tsx', 'src/index.css'];
const started = Date.now();
const report = { schemaVersion: 2, kind: 'actual-language-picker-and-glyph-diagnostic-v3', engine,
  sourceCommit: process.env.GITHUB_SHA || null, startedAt: new Date(started).toISOString(), network: 'mainnet',
  appSource: 'existing safe localization-browser fixture', profiles, cases: [], errors: [],
  productionPayments: false, productionDatabaseWrites: false, physicalDevice: false, releaseAcceptance: false,
  forcedClicks: false, productionSourceFilesModified: false, originalFontAssets: [], originalFontFailures: [],
  temporaryDiagnosticStyles: 'Real Guide ::before suppression and one desktop modal/scene CSS property at a time are isolated, measured and restored. Altered phases are diagnostic comparisons, never release layout acceptance.',
  expectedPickerSelections: 6, expectedOverlayNegativeControls: 3, syntheticGlyphControlWidth: 90,
  diagnosticCompleted: false,
  sourceFiles: sourceFiles.map(file => { const bytes = fs.readFileSync(path.join(root, file));
    return { path: `frontend/${file}`, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }; }),
};
const save = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n');
save();
let server, browser, origin;
const serveOriginalFont = createOriginalFontCache(report.originalFontAssets, report.originalFontFailures);
const frames = page => page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve)); });
const registeredFontSnapshot = page => page.evaluate(() => ({ status: document.fonts.status,
  faces: [...document.fonts].map(face => ({ family: face.family, weight: face.weight, status: face.status })) }));
async function closeContext(context, entry) {
  try {
    await serveOriginalFont.drain();
    for (const page of context.pages()) if (!page.isClosed()) await page.evaluate(async () => {
      let timer;
      try { await Promise.race([document.fonts.ready, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('FontFaceSet did not settle before diagnostic context close')), 35000);
      })]); } finally { clearTimeout(timer); }
    });
    await serveOriginalFont.drain();
    entry.localizationFailures = [];
    for (const page of context.pages()) if (!page.isClosed()) {
      entry.localizationFailures.push(...await page.evaluate(() => window.localizationQA?.failures() ?? []));
    }
  } finally { await context.close(); }
}
async function capture(page, entry, name) {
  const relative = `${entry.profile.name}/${name}.png`, destination = path.join(output, relative);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  await page.screenshot({ path: destination, animations: 'disabled' }); entry.screenshots.push(relative);
}
const pickerSnapshot = (page, phase, targetLocale = 'de') => page.evaluate(({ phase, targetLocale }) => {
  const dialog = document.querySelector('dialog.language-picker');
  const option = document.querySelector(`.language-picker-options > button[lang="${targetLocale}"]`);
  const styles = element => {
    if (!element) return null;
    const s = getComputedStyle(element), b = element.getBoundingClientRect();
    return { tag: element.tagName, id: element.id, class: element.className,
      rect: { x: b.x, y: b.y, width: b.width, height: b.height, right: b.right, bottom: b.bottom },
      position: s.position, zIndex: s.zIndex, display: s.display, visibility: s.visibility, opacity: s.opacity,
      pointerEvents: s.pointerEvents, overflow: s.overflow, top: s.top, bottom: s.bottom,
      transform: s.transform, clipPath: s.clipPath, contain: s.contain, isolation: s.isolation,
      overlay: s.getPropertyValue('overlay'), willChange: s.willChange, inert: element.inert ?? null };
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
}, { phase, targetLocale });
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
    { id: 'visible-glyphs-with-original-decoration', text: 'NFTs', width: 90, nowrap: false, expectedFullyVisible: true },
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
      return { content: style.content, display: style.display, position: style.position, opacity: style.opacity, visibility: style.visibility,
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

// Runs on the actual control and captures glyph ranges separately from decorations.
function inspectActualButton(element) {
  const rect = value => ({ left: value.left, right: value.right, top: value.top, bottom: value.bottom,
    width: value.width, height: value.height });
  const box = element.getBoundingClientRect(), style = getComputedStyle(element);
  const contentBounds = { left: box.left + element.clientLeft, top: box.top + element.clientTop,
    right: box.left + element.clientLeft + element.clientWidth, bottom: box.top + element.clientTop + element.clientHeight };
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), glyphRects = [];
  let node;
  while ((node = walker.nextNode())) {
    if (!node.textContent.trim()) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    for (const box of range.getClientRects()) glyphRects.push(rect(box));
  }
  const pseudo = name => { const s = getComputedStyle(element, name);
    return Object.fromEntries(['content', 'display', 'position', 'opacity', 'visibility', 'top', 'bottom', 'left', 'right',
      'width', 'height', 'transform', 'pointerEvents', 'clipPath'].map(key => [key, s[key]])); };
  return { text: element.textContent.trim(), className: element.className, rect: rect(box), contentBounds,
    clientWidth: element.clientWidth, clientHeight: element.clientHeight,
    scrollWidth: element.scrollWidth, scrollHeight: element.scrollHeight, glyphRects,
    allGlyphRectsInside: glyphRects.length > 0 && glyphRects.every(g => g.left >= contentBounds.left - 1
      && g.right <= contentBounds.right + 1 && g.top >= contentBounds.top - 1 && g.bottom <= contentBounds.bottom + 1),
    before: pseudo('::before'), after: pseudo('::after'), font: style.font,
    hovered: element.matches(':hover'), documentScroll: { x: scrollX, y: scrollY } };
}
async function settleButton(locator) {
  await locator.evaluate(async element => {
    let timer;
    try {
      const animations = element.getAnimations({ subtree: true }).filter(animation =>
        Number.isFinite(animation.effect?.getComputedTiming().endTime));
      await Promise.race([Promise.all(animations.map(animation => animation.finished.catch(() => {}))),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Diagnostic button transition did not settle')), 2000); })]);
      for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    } finally { clearTimeout(timer); }
  });
}
async function actualGuideDecorationProbe(page, entry) {
  await page.evaluate(() => { window.localizationQA.choose('en'); window.localizationQA.setView('guide'); });
  await page.waitForFunction(() => window.localizationQA.locale === 'en' && window.localizationQA.view === 'guide');
  await page.locator('.guide-panel-content').waitFor(); await frames(page);
  const result = { actualGameGuide: true, profile: entry.profile, locale: 'en', controls: [],
    temporaryStylesRemoved: false, sourceStylesUnchanged: true, layoutAcceptanceFromSuppressedPhase: false };
  entry.actualGuideDecoration = result;
  for (const [kind, selector] of [['topic', '.guide-topics > .guide-topic'], ['related-action', '.guide-related > .button']]) {
    const locator = page.locator(selector).filter({ hasText: /^NFTs$/ });
    assert.equal(await locator.count(), 1, `Exactly one actual ${kind} NFTs control is required`);
    assert.equal(await locator.evaluate(element => Boolean(element.closest('dialog[open]'))), false);
    if (kind === 'topic' && !await locator.isVisible()) {
      const row = { kind, selector, painted: false, measuredAsVisibleButton: false,
        reason: 'The real responsive CSS uses the visible native topic select at this viewport.',
        state: await locator.evaluate(element => ({
          buttonDisplay: getComputedStyle(element).display,
          topicsDisplay: getComputedStyle(element.closest('.guide-topics')).display,
          width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height,
        })) };
      result.controls.push(row);
      assert.equal(row.state.topicsDisplay, 'none', 'Only the actual responsive hidden topic bar may use its visible alternative');
      const alternative = page.locator('.guide-topic-picker select');
      assert.equal(await alternative.isVisible(), true, 'The responsive topic select must actually be visible');
      assert.equal(await alternative.locator('option[value="nfts"]').textContent(), 'NFTs');
      row.visibleAlternative = await alternative.evaluate(element => ({
        tag: element.tagName, value: element.value, display: getComputedStyle(element).display,
        rect: { width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height },
        nftOption: [...element.options].find(option => option.value === 'nfts')?.textContent,
      }));
      continue;
    }
    // GameGuide is a normal role=dialog panel, not a showModal/top-layer dialog.
    // This operation is solely for the independent decoration measurement.
    await locator.scrollIntoViewIfNeeded(); await page.mouse.move(0, 0); await settleButton(locator);
    const row = { kind, selector, snapshots: [] }; result.controls.push(row);
    row.snapshots.push({ phase: 'original-at-rest', state: await locator.evaluate(inspectActualButton) });
    const box = await locator.boundingBox();
    assert.ok(box && box.width > 0 && box.height > 0);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    row.snapshots.push({ phase: 'original-immediately-hovered', state: await locator.evaluate(inspectActualButton) });
    await settleButton(locator);
    row.snapshots.push({ phase: 'original-hover-settled', state: await locator.evaluate(inspectActualButton) });
    await page.mouse.move(0, 0); await settleButton(locator);
    row.snapshots.push({ phase: 'original-after-hover-settled', state: await locator.evaluate(inspectActualButton) });
    await capture(page, entry, `actual-guide-${kind}-original`);
    const marker = `native-glyph-causal-${kind}`;
    const priorAttribute = await locator.getAttribute('data-native-glyph-causal');
    try {
      await locator.evaluate((element, marker) => {
        element.setAttribute('data-native-glyph-causal', marker);
        const style = document.createElement('style'); style.id = marker;
        style.textContent = `[data-native-glyph-causal="${marker}"]::before { display: none !important; }`;
        document.head.append(style);
      }, marker);
      await settleButton(locator);
      row.snapshots.push({ phase: 'diagnostic-only-before-suppressed-not-a-layout-pass', state: await locator.evaluate(inspectActualButton) });
    } finally {
      await locator.evaluate((element, { marker, priorAttribute }) => {
        document.getElementById(marker)?.remove();
        if (priorAttribute === null) element.removeAttribute('data-native-glyph-causal');
        else element.setAttribute('data-native-glyph-causal', priorAttribute);
      }, { marker, priorAttribute });
    }
    await settleButton(locator);
    const restored = await locator.evaluate(inspectActualButton);
    row.snapshots.push({ phase: 'original-style-restored', state: restored });
    const before = row.snapshots.find(s => s.phase === 'original-after-hover-settled').state;
    const suppressed = row.snapshots.find(s => s.phase.startsWith('diagnostic-only')).state;
    row.restorationVerified = restored.before.display === before.before.display
      && restored.before.content === before.before.content && restored.scrollHeight === before.scrollHeight
      && Math.abs(restored.rect.height - before.rect.height) <= 1
      && await locator.getAttribute('data-native-glyph-causal') === priorAttribute;
    assert.equal(row.restorationVerified, true, 'Original real control must be restored');
    row.observedScrollHeightChangeWhenBeforeSuppressed = before.scrollHeight - suppressed.scrollHeight;
    row.originalGlyphsFullyInside = before.allGlyphRectsInside;
  }
  result.temporaryStylesRemoved = await page.evaluate(() => !document.querySelector('style[id^="native-glyph-causal-"]')
    && !document.querySelector('[data-native-glyph-causal]'));
  assert.equal(result.temporaryStylesRemoved, true);
  await capture(page, entry, 'actual-guide-restored');
  return result;
}
async function overlayNegativeControl(page, entry, option) {
  const result = { actualModal: true, intendedTarget: 'de', rejectionObserved: false, actualTargetClicks: 0 };
  entry.overlayNegativeControl = result;
  result.unobscuredPreparation = await option.evaluate(inspectNativeDialogTarget, { scroll: true });
  await frames(page);
  result.unobscuredTarget = await option.evaluate(inspectNativeDialogTarget);
  requireNativeDialogTarget(result.unobscuredTarget);
  await option.evaluate(element => {
    const box = element.getBoundingClientRect(), dialog = element.closest('dialog');
    window.nativeBlockedOptionClicks = 0;
    element.addEventListener('click', () => { window.nativeBlockedOptionClicks++; }, { once: true });
    const overlay = document.createElement('div'); overlay.id = 'native-picker-target-blocker';
    overlay.style.cssText = `position:fixed;left:${box.left-2}px;top:${box.top-2}px;width:${box.width+4}px;height:${box.height+4}px;background:rgba(180,0,0,.25);z-index:2147483647;pointer-events:auto`;
    dialog.append(overlay);
  });
  try {
    await frames(page); result.before = await pickerSnapshot(page, 'real-overlay-before-helper', 'de');
    assert.equal(result.before.hitWithinOption, false, 'The real overlay must actually obscure the target');
    try { await nativeDialogClick(page, option); }
    catch (error) { result.error = String(error); result.rejectionObserved = result.error.includes('Pointer target is obscured'); }
    result.actualTargetClicks = await page.evaluate(() => window.nativeBlockedOptionClicks);
    result.localeUnchanged = await page.evaluate(() => window.localizationQA.locale === 'en');
    assert.equal(result.rejectionObserved, true, 'Obscured targets must be rejected');
    assert.equal(result.actualTargetClicks, 0, 'No real click may hit the obscured intended target');
    assert.equal(result.localeUnchanged, true);
  } finally { await page.evaluate(() => document.getElementById('native-picker-target-blocker')?.remove()); }
  result.overlayRemoved = await page.evaluate(() => !document.getElementById('native-picker-target-blocker'));
  assert.equal(result.overlayRemoved, true); await frames(page);
}

// One reversible CSS property per fresh context. These comparisons are not
// release acceptance, and no obscured target is clicked to make a case pass.
async function desktopModalVariantProbe() {
  const variants = [
    { name: 'unchanged-control-before', css: null },
    { name: 'dialog-explicit-z-index', css: 'dialog.language-picker { z-index: 2147483647 !important; }' },
    { name: 'dialog-transform-translateZ', css: 'dialog.language-picker { transform: translateZ(0) !important; }' },
    { name: 'dialog-isolation', css: 'dialog.language-picker { isolation: isolate !important; }' },
    { name: 'scene-isolation-auto', css: '.cinematic-scene { isolation: auto !important; }' },
    { name: 'unchanged-control-after', css: null },
  ];
  const comparison = { expectedCases: variants.length, cases: [], productionCssChangeAuthorized: false,
    comparisonOnly: true, stableObservationRequirement: 'Six consecutive measured frame states plus a later 250ms state before any screenshot; separate immediately-before, immediately-after and four-frame-after screenshot states must also satisfy the same hit/geometry contract, followed by the native helper fresh checks.' };
  report.desktopModalComparison = comparison;
  for (const variant of variants) {
    const entry = { variant, profile: { name: `desktop-${variant.name}`, viewport: { width: 1365, height: 900 },
      isMobile: false, hasTouch: false }, timeline: [], screenshots: [], pageErrors: [],
      networkSafety: { blockedWrites: [], unexpectedApi: [] }, blockedExternalRequests: [],
      nativeClickAttempted: false, nativeClickSucceeded: false, diagnosticObservationCompleted: false };
    comparison.cases.push(entry);
    const context = await browser.newContext({ ...entry.profile, locale: 'en-GB', reducedMotion: 'reduce', deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      localStorage.setItem('cryptoid-story-briefings', 'off'); localStorage.setItem('cryptoid_home_music', 'off');
      localStorage.setItem('cryptoid_music_volume', '0'); localStorage.setItem('cryptoid_effects_volume', '0');
    });
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (!['GET', 'HEAD'].includes(request.method())) {
        entry.networkSafety.blockedWrites.push({ method: request.method(), path: url.pathname }); return route.abort('blockedbyclient');
      }
      if (url.origin === origin) {
        if (/^\/api(?:\/|$)/.test(url.pathname)) { entry.networkSafety.unexpectedApi.push(url.pathname); return route.abort('blockedbyclient'); }
        return route.continue();
      }
      if (['data:', 'blob:'].includes(url.protocol)) return route.continue();
      if (request.method() === 'GET' && originalFontUrl(url.href)) return serveOriginalFont(route);
      entry.blockedExternalRequests.push({ method: request.method(), origin: url.origin, path: url.pathname });
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage(); page.on('pageerror', error => entry.pageErrors.push(error.message));
    const styleId = 'isolated-native-dialog-variant';
    try {
      await page.goto(`${origin}/scripts/fixtures/localization-browser.html?network=mainnet`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.localizationQA), undefined, { timeout: 60000 });
      await page.locator('.cinematic-home-content').waitFor();
      entry.fonts = await page.evaluate(loadRegisteredProductionFonts, { requested: productionFontSpecs });
      await page.bringToFront(); await page.evaluate(() => window.localizationQA.openLanguage());
      await page.locator('.language-picker[open]').waitFor();
      const option = page.locator('.language-picker-options > button[lang="de"]');
      entry.beforeVariant = await pickerSnapshot(page, 'real-dialog-before-single-property-override', 'de');
      entry.sceneBeforeVariant = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('.cinematic-scene'));
        return { isolation: style.isolation, transform: style.transform, zIndex: style.zIndex,
          contain: style.contain, willChange: style.willChange, overlay: style.getPropertyValue('overlay') };
      });
      if (variant.css) await page.evaluate(({ id, css }) => {
        const style = document.createElement('style'); style.id = id; style.textContent = css; document.head.append(style);
      }, { id: styleId, css: variant.css });
      entry.immediateSnapshot = await pickerSnapshot(page, 'variant-immediately-after-open', 'de');
      for (let frame = 0; frame <= 10; frame++) {
        if (frame) await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
        const state = await option.evaluate(inspectNativeDialogTarget);
        const painting = await page.evaluate(() => {
          const animations = element => {
            const all = element?.getAnimations({ subtree: true }) ?? [];
            return { count: all.length, sampleLimit: 20, sample: all.slice(0, 20).map(animation => ({
              type: animation.constructor.name, playState: animation.playState, currentTime: String(animation.currentTime),
              name: animation.animationName ?? null, transitionProperty: animation.transitionProperty ?? null,
              target: animation.effect?.target?.tagName ?? null,
              targetClass: String(animation.effect?.target?.className ?? ''),
              duration: String(animation.effect?.getTiming().duration), iterations: String(animation.effect?.getTiming().iterations),
            })) };
          };
          const inspect = selector => {
            const element = document.querySelector(selector); if (!element) return null;
            const style = getComputedStyle(element);
            return { position: style.position, zIndex: style.zIndex, transform: style.transform, isolation: style.isolation,
              contain: style.contain, willChange: style.willChange, opacity: style.opacity, display: style.display,
              overlay: style.getPropertyValue('overlay'), animations: animations(element) };
          };
          return { at: performance.now(), supportsOverlayAuto: CSS.supports('overlay', 'auto'),
            dialog: inspect('dialog.language-picker'), scene: inspect('.cinematic-scene') };
        });
        entry.timeline.push({ frame, state, painting });
      }
      await page.waitForTimeout(250);
      entry.after250ms = await option.evaluate(inspectNativeDialogTarget);
      const observations = [...entry.timeline.slice(-6).map(item => item.state), entry.after250ms];
      const initialDocument = entry.timeline[0].state.documentBefore;
      const referenceRect = observations[0].target;
      const stableState = state => state.modal && state.open && state.visible
        && state.fullyVisible && state.hitWithinTarget && !state.disabled
        && state.documentBefore.x === initialDocument.x && state.documentBefore.y === initialDocument.y
        && state.documentAfter.x === initialDocument.x && state.documentAfter.y === initialDocument.y
        && Boolean(referenceRect)
        && ['left', 'right', 'top', 'bottom', 'width', 'height'].every(key => Math.abs(state.target[key] - referenceRect[key]) <= .1);
      entry.stableHitTestBeforeAnyScreenshot = observations.every(stableState);
      entry.screenshotStates = [{ phase: 'immediately-before-screenshot', state: await option.evaluate(inspectNativeDialogTarget) }];
      await capture(page, entry, 'after-stable-observation-before-any-click');
      entry.screenshotStates.push({ phase: 'immediately-after-animations-disabled-screenshot', state: await option.evaluate(inspectNativeDialogTarget) });
      await frames(page);
      entry.screenshotStates.push({ phase: 'four-frames-after-screenshot', state: await option.evaluate(inspectNativeDialogTarget) });
      entry.stableHitTestAfterScreenshot = entry.screenshotStates.every(item => stableState(item.state));
      entry.stableHitTest = entry.stableHitTestBeforeAnyScreenshot && entry.stableHitTestAfterScreenshot;
      if (entry.stableHitTest) {
        entry.nativeClickAttempted = true;
        entry.nativePointer = await nativeDialogClick(page, option);
        await page.waitForFunction(() => window.localizationQA.locale === 'de' && document.documentElement.lang === 'de',
          undefined, { timeout: 3000 });
        await page.locator('.language-picker[open]').waitFor({ state: 'detached' });
        entry.storedPreference = await page.evaluate(() => localStorage.getItem('cryptoid_language'));
        assert.equal(entry.storedPreference, 'de'); entry.nativeClickSucceeded = true;
        await capture(page, entry, 'after-actual-native-click');
      } else {
        entry.clickWithheldReason = 'The unchanged strict hit-test contract did not remain satisfied; no native/forced/DOM click was sent.';
      }
      entry.diagnosticObservationCompleted = true;
    } catch (error) {
      entry.error = String(error); await capture(page, entry, 'failure').catch(() => {});
    } finally {
      try {
        await page.evaluate(id => document.getElementById(id)?.remove(), styleId);
        entry.temporaryStyleRemoved = await page.evaluate(id => !document.getElementById(id), styleId);
      } catch (error) { entry.restorationError = String(error); }
      try { await closeContext(context, entry); }
      catch (error) { entry.closeError = String(error); }
      entry.validObservation = entry.diagnosticObservationCompleted && entry.temporaryStyleRemoved
        && !entry.error && !entry.closeError && !entry.restorationError
        && entry.pageErrors.length === 0 && entry.localizationFailures?.length === 0
        && entry.networkSafety.blockedWrites.length === 0 && entry.networkSafety.unexpectedApi.length === 0;
      save();
    }
  }
  comparison.observationsComplete = comparison.cases.length === comparison.expectedCases
    && comparison.cases.every(entry => entry.validObservation);
  comparison.variantsWithStableHitAndActualClick = comparison.cases.filter(entry => entry.validObservation
    && entry.stableHitTest && entry.nativeClickSucceeded).map(entry => entry.variant.name);
  comparison.limits = 'A candidate CSS property is only a measured comparison here. No production stylesheet has been changed, and this is not an all-language or physical-Safari acceptance.';
}

try {
  server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await ({ chromium, webkit })[engine].launch({ headless: true });
  report.browserVersion = browser.version();
  for (const profile of profiles) {
    const entry = { profile, snapshots: [], selections: [], fontRequests: [], pageErrors: [], screenshots: [],
      networkSafety: { blockedWrites: [], unexpectedApi: [] }, blockedExternalRequests: [] };
    report.cases.push(entry);
    const context = await browser.newContext({ ...profile, locale: 'en-GB', reducedMotion: 'reduce', deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      localStorage.setItem('cryptoid-story-briefings', 'off'); localStorage.setItem('cryptoid_home_music', 'off');
      localStorage.setItem('cryptoid_music_volume', '0'); localStorage.setItem('cryptoid_effects_volume', '0');
    });
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (!['GET', 'HEAD'].includes(request.method())) { entry.networkSafety.blockedWrites.push({ method: request.method(), path: url.pathname }); return route.abort('blockedbyclient'); }
      if (url.origin === origin) {
        if (/^\/api(?:\/|$)/.test(url.pathname)) { entry.networkSafety.unexpectedApi.push(url.pathname); return route.abort('blockedbyclient'); }
        return route.continue();
      }
      if (['data:', 'blob:'].includes(url.protocol)) return route.continue();
      if (request.method() === 'GET' && originalFontUrl(url.href)) return serveOriginalFont(route);
      entry.blockedExternalRequests.push({ method: request.method(), origin: url.origin, path: url.pathname });
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage(); page.on('pageerror', error => entry.pageErrors.push(error.message));
    for (const event of ['request', 'requestfinished', 'requestfailed']) page.on(event, request => {
      if (originalFontUrl(request.url())) entry.fontRequests.push({ event, url: request.url(), at: Date.now(),
        ...(event === 'requestfailed' ? { error: request.failure()?.errorText } : {}) });
    });
    try {
      await page.goto(`${origin}/scripts/fixtures/localization-browser.html?network=mainnet`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.localizationQA), undefined, { timeout: 60000 });
      await page.locator('.cinematic-home-content').waitFor();
      entry.fontsBeforeActualHelper = await registeredFontSnapshot(page);
      entry.fonts = await page.evaluate(loadRegisteredProductionFonts, { requested: productionFontSpecs });
      assert.equal(entry.fonts.length, 4); assert.ok(entry.fonts.every(font => font.loaded && font.registered && font.faceCount > 0));
      entry.fontsAfterActualHelper = await registeredFontSnapshot(page);
      await page.bringToFront();
      for (const locale of ['de', 'vi']) {
        await page.evaluate(() => window.localizationQA.openLanguage());
        await page.locator('.language-picker[open]').waitFor();
        assert.equal(await page.locator('.language-picker-options > button[lang]').count(), 19);
        const option = page.locator(`.language-picker-options > button[lang="${locale}"]`);
        const selection = { locale, snapshots: [], passed: false }; entry.selections.push(selection);
        selection.snapshots.push(await pickerSnapshot(page, 'immediately-after-open', locale));
        if (locale === 'de') await overlayNegativeControl(page, entry, option);
        await capture(page, entry, `${locale}-before-native-helper`);
        selection.snapshots.push(await pickerSnapshot(page, 'before-native-helper', locale));
        selection.nativePointer = await nativeDialogClick(page, option);
        await page.waitForFunction(locale => window.localizationQA.locale === locale && document.documentElement.lang === locale,
          locale, { timeout: 3000 });
        await page.locator('.language-picker[open]').waitFor({ state: 'detached' });
        selection.storedPreference = await page.evaluate(() => localStorage.getItem('cryptoid_language'));
        assert.equal(selection.storedPreference, locale);
        selection.snapshots.push(await pickerSnapshot(page, 'after-actual-native-click', locale));
        selection.passed = true; await capture(page, entry, `${locale}-after-native-helper`);
      }
      entry.glyphGeometryControls = await inspectGlyphControls(page);
      assert.equal(entry.glyphGeometryControls.glyphControlsBehavedAsExpected, true);
      if (profile.name === 'landscape-control') await actualGuideDecorationProbe(page, entry);
      entry.localizationFailures = await page.evaluate(() => window.localizationQA.failures());
      assert.deepEqual(entry.localizationFailures, []); assert.deepEqual(entry.pageErrors, []);
      assert.deepEqual(entry.networkSafety, { blockedWrites: [], unexpectedApi: [] });
      entry.passed = true;
    } catch (error) {
      entry.error = String(error); entry.passed = false;
      report.errors.push({ profile: profile.name, error: String(error) });
      await capture(page, entry, 'failure').catch(() => {});
    } finally {
      try { await closeContext(context, entry); }
      catch (error) { entry.closeError = String(error); report.errors.push({ profile: profile.name, phase: 'context-drain', error: String(error) }); }
      save();
    }
  }
  report.pickerSelectionsPassed = report.cases.flatMap(entry => entry.selections).filter(selection => selection.passed).length;
  report.overlayNegativeControlsPassed = report.cases.filter(entry => entry.overlayNegativeControl?.rejectionObserved
    && entry.overlayNegativeControl.actualTargetClicks === 0 && entry.overlayNegativeControl.overlayRemoved).length;
  await desktopModalVariantProbe();
  report.diagnosticCompleted = report.cases.length === profiles.length && report.cases.every(entry => entry.passed
    && entry.pageErrors.length === 0 && entry.networkSafety.blockedWrites.length === 0
    && entry.networkSafety.unexpectedApi.length === 0 && entry.localizationFailures?.length === 0)
    && report.desktopModalComparison.observationsComplete === true
    && report.errors.length === 0 && report.originalFontFailures.length === 0
    && report.pickerSelectionsPassed === report.expectedPickerSelections
    && report.overlayNegativeControlsPassed === report.expectedOverlayNegativeControls;
} catch (error) { report.errors.push({ infrastructure: String(error) }); }
finally { await browser?.close(); await server?.close(); report.elapsedMs = Date.now() - started; save(); }
console.log(JSON.stringify({ engine, diagnosticCompleted: report.diagnosticCompleted,
  pickerSelectionsPassed: report.pickerSelectionsPassed, overlayNegativeControlsPassed: report.overlayNegativeControlsPassed,
  originalFontFailures: report.originalFontFailures.length, releaseAcceptance: false }));
if (!report.diagnosticCompleted) process.exitCode = 1;
