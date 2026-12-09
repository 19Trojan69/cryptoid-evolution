import assert from 'node:assert/strict';

/** Use the actual Shop route so its existing modal/fullscreen lifecycle applies. */
export async function openProductionLanguagePicker(page) {
  const home = page.locator('.landing-shell[data-home-paused]');
  await page.locator('.quick-access-trigger').click();
  await page.locator('#quick-access-menu').waitFor();
  const quickAccessPaused = await home.getAttribute('data-home-paused') === 'true';
  assert.equal(quickAccessPaused, true, 'The actual quick-access menu must pause the home');
  const category = page.locator('[data-category="settings"] > .quick-access-category-trigger');
  if (await category.getAttribute('aria-expanded') !== 'true') await category.click();
  await page.locator('#quick-access-settings > button').first().click();
  const change = page.locator('#home-settings-language .language-change');
  await change.waitFor();
  const systemMenuPaused = await home.getAttribute('data-home-paused') === 'true';
  assert.equal(systemMenuPaused, true, 'The actual settings menu must pause the home');
  await change.click();
  await page.locator('dialog.language-picker[open]').waitFor();
  const pickerPaused = await home.getAttribute('data-home-paused') === 'true';
  assert.equal(pickerPaused, true, 'The actual language picker must retain the settings pause');
  return { route: 'quick-access/settings/language', actualProductionControls: true,
    quickAccessPaused, systemMenuPaused, pickerPaused };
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
