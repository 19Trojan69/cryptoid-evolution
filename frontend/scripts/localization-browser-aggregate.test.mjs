import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  aggregateBrowserReports, selectBrowserProfiles, selectBrowserLocales, browserEngines, browserProfiles,
  browserViewportProfiles, productionFontSpecs,
} from './localization-browser-aggregate.mjs';
import { supportedLocaleCodes, documentLanguage } from '../src/locales/config.ts';
import { requireStandaloneReachability } from './localization-browser-wrapper-scope.mjs';
import { adminAudioSources, adminReceiptFieldSources, adminBrowserEvidenceErrors } from './localization-browser-admin.mjs';
import { contentVisibilityControlName, requireContentVisibilityEvidence } from './localization-browser-content-visibility.mjs';
import { scrollScanPositions } from './localization-browser-scroll.mjs';
import { galaxyClippingControlName } from './localization-browser-galaxy-controls.mjs';

const expected = { network: 'testnet', sourceCommit: 'a'.repeat(40) };
const clone = value => structuredClone(value);
function contentVisibilityControl() {
  const ids = ['cv-clipped', 'cv-positive', 'cv-contents-child'];
  const sample = visible => ({ nativeVisible: Object.fromEntries(ids.map(id => [id, visible])),
    css: { contentVisibility: 'auto', contain: 'layout paint style' }, displayContents: 'contents',
    viewport: { width: 500, height: 1000 }, scroll: { x: 0, y: visible ? 4020 : 0 },
    bounds: { left: 0, right: 320, top: visible ? 0 : 4020, bottom: visible ? 240 : 4260, width: 320, height: 240 },
    reads: { elementRects: visible ? 9 : 0, rangeRects: visible ? 3 : 0,
      elementById: Object.fromEntries(ids.map(id => [id, visible ? 1 : 0])),
      rangeById: Object.fromEntries(ids.map(id => [id, visible ? 1 : 0])) },
    layout: { visibleTextElements: visible ? 3 : 1, issues: visible ? [
      { type: 'text-clipped-by-ancestor', elementId: 'cv-clipped', ancestorId: 'cv-clipped-box', axis: 'y', textStart: 25, textEnd: 45, clipStart: 0, clipEnd: 20 },
      { type: 'text-clipped-by-ancestor', elementId: 'cv-contents-child', ancestorId: 'cv-contents-box', axis: 'y', textStart: 25, textEnd: 45, clipStart: 0, clipEnd: 20 },
    ] : [] },
  });
  return { name: contentVisibilityControlName, passed: true, evidence: { fixture: 'content-visibility-auto-glyphs-v1',
    before: sample(false), after: sample(true), scroll: { method: 'native-wheel', deltaY: 4020, events: [{ trusted: true, deltaY: 4020 }] } } };
}
function galaxyClippingControl() {
  const bounds = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
  const surface = top => ({ fixtureView: 'galaxy', runtimeView: 'galaxy', language: 'sk', sectors: 10,
    nativeVisibilitySupported: true,
    sectorOrder: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
    levelButtons: 500, progressStatus: 'ready', stylesheetSources: ['/src/pages/galaxyMap.css'],
    viewport: { width: 390, height: 844 }, scroll: { className: 'galaxy-scroll', top, height: 713,
      contentHeight: 49493, bounds: bounds(0, 80, 390, 713) } });
  const controls = [{ position: 'middle', index: 4 }, { position: 'final', index: 0 }].map(({ position, index }) => {
    const id = `galaxy-region-${index}`, text = `Synthetic translated sector ${index + 1}`;
    const before = { ...surface((9 - index) * 4894),
      heading: { id, tag: 'H2', text, nativeVisible: true, styleAttribute: null, bounds: bounds(16, 100, 300, 24),
        glyphBounds: [bounds(16, 100, 200, 24)], css: { height: '24px', overflowY: 'visible', fontFamily: 'Oxanium', fontSize: '18px' } },
      sector: { region: index + 1, domIndex: 9 - index, visible: 'true', contentVisibility: 'auto', contain: 'layout paint style',
        intrinsicSize: 'auto 4894px', height: '4894px' },
      layout: { visibleTextElements: 7, replacementCharacter: false, issues: [] },
    };
    const negative = clone(before);
    negative.heading.styleAttribute = 'height: 1px; overflow: hidden;';
    negative.heading.bounds = bounds(16, 100, 300, 1);
    negative.heading.css.height = '1px'; negative.heading.css.overflowY = 'hidden';
    negative.layout.issues.push({ type: 'text-clipped-by-ancestor', elementId: id, ancestorId: id, axis: 'y', text,
      textStart: 100, textEnd: 124, clipStart: 100, clipEnd: 101 });
    return { position, targetId: id, before, negative, restored: clone(before) };
  });
  return { name: galaxyClippingControlName, passed: true,
    evidence: { kind: 'actual-galaxy-clipping-v1', initial: surface(0), reset: surface(0), controls } };
}
test('content visibility accepts canonical paint-containing CSS serialization', () => {
  for (const contain of ['content', 'strict', 'layout paint style']) {
    const evidence = contentVisibilityControl().evidence;
    evidence.before.css.contain = evidence.after.css.contain = contain;
    assert.doesNotThrow(() => requireContentVisibilityEvidence(evidence));
  }
});
function languageRoute(profile) {
  const bounds = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
  const frame = bounds(0, 0, profile.viewport.width, profile.viewport.height), target = bounds(20, 30, 180, 48);
  const state = { selector: '#home-settings-language .language-change', connected: true, hovered: false, ariaModal: true, nativeModal: false,
    target, point: { x: 110, y: 54 }, viewport: clone(profile.viewport), document: { x: 0, y: 0 },
    panel: { tag: 'SECTION', id: '', className: 'system-menu-panel', bounds: frame, x: 0, y: 0,
      width: frame.width, height: frame.height, contentWidth: frame.width, contentHeight: frame.height },
    activeElement: { tag: 'DIV', id: 'home-settings-language', className: '' }, reachesDocumentElement: true,
    ancestors: ['BUTTON', 'SECTION', 'DIV', 'BODY', 'HTML'].map((tag, index) => ({ tag, id: '', className: '',
      bounds: index ? frame : target, connected: true, painted: true, inert: false, disabled: false,
      overflowX: 'visible', overflowY: 'visible', clientLeft: 0, clientTop: 0,
      clientWidth: index ? frame.width : target.width, clientHeight: index ? frame.height : target.height,
    })), hitWithinTarget: true, hit: { tag: 'BUTTON', id: '', className: 'language-change' },
  };
  return { route: 'quick-access/settings/language', actualProductionControls: true,
    quickAccessPaused: true, systemMenuPaused: true, pickerPaused: true, phase: 'complete',
    steps: ['quick-access-click', 'settings-language-click', 'language-section-focus', 'pointer/park-native-move',
      'pointer/park-measure-settled', 'pointer/native-click', 'pointer/verified', 'picker-open', 'complete'],
    pointer: { method: 'native-pointer', implicitScroll: false,
      parking: { method: 'native-pointer-move', before: clone(state), after: clone(state), point: { x: 1, y: 1 },
        receipt: { documentAfterMove: { x: 0, y: 0 }, events: [{ type: 'pointermove', trusted: true, insideTarget: false, x: 1, y: 1 }] } },
      ...Object.fromEntries(['prepared', 'settled', 'hovered', 'hoverSettled', 'armed'].map(name => [name, clone(state)])),
      receipt: { documentAfterClick: { x: 0, y: 0 }, events: ['pointerdown', 'mousedown', 'click'].map(type => ({ type, trusted: true, button: 0, x: 110, y: 54 })) },
    }, closed: { actualCloseControl: true, systemMenuClosed: true, homePaused: false },
  };
}
const nativeKeys = () => ({ home: 'Home', end: 'End' });
const nativeStates = () => ['Home', 'End'].map((key, index) => ({
  key, top: index === 0 ? 0 : 3840, height: 160, contentHeight: 4000,
  overflow: 'auto', focused: true,
}));
const nativeEvents = () => ['Home', 'End'].map(key => ({
  key, code: key, ctrlKey: false, defaultPrevented: false,
}));
const regionSources = ['Genesis Sector', 'Violet Expanse', 'Inferno Belt', 'Frozen Frontier', 'Emerald Rift',
  'Golden Dominion', 'Void Abyss', 'Quantum Storm', 'Crimson Dominion', 'Final Singularity'];
function wrapperScope(page) {
  const kind = page.startsWith('mobile') ? 'mobile' : 'galaxy';
  const sample = { page, pathname: '/' + page, kind, visibleOuterTextNodes: 10,
    viewport: { width: 390, height: 844 },
    frame: { id: kind === 'mobile' ? 'game' : 'galaxy-check', count: 1, syntheticMarker: 'cryptoid-empty-read-only',
      bodyChildElements: 0, bodyText: '', visible: true,
      bounds: { left: 35, top: -16, right: 355, bottom: 828, width: 320, height: 844 },
      visibleBounds: { left: 35, top: 0, right: 355, bottom: 828, width: 320, height: 828 } },
    localizedNodes: Array.from({ length: 10 }, (_, index) => ({ index, source: 'Synthetic wrapper source ' + index,
      text: 'Synthetic translated wrapper text ' + index, kind: 'dom-text', rangeCount: 1, visibleRanges: [0], visibilityScope: 'actual-dom-glyph-ranges' })),
    controls: [{ index: 0, id: 'size', tag: 'SELECT', reachable: true }] };
  const empty = clone(sample); empty.visibleOuterTextNodes = 0;
  empty.localizedNodes.forEach(node => { node.visibleRanges = []; }); empty.controls[0].reachable = false;
  const viewportSamples = [sample, empty];
  return { viewportSamples, reachability: requireStandaloneReachability(viewportSamples) };
}
function fontEvidence() {
  const url = 'https://fonts.gstatic.com/s/oxanium/review/font.woff2';
  const cssUrl = 'https://fonts.googleapis.com/css2?family=Oxanium';
  const cssText = `@font-face { font-family: "Oxanium"; src: url("${url}") format("woff2"); }`;
  const sha256 = createHash('sha256').update(cssText).digest('hex'), requestVariantSha256 = 'd'.repeat(64);
  const transport = type => ({ originalContentType: type, originalContentEncoding: 'gzip', originalContentLength: '999',
    deliveredContentType: type, deliveredContentEncoding: null, deliveredContentLength: null });
  const source = { url: cssUrl, method: 'GET', status: 200, bytes: Buffer.byteLength(cssText), sha256,
    requestVariantSha256, cssText, fontUrls: [url], transport: transport('text/css') };
  return { originalFontFailures: [], originalFontEvidenceErrors: [], originalFontStylesheets: [source],
    originalFontAssets: [{ url, kind: 'font', method: 'GET', status: 200, bytes: 16, sha256: 'f'.repeat(64),
      requestVariantSha256, attempts: [{ attempt: 1, passed: true }], transport: transport('font/woff2'),
      sourceCssBindings: [{ url: cssUrl, sha256, requestVariantSha256 }] },
    { url: cssUrl, kind: 'stylesheet', method: 'GET', status: 200, bytes: source.bytes, sha256, requestVariantSha256,
      attempts: [{ attempt: 1, passed: true }], transport: transport('text/css'), sourceCssBindings: [] }] };
}
function adminEvidence(locale, profile, network = 'testnet') {
  const networks = network === 'testnet' ? ['mainnet', 'testnet', 'unknown'] : ['mainnet', 'unknown'];
  const targets = [['mainnet', 'confirmed'], ['mainnet', 'pending'],
    ...(network === 'testnet' ? [['testnet', 'confirmed']] : []), ['unknown', 'cancelled']];
  return {
    adminReceipts: { actualComponent: true, syntheticOnly: true, visibleNetworks: networks,
      lists: networks.map(network => ({ network, rows: ['confirmed', 'pending', 'cancelled'].map(status => ({
        status, text: `synthetic ${locale}: ${status}`, expected: `synthetic ${locale}: ${status}`,
      })) })),
      receipts: targets.map(([key, status]) => ({ id: `qa-${key}-${status}`, network: key, status, missingFields: status === 'pending',
        fields: adminReceiptFieldSources(network).map(source => ({ source,
          expectedLabel: `synthetic ${locale}: ${source}`, actualLabel: `synthetic ${locale}: ${source}`,
          expectedValue: `synthetic ${key}: ${status}`, actualValue: `synthetic ${key}: ${status}`,
        })),
      })),
    },
    ...(network === 'testnet' ? { adminAudio: { actualComponent: true, syntheticOnly: true, audioPlayed: false,
      blockedAudioActivations: 0,
      samples: (profile.name === 'portrait' ? [profile.viewport.width, 320] : [profile.viewport.width]).map(width => ({ width,
        buttons: adminAudioSources.map(source => ({ source, expected: `synthetic ${locale}: ${source}`, actual: `synthetic ${locale}: ${source}`,
          fits: true, bounds: { left: 0, right: 150, top: 0, bottom: 44, width: 150, height: 44 },
          glyphs: [{ left: 5, right: 145, top: 10, bottom: 34 }],
        })),
      })),
    } } : {}),
  };
}
function galaxyScrollEvidence(locale, profile, engine) {
  const height = profile.name === 'portrait' ? 713 : profile.name === 'landscape' ? 300 : 810;
  const scrollHeight = profile.name === 'portrait' ? 49493 : 49397;
  const id = 'scroll-13', view = 'galaxy';
  const observed = top => ({ id, elementId: '', tag: 'DIV', className: 'galaxy-scroll', document: false,
    insideDialog: false, connected: true, scrollTop: top, clientHeight: height, scrollHeight,
    clientWidth: profile.viewport.width, scrollWidth: profile.viewport.width });
  const maximum = scrollHeight - height, positions = scrollScanPositions(height, maximum);
  const samples = positions.map((top, index) => ({ index, requestedTop: top, actualTop: top,
    readback: observed(top), clientHeight: height, scrollHeight,
    clientWidth: profile.viewport.width, scrollWidth: profile.viewport.width, layoutChecked: true }));
  return { scrollScans: [{ view, id, height, initial: observed(0), measured: observed(0), maximum,
    positions, samples, bottomCaptured: true, reset: observed(0), completed: true,
    ...(engine === 'chromium' ? { nativeWheel: { method: 'Playwright native mouse wheel', touchGestureVerified: false,
      samples: [...positions, 0].map((top, index, planned) => ({ requestedTop: top,
        initialTop: index === 0 ? 0 : planned[index - 1], deltaY: top - (index === 0 ? 0 : planned[index - 1]),
        reset: index === planned.length - 1, inputDispatched: true, actualTop: top, readbackChecked: true,
        hitPoint: { x: 12, y: height / 2, unobscured: true, hitWithinTarget: true, targetConnected: true },
      })) } } : {}),
  }],
    layouts: [{ issues: [] }, ...samples.map(sample => ({ view: `${view}/${id}/${sample.index}`, issues: [] })),
      { view: `${view}-${id}-bottom`, issues: [] }],
    screenshots: [`${profile.name}/${locale}/${view}-${id}-bottom.png`],
  };
}
function reports() {
  return browserEngines.flatMap(engine => browserViewportProfiles.map(profile => ({
    ...expected, schemaVersion: 2, engine, profileFilter: profile.name, profiles: [clone(profile)], mode: 'profile-matrix',
    passed: true, profileMatrixPassed: true, all19LanguageMatrixPassed: false, errors: [], expectedCases: 19,
    languages: [...supportedLocaleCodes], supportedLanguages: [...supportedLocaleCodes],
    productionWebFontMetricsVerified: true, fixtureOnly: true, productionPayments: false, productionDatabaseWrites: false,
    ...fontEvidence(),
    negativeTests: [
      'ancestor-clipping-detected-with-visible-and-native-scroll-positive-controls',
      'aria-hidden-prose-still-fails-with-binary-and-zero-area-label-positive-controls',
      'glyph-clipping-detected-with-empty-pseudo-decoration-positive-control',
      'collection-file-unavailable-no-English-fallback-and-retry',
      'traditional-Chinese-is-not-Simplified-support',
      galaxyClippingControlName,
      contentVisibilityControlName,
    ].map(name => name === contentVisibilityControlName ? contentVisibilityControl()
      : name === galaxyClippingControlName ? galaxyClippingControl() : ({ name, passed: true })),
    cases: supportedLocaleCodes.map(locale => ({
      locale, profile: profile.name, passed: true, failures: [], pageErrors: [],
      ...adminEvidence(locale, profile),
      networkSafety: { blockedWrites: [], unexpectedApi: [] }, transport: [{ method: 'GET' }],
      fonts: productionFontSpecs.map(font => ({ font, loaded: true, registered: true, faceCount: 1 })),
      ...galaxyScrollEvidence(locale, profile, engine),
      checks: ['first-start-regional-device-language', 'manual-picker-all19-persistence-and-return-events',
        'actual-shop-settings-route-pauses-home-during-language-selection',
        'actual-guest-hud-and-paused-weapon-drawer', 'all-three-ship-stages-and-expanded-details',
        'all-354-nft-texts-loaded-and-14-visual-examples', 'terms-geometry-and-desktop-native-wheel-keyboard-scopes-verified',
        'actual-cloaked-pseudo-label-localized', 'all-four-settings-sections',
        'actual-admin-receipts-all-visible-networks-and-fallback-values',
        'actual-admin-audio-labels-and-button-glyph-bounds-without-playback',
        'actual-guest-galaxy-map-all10-region-titles-and-read-only-station-dialogs',
        'both-public-wrapper-pages-localized-including-titles-parameters-controls-and-manual-persistence'],
      languageRoutes: Array.from({ length: 3 }, () => languageRoute(profile)),
      galaxy: { actualComponent: true, guest: true,
        regionTitles: regionSources.map(source => ({ source, expected: `synthetic ${locale}: ${source}`, actual: `synthetic ${locale}: ${source}` })),
        levelButtons: 500, stationDialogs: ['stage', 'mini', 'boss', 'trade'], launchesAttempted: 0,
        ...(profile.name === 'portrait' ? { narrow320: { width: 320, titleWidth: 288, documentWidth: 320, splitWords: [],
          contextScope: 'separate-actual-galaxy-viewport', levelButtons: 500,
          fonts: productionFontSpecs.map(font => ({ font, loaded: true, registered: true, faceCount: 1 })),
          pageErrors: [], localizationFailures: [], networkSafety: { blockedWrites: [], unexpectedApi: [] },
        } } : {}),
      },
      termsScroll: {
        geometry: { lastParagraphVisible: true, method: 'native-dom-scroll-position', userGestureVerified: false },
        nativeDesktopInput: {
          profile: { ...clone(profile), isMobile: false, hasTouch: false },
          keys: nativeKeys(), keyboard: nativeStates(), keyboardEvents: nativeEvents(),
          nativeControl: { profile: { ...clone(profile), isMobile: false, hasTouch: false },
            keys: nativeKeys(), home: true, end: true, observations: nativeStates(), keyboardEvents: nativeEvents() },
          wheelReachedEnd: true, keyboardHomeReached: true, keyboardEndReached: true, lastParagraphVisible: true,
          localizationFailures: [], pageErrors: [], networkSafety: { blockedWrites: [], unexpectedApi: [] },
        },
      },
      phaseLabel: { localized: true, usesActualProductionCss: true, language: documentLanguage(locale) },
      standaloneWrappers: ['mobile-layout-check.html', 'galaxy-layout-check.html'].map(page => ({
        page, manualPreferenceAndReload: true, controls: true, embeddedFramesSynthetic: true, localizedTexts: 10, localizedTitles: 1,
        ...wrapperScope(page),
      })),
    })),
  })));
}

test('synthetic positive metadata proves exactly 19 x 3 x 2 distinct cases, without claiming device execution', () => {
  const result = aggregateBrowserReports(reports(), expected);
  assert.deepEqual(result.errors, []); assert.equal(result.uniqueCases, 114); assert.equal(result.all19LanguageMatrixPassed, true);
  assert.equal(result.physicalIPhone, false); assert.equal(result.physicalAndroid, false); assert.equal(result.realPiBrowser, false);
});
test('shared profiles and fonts retain exact production measurement identities', () => {
  assert.deepEqual(browserViewportProfiles, [
    { name: 'portrait', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    { name: 'landscape', viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
    { name: 'desktop', viewport: { width: 1365, height: 900 }, isMobile: false, hasTouch: false },
  ]);
  assert.deepEqual(productionFontSpecs, ['400 16px "DM Mono"', '600 16px "Oxanium"', '600 16px "Rajdhani"', '400 16px "Space Grotesk"']);
  assert.ok(Object.isFrozen(browserViewportProfiles)); assert.ok(Object.isFrozen(browserViewportProfiles[0].viewport));
});

test('Mainnet receipt scope retains its two networks and excludes the unavailable audio checks view', () => {
  const profile = browserViewportProfiles[0], entry = adminEvidence('de', profile, 'mainnet');
  assert.equal(adminReceiptFieldSources('mainnet').length, 31);
  assert.equal(adminReceiptFieldSources('testnet').length, 25);
  assert.equal(adminAudioSources.length, 17);
  assert.deepEqual(adminBrowserEvidenceErrors(entry, { network: 'mainnet', profile }), []);
  entry.adminAudio = adminEvidence('de', profile).adminAudio;
  assert.ok(adminBrowserEvidenceErrors(entry, { network: 'mainnet', profile }).length > 0);
});

test('targeted smoke languages never filter a full nineteen-language matrix', () => {
  assert.deepEqual(selectBrowserLocales(false), supportedLocaleCodes);
  assert.deepEqual(selectBrowserLocales(true), ['en']);
  for (const locale of supportedLocaleCodes) {
    assert.deepEqual(selectBrowserLocales(true, locale), [locale]);
    assert.throws(() => selectBrowserLocales(false, locale), /requires smoke mode/);
  }
  for (const value of ['', 'fr,de', 'de-AT', 'zh-Hant', 'FR', ' fr'])
    assert.throws(() => selectBrowserLocales(true, value), /supported language/);
});
test('profile selection is exact; smoke and full mode keep their declared scope', () => {
  assert.deepEqual(selectBrowserProfiles(browserViewportProfiles, undefined, false), browserViewportProfiles);
  assert.deepEqual(selectBrowserProfiles(browserViewportProfiles, undefined, true), [browserViewportProfiles[0]]);
  for (const profile of browserViewportProfiles) {
    assert.deepEqual(selectBrowserProfiles(browserViewportProfiles, profile.name, false), [profile]);
    assert.deepEqual(selectBrowserProfiles(browserViewportProfiles, profile.name, true), [profile]);
  }
  for (const invalid of ['', 'phone', 'PORTRAIT', 'portrait,desktop', ' portrait']) {
    assert.throws(() => selectBrowserProfiles(browserViewportProfiles, invalid, false));
  }
  const wrong = clone(browserViewportProfiles); wrong[0].viewport.width = 391;
  assert.throws(() => selectBrowserProfiles(wrong, 'portrait', false));
  assert.throws(() => selectBrowserProfiles(browserProfiles.map(name => ({ name })), undefined, false));
});

for (const [name, mutate] of [
  ['missing profile job', r => r.pop()],
  ['missing complete engine', r => r.splice(3)],
  ['duplicate engine/profile job', r => { r[5] = r[0]; }],
  ['missing French case', r => { r[0].cases = r[0].cases.filter(c => c.locale !== 'fr'); }],
  ['duplicate Thai case replacing Vietnamese', r => { r[0].cases[18] = r[0].cases[16]; }],
  ['missing supported language', r => { r[0].supportedLanguages.pop(); }],
  ['unknown profile', r => { r[0].profileFilter = 'phone'; }],
  ['unknown engine', r => { r[0].engine = 'firefox'; }],
  ['mixed source commits', r => { r[0].sourceCommit = 'b'.repeat(40); }],
  ['wrong network', r => { r[0].network = 'mainnet'; }],
  ['smoke masquerading as complete profile', r => { r[0].mode = 'smoke'; }],
  ['failed report with otherwise valid fields', r => { r[0].passed = false; }],
  ['profile claims the complete matrix', r => { r[0].all19LanguageMatrixPassed = true; }],
  ['report error despite pass flag', r => { r[0].errors.push({ infrastructure: 'stopped' }); }],
  ['report lacks explicit error list', r => { delete r[0].errors; }],
  ['unknown report schema', r => { r[0].schemaVersion = 99; }],
  ['runtime language fallback', r => { r[0].cases[0].failures.push({ source: 'missing' }); }],
  ['missing actual Galaxy clipping control', r => { r[0].negativeTests = r[0].negativeTests.filter(c => c.name !== galaxyClippingControlName); }],
  ['Chromium Galaxy lacks native input receipts', r => { delete r[0].cases[0].scrollScans[0].nativeWheel; }],
  ['Chromium Galaxy retries a native input', r => { r[0].cases[0].scrollScans[0].nativeWheel.samples.push(r[0].cases[0].scrollScans[0].nativeWheel.samples.at(-1)); }],
  ['Chromium Galaxy input lacks an unobscured hit', r => { r[0].cases[0].scrollScans[0].nativeWheel.samples[0].hitPoint.unobscured = false; }],
  ['Chromium Galaxy input falsely claims touch verification', r => { r[0].cases[0].scrollScans[0].nativeWheel.touchGestureVerified = true; }],
  ['Galaxy control claims success without actual evidence', r => { delete r[0].negativeTests.find(c => c.name === galaxyClippingControlName).evidence; }],
  ['Galaxy final position never visited', r => { r[0].negativeTests.find(c => c.name === galaxyClippingControlName).evidence.controls.pop(); }],
  ['Galaxy final target is an early DOM sector', r => { r[0].negativeTests.find(c => c.name === galaxyClippingControlName).evidence.controls[1].before.sector.domIndex = 0; }],
  ['Galaxy clipping control assumes ascending sectors', r => { r[0].negativeTests.find(c => c.name === galaxyClippingControlName).evidence.initial.sectorOrder.reverse(); }],
  ['Galaxy clipped heading was not detected', r => { r[0].negativeTests.find(c => c.name === galaxyClippingControlName).evidence.controls[0].negative.layout.issues = []; }],
  ['Galaxy source CSS substituted for clipping control', r => { r[0].negativeTests.find(c => c.name === galaxyClippingControlName).evidence.initial.stylesheetSources = ['/replacement.css']; }],
  ['Galaxy clipping control lacks restored style', r => { r[0].negativeTests.find(c => c.name === galaxyClippingControlName).evidence.controls[1].restored.heading.css.height = '1px'; }],
  ['Galaxy clipping control did not restore scroll', r => { r[0].negativeTests.find(c => c.name === galaxyClippingControlName).evidence.reset.scroll.top = 100; }],
  ['missing scroll observations', r => { delete r[0].cases[0].scrollScans; }],
  ['missing actual Galaxy scroll', r => { r[0].cases[0].scrollScans = []; }],
  ['duplicate Galaxy scroll scope', r => { r[0].cases[0].scrollScans.push(clone(r[0].cases[0].scrollScans[0])); }],
  ['wrong actual Galaxy target', r => { r[0].cases[0].scrollScans[0].measured.className = 'substitute-map'; }],
  ['unfinished scroll despite case pass', r => { r[0].cases[0].scrollScans[0].completed = false; }],
  ['missing planned scroll interval', r => { r[0].cases[0].scrollScans[0].positions.splice(30, 1); }],
  ['missing last scroll sample', r => { r[0].cases[0].scrollScans[0].samples.pop(); }],
  ['missing scroll readback', r => { delete r[0].cases[0].scrollScans[0].samples[30].readback; }],
  ['clamped scroll readback', r => { r[0].cases[0].scrollScans[0].samples[30].readback.scrollTop = 0; }],
  ['missing scroll layout claim', r => { r[0].cases[0].scrollScans[0].samples[30].layoutChecked = false; }],
  ['missing actual scroll layout', r => { r[0].cases[0].layouts.splice(31, 1); }],
  ['duplicate actual scroll layout', r => { r[0].cases[0].layouts.push(clone(r[0].cases[0].layouts[31])); }],
  ['missing bottom capture receipt', r => { delete r[0].cases[0].scrollScans[0].bottomCaptured; }],
  ['missing bottom screenshot', r => { r[0].cases[0].screenshots = []; }],
  ['missing bottom layout', r => { r[0].cases[0].layouts.pop(); }],
  ['missing scroll reset', r => { delete r[0].cases[0].scrollScans[0].reset; }],
  ['incorrect scroll reset', r => { r[0].cases[0].scrollScans[0].reset.scrollTop = 500; }],

  ['missing actual receipt observations', r => { delete r[0].cases[0].adminReceipts; }],
  ['receipt scope lacks an exposed network', r => { r[0].cases[0].adminReceipts.visibleNetworks.pop(); }],
  ['receipt list lacks a status', r => { r[0].cases[0].adminReceipts.lists[0].rows.pop(); }],
  ['untranslated receipt status', r => { r[0].cases[0].adminReceipts.lists[0].rows[0].text = 'raw source'; }],
  ['missing receipt fallback scenario', r => { r[0].cases[0].adminReceipts.receipts.splice(1, 1); }],
  ['wrong receipt identity', r => { r[0].cases[0].adminReceipts.receipts[0].status = 'pending'; }],
  ['missing receipt field', r => { r[0].cases[0].adminReceipts.receipts[0].fields.pop(); }],
  ['untranslated receipt field label', r => { r[0].cases[0].adminReceipts.receipts[0].fields[0].actualLabel = 'Produkt'; }],
  ['raw missing-field fallback value', r => { r[0].cases[0].adminReceipts.receipts[1].fields[0].actualValue = 'Not recorded'; }],
  ['missing actual audio view', r => { delete r[0].cases[0].adminAudio; }],
  ['audio playback attempted', r => { r[0].cases[0].adminAudio.blockedAudioActivations = 1; }],
  ['audio playback claimed', r => { r[0].cases[0].adminAudio.audioPlayed = true; }],
  ['audio narrow viewport omitted', r => { r[0].cases[0].adminAudio.samples.pop(); }],
  ['audio label omitted', r => { r[0].cases[0].adminAudio.samples[0].buttons.pop(); }],
  ['audio label untranslated', r => { r[0].cases[0].adminAudio.samples[0].buttons[0].actual = 'raw source'; }],
  ['audio glyph outside its button despite pass flag', r => { r[0].cases[0].adminAudio.samples[0].buttons[0].glyphs[0].right = 300; }],
  ['audio button too short to reach', r => { r[0].cases[0].adminAudio.samples[0].buttons[0].bounds.height = 20; }],
  ['browser exception', r => { r[0].cases[0].pageErrors.push('render failure'); }],
  ['missing original stylesheet bytes', r => { delete r[0].originalFontStylesheets; }],
  ['missing explicit font evidence verdict', r => { delete r[0].originalFontEvidenceErrors; }],
  ['changed CSS bytes with an old source hash', r => { r[0].originalFontStylesheets[0].cssText += ' '; }],
  ['changed declared source list without matching original CSS', r => { r[0].originalFontStylesheets[0].fontUrls = ['https://fonts.gstatic.com/s/unlisted.woff2']; }],
  ['font body lacking exact stylesheet source binding', r => { r[0].originalFontAssets[0].sourceCssBindings = []; }],
  ['undeclared font URL on otherwise valid Google host', r => { r[0].originalFontAssets[0].url += '?not-declared'; }],
  ['stale transport compression on decoded original bytes', r => { r[0].originalFontAssets[0].transport.deliveredContentEncoding = 'gzip'; }],
  ['stale transport length on decoded original bytes', r => { r[0].originalFontAssets[0].transport.deliveredContentLength = '999'; }],
  ['missing wrapper viewport observations', r => { delete r[0].cases[0].standaloneWrappers[0].viewportSamples; }],
  ['textless ordinary page disguised as wrapper', r => { r[0].cases[0].standaloneWrappers[0].viewportSamples[1].pathname = '/'; }],
  ['unmarked iframe does not justify a textless viewport', r => { r[0].cases[0].standaloneWrappers[0].viewportSamples[1].frame.syntheticMarker = null; }],
  ['nonempty game iframe is not a wrapper-only proof', r => { r[0].cases[0].standaloneWrappers[0].viewportSamples[1].frame.bodyText = 'Actual game'; }],
  ['hidden required wrapper text remains a failure', r => { r[0].cases[0].standaloneWrappers[0].viewportSamples[0].localizedNodes[0].visibleRanges = []; }],
  ['unreachable wrapper control remains a failure', r => { r[0].cases[0].standaloneWrappers[0].viewportSamples[0].controls[0].reachable = false; }],
  ['fabricated wrapper reachability flag cannot replace samples', r => { r[0].cases[0].standaloneWrappers[0].reachability.texts[0].reachable = false; }],
  ['external picker bypasses actual Shop route', r => { r[0].cases[0].languageRoutes[0].route = 'external-fixture-picker'; }],
  ['home not paused under actual language picker', r => { r[0].cases[0].languageRoutes[0].pickerPaused = false; }],
  ['actual settings close was not observed', r => { delete r[0].cases[0].languageRoutes[0].closed; }],
  ['language route missing native input receipt', r => { delete r[0].cases[0].languageRoutes[0].pointer; }],
  ['language route missing native parking evidence', r => { delete r[0].cases[0].languageRoutes[0].pointer.parking; }],
  ['language route parking step missing', r => { const route = r[0].cases[0].languageRoutes[0]; route.steps = route.steps.filter(step => step !== 'pointer/park-native-move'); }],
  ['language route parks inside the actual target', r => { r[0].cases[0].languageRoutes[0].pointer.parking.point = { x: 110, y: 54 }; }],
  ['language route parks outside the viewport', r => { r[0].cases[0].languageRoutes[0].pointer.parking.point.x = -1; }],
  ['language route parking receipt absent', r => { r[0].cases[0].languageRoutes[0].pointer.parking.receipt.events = []; }],
  ['language route parking event untrusted', r => { r[0].cases[0].languageRoutes[0].pointer.parking.receipt.events[0].trusted = false; }],
  ['language route parking event reached the target', r => { r[0].cases[0].languageRoutes[0].pointer.parking.receipt.events[0].insideTarget = true; }],
  ['language route parking receipt at another point', r => { r[0].cases[0].languageRoutes[0].pointer.parking.receipt.events[0].x += 2; }],
  ['language route hover still active after parking', r => { r[0].cases[0].languageRoutes[0].pointer.parking.after.hovered = true; }],
  ['language route parking moved the document', r => { r[0].cases[0].languageRoutes[0].pointer.parking.after.document.y = 1; }],
  ['language route parking moved the panel', r => { r[0].cases[0].languageRoutes[0].pointer.parking.after.panel.y = 1; }],
  ['language route parking used another viewport', r => { r[0].cases[0].languageRoutes[0].pointer.parking.before.viewport.width++; }],
  ['language route initial observation still hovered', r => { r[0].cases[0].languageRoutes[0].pointer.prepared.hovered = true; }],
  ['language route did not await production section focus', r => { r[0].cases[0].languageRoutes[0].pointer.prepared.activeElement.id = 'other'; }],
  ['language route has no ordered subphase proof', r => { r[0].cases[0].languageRoutes[0].steps.reverse(); }],
  ['language target is covered despite successful route flags', r => { r[0].cases[0].languageRoutes[0].pointer.armed.hitWithinTarget = false; }],
  ['language target is outside an outer ancestor clip', r => { const a = r[0].cases[0].languageRoutes[0].pointer.armed.ancestors.at(-1); a.overflowY = 'hidden'; a.clientHeight = 50; }],
  ['language native events absent', r => { r[0].cases[0].languageRoutes[0].pointer.receipt.events = []; }],
  ['language DOM click masquerades as native input', r => { r[0].cases[0].languageRoutes[0].pointer.receipt.events[2].trusted = false; }],
  ['language click changed document position', r => { r[0].cases[0].languageRoutes[0].pointer.receipt.documentAfterClick.y = 10; }],
  ['language pointer proof uses another viewport', r => { r[0].cases[0].languageRoutes[0].pointer.armed.viewport.width++; }],
  ['language pointer moves before the click', r => { const s = r[0].cases[0].languageRoutes[0].pointer.armed; s.target.left += 2; s.target.right += 2; s.point.x += 2; }],
  ['sixth native content-visibility control missing', r => { r[0].negativeTests.pop(); }],
  ['content-visibility name and flag without measurements', r => { delete r[0].negativeTests.at(-1).evidence; }],
  ['skipped auto content was forced into element geometry', r => { r[0].negativeTests.at(-1).evidence.before.reads.elementRects = 1; }],
  ['skipped auto content was forced into glyph geometry', r => { r[0].negativeTests.at(-1).evidence.before.reads.rangeRects = 1; }],
  ['content-visibility CSS was disabled', r => { r[0].negativeTests.at(-1).evidence.before.css.contentVisibility = 'visible'; }],
  ['paint containment was removed', r => { r[0].negativeTests.at(-1).evidence.before.css.contain = 'layout style'; }],
  ['auto fixture never actually skipped by browser', r => { r[0].negativeTests.at(-1).evidence.before.nativeVisible['cv-positive'] = true; }],
  ['revealed clipped glyphs were ignored', r => { r[0].negativeTests.at(-1).evidence.after.layout.issues.shift(); }],
  ['painted display contents clipping was ignored', r => { r[0].negativeTests.at(-1).evidence.after.layout.issues.pop(); }],
  ['painted display contents was replaced', r => { r[0].negativeTests.at(-1).evidence.after.displayContents = 'block'; }],
  ['clean positive control was never measured', r => { r[0].negativeTests.at(-1).evidence.after.reads.rangeById['cv-positive'] = 0; }],
  ['content visibility scroll has no trusted input', r => { r[0].negativeTests.at(-1).evidence.scroll.events[0].trusted = false; }],
  ['content visibility scroll did not move the page', r => { r[0].negativeTests.at(-1).evidence.after.scroll.y = 0; }],
  ['revealed fixtures stayed outside viewport', r => { r[0].negativeTests.at(-1).evidence.after.bounds.top = 2000; }],
  ['fabricated clipped glyph issue has no overflowing range', r => { r[0].negativeTests.at(-1).evidence.after.layout.issues[0].textEnd = 19; r[0].negativeTests.at(-1).evidence.after.layout.issues[0].textStart = 0; }],
  ['geometry totals contradict per-fixture reads', r => { r[0].negativeTests.at(-1).evidence.after.reads.rangeRects = 0; }],
  ['missing real glyph versus empty-decoration control', r => { r[0].negativeTests = r[0].negativeTests.filter(control => control.name !== 'glyph-clipping-detected-with-empty-pseudo-decoration-positive-control'); }],
  ['case error despite pass flag', r => { r[0].cases[0].error = 'stopped'; }],
  ['blocked write attempt', r => { r[0].cases[0].networkSafety.blockedWrites.push({ method: 'POST' }); }],
  ['unsafe synthetic transport', r => { r[0].cases[0].transport.push({ method: 'POST' }); }],
  ['missing actual FontFace registration', r => { delete r[0].cases[0].fonts[0].registered; }],
  ['missing real loaded face count', r => { delete r[0].cases[0].fonts[0].faceCount; }],
  ['zero actual loaded faces despite a pass flag', r => { r[0].cases[0].fonts[0].faceCount = 0; }],
  ['missing webfont', r => { r[0].cases[0].fonts[0].loaded = false; }],
  ['duplicate font identity', r => { r[0].cases[0].fonts[1].font = r[0].cases[0].fonts[0].font; }],
  ['unnamed loaded fonts', r => { for (const f of r[0].cases[0].fonts) delete f.font; }],
  ['substitute font identity', r => { r[0].cases[0].fonts[0].font = '400 16px Arial'; }],
  ['exhausted original-font failure', r => { r[0].originalFontFailures.push({ exhausted: true }); }],
  ['missing original font byte evidence', r => { r[0].originalFontAssets = []; }],
  ['invalid original font SHA256', r => { r[0].originalFontAssets[0].sha256 = 'not-a-hash'; }],
  ['missing original font request variant hash', r => { delete r[0].originalFontAssets[0].requestVariantSha256; }],
  ['substitute original font origin', r => { r[0].originalFontAssets[0].url = 'https://unapproved.test/font.woff2'; }],
  ['unbounded font fetch attempts', r => { r[0].originalFontAssets[0].attempts = Array.from({ length: 4 }, (_, i) => ({ attempt: i + 1, passed: i === 3 })); }],
  ['last font fetch attempt failed', r => { r[0].originalFontAssets[0].attempts[0].passed = false; }],
  ['wrong viewport width', r => { r[0].profiles[0].viewport.width = 391; }],
  ['wrong viewport height', r => { r[0].profiles[0].viewport.height = 843; }],
  ['missing viewport dimensions', r => { delete r[0].profiles[0].viewport; }],
  ['wrong mobile flag', r => { r[0].profiles[0].isMobile = false; }],
  ['wrong touch flag', r => { r[0].profiles[0].hasTouch = false; }],
  ['missing touch flag', r => { delete r[0].profiles[0].hasTouch; }],
  ['clipped visible prose', r => { r[0].cases[0].layouts[0].issues.push({ type: 'ancestor-clip' }); }],
  ['required negative control omitted', r => { r[0].negativeTests.pop(); }],
  ['failed additional negative control', r => { r[0].negativeTests.push({ name: 'additional-review', passed: false }); }],
  ['duplicate negative control with contradictory outcome', r => { r[0].negativeTests.push({ ...r[0].negativeTests[0], passed: false }); }],
  ['wrapper manual preference not tested', r => { r[0].cases[0].standaloneWrappers[0].manualPreferenceAndReload = false; }],
  ['missing Terms scope check', r => { r[0].cases[0].checks.splice(5, 1); }],
  ['mobile geometry misrepresented as native gestures', r => { r[0].cases[0].termsScroll.geometry.userGestureVerified = true; }],
  ['native Terms evidence still uses mobile input', r => { r[0].cases[0].termsScroll.nativeDesktopInput.profile.isMobile = true; }],
  ['native Terms evidence uses another viewport', r => { r[0].cases[0].termsScroll.nativeDesktopInput.profile.viewport.width = 1365; }],
  ['native Terms keyboard did not reach end', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboardEndReached = false; }],
  ['native Terms missing fixed key map', r => { delete r[0].cases[0].termsScroll.nativeDesktopInput.keys; }],
  ['native Terms unsupported Ctrl key combination', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keys.home = 'Control+Home'; }],
  ['native Terms ambiguous additional key binding', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keys.alternate = 'PageUp'; }],
  ['native Terms boolean pseudo-pass without positions', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard = []; }],
  ['native Terms only one observed key', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard.pop(); }],
  ['native Terms duplicate Home instead of End', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard[1].key = 'Home'; }],
  ['native Terms extra key observation', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard.push(nativeStates()[0]); }],
  ['native Terms unachieved Home position despite flag', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard[0].top = 1000; }],
  ['native Terms unachieved End position despite flag', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard[1].top = 1000; }],
  ['native Terms no real scroll range', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard[1].contentHeight = 160; }],
  ['native Terms zero viewport height', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard[0].height = 0; }],
  ['native Terms nonfinite scroll position', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard[0].top = NaN; }],
  ['native Terms scroll position beyond range', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard[1].top = 5000; }],
  ['native Terms keyboard target was not focused', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboard[0].focused = false; }],
  ['native Terms prevented native key event', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboardEvents[0].defaultPrevented = true; }],
  ['native Terms Ctrl modifier contradicts key map', r => { r[0].cases[0].termsScroll.nativeDesktopInput.keyboardEvents[0].ctrlKey = true; }],
  ['native Terms missing actual key events', r => { delete r[0].cases[0].termsScroll.nativeDesktopInput.keyboardEvents; }],
  ['native Terms missing independent control', r => { delete r[0].cases[0].termsScroll.nativeDesktopInput.nativeControl; }],
  ['native control uses mobile input', r => { r[0].cases[0].termsScroll.nativeDesktopInput.nativeControl.profile.hasTouch = true; }],
  ['native control unsupported Ctrl key map', r => { r[0].cases[0].termsScroll.nativeDesktopInput.nativeControl.keys.end = 'Control+End'; }],
  ['native control retains old ctrlEnd pseudo-pass', r => { const c = r[0].cases[0].termsScroll.nativeDesktopInput.nativeControl; c.ctrlEnd = true; delete c.end; }],
  ['native control boolean pseudo-pass without measurements', r => { r[0].cases[0].termsScroll.nativeDesktopInput.nativeControl.observations = []; }],
  ['native control End did not reach boundary', r => { r[0].cases[0].termsScroll.nativeDesktopInput.nativeControl.observations[1].top = 1000; }],
  ['native control swallowed key event', r => { r[0].cases[0].termsScroll.nativeDesktopInput.nativeControl.keyboardEvents[1].defaultPrevented = true; }],
  ['native Terms localization fallback', r => { r[0].cases[0].termsScroll.nativeDesktopInput.localizationFailures.push({ source: 'missing' }); }],
  ['native Terms missing network safety', r => { delete r[0].cases[0].termsScroll.nativeDesktopInput.networkSafety; }],
  ['PHASED fixture does not use production CSS', r => { r[0].cases[0].phaseLabel.usesActualProductionCss = false; }],
  ['PHASED has the wrong language', r => { r[0].cases[0].phaseLabel.language = 'de'; }],
  ['missing actual Galaxy component', r => { r[0].cases[0].galaxy.actualComponent = false; }],
  ['missing Galaxy region title', r => { r[0].cases[0].galaxy.regionTitles.pop(); }],
  ['duplicate Galaxy region title', r => { r[0].cases[0].galaxy.regionTitles[9] = r[0].cases[0].galaxy.regionTitles[0]; }],
  ['untranslated actual Galaxy title', r => { r[0].cases[0].galaxy.regionTitles[0].actual = 'raw source'; }],
  ['missing Galaxy station dialog', r => { r[0].cases[0].galaxy.stationDialogs.pop(); }],
  ['Galaxy launch attempted', r => { r[0].cases[0].galaxy.launchesAttempted = 1; }],
  ['missing portrait 320px probe', r => { delete r[0].cases[0].galaxy.narrow320; }],
  ['narrow Galaxy title column', r => { r[0].cases[0].galaxy.narrow320.titleWidth = 100; }],
  ['Galaxy title split across letters', r => { r[0].cases[0].galaxy.narrow320.splitWords = ['Galaxy']; }],
  ['320px Galaxy horizontal overflow', r => { r[0].cases[0].galaxy.narrow320.documentWidth = 360; }],
  ['320px probe lacks real separate Galaxy context', r => { delete r[0].cases[0].galaxy.narrow320.contextScope; }],
  ['320px probe lacks original fonts', r => { r[0].cases[0].galaxy.narrow320.fonts = []; }],
  ['320px probe attempted an API write', r => { r[0].cases[0].galaxy.narrow320.networkSafety.blockedWrites = [{ method: 'POST' }]; }],
  ['320px probe has a native page error', r => { r[0].cases[0].galaxy.narrow320.pageErrors = ['failed']; }],
  ['null report', r => { r[0] = null; }],
  ['null case', r => { r[0].cases[0] = null; }],
  ['malformed negative-control list', r => { r[0].negativeTests = {}; }],
  ['malformed wrapper list', r => { r[0].cases[0].standaloneWrappers = [null]; }],
]) test(`aggregation rejects ${name}`, () => {
  const input = reports(); mutate(input); const result = aggregateBrowserReports(input, expected);
  assert.equal(result.passed, false); assert.equal(result.all19LanguageMatrixPassed, false); assert.ok(result.errors.length > 0);
});

test('invalid expected identity and malformed collections fail closed with a report', () => {
  for (const options of [null, {}, { ...expected, sourceCommit: '' }, { ...expected, network: 'development' }]) {
    assert.equal(aggregateBrowserReports(reports(), options).passed, false);
  }
  for (const input of [null, {}, 'not a report collection', []]) assert.equal(aggregateBrowserReports(input, expected).passed, false);
});
test('bounded retries ending in the original successful font response remain valid', () => {
  const input = reports();
  input[0].originalFontAssets[0].attempts = [
    { attempt: 1, passed: false, error: 'temporary response' },
    { attempt: 2, passed: false, error: 'temporary response' },
    { attempt: 3, passed: true },
  ];
  assert.equal(aggregateBrowserReports(input, expected).passed, true);
});
test('the same original font URL may have distinct genuine request variants', () => {
  const input = reports();
  input[0].originalFontAssets.push({ ...clone(input[0].originalFontAssets[0]),
    requestVariantSha256: 'c'.repeat(64), sha256: 'e'.repeat(64) });
  assert.equal(aggregateBrowserReports(input, expected).passed, true);
});

function runCli(input, output) {
  return spawnSync(process.execPath, ['--experimental-strip-types', fileURLToPath(new URL('./localization-browser-aggregate.mjs', import.meta.url)), input, output], {
    env: { ...process.env, CRYPTOID_BROWSER_NETWORK: expected.network, GITHUB_SHA: expected.sourceCommit }, encoding: 'utf8',
  });
}
function writeReports(directory) {
  for (const report of reports()) {
    const folder = path.join(directory, `${report.engine}-${report.profileFilter}`);
    fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'results.json'), JSON.stringify(report));
  }
}
for (const scenario of ['complete', 'missing', 'invalid-json', 'unreadable-results', 'missing-directory']) {
  test(`actual CLI ${scenario} artifacts produce the correct exit and machine-readable result`, () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-browser-aggregate-'));
    try {
      const input = path.join(temp, 'input'), output = path.join(temp, 'aggregate.json');
      if (scenario !== 'missing-directory') writeReports(input);
      const victim = path.join(input, 'webkit-desktop', 'results.json');
      if (scenario === 'missing') fs.unlinkSync(victim);
      if (scenario === 'invalid-json') fs.writeFileSync(victim, '{broken');
      if (scenario === 'unreadable-results') { fs.unlinkSync(victim); fs.mkdirSync(victim); }
      const result = runCli(input, output), parsed = JSON.parse(fs.readFileSync(output, 'utf8'));
      assert.equal(result.status, scenario === 'complete' ? 0 : 1, result.stderr);
      assert.equal(parsed.passed, scenario === 'complete'); assert.equal(parsed.all19LanguageMatrixPassed, scenario === 'complete');
      if (scenario !== 'complete') assert.ok(parsed.errors.length > 0);
      else { assert.equal(parsed.uniqueCases, 114); assert.equal(parsed.reportFiles.length, 6); }
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  });
}
