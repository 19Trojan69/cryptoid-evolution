import * as paint from '../locales/paint.ts';
import * as paymentDiagnostics from './paymentDiagnosticCodes.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { getLocalizationFailures, languages, resetLocalizationFailures, translate } from '../i18n.ts';
import * as fleet from './shipFleet.ts';
import * as evolution from './shipEvolution.ts';
import * as playerCombat from './playerCombat.ts';
import * as attributes from './shipAttributes.ts';
import { hangarCatalog } from '../../../backend/src/hangarCatalog.ts';
import { shipNftEditions } from '../../../backend/src/shipNftCatalog.ts';
import * as liveries from '../../../backend/src/shipLivery.ts';
import { shipNftCopy } from '../locales/shipNft.ts';
import { chargeQuantity, chargeTotal, MAX_CHARGE_QUANTITY } from '../../../backend/src/chargePurchase.ts';
import { piPurchaseAllowed, testPiPurchaseAllowed } from '../../../backend/src/paymentPolicy.ts';
const Price = ({ amount, testnet }) => jsx.jsxs('span', { children: [amount, testnet ? ' Test-Pi' : ' Pi'] });

test('account mismatch guidance has explicit translations for every supported language', () => {
  const source = 'Your Pi Browser account does not match this game session. Sign in with the same Pi account before retrying.';
  for (const locale of Object.keys(languages)) {
    const text = translate(locale, source);
    assert.ok(text.trim(), locale);
    if (locale !== 'en') assert.notEqual(text, source, locale);
  }
});
function component(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, sessionStorage: { getItem: () => null }, require: name => { if(name === '../locales/paint') return paint; if(name === './paymentDiagnosticCodes') return paymentDiagnostics; assert.ok(name in imports, `Unmapped ${name}`); return imports[name]; } });
  return exports.default;
}
const nodes = tree => { const result = []; const walk = node => { if (!node || typeof node !== 'object') return; if (node.type) result.push(node); [node.props?.children].flat(Infinity).forEach(walk); }; walk(tree); return result; };
const base = { '../locales/paint': paint, './paymentDiagnosticCodes': paymentDiagnostics, 'react/jsx-runtime': jsx, '../components/PiPrice': { default: Price }, '../i18n': { useLocale: () => ({ locale: 'en', t: value => value }) } };

test('checkout controls show the actual network and preserve exact quantity and total', () => {
  for (const locale of Object.keys(languages)) for (const network of ['mainnet', 'testnet']) {
    const imports = { ...base, '../i18n': { useLocale: () => ({ locale, t: value => translate(locale, value) }) } };
    const Once = component('./TestPiPurchase.tsx', imports);
    const once = renderToStaticMarkup(jsx.jsx(Once, { price: 9.9, network, onBuy() {} }));
    assert.ok(once.includes(network === 'testnet' ? 'Test-Pi' : ' Pi'));
    if (network === 'mainnet') assert.ok(!once.includes('Test-Pi'));
    const buyLabel = translate(locale, network === 'testnet' ? 'Buy with Test-Pi' : 'Buy with Pi');
    assert.ok(once.includes(buyLabel), locale);
    const Batch = component('./WeaponPurchase.tsx', { ...imports, react: { useState: () => ['5', () => {}] }, '../../../backend/src/chargePurchase': { chargeQuantity, chargeTotal, MAX_CHARGE_QUANTITY }, './weaponStock.css': {} });
    const purchases = [];
    const tree = nodes(Batch({ network, id: 'weapon_twin', price: 0.02, count: 7, disabled: false, onBuy: (quantity, total) => purchases.push({ quantity, total }) }));
    const button = tree.find(node => node.props.className === 'weapon-buy-button');
    assert.ok(button.props['aria-label'].startsWith(buyLabel), locale);
    assert.equal(tree.find(node => node.type === Price).props.testnet, network === 'testnet');
    button.props.onClick(); assert.deepEqual(purchases, [{ quantity: 5, total: 0.1 }]);
  }
});

const Panel = component('./ShipSelectionPanel.tsx', { ...base, './ShipPreview': { default: () => null }, './shipFleet': fleet, './shipEvolution': evolution, './shipAttributes': attributes,
  '../../../backend/src/shipNftCatalog': { shipNftEditions }, '../../../backend/src/shipLivery.ts': liveries,
  '../locales/shipNft': { shipNftCopy }, './shipNftVisibility': { shipNftMainnetVisible: true } });
const defaults = { view: 'shop', skin: fleet.playerSkins[0], focusStage: 2, ownedStage: 1, fleet: { 'grey-scout': { grey: 1 } }, shards: 1000, locale: 'en',
  offers: hangarCatalog.filter(offer => offer.kind === 'ship_upgrade'), message: '', selectedSkinId: 'grey-scout', t: value => value,
  onStageChange() {}, onColorChange() {}, onBuyStandard() {}, onEquipPreview() {}, onOpenShop() {} };

test('ship upgrade checkout requires released capability, existing base hull and prior stage', () => {
  for (const network of ['mainnet', 'testnet']) {
    const purchases = [];
    const tree = props => nodes(Panel({ ...defaults, paymentNetwork: network, upgradesPurchasable: true, onBuyUpgrade: stage => purchases.push(stage), ...props }));
    const buy = props => tree(props).find(node => node.type === 'button' && Array.isArray(node.props.children) && node.props.children[0] === 'Buy for');
    assert.equal(buy({ upgradesPurchasable: false }), undefined);
    assert.equal(Boolean(buy({}).props.disabled), false);
    assert.equal(Boolean(buy({ fleet: {} }).props.disabled), true);
    assert.equal(Boolean(buy({ purchaseBusy: true }).props.disabled), true);
    assert.equal(Boolean(buy({ focusStage: 3, ownedStage: 1 }).props.disabled), true);
    assert.equal(Boolean(buy({ focusStage: 3, ownedStage: 2 }).props.disabled), false);
    buy({}).props.onClick(); buy({ focusStage: 3, ownedStage: 2 }).props.onClick();
    assert.deepEqual(purchases, [2, 3]);
    const price = tree({}).find(node => node.type === Price && node.props.amount === 9.9);
    assert.equal(price.props.testnet, network === 'testnet');
  }
});

function missionHost(network, released, { locale = 'en', diagnostic = '' } = {}) {
  const states = [], refs = [], effects = [], orders = [];
  let stateIndex = 0, refIndex = 0, mounted = false;
  const react = {
    useState(initial) { const i = stateIndex++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], value => { states[i] = value; }]; },
    useRef(value) { return refs[refIndex++] ??= { current: value }; }, useCallback: fn => fn,
    useEffect(fn) { if (!mounted) effects.push(fn); },
  };
  const Purchase = () => null;
  const WeaponPreview = component('./WeaponPreview.tsx', {
    ...base, react: { memo: fn => fn }, './shipEvolution': evolution, './playerCombat': playerCombat,
    './ShipPreview': { default: () => null }, './weaponPreview.css': {},
  });
  const Mission = component('./MissionWeaponShop.tsx', { ...base, './shipEvolution': evolution, '../i18n': { useLocale: () => ({ locale, t: (value, params) => translate(locale, value, params) }) }, react, '../lib/axiosClient': { axiosClient: { get: async () => ({ data: { offers: hangarCatalog, mainnetReleased: released } }) } },
    '../hooks/usePayments': { usePayments: () => ({ orderProduct: (...args) => orders.push(args), isLoading: false, paymentDiagnostic: diagnostic }) },
    './shipFleet': { shipSaveNetwork: network, selectedShip: () => ({ skin: { sprite: 1 }, color: { id: 'grey' } }) },
    '../../../backend/src/hangarCatalog': { hangarCatalog }, '../../../backend/src/paymentPolicy': { piPurchaseAllowed, testPiPurchaseAllowed },
    '../../../backend/src/missionPower': { missionPowerOffers: hangarCatalog.filter(offer => offer.kind === 'power') },
    './WeaponPurchase': { default: Purchase }, './WeaponPreview': { default: WeaponPreview }, './PowerPreview': { default: () => null }, './WeaponTutorial': { default: () => null }, './ReloadConfirmation': { default: () => null },
    './weaponSymbols': { weaponSymbols: ['', 'I', 'II', 'III', 'IV', 'V'] }, './missionWeaponShop.css': {} });
  const render = (props = {}) => { stateIndex = refIndex = 0; const tree = Mission({ authenticated: true, admin: false, timers: [], refreshInventory: async () => false, refreshPowers: async () => {}, onPaymentBusy() {}, onClose() {}, ...props }); mounted = true; return nodes(tree); };
  render(); effects.forEach(fn => fn());
  return { render, orders, Purchase, WeaponPreview };
}

test('paused mission purchase UI requires Mainnet release and carries matching product, model, quantity and total', async () => {
  const blocked = missionHost('mainnet', false), ready = missionHost('mainnet', true), testnet = missionHost('testnet', false);
  for (let i = 0; i < 40; i++) await Promise.resolve();
  assert.equal(blocked.render().filter(node => node.type === blocked.Purchase).length, 0);
  const mainOffers = ready.render().filter(node => node.type === ready.Purchase);
  assert.equal(mainOffers.length, 4);
  const twin = mainOffers.find(node => node.props.id === 'weapon_twin');
  assert.equal(twin.props.network, 'mainnet'); assert.equal(Boolean(twin.props.disabled), false);
  twin.props.onBuy(5, 0.1);
  assert.deepEqual(structuredClone(ready.orders[0].slice(1, 3)), [0.1, { productId: 'weapon_twin', quantity: 5, weaponModel: 2 }]);
  assert.ok(ready.orders[0][0].endsWith(' · Pi')); assert.ok(!ready.orders[0][0].includes('Test-Pi'));
  const publicTestnet = testnet.render().filter(node => node.type === testnet.Purchase);
  assert.deepEqual(publicTestnet.map(node => node.props.id), ['weapon_twin', 'weapon_rapid_twin']);
  assert.ok(publicTestnet.every(node => node.props.network === 'testnet'));
});


test('all 19 languages localize mission payment memos and saved diagnostics while retaining exact order metadata', async () => {
  const providerText = 'Untranslated provider explanation';
  const diagnostic = `${providerText} · HTTP 502 · payment_approval_failed`;
  const source = 'Payment could not be confirmed. Check your account and retry.';
  const offer = hangarCatalog.find(item => item.id === 'weapon_twin');
  assert.ok(offer);
  assert.equal(Object.keys(languages).length, 19);
  resetLocalizationFailures();
  for (const locale of Object.keys(languages)) {
    for (const network of ['mainnet', 'testnet']) {
      const h = missionHost(network, network === 'mainnet', { locale, diagnostic });
      for (let i = 0; i < 40; i++) await Promise.resolve();
      const rendered = h.render();
      const purchase = rendered.find(node => node.type === h.Purchase && node.props.id === offer.id);
      assert.ok(purchase, `${locale}/${network}: existing weapon purchase must remain available`);
      purchase.props.onBuy(5, 0.1);
      assert.equal(h.orders[0][0], `Cryptoid ${translate(locale, offer.name)} · 5 × 45s · ${network === 'testnet' ? 'Test-Pi' : 'Pi'}`);
      assert.deepEqual(structuredClone(h.orders[0].slice(1, 3)), [0.1, { productId: 'weapon_twin', quantity: 5, weaponModel: 2 }]);
      assert.equal(typeof h.orders[0][3], 'function', 'the original confirmation callback is retained');
      const alerts = rendered.filter(node => node.props.role === 'alert').map(node => renderToStaticMarkup(node)).join('');
      assert.ok(alerts.includes(translate(locale, source)), `${locale}/${network}: payment explanation must be localized`);
      assert.ok(alerts.includes('HTTP 502 · payment_approval_failed'), 'only the recognized protocol codes remain visible');
      assert.ok(!alerts.includes(providerText), `${locale}/${network}: arbitrary provider prose must not become UI copy`);
    }
  }
  assert.deepEqual(getLocalizationFailures(), [], 'actual payment presentation must never use an emergency translation fallback');
  resetLocalizationFailures();
});

test('base preview matches the mounted guns and a parked charge is separate from the active weapon', () => {
  resetLocalizationFailures();
  for (const locale of Object.keys(languages)) {
    const host = missionHost('testnet', false, { locale });
    const textOf = node => renderToStaticMarkup(node).replace(/<[^>]*>/g, '');
    for (const stage of [2, 3, 1]) {
      const props = { stage, timers: [0, 0, 7000, 0, 0, 0], stock: { weapon_twin: 8 }, onSelect() {} };
      const cards = host.render(props).filter(n => n.type === 'article');
      assert.deepEqual(cards.map(n => n.props['data-active']), [true, false, false, false, false]);
      for (const card of cards) {
        const level = card.props['data-level'];
        const preview = nodes(card).find(n => n.type === host.WeaponPreview);
        const rendered = preview.type(preview.props);
        const expectedInterval = (stage === 3 || level >= 3) ? 220 : 320;
        assert.equal(rendered.props.style['--burst-cycle'], (expectedInterval * 4) + 'ms');
        assert.equal(rendered.props.className, 'weapon-fire-preview weapon-fire-preview-level-' + Math.max(stage, level));
        const volleys = nodes(rendered).filter(n => n.props.className === 'weapon-fire-preview-volley');
        const shots = attributes.makeShipVolley('grey-scout', stage, level, 0, 0, false, () => 1);
        assert.equal(volleys.length, 4);
        for (const volley of volleys) {
          const offsets = nodes(volley).filter(n => n.type === 'i').map(n => n.props.style['--shot-x']);
          assert.deepEqual(offsets, shots.map(shot => shot.x + 'px'));
        }
      }
      const baseText = textOf(cards[0]);
      assert.ok(baseText.includes(translate(locale, 'Base weapon')));
      assert.ok(baseText.includes(translate(locale, stage === 1 ? 'Single laser' : stage === 2 ? 'Twin fire' : 'Rapid Twin')));
      assert.ok(baseText.includes(translate(locale, ['Standard', 'Advanced', 'Elite'][stage - 1])));
      assert.ok(textOf(cards[1]).includes(translate(locale, 'Charge paused') + ' · 7 s'));
      for (const source of ['paid', 'pickup']) {
        const twin = host.render({ ...props, source, activeLevel: 2, pickupLevel: 2, pickupMs: source === 'pickup' ? 5000 : 0 })
          .find(n => n.props['data-level'] === 2);
        assert.equal(twin.props['data-active'], true);
        assert.equal(textOf(twin).includes(translate(locale, 'Charge paused')), source === 'pickup');
        if (source === 'paid') assert.ok(textOf(twin).includes(translate(locale, 'Remaining time') + ': 7 s'));
        else assert.ok(textOf(twin).includes(translate(locale, 'Weapon pickup') + ': 5 s'));
      }
      assert.equal(host.orders.length, 0);
    }
  }
  assert.deepEqual(getLocalizationFailures(), []);
});
