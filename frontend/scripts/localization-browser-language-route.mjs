import assert from 'node:assert/strict';
import { nativeAriaSettingsClick, requireAriaSettingsClickEvidence } from './localization-browser-aria-input.mjs';

/** Observable completion of SystemSettings' existing scroll-then-focus callback. */
export function productionLanguageSectionFocused() {
  const section = document.getElementById('home-settings-language');
  return Boolean(section?.isConnected && document.activeElement === section);
}

/** Use the actual Shop route so its existing modal/fullscreen lifecycle applies. */
export async function openProductionLanguagePicker(page, { onStep = () => {}, evidence = {} } = {}) {
  Object.assign(evidence, { route: 'quick-access/settings/language', actualProductionControls: true, steps: [] });
  const step = (name, geometry) => {
    evidence.phase = name; evidence.steps.push(name);
    onStep(name, geometry);
  };
  const home = page.locator('.landing-shell[data-home-paused]');
  step('quick-access-click');
  await page.locator('.quick-access-trigger').click();
  step('quick-access-open');
  await page.locator('#quick-access-menu').waitFor();
  evidence.quickAccessPaused = await home.getAttribute('data-home-paused') === 'true';
  assert.equal(evidence.quickAccessPaused, true, 'The actual quick-access menu must pause the home');
  const category = page.locator('[data-category="settings"] > .quick-access-category-trigger');
  step('settings-category');
  if (await category.getAttribute('aria-expanded') !== 'true') await category.click();
  step('settings-language-click');
  await page.locator('#quick-access-settings > button').first().click();
  const change = page.locator('#home-settings-language .language-change');
  step('language-target-visible');
  await change.waitFor();
  step('language-section-focus');
  await page.waitForFunction(productionLanguageSectionFocused);
  evidence.systemMenuPaused = await home.getAttribute('data-home-paused') === 'true';
  assert.equal(evidence.systemMenuPaused, true, 'The actual settings menu must pause the home');
  evidence.pointer = {};
  await nativeAriaSettingsClick(page, { evidence: evidence.pointer, onStep: (name, geometry) => step(`pointer/${name}`, geometry) });
  step('picker-open');
  await page.locator('dialog.language-picker[open]').waitFor();
  evidence.pickerPaused = await home.getAttribute('data-home-paused') === 'true';
  assert.equal(evidence.pickerPaused, true, 'The actual language picker must retain the settings pause');
  step('complete');
  return evidence;
}

export function requireProductionLanguageRoute(route, { viewport } = {}) {
  assert.equal(route?.route, 'quick-access/settings/language');
  for (const name of ['actualProductionControls', 'quickAccessPaused', 'systemMenuPaused', 'pickerPaused']) assert.equal(route[name], true);
  assert.equal(route.phase, 'complete');
  assert.ok(Array.isArray(route.steps), 'Actual route subphases must be recorded');
  let previous = -1;
  for (const name of ['quick-access-click', 'settings-language-click', 'language-section-focus', 'pointer/park-native-move',
    'pointer/park-measure-settled', 'pointer/native-click', 'pointer/verified', 'picker-open', 'complete']) {
    const index = route.steps?.indexOf(name) ?? -1;
    assert.ok(index > previous, `Production language route step missing or reordered: ${name}`);
    previous = index;
  }
  requireAriaSettingsClickEvidence(route.pointer);
  if (viewport) for (const name of ['prepared', 'settled', 'hovered', 'hoverSettled', 'armed'])
    assert.deepEqual(route.pointer[name].viewport, viewport, 'Language input evidence must match the actual viewport');
  assert.equal(route.closed?.actualCloseControl, true);
  assert.equal(route.closed.systemMenuClosed, true);
  assert.equal(route.closed.homePaused, false);
}

/** Close the real remaining settings menu after the real picker has closed. */
export async function closeProductionLanguageSettings(page) {
  await page.locator('dialog.language-picker[open]').waitFor({ state: 'detached' });
  const home = page.locator('.landing-shell[data-home-paused]');
  assert.equal(await home.getAttribute('data-home-paused'), 'true', 'Settings remain open after choosing a language');
  await page.locator('.system-menu-panel > .close-button').click();
  await page.locator('.system-menu-overlay').waitFor({ state: 'detached' });
  assert.equal(await home.getAttribute('data-home-paused'), 'false', 'Closing actual settings must restore the home');
  return { actualCloseControl: true, systemMenuClosed: true, homePaused: false };
}
