import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backendUiSources } from '../../scripts/backend-localization-sources.mjs';
import { supportedLocaleCodes, documentLanguage } from './config.ts';
import { blockAgeSource, localizedIntegrationDetail } from './integrationDetail.ts';
import { adminText } from '../adminLocale.ts';
import { getLocalizationFailures, inspectTranslation, resetLocalizationFailures } from '../i18n.ts';

const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));

test('every declared API display field is translated in all nineteen languages', () => {
  const contract = backendUiSources(projectRoot);
  assert.deepEqual(contract.errors, []);
  assert.equal(contract.entries.length, 18);
  for (const entry of contract.entries) for (const locale of supportedLocaleCodes) {
    const result = inspectTranslation(locale, entry.source, entry.language);
    assert.equal(result.valid, true, `${locale}: ${entry.source}`);
  }
});

test('new API display copy is inventoried while credentials, URLs and internal error codes are not', () => {
  const contract = backendUiSources(projectRoot, (file, encoding) => fs.readFileSync(file, encoding)
    .replace('Datenbankverbindung noch nicht bereit.', 'Neue sichtbare Backendmeldung.'));
  assert.deepEqual(contract.errors, []);
  assert.ok(contract.entries.some(entry => entry.source === 'Neue sichtbare Backendmeldung.'));
  assert.ok(contract.entries.every(entry => !/Bearer|PI_MAINNET_API_KEY|mainnet_admin_required|https:\/\//.test(entry.source)));
  const unresolved = backendUiSources(projectRoot, (file, encoding) => fs.readFileSync(file, encoding)
    .replace('detail: "Datenbankverbindung noch nicht bereit."', 'detail: undisclosedDynamicCopy'));
  assert.ok(unresolved.errors.some(error => error.type === 'backend-ui-unresolved-source'));
});

test('block age uses one declared key, exact placeholders and locale number formatting', () => {
  resetLocalizationFailures();
  for (const locale of supportedLocaleCodes) for (const age of [0, 1, 2, 120, 12345]) {
    const source = `Letzter gemeldeter Block vor ${age} Sekunden. Das bestätigt die Erreichbarkeit, nicht die NFT-Freigabe.`;
    const calls = [];
    const output = localizedIntegrationDetail(source, locale, (key, params) => {
      calls.push({ key, params });
      return adminText(key, params, locale);
    });
    const formatted = new Intl.NumberFormat(documentLanguage(locale), { maximumFractionDigits: 0 }).format(age);
    assert.deepEqual(calls, [{ key: blockAgeSource, params: { age: formatted } }]);
    assert.ok(output.includes(formatted), locale);
    assert.equal(/\{\w+\}/.test(output), false);
  }
  assert.deepEqual(getLocalizationFailures(), []);
});

test('unknown API copy and invalid block values are observable localization failures', () => {
  resetLocalizationFailures();
  adminText('Unregistered backend display message.', {}, 'de');
  assert.equal(getLocalizationFailures()[0]?.reason, 'missing');
  resetLocalizationFailures();
  const source = 'Letzter gemeldeter Block vor 99999999999999999999999999999 Sekunden. Das bestätigt die Erreichbarkeit, nicht die NFT-Freigabe.';
  const output = localizedIntegrationDetail(source, 'vi', (key, params) => adminText(key, params, 'vi'));
  assert.equal(output, adminText('Content unavailable. Please retry.', {}, 'vi'));
  assert.equal(getLocalizationFailures()[0]?.reason, 'invalid-type');
  resetLocalizationFailures();
});
