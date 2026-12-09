import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { useBlocker } from 'react-router-dom';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('./fixtures/localization-browser.tsx', import.meta.url), 'utf8');

// Execute the real fixture's router setup. Only its large visual surfaces are
// replaced by a hook probe; no network, Pi account, storage or payment is used.
function renderFixture(text, observe = () => {}, network = 'mainnet') {
  let rendered;
  const oldWindow = globalThis.window, oldDocument = globalThis.document;
  const Probe = () => { useBlocker(() => false); return React.createElement('p', { 'data-router-ready': true }, 'Router ready'); };
  const locale = { locale: 'en', automatic: true, choose() {}, t: value => value };
  const client = { defaults: {} };
  const stubs = {
    'react-dom/client': { createRoot: () => ({ render: element => { rendered = element; } }) },
    '../../src/i18n': { useLocale: () => locale, getLocalizationFailures: () => [], resetLocalizationFailures() {} },
    '../../src/locales/config': { supportedLocaleCodes: ['en'], documentLanguage: value => value },
    '../../src/lib/axiosClient': { axiosClient: client },
    '../../src/pages/AdminPage.tsx?raw': { default: readFileSync(new URL('../src/pages/AdminPage.tsx', import.meta.url), 'utf8') },
    '../../src/adminLocale': { adminText: source => source },
    '../../src/pages/Shop': { default: Probe },
    '../../src/pages/shipFleet': { shipSaveNetwork: network },
  };
  try {
    globalThis.window = {};
    globalThis.document = { getElementById: () => ({}) };
    const code = ts.transpileModule(text, { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText;
    const load = name => stubs[name] ?? (name.startsWith('.') ? {} : require(name));
    const fixture = new Function('require', 'exports', code + '\nreturn { adminFixtureState, adminFixtureEvidence, adminAudioSources, adminReceiptSources };')(load, {});
    observe({ ...fixture, adapter: client.defaults.adapter });
    assert.ok(rendered, 'Actual fixture must mount a React root');
    return renderToString(rendered);
  } finally {
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
  }
}

test('actual browser fixture supplies the Data Router required by real navigation blockers', () => {
  assert.match(renderFixture(source), /data-router-ready="true"/);
});

test('negative control: the former MemoryRouter fixture fails the real blocker hook', () => {
  const invalid = source.replace('createMemoryRouter, RouterProvider', 'MemoryRouter')
    .replace(/const router = createMemoryRouter[^\n]+\n/, '')
    .replace('<RouterProvider router={router}/>', '<MemoryRouter><App/></MemoryRouter>');
  assert.notEqual(invalid, source);
  assert.throws(() => renderFixture(invalid), /useBlocker must be used within a data router/);
});


test('admin fixture transport grants only its synthetic session and rejects writes', async () => {
  let fixture;
  renderFixture(source, value => { fixture = value; });
  const read = (url, params) => fixture.adapter({ method: 'get', url, params });
  assert.equal((await read('/user/me')).data.canAdmin, false, 'Guest surfaces must not inherit synthetic owner access');
  fixture.adminFixtureState.active = true;
  try {
    const owner = (await read('/user/me')).data;
    assert.equal(owner.canAdmin, true);
    assert.equal(owner.user.uid, 'qa-owner-0001');
    assert.equal(owner.adminMode, false);
    assert.equal((await read('/admin/status')).data.services.database, true);
    for (const method of ['post', 'put', 'patch', 'delete']) {
      await assert.rejects(fixture.adapter({ method, url: '/admin/payments/qa-mainnet-confirmed/refresh' }), /Writes forbidden/);
    }
    await assert.rejects(read('/admin/payments/qa-mainnet-confirmed/refresh'), /Unexpected admin read/);
    for (const network of ['mainnet', 'testnet', 'unknown']) {
      const all = (await read('/admin/payments', { network, status: 'all' })).data;
      assert.equal(all.total, 3);
      assert.deepEqual(all.payments.map(payment => payment.id), ['confirmed', 'pending', 'cancelled'].map(status => 'qa-' + network + '-' + status));
      for (const status of ['confirmed', 'pending', 'cancelled']) {
        const filtered = (await read('/admin/payments', { network, status })).data;
        assert.deepEqual(filtered.payments.map(payment => payment.status), [status]);
      }
    }
  } finally { fixture.adminFixtureState.active = false; }
  assert.equal((await read('/user/me')).data.canAdmin, false, 'Leaving admin must restore the guest transport');
});

test('admin evidence binds the real audio and receipt source tables to deterministic missing-value cases', () => {
  let fixture;
  renderFixture(source, value => { fixture = value; });
  assert.deepEqual(fixture.adminAudioSources, ['Single Laser', 'Twin Laser', 'Rapid Twin', 'Triple Laser', 'Plasma',
    'Waffen-Upgrade', 'Schild', 'Leistungsboost', 'Schnellfeuer', 'Bombe', 'EMP', 'Boss-Sirene', 'Boss-Explosion',
    'Boss-Sieg', 'Startseitenmusik', 'Spielmusik', 'Boss-Musik']);
  const evidence = fixture.adminFixtureEvidence('en');
  assert.deepEqual(evidence.visibleNetworks, ['mainnet', 'unknown']);
  let testnetFixture;
  renderFixture(source, value => { testnetFixture = value; }, 'testnet');
  assert.deepEqual(testnetFixture.adminFixtureEvidence('en').visibleNetworks, ['mainnet', 'testnet', 'unknown']);
  assert.equal(evidence.audioPlayback, 'blocked-before-handler');
  assert.equal(evidence.receipts.length, 9);
  const populated = evidence.receipts.find(receipt => receipt.id === 'qa-mainnet-confirmed');
  const missing = evidence.receipts.find(receipt => receipt.id === 'qa-mainnet-pending');
  const testnet = evidence.receipts.find(receipt => receipt.id === 'qa-testnet-confirmed');
  assert.equal(populated.payment.amountPi, 1.25);
  assert.equal(populated.payment.quantity, 2);
  assert.equal(populated.payment.receiptPrice.source, 'QA-RECEIPT-QUOTE');
  assert.equal(missing.payment.amountPi, null);
  assert.equal(missing.payment.quantity, null);
  assert.equal(missing.payment.txid, null);
  assert.equal(missing.payment.fromAddress, null);
  assert.equal(missing.payment.toAddress, null);
  assert.equal(testnet.payment.purchasePrice.availability, 'test_payment');
  for (const receipt of evidence.receipts) {
    assert.deepEqual(receipt.fields.map(field => field.source), fixture.adminReceiptSources);
    assert.ok(receipt.fields.every(field => typeof field.label === 'string' && typeof field.value === 'string'));
  }
  assert.equal(missing.fields.find(field => field.source === 'Status').value, 'Offen');
  assert.equal(missing.fields.find(field => field.source === 'Blockchain-TXID').value, 'Not recorded');
  assert.equal(missing.fields.find(field => field.source === 'Quantity').value, 'Nicht dokumentiert');
  assert.equal(evidence.receipts.find(receipt => receipt.id === 'qa-unknown-cancelled').fields.find(field => field.source === 'Netzwerk').value, 'Ungeklärt');
});
