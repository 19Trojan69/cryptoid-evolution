/**
 * Isolated capability diagnostic. It never imports the app or changes release gates.
 * The only assigned scroll offset is the explicitly recorded starting position.
 * Every measured movement afterwards comes from Playwright's native keyboard API.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium, webkit } from 'playwright';

const engine = process.env.CRYPTOID_DIAGNOSTIC_ENGINE || 'chromium';
if (!['chromium', 'webkit'].includes(engine)) throw Error('Unsupported diagnostic engine');
const output = path.resolve(process.env.CRYPTOID_DIAGNOSTIC_OUTPUT || `localization-results/native-keyboard/${engine}`);
fs.mkdirSync(output, { recursive: true });
const profiles = [
  { name: 'portrait-size-desktop-input', viewport: { width: 390, height: 844 } },
  { name: 'landscape-size-desktop-input', viewport: { width: 844, height: 390 } },
  { name: 'desktop-input', viewport: { width: 1365, height: 900 } },
];
const keys = [
  { key: 'Home', expected: 'start' }, { key: 'End', expected: 'end' },
  { key: 'Control+Home', expected: 'start' }, { key: 'Control+End', expected: 'end' },
  { key: 'Meta+Home', expected: 'start' }, { key: 'Meta+End', expected: 'end' },
  { key: 'PageUp', expected: 'backward' }, { key: 'PageDown', expected: 'forward' },
  // WebKit advertises a macOS-style platform in the affected CI contexts.
  { key: 'Meta+ArrowUp', expected: 'start' }, { key: 'Meta+ArrowDown', expected: 'end' },
  { key: 'ArrowUp', expected: 'backward' }, { key: 'ArrowDown', expected: 'forward' },
];
const sequences = [{ key: 'PageUp', expected: 'start' }, { key: 'PageDown', expected: 'end' }];
const started = Date.now();
const report = {
  schemaVersion: 1, kind: 'native-keyboard-capability-diagnostic', engine,
  sourceCommit: process.env.GITHUB_SHA || null, startedAt: new Date(started).toISOString(),
  nodeVersion: process.version, hostPlatform: process.platform,
  appLoaded: false, productionPayments: false, productionDatabaseWrites: false,
  physicalKeyboard: false, physicalDevice: false, releaseAcceptance: false,
  scrollAssignmentScope: 'Reset to exactly 1000px before each independent case only; no assignment is used to satisfy a keyboard result.',
  profiles, expectedCases: profiles.length * (keys.length + sequences.length), cases: [],
  blockedNetworkRequests: [], errors: [], diagnosticCompleted: false,
};
const save = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n');
save();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  report.errors.push({ signal, error: 'Diagnostic interrupted' }); save(); process.exit(signal === 'SIGINT' ? 130 : 143);
});
let browser;
const snapshot = page => page.evaluate(() => {
  const control = document.getElementById('native-scroll-control');
  return {
    top: control.scrollTop, maximum: control.scrollHeight - control.clientHeight,
    height: control.clientHeight, contentHeight: control.scrollHeight,
    focused: document.activeElement === control, activeElement: document.activeElement?.tagName,
    documentTop: document.scrollingElement?.scrollTop ?? null,
    documentMaximum: document.scrollingElement ? document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight : null,
    visibilityState: document.visibilityState, hasFocus: document.hasFocus(),
  };
});
// A bounded observation interval, not an attempt to force the desired endpoint.
// Record one stable offset after at least 250 ms and four consecutive RAF frames.
const observe = page => page.evaluate(async () => {
  const control = document.getElementById('native-scroll-control');
  const started = performance.now(), samples = [];
  let previous = NaN, stable = 0;
  while (performance.now() - started < 2000) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const top = control.scrollTop, elapsedMs = performance.now() - started;
    samples.push({ elapsedMs: Math.round(elapsedMs * 100) / 100, top, documentTop: document.scrollingElement?.scrollTop ?? null });
    stable = Math.abs(top - previous) < .1 ? stable + 1 : 0;
    previous = top;
    if (elapsedMs >= 250 && stable >= 4) break;
  }
  return { elapsedMs: performance.now() - started, samples };
});
const reaches = (state, expectation, initial) => expectation === 'start' ? state.top <= 3
  : expectation === 'end' ? state.top >= state.maximum - 3
  : expectation === 'forward' ? state.top > initial.top + 2
  : state.top < initial.top - 2;

try {
  browser = await ({ chromium, webkit })[engine].launch({ headless: true });
  report.browserVersion = browser.version();
  for (const profile of profiles) {
    const context = await browser.newContext({ viewport: profile.viewport, isMobile: false, hasTouch: false,
      deviceScaleFactor: 1, locale: 'en-GB', reducedMotion: 'reduce' });
    await context.route('**/*', route => {
      report.blockedNetworkRequests.push({ method: route.request().method(), url: route.request().url() });
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    page.on('pageerror', error => report.errors.push({ profile: profile.name, error: error.message }));
    try {
      await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;scroll-behavior:auto}body{padding:8px;font:16px/20px sans-serif}#native-scroll-control{height:160px;width:240px;overflow:auto;scroll-behavior:auto;outline:1px solid #000}#native-scroll-content{height:4000px}</style></head><body><div id="native-scroll-control" tabindex="0"><div id="native-scroll-content">0</div></div></body></html>', { waitUntil: 'load' });
      await page.bringToFront();
      const environment = await page.evaluate(() => ({ userAgent: navigator.userAgent, platform: navigator.platform,
        language: navigator.language, maxTouchPoints: navigator.maxTouchPoints, width: innerWidth, height: innerHeight,
        reducedMotion: matchMedia('(prefers-reduced-motion:reduce)').matches,
        coarsePointer: matchMedia('(pointer:coarse)').matches, hover: matchMedia('(hover:hover)').matches }));
      await page.evaluate(() => {
        window.nativeKeyboardEvents = []; window.nativeScrollEvents = [];
        for (const type of ['keydown', 'keypress', 'keyup']) document.addEventListener(type, event => {
          queueMicrotask(() => window.nativeKeyboardEvents.push({ type, key: event.key, code: event.code,
            keyCode: event.keyCode, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey,
            altKey: event.altKey, repeat: event.repeat, trusted: event.isTrusted, defaultPrevented: event.defaultPrevented,
            targetId: event.target?.id ?? null, activeId: document.activeElement?.id ?? null }));
        }, { capture: true });
        document.getElementById('native-scroll-control').addEventListener('scroll', event => {
          window.nativeScrollEvents.push({ at: performance.now(), top: event.target.scrollTop, trusted: event.isTrusted });
        });
      });
      for (const specification of [...keys.map(x => ({ ...x, repeated: false })), ...sequences.map(x => ({ ...x, repeated: true }))]) {
        const item = { profile: { ...profile, isMobile: false, hasTouch: false }, environment, key: specification.key,
          expected: specification.expected, repeated: specification.repeated, initialScrollAssignment: 1000,
          presses: [], observations: [], expectedMovementObserved: false };
        report.cases.push(item);
        try {
          await page.locator('#native-scroll-control').focus();
          await page.locator('#native-scroll-control').evaluate(control => { control.scrollTop = 1000; });
          await observe(page);
          item.before = await snapshot(page);
          if (Math.abs(item.before.top - 1000) > 1 || !item.before.focused)
            throw Error('Starting position/focus not established');
          await page.evaluate(() => { window.nativeKeyboardEvents = []; window.nativeScrollEvents = []; });
          for (let index = 0; index < (specification.repeated ? 40 : 1); index++) {
            await page.keyboard.press(specification.key);
            item.presses.push(specification.key);
            item.observations.push(await observe(page));
            item.after = await snapshot(page);
            if (reaches(item.after, specification.expected, item.before)) break;
            if (specification.repeated && index > 0 && item.observations.at(-1).samples.at(-1)?.top === item.observations.at(-2).samples.at(-1)?.top) break;
          }
          item.expectedMovementObserved = reaches(item.after, specification.expected, item.before);
          item.events = await page.evaluate(() => ({ keyboard: window.nativeKeyboardEvents, scroll: window.nativeScrollEvents }));
          item.satisfiedBy = item.expectedMovementObserved ? 'native-keyboard-observed-scroll' : null;
          item.scope = specification.repeated ? 'Repeated native PageUp/PageDown, at most40 presses' : 'One native keyboard press';
        } catch (error) {
          item.error = String(error); report.errors.push({ profile: profile.name, key: specification.key, repeated: specification.repeated, error: String(error) });
        }
        save();
      }
    } finally { await context.close(); }
  }
  report.diagnosticCompleted = report.cases.length === report.expectedCases && report.errors.length === 0 && report.blockedNetworkRequests.length === 0;
} catch (error) { report.errors.push({ infrastructure: String(error) }); }
finally {
  await browser?.close();
  report.elapsedMs = Date.now() - started;
  report.nativeCapabilities = report.cases.map(c => ({ profile: c.profile.name, key: c.key, repeated: c.repeated,
    expected: c.expected, observed: c.expectedMovementObserved, before: c.before?.top, after: c.after?.top,
    maximum: c.after?.maximum, presses: c.presses.length, error: c.error ?? null }));
  save();
}
console.log(JSON.stringify({ diagnosticCompleted: report.diagnosticCompleted, engine, cases: report.cases.length,
  expectedCases: report.expectedCases, errors: report.errors.length, releaseAcceptance: false }));
if (!report.diagnosticCompleted) process.exitCode = 1;
