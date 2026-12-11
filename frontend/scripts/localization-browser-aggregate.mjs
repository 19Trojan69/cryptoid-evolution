import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { supportedLocaleCodes, documentLanguage } from '../src/locales/config.ts';
import { requireStandaloneViewportEvidence, requireStandaloneReachability } from './localization-browser-wrapper-scope.mjs';
import { originalFontEvidenceErrors } from './localization-browser-fonts.mjs';
import { adminBrowserEvidenceErrors } from './localization-browser-admin.mjs';
import { requireProductionLanguageRoute } from './localization-browser-language-route.mjs';
import { contentVisibilityControlName, requireContentVisibilityEvidence } from './localization-browser-content-visibility.mjs';
import { requireCompletedScrollScan } from './localization-browser-scroll.mjs';
import { requireNativeWheelEvidence } from './localization-browser-native-scroll.mjs';
import { galaxyClippingControlName, requireGalaxyClippingEvidence } from './localization-browser-galaxy-controls.mjs';

export const browserEngines = Object.freeze(['chromium', 'webkit']);
export const browserViewportProfiles = Object.freeze([
  Object.freeze({ name: 'portrait', viewport: Object.freeze({ width: 390, height: 844 }), isMobile: true, hasTouch: true }),
  Object.freeze({ name: 'landscape', viewport: Object.freeze({ width: 844, height: 390 }), isMobile: true, hasTouch: true }),
  Object.freeze({ name: 'desktop', viewport: Object.freeze({ width: 1365, height: 900 }), isMobile: false, hasTouch: false }),
]);
export const browserProfiles = Object.freeze(browserViewportProfiles.map(profile => profile.name));
export const productionFontSpecs = Object.freeze([
  '400 16px "DM Mono"', '600 16px "Oxanium"', '600 16px "Rajdhani"', '400 16px "Space Grotesk"',
]);
const negativeControls = Object.freeze([
  'ancestor-clipping-detected-with-visible-and-native-scroll-positive-controls',
  'aria-hidden-prose-still-fails-with-binary-and-zero-area-label-positive-controls',
  'glyph-clipping-detected-with-empty-pseudo-decoration-positive-control',
  'collection-file-unavailable-no-English-fallback-and-retry',
  'traditional-Chinese-is-not-Simplified-support',
  galaxyClippingControlName,
  contentVisibilityControlName,
]);
const requiredChecks = Object.freeze([
  'first-start-regional-device-language',
  'manual-picker-all19-persistence-and-return-events',
  'actual-shop-settings-route-pauses-home-during-language-selection',
  'actual-guest-hud-and-paused-weapon-drawer',
  'actual-guest-galaxy-map-all10-region-titles-and-read-only-station-dialogs',
  'all-three-ship-stages-and-expanded-details',
  'all-354-nft-texts-loaded-and-14-visual-examples',
  'terms-geometry-and-desktop-native-wheel-keyboard-scopes-verified',
  'actual-cloaked-pseudo-label-localized',
  'all-four-settings-sections',
  'actual-admin-receipts-all-visible-networks-and-fallback-values',
  'both-public-wrapper-pages-localized-including-titles-parameters-controls-and-manual-persistence',
]);
// Reviewed map-only source names. A new or changed region requires its own
// translated live-component evidence instead of silently satisfying this set.
const galaxyRegionSources = Object.freeze([
  'Genesis Sector', 'Violet Expanse', 'Inferno Belt', 'Frozen Frontier', 'Emerald Rift',
  'Golden Dominion', 'Void Abyss', 'Quantum Storm', 'Crimson Dominion', 'Final Singularity',
]);
const standaloneScopeVerified = item => {
  try {
    if (!Array.isArray(item.viewportSamples) || !item.viewportSamples.length) return false;
    for (const sample of item.viewportSamples) {
      if (sample.page !== item.page) return false;
      requireStandaloneViewportEvidence(sample, sample.visibleOuterTextNodes);
    }
    const observed = requireStandaloneReachability(item.viewportSamples);
    return observed.texts.length === item.localizedTexts
      && JSON.stringify(observed) === JSON.stringify(item.reachability)
      && observed.embeddedGameContentVerified === false && observed.nativeOptionPopupVisualClaimed === false;
  } catch { return false; }
};
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exactSet = (actual, expected) => Array.isArray(actual) && actual.length === expected.length
  && new Set(actual).size === actual.length && expected.every(item => actual.includes(item));
const empty = value => Array.isArray(value) && value.length === 0;
const profileMatches = (actual, expected) => record(actual) && record(expected)
  && exactSet(Object.keys(actual), ['name', 'viewport', 'isMobile', 'hasTouch'])
  && actual.name === expected.name && record(actual.viewport)
  && exactSet(Object.keys(actual.viewport), ['width', 'height'])
  && actual.viewport.width === expected.viewport.width && actual.viewport.height === expected.viewport.height
  && actual.isMobile === expected.isMobile && actual.hasTouch === expected.hasTouch;
const fontsVerified = fonts => Array.isArray(fonts)
  && fonts.every(font => record(font) && font.loaded === true && font.registered === true
    && Number.isSafeInteger(font.faceCount) && font.faceCount > 0)
  && exactSet(fonts.map(font => font.font), productionFontSpecs);
const nativeKeysVerified = keys => record(keys) && exactSet(Object.keys(keys), ['home', 'end'])
  && keys.home === 'Home' && keys.end === 'End';
// Bind the native-input claim to the observed keys and scroll positions. A
// boolean pass flag cannot substitute for the actual Home/End evidence.
const nativeKeyStatesVerified = states => Array.isArray(states) && states.length === 2
  && states.every((state, index) => record(state) && state.key === ['Home', 'End'][index]
    && !state.error && state.focused === true && ['auto', 'scroll'].includes(state.overflow)
    && Number.isFinite(state.top) && Number.isFinite(state.height) && Number.isFinite(state.contentHeight)
    && state.height > 0 && state.contentHeight > state.height && state.top >= 0
    && state.top <= state.contentHeight - state.height + 3
    && (index === 0 ? state.top <= 3 : state.top + state.height >= state.contentHeight - 3));
const nativeKeyEventsVerified = events => Array.isArray(events) && events.length === 2
  && events.every((event, index) => record(event) && event.key === ['Home', 'End'][index]
    && event.code === event.key && event.ctrlKey === false && event.defaultPrevented === false);
/** Individual viewport jobs never imply a complete release matrix. */
export function selectBrowserLocales(smoke, requested) {
  if (requested !== undefined && (!smoke || !supportedLocaleCodes.includes(requested)))
    throw new Error('CRYPTOID_BROWSER_SMOKE_LOCALE requires smoke mode and one supported language');
  return smoke ? [requested ?? 'en'] : [...supportedLocaleCodes];
}

export function selectBrowserProfiles(profiles, requested, smoke) {
  if (requested !== undefined && !browserProfiles.includes(requested)) {
    throw new Error('CRYPTOID_BROWSER_PROFILE must be portrait, landscape or desktop');
  }
  if (!Array.isArray(profiles) || !exactSet(profiles.map(profile => profile?.name), browserProfiles)
    || !profiles.every(profile => profileMatches(profile, browserViewportProfiles.find(item => item.name === profile?.name)))) {
    throw new Error('Invalid viewport registry: dimensions and mobile/touch flags must match the shared profiles');
  }
  return requested ? profiles.filter(profile => profile.name === requested)
    : smoke ? profiles.filter(profile => profile.name === 'portrait') : profiles;
}

export function aggregateBrowserReports(reports, options = {}) {
  const { network, sourceCommit } = record(options) ? options : {};
  const errors = [], pairs = new Set(), cases = new Set();
  const check = (ok, message) => { if (!ok) errors.push(message); };
  check(['mainnet', 'testnet'].includes(network), 'Expected network is invalid');
  check(typeof sourceCommit === 'string' && /^[a-f0-9]{40}$/.test(sourceCommit), 'Expected source commit is invalid');
  check(supportedLocaleCodes.length === 19 && new Set(supportedLocaleCodes).size === 19, 'Exactly nineteen supported languages are required');
  check(Array.isArray(reports) && reports.length === 6, 'Exactly six engine/viewport reports are required');
  for (const report of Array.isArray(reports) ? reports : []) {
    if (!record(report)) { check(false, 'Missing or malformed report'); continue; }
    const label = `${report.engine}/${report.profileFilter}`;
    const scoped = (ok, message) => check(ok, `${label}: ${message}`);
    const expectedProfile = browserViewportProfiles.find(profile => profile.name === report.profileFilter);
    scoped(browserEngines.includes(report.engine) && Boolean(expectedProfile), 'Unknown engine or profile');
    scoped(!pairs.has(label), 'Duplicate engine/profile report'); pairs.add(label);
    scoped(report.network === network && report.sourceCommit === sourceCommit, 'Network or source commit mismatch');
    scoped(report.schemaVersion === 2, 'Unsupported or missing report schema');
    scoped(report.mode === 'profile-matrix', 'Smoke or unscoped report cannot satisfy a viewport job');
    scoped(report.passed === true && report.profileMatrixPassed === true, 'Viewport matrix did not pass');
    scoped(report.all19LanguageMatrixPassed === false, 'A single viewport must not claim the complete matrix');
    scoped(empty(report.errors), 'Report contains errors or lacks an explicit empty error list');
    scoped(report.expectedCases === 19 && Array.isArray(report.cases) && report.cases.length === 19, 'Exactly nineteen cases are required');
    scoped(exactSet(report.languages, supportedLocaleCodes) && exactSet(report.supportedLanguages, supportedLocaleCodes), 'Language registry is incomplete or duplicated');
    scoped(Array.isArray(report.profiles) && report.profiles.length === 1
      && profileMatches(report.profiles[0], expectedProfile), 'Profile dimensions or mobile/touch flags mismatch');
    scoped(report.productionWebFontMetricsVerified === true, 'Production font metrics were not verified');
    scoped(empty(report.originalFontFailures), 'Original font fetching failed or lacks explicit verification');
    scoped(empty(report.originalFontEvidenceErrors)
      && originalFontEvidenceErrors(report.originalFontAssets, report.originalFontStylesheets).length === 0,
    'Original CSS bytes, declared font source binding, or safe transport evidence is missing or invalid');
    scoped(report.fixtureOnly === true && report.productionPayments === false && report.productionDatabaseWrites === false, 'Unsafe execution scope');
    scoped(Array.isArray(report.negativeTests) && report.negativeTests.every(item => record(item) && typeof item.name === 'string' && item.passed === true)
      && new Set(report.negativeTests.map(item => item.name)).size === report.negativeTests.length
      && negativeControls.every(name => report.negativeTests.some(item => item.name === name)), 'Required browser negative controls did not pass');
    try { requireContentVisibilityEvidence(report.negativeTests?.find(item => item?.name === contentVisibilityControlName)?.evidence); }
    catch (error) { scoped(false, `Native content-visibility glyph coverage is missing or invalid: ${error.message}`); }
    try { requireGalaxyClippingEvidence(report.negativeTests?.find(item => item?.name === galaxyClippingControlName)?.evidence); }
    catch (error) { scoped(false, `Actual Galaxy clipping controls are missing or invalid: ${error.message}`); }
    const localLanguages = [];
    for (const entry of Array.isArray(report.cases) ? report.cases : []) {
      if (!record(entry)) { scoped(false, 'Missing or malformed case'); continue; }
      const key = `${label}/${entry.locale}`; localLanguages.push(entry.locale);
      scoped(!cases.has(key), `Duplicate case ${entry.locale}`); cases.add(key);
      scoped(supportedLocaleCodes.includes(entry.locale) && entry.profile === report.profileFilter, `Invalid case scope ${entry.locale}`);
      scoped(entry.passed === true && empty(entry.failures) && empty(entry.pageErrors) && !entry.error, `${entry.locale}: failed case, fallback or page error`);
      scoped(empty(entry.networkSafety?.blockedWrites) && empty(entry.networkSafety?.unexpectedApi), `${entry.locale}: network safety not verified`);
      scoped(Array.isArray(entry.transport) && entry.transport.every(request => record(request) && request.method === 'GET'), `${entry.locale}: unsafe or missing synthetic transport audit`);
      scoped(fontsVerified(entry.fonts), `${entry.locale}: production font identities missing, duplicated or unloaded`);
      scoped(Array.isArray(entry.layouts) && entry.layouts.length > 0
        && entry.layouts.every(layout => record(layout) && empty(layout.issues)), `${entry.locale}: layout errors or missing measurements`);
      scoped(Array.isArray(entry.checks) && requiredChecks.every(name => entry.checks.includes(name)), `${entry.locale}: required surface checks missing`);
      for (const error of adminBrowserEvidenceErrors(entry, { network, profile: expectedProfile }))
        scoped(false, `${entry.locale}: ${error}`);
      if (network === 'testnet') scoped(entry.checks?.includes('actual-admin-audio-labels-and-button-glyph-bounds-without-playback'),
        `${entry.locale}: actual audio checks view was not verified`);
      scoped(Array.isArray(entry.languageRoutes) && entry.languageRoutes.length === 3
        && entry.languageRoutes.every(route => {
          try { requireProductionLanguageRoute(route, { viewport: expectedProfile?.viewport }); return true; } catch { return false; }
        }),
      `${entry.locale}: actual settings route, native pointer evidence and home pause lifecycle were not verified`);
      const scrollScans = entry.scrollScans;
      scoped(Array.isArray(scrollScans) && scrollScans.length > 0 && scrollScans.every(record),
        `${entry.locale}: actual scroll coverage is missing`);
      const galaxyScans = Array.isArray(scrollScans) ? scrollScans.filter(scan => record(scan) && scan.view === 'galaxy'
        && typeof scan.measured?.className === 'string' && scan.measured.className.split(/\s+/).includes('galaxy-scroll')) : [];
      scoped(galaxyScans.length === 1, `${entry.locale}: exactly one actual Galaxy scroll container must be completely inspected`);
      if (report.engine === 'chromium') for (const scan of galaxyScans) {
        try { requireNativeWheelEvidence(scan); }
        catch (error) { scoped(false, `${entry.locale}: native Galaxy input evidence is incomplete: ${error.message}`); }
      }
      for (const scan of Array.isArray(scrollScans) ? scrollScans : []) {
        try {
          requireCompletedScrollScan(scan);
          const id = scan.measured.id;
          if (typeof scan.view !== 'string' || !scan.view) throw Error('Scroll view identity is missing');
          for (const sample of scan.samples) {
            const name = `${scan.view}/${id}/${sample.index}`;
            const measurements = entry.layouts?.filter(layout => layout.view === name);
            if (measurements?.length !== 1 || !empty(measurements[0].issues))
              throw Error(`${name}: actual layout measurement is missing, duplicated or failed`);
          }
          const capture = `${scan.view}-${id}-bottom`;
          if (!entry.screenshots?.includes(`${entry.profile}/${entry.locale}/${capture}.png`)
            || !entry.layouts?.some(layout => layout.view === capture && empty(layout.issues)))
            throw Error(`${capture}: completed bottom screenshot/layout evidence is missing`);
        } catch (error) { scoped(false, `${entry.locale}: incomplete scroll coverage: ${error.message}`); }
      }
      const galaxy = entry.galaxy;
      scoped(record(galaxy) && galaxy.actualComponent === true && galaxy.guest === true
        && galaxy.levelButtons === 500 && galaxy.launchesAttempted === 0
        && exactSet(galaxy.stationDialogs, ['stage', 'mini', 'boss', 'trade'])
        && Array.isArray(galaxy.regionTitles)
        && galaxy.regionTitles.every(title => record(title) && typeof title.expected === 'string'
          && title.expected.trim().length > 0 && title.actual === title.expected)
        && exactSet(galaxy.regionTitles.map(title => title.source), galaxyRegionSources),
      `${entry.locale}: actual guest Galaxy map regions or read-only station dialogs are incomplete`);
      if (report.profileFilter === 'portrait') {
        const narrow = galaxy?.narrow320;
        scoped(record(narrow) && narrow.width === 320 && Number.isFinite(narrow.titleWidth) && narrow.titleWidth >= 280
          && Number.isFinite(narrow.documentWidth) && narrow.documentWidth >= 320 && narrow.documentWidth <= 323
          && narrow.contextScope === 'separate-actual-galaxy-viewport' && narrow.levelButtons === 500
          && fontsVerified(narrow.fonts) && empty(narrow.pageErrors) && empty(narrow.localizationFailures)
          && empty(narrow.networkSafety?.blockedWrites) && empty(narrow.networkSafety?.unexpectedApi)
          && empty(narrow.splitWords), `${entry.locale}: 320px Galaxy title width or intact word layout was not verified`);
      }
      const geometry = entry.termsScroll?.geometry;
      const native = entry.termsScroll?.nativeDesktopInput;
      scoped(geometry?.lastParagraphVisible === true && geometry.method === 'native-dom-scroll-position'
        && geometry.userGestureVerified === false, `${entry.locale}: Terms viewport geometry scope is missing or overstated`);
      scoped(record(native) && expectedProfile
        && profileMatches(native.profile, { ...expectedProfile, isMobile: false, hasTouch: false })
        && native.wheelReachedEnd === true && native.keyboardHomeReached === true && native.keyboardEndReached === true
        && native.lastParagraphVisible === true && empty(native.localizationFailures) && empty(native.pageErrors)
        && empty(native.networkSafety?.blockedWrites) && empty(native.networkSafety?.unexpectedApi),
      `${entry.locale}: separate native desktop-input Terms evidence is incomplete or unsafe`);
      const nativeControl = native?.nativeControl;
      scoped(nativeKeysVerified(native?.keys) && nativeKeyStatesVerified(native?.keyboard)
        && nativeKeyEventsVerified(native?.keyboardEvents),
      `${entry.locale}: native Terms Home/End keys, events or observed endpoints are missing or invalid`);
      scoped(record(nativeControl) && expectedProfile
        && profileMatches(nativeControl.profile, { ...expectedProfile, isMobile: false, hasTouch: false })
        && nativeKeysVerified(nativeControl.keys) && nativeControl.home === true && nativeControl.end === true
        && nativeKeyStatesVerified(nativeControl.observations) && nativeKeyEventsVerified(nativeControl.keyboardEvents),
      `${entry.locale}: independent native Home/End control is incomplete or invalid`);
      scoped(entry.phaseLabel?.localized === true && entry.phaseLabel.usesActualProductionCss === true
        && entry.phaseLabel.language === documentLanguage(entry.locale), `${entry.locale}: actual cloaked pseudo-label check is missing`);
      scoped(Array.isArray(entry.standaloneWrappers)
        && entry.standaloneWrappers.every(item => record(item))
        && exactSet(entry.standaloneWrappers.map(item => item.page), ['mobile-layout-check.html', 'galaxy-layout-check.html'])
        && entry.standaloneWrappers.every(item => item.manualPreferenceAndReload === true && item.controls === true
          && item.embeddedFramesSynthetic === true && Number.isInteger(item.localizedTexts) && item.localizedTexts > 0
          && item.localizedTitles === 1 && standaloneScopeVerified(item)), `${entry.locale}: standalone wrapper checks incomplete`);
    }
    scoped(exactSet(localLanguages, supportedLocaleCodes), 'Cases do not cover all nineteen languages exactly once');
  }
  for (const engine of browserEngines) for (const profile of browserProfiles) {
    check(pairs.has(`${engine}/${profile}`), `Missing engine/profile ${engine}/${profile}`);
    for (const locale of supportedLocaleCodes) check(cases.has(`${engine}/${profile}/${locale}`), `Missing case ${engine}/${profile}/${locale}`);
  }
  check(cases.size === 114, 'Exactly 114 unique engine/viewport/language cases are required');
  return { schemaVersion: 1, network, sourceCommit, expectedReports: 6, reports: Array.isArray(reports) ? reports.length : 0,
    expectedCases: 114, uniqueCases: cases.size, engines: browserEngines, profiles: browserViewportProfiles,
    languages: supportedLocaleCodes, passed: errors.length === 0, all19LanguageMatrixPassed: errors.length === 0,
    fixtureOnly: true, physicalIPhone: false, physicalAndroid: false, realPiBrowser: false, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const input = path.resolve(process.argv[2] || 'localization-results/profile-reports');
  const output = path.resolve(process.argv[3] || 'localization-results/browser-aggregate.json');
  const loadingErrors = [], reports = [];
  let reportFiles = [];
  try {
    reportFiles = fs.readdirSync(input, { recursive: true }).filter(name => path.basename(name) === 'results.json').sort();
  } catch (error) { loadingErrors.push(`Report directory cannot be read: ${String(error)}`); }
  for (const file of reportFiles) {
    try { reports.push(JSON.parse(fs.readFileSync(path.join(input, file), 'utf8'))); }
    catch (error) { loadingErrors.push(`${file}: ${String(error)}`); }
  }
  const result = aggregateBrowserReports(reports, { network: process.env.CRYPTOID_BROWSER_NETWORK, sourceCommit: process.env.GITHUB_SHA });
  if (loadingErrors.length) { result.errors.push(...loadingErrors); result.passed = false; result.all19LanguageMatrixPassed = false; }
  result.reportFiles = reportFiles;
  fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result)); if (!result.passed) process.exitCode = 1;
}
