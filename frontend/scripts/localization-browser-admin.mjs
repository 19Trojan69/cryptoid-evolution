import assert from 'node:assert/strict';

export const adminAudioSources = Object.freeze([
  'Single Laser', 'Twin Laser', 'Rapid Twin', 'Triple Laser', 'Plasma', 'Waffen-Upgrade',
  'Schild', 'Leistungsboost', 'Schnellfeuer', 'Bombe', 'EMP', 'Boss-Sirene',
  'Boss-Explosion', 'Boss-Sieg', 'Startseitenmusik', 'Spielmusik', 'Boss-Musik',
]);
const visibleNetworks = network => network === 'mainnet' ? ['mainnet', 'unknown'] : ['mainnet', 'testnet', 'unknown'];
const receiptTargets = network => [
  ['mainnet', 'confirmed'], ['mainnet', 'pending'],
  ...(network === 'testnet' ? [['testnet', 'confirmed']] : []), ['unknown', 'cancelled'],
];
export const adminReceiptFieldSources = network => [
  'Produkt', 'Product ID', 'Quantity', 'Username', 'Purchase time',
  ...(network === 'mainnet' ? ['Pi-Kurs am Wallet-Eingang (EUR)', 'Eingangsgegenwert (EUR)',
    'Pi-Kurs am Wallet-Eingang (USD)', 'Eingangsgegenwert (USD)', 'Kursquelle am Wallet-Eingang', 'Kurszeit am Wallet-Eingang'] : []),
  'Historical Pi price (USD)', 'Historical Pi price (EUR)', 'Purchase value (USD)', 'Purchase value (EUR)',
  'Price source', 'Price timestamp', 'Historical price', 'EUR method', 'Status', 'Netzwerk', 'Betrag',
  'Wallet-Eingang', 'Zahlung angelegt', 'App-Abschluss', 'Pi-Zahlungs-ID', 'Blockchain-TXID',
  'Sender-Wallet', 'Empfänger-Wallet', 'Pi-Konto-ID', 'Beschreibung',
];
const metadata = page => page.evaluate(() => window.localizationQA.adminFixtureEvidence());

/** Use the actual read-only filters and detail controls of the production AdminPage. */
export async function verifyAdminReceipts({ page, network, entry, capture, scanScrollAreas, phase }) {
  await page.locator('[data-qa-admin-view="payments"] .admin-payment-tools select').waitFor();
  const fixture = await metadata(page);
  assert.equal(fixture.active, true); assert.equal(fixture.section, 'payments');
  assert.equal(fixture.syntheticOnly, true);
  assert.deepEqual(fixture.visibleNetworks, visibleNetworks(network));
  const evidence = entry.adminReceipts = { actualComponent: true, syntheticOnly: true,
    visibleNetworks: fixture.visibleNetworks, lists: [], receipts: [] };
  for (const networkKey of fixture.visibleNetworks) {
    phase(`admin-receipts/${networkKey}/list`);
    await page.locator('.admin-network-switch > button').nth(fixture.visibleNetworks.indexOf(networkKey)).click();
    await page.locator('.admin-payment-tools select').selectOption('all');
    await page.waitForFunction(() => document.querySelectorAll('.admin-payments-list > button').length === 3);
    const rows = await page.locator('.admin-payments-list > button').evaluateAll(buttons => buttons.map(button => {
      const status = button.querySelector('.admin-payment-status');
      return { status: ['confirmed', 'pending', 'cancelled'].find(value => status.classList.contains(value)), text: status.textContent.trim() };
    }));
    const expectedRows = fixture.receipts.filter(receipt => receipt.networkKey === networkKey)
      .map(receipt => ({ status: receipt.status, text: receipt.fields.find(field => field.source === 'Status').value }));
    evidence.lists.push({ network: networkKey, rows: rows.map((row, index) => ({ ...row, expected: expectedRows[index]?.text })) });
    assert.deepEqual(rows, expectedRows, `${networkKey}: actual list status translations`);
    await capture(`admin-receipts-list-${networkKey}`);
    await scanScrollAreas(page, `admin-receipts-list-${networkKey}`, entry, capture);
    for (const [, status] of receiptTargets(network).filter(([key]) => key === networkKey)) {
      phase(`admin-receipts/${networkKey}/${status}`);
      const expected = fixture.receipts.find(receipt => receipt.networkKey === networkKey && receipt.status === status);
      assert.deepEqual(expected.fields.map(field => field.source), adminReceiptFieldSources(network), 'Fixed receipt field contract');
      await page.locator('.admin-payments-list > button').filter({ has: page.locator(`.admin-payment-status.${status}`) }).click();
      await page.locator('.admin-payment-detail dl').waitFor();
      const fields = await page.locator('.admin-payment-detail dl > div').evaluateAll(nodes => nodes.map(node => ({
        label: node.querySelector('dt').textContent.trim(), value: node.querySelector('dd').textContent.trim(),
      })));
      const observed = { id: expected.id, network: networkKey, status, missingFields: expected.missingFields,
        fields: fields.map((field, index) => ({ source: expected.fields[index]?.source,
          expectedLabel: expected.fields[index]?.label, expectedValue: String(expected.fields[index]?.value),
          actualLabel: field.label, actualValue: field.value })) };
      evidence.receipts.push(observed);
      await capture(`admin-receipts-${networkKey}-${status}`);
      assert.deepEqual(fields, expected.fields.map(field => ({ label: field.label, value: String(field.value) })),
        `${expected.id}: every actual receipt label and value, including missing-field fallbacks`);
      await scanScrollAreas(page, `admin-receipts-${networkKey}-${status}`, entry, capture);
      await page.locator('.admin-payment-detail .admin-section-head button').click();
      await page.locator('.admin-payments-list > button').first().waitFor();
    }
  }
  assert.equal((await metadata(page)).blockedAudioActivations, 0);
  entry.checks.push('actual-admin-receipts-all-visible-networks-and-fallback-values');
}

/** Inspect real glyph ranges inside each sound button without activating audio. */
export async function verifyAdminAudio({ page, network, profile, entry, capture, scanScrollAreas, phase }) {
  assert.equal(network, 'testnet', 'The production Mainnet deliberately does not expose audio checks');
  await page.locator('[data-qa-admin-view="checks"] .admin-sound-grid > button').first().waitFor();
  const fixture = await metadata(page);
  assert.equal(fixture.active, true); assert.equal(fixture.section, 'checks');
  assert.equal(fixture.syntheticOnly, true); assert.equal(fixture.audioPlayback, 'blocked-before-handler');
  assert.deepEqual(fixture.audioLabels.map(label => label.source), adminAudioSources);
  const evidence = entry.adminAudio = { actualComponent: true, syntheticOnly: true,
    audioPlayed: false, blockedAudioActivations: 0, samples: [] };
  const inspect = async name => {
    phase(name);
    await capture(name);
    const buttons = await page.locator('.admin-sound-grid > button').evaluateAll((nodes, expected) => nodes.map((button, index) => {
      const box = button.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(button);
      const glyphs = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0)
        .map(rect => ({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }));
      return { source: expected[index]?.source, expected: expected[index]?.text, actual: button.textContent.trim(),
        bounds: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height },
        glyphs, fits: glyphs.length > 0 && glyphs.every(rect => rect.left >= box.left - 2 && rect.right <= box.right + 2
          && rect.top >= box.top - 2 && rect.bottom <= box.bottom + 2) };
    }), fixture.audioLabels);
    const sample = { width: page.viewportSize().width, buttons }; evidence.samples.push(sample);
    assert.equal(buttons.length, 17);
    assert.ok(buttons.every(button => button.actual === button.expected), 'All actual audio labels must be translated');
    const overflowIndex = buttons.findIndex(button => !button.fits || button.bounds.height < 44);
    if (overflowIndex !== -1) {
      await page.locator('.admin-sound-grid > button').nth(overflowIndex).scrollIntoViewIfNeeded();
      await capture(`${name}-button-overflow`);
    }
    assert.ok(buttons.every(button => button.fits && button.bounds.height >= 44),
      `Audio text must remain inside its own reachable button: ${JSON.stringify(buttons.filter(button => !button.fits || button.bounds.height < 44))}`);
    await scanScrollAreas(page, name, entry, capture);
  };
  await inspect('admin-checks');
  if (profile.name === 'portrait') {
    try {
      await page.setViewportSize({ width: 320, height: profile.viewport.height });
      await inspect('admin-checks-narrow-320');
    } finally { await page.setViewportSize(profile.viewport); }
  }
  evidence.blockedAudioActivations = (await metadata(page)).blockedAudioActivations;
  assert.equal(evidence.blockedAudioActivations, 0, 'Audio was inspected without attempting playback');
  entry.checks.push('actual-admin-audio-labels-and-button-glyph-bounds-without-playback');
}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (actual, expected) => Array.isArray(actual) && actual.length === expected.length
  && new Set(actual).size === actual.length && expected.every(value => actual.includes(value));
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

/** Reject absent/partial admin observations even if a caller supplies a pass flag. */
export function adminBrowserEvidenceErrors(entry, { network, profile }) {
  const errors = [], check = (ok, message) => { if (!ok) errors.push(message); };
  if (!['mainnet', 'testnet'].includes(network) || !record(profile) || !record(profile.viewport))
    return ['Admin browser network or viewport scope is invalid'];
  const receipts = entry?.adminReceipts;
  check(record(receipts) && receipts.actualComponent === true && receipts.syntheticOnly === true
    && exact(receipts.visibleNetworks, visibleNetworks(network)), 'actual AdminPage receipt scope missing');
  check(Array.isArray(receipts?.lists) && exact(receipts.lists.map(list => list?.network), visibleNetworks(network))
    && receipts.lists.every(list => Array.isArray(list.rows) && exact(list.rows.map(row => row?.status), ['confirmed', 'pending', 'cancelled'])
      && list.rows.every(row => record(row) && nonempty(row.expected) && row.text === row.expected)), 'receipt network/status list observations incomplete');
  const targets = receiptTargets(network).map(([key, status]) => `qa-${key}-${status}`);
  check(Array.isArray(receipts?.receipts) && exact(receipts.receipts.map(receipt => receipt?.id), targets)
    && receipts.receipts.every(receipt => record(receipt) && receipt.id === `qa-${receipt.network}-${receipt.status}`
      && receipt.missingFields === (receipt.status === 'pending')
      && Array.isArray(receipt.fields) && exact(receipt.fields.map(field => field?.source), adminReceiptFieldSources(network))
      && receipt.fields.every(field => record(field) && nonempty(field.expectedLabel) && typeof field.expectedValue === 'string'
        && field.actualLabel === field.expectedLabel && field.actualValue === field.expectedValue)),
  'receipt labels, values or missing-field observations incomplete');
  if (network === 'testnet') {
    const audio = entry?.adminAudio;
    check(record(audio) && audio.actualComponent === true && audio.syntheticOnly === true
      && audio.audioPlayed === false && audio.blockedAudioActivations === 0, 'read-only actual AdminPage audio scope missing');
    const widths = profile.name === 'portrait' ? [profile.viewport.width, 320] : [profile.viewport.width];
    check(Array.isArray(audio?.samples) && exact(audio.samples.map(sample => sample?.width), widths)
      && audio.samples.every(sample => record(sample) && Array.isArray(sample.buttons)
        && exact(sample.buttons.map(button => button?.source), adminAudioSources)
        && sample.buttons.every(button => record(button) && nonempty(button.expected) && button.actual === button.expected
          && button.fits === true && record(button.bounds) && Number.isFinite(button.bounds.width) && button.bounds.width > 0
          && Number.isFinite(button.bounds.height) && button.bounds.height >= 44
          && ['left', 'right', 'top', 'bottom'].every(key => Number.isFinite(button.bounds[key]))
          && Array.isArray(button.glyphs) && button.glyphs.length > 0 && button.glyphs.every(rect => record(rect)
            && ['left', 'right', 'top', 'bottom'].every(key => Number.isFinite(rect[key]))
            && rect.right > rect.left && rect.bottom > rect.top
            && rect.left >= button.bounds.left - 2 && rect.right <= button.bounds.right + 2
            && rect.top >= button.bounds.top - 2 && rect.bottom <= button.bounds.bottom + 2))),
    'all audio label glyphs and narrow viewport button bounds were not verified');
  } else check(entry?.adminAudio === undefined, 'Mainnet must not claim an unavailable audio checks view');
  return errors;
}
