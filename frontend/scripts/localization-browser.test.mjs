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
function renderFixture(text) {
  let rendered;
  const oldWindow = globalThis.window, oldDocument = globalThis.document;
  const Probe = () => { useBlocker(() => false); return React.createElement('p', { 'data-router-ready': true }, 'Router ready'); };
  const locale = { locale: 'en', automatic: true, choose() {}, t: value => value };
  const stubs = {
    'react-dom/client': { createRoot: () => ({ render: element => { rendered = element; } }) },
    '../../src/i18n': { useLocale: () => locale, getLocalizationFailures: () => [], resetLocalizationFailures() {} },
    '../../src/locales/config': { supportedLocaleCodes: ['en'], documentLanguage: value => value },
    '../../src/lib/axiosClient': { axiosClient: { defaults: {} } },
    '../../src/pages/Shop': { default: Probe },
    '../../src/pages/shipFleet': { shipSaveNetwork: 'mainnet' },
  };
  try {
    globalThis.window = {};
    globalThis.document = { getElementById: () => ({}) };
    const code = ts.transpileModule(text, { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText;
    const load = name => stubs[name] ?? (name.startsWith('.') ? {} : require(name));
    new Function('require', 'exports', code)(load, {});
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
