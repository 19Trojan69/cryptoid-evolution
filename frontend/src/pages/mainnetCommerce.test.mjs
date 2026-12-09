import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { languages, translate, hasExplicitTranslation } from '../i18n.ts';
import { mainnetCommerceKeys } from '../locales/mainnetCommerce.ts';

const source = readFileSync(new URL('./AdminMainnetCommerce.tsx', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const planFixture = () => ({ id: 'a'.repeat(32), status: 'open', productId: 'weapon_twin', quantity: 1, weaponModel: 2, amount: .15, network: 'Pi Network', appId: 'reviewed-app', walletAddress: 'G' + 'A'.repeat(55), codeRevision: 'b'.repeat(40), expiresAt: new Date(Date.now() + 600_000).toISOString() });
const checks = [{ id: 'database', ready: true, reason: 'storage_available' }];
const flatten = tree => { const all = []; const visit = node => { if (!node || typeof node !== 'object') return; if (node.type) all.push(node); [node.props?.children].flat(Infinity).forEach(visit); }; visit(tree); return all; };
const text = node => typeof node === 'string' || typeof node === 'number' ? String(node) : node?.props ? [node.props.children].flat(Infinity).map(text).join('') : '';
const same = (a,b) => a && b && a.length === b.length && a.every((value,i) => Object.is(value,b[i]));
function host({ plan = null, available = true, adminMode = false, defer = false } = {}) {
  const slots = [], effects = [], requests = [], posts = [], orders = [], values = new Map([['auth-epoch','a']]);
  let index = 0, props = { accountId: 'pilot-a', canAdmin: true, adminMode, onRequireAuth() { throw Error('unexpected login'); } }, tree;
  const state = { release: { enabled: false, released: false, revision: 0, ready: false, checks }, acceptance: { available, checks, plan }, defer };
  const react = {
    useState(initial) { const i = index++; if (!(i in slots)) slots[i] = { value: typeof initial === 'function' ? initial() : initial }; return [slots[i].value, next => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }]; },
    useRef(initial) { const i = index++; return slots[i] ??= { current: initial }; },
    useCallback(callback, deps) { const i = index++; if (!same(slots[i]?.deps,deps)) slots[i] = { deps, callback }; return slots[i].callback; },
    useEffect(callback, deps) { const i = index++; if (!same(slots[i]?.deps,deps)) { const previous = slots[i]; slots[i] = { deps }; effects.push(() => { previous?.cleanup?.(); slots[i].cleanup = callback(); }); } },
  };
  react.useLayoutEffect = react.useEffect;
  const client = {
    get(path, config) {
      const data = () => structuredClone(path.endsWith('-acceptance') ? state.acceptance : state.release);
      if (state.defer) { let resolve; const promise = new Promise(done => { resolve = response => done(response ?? { data: data() }); }); requests.push({ path, config, resolve }); return promise; }
      requests.push({ path, config }); return Promise.resolve({ data: data() });
    },
    async post(path, body) {
      posts.push({ path, body: structuredClone(body) });
      if (body.action === 'prepare') state.acceptance.plan = planFixture();
      if (body.action === 'hold') { state.release.released = state.release.enabled = false; state.release.revision++; if (state.acceptance.plan?.status === 'open') state.acceptance.plan.status = 'revoked'; }
      return { data: path === '/payments/incomplete' ? { completed: true } : {} };
    },
  };
  const imports = {
    react, 'react/jsx-runtime': jsx, '../lib/axiosClient': { axiosClient: client }, '../config/piOAuth': { PI_AUTH_ATTEMPT_KEY: 'auth-epoch' },
    '../hooks/usePayments': { usePayments: () => ({ orderProduct: async (...args) => { orders.push(args); }, isLoading: false, paymentStatus: '' }) },
    '../i18n': { useLocale: () => ({ t: value => value, locale: 'en' }) }, '../adminLocale': { adminText: value => value, useAdminLocale() { return {t: value => value, locale:'en'}; } },
    '../components/PiPrice': { default: () => null }, './shipFleet': { shipSaveNetwork: 'mainnet' },
    './mainnetReadinessCopy': { readinessLabel: value => value, readinessReason: value => value.reason },
  };
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => { assert.ok(name in imports, `Unmapped ${name}`); return imports[name]; }, sessionStorage: { getItem: key => values.get(key) ?? null }, AbortController, Date });
  const render = next => { props = { ...props, ...next }; index = 0; tree = exports.default(props); effects.splice(0).forEach(run => run()); return flatten(tree); };
  const button = label => flatten(tree).find(node => node.type === 'button' && text(node) === label);
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); render(); };
  render();
  return { state, requests, posts, orders, values, render, flush, button, get tree() { return tree; },
    check() { flatten(tree).find(node => node.type === 'input').props.onChange({ target: { checked: true } }); render(); },
    click(label) { const node = button(label); assert.ok(node,label); node.props.onClick(); },
    unmount() { slots.forEach(slot => slot?.cleanup?.()); },
  };
}

test('owner status reads never prepare a plan or open payment automatically', async () => {
  const h = host(); await h.flush();
  assert.equal(h.requests.length,2); assert.equal(h.posts.length,0); assert.equal(h.orders.length,0);
  assert.equal(h.button('Prepare one payment check').props.disabled,false);
  h.click('Prepare one payment check'); await h.flush();
  assert.deepEqual(h.posts,[{ path: '/admin/mainnet-commerce-acceptance', body: { action: 'prepare', confirm: true } }]);
  assert.equal(h.orders.length,0); assert.ok(text(h.tree).includes('reviewed-app')); assert.ok(text(h.tree).includes('G'+'A'.repeat(55)));
});

test('only reviewed quote plus a deliberate pay action produces the exact scoped order', async () => {
  const plan = planFixture(), h = host({plan}); await h.flush();
  assert.equal(h.button('Pay 0.15 Pi for one Twin Laser charge').props.disabled,true);
  h.click('Pay 0.15 Pi for one Twin Laser charge'); assert.equal(h.orders.length,0);
  h.check(); h.click('Pay 0.15 Pi for one Twin Laser charge'); h.click('Pay 0.15 Pi for one Twin Laser charge'); await h.flush();
  assert.equal(h.orders.length,1,'rapid repeated clicks cannot create a second order');
  assert.deepEqual(structuredClone(h.orders[0].slice(1,3)),[.15,{productId:'weapon_twin',quantity:1,weaponModel:2,mainnetAcceptancePlanId:plan.id}]);
  assert.equal(typeof h.orders[0][4],'function','controlled order supplies a fresh pre-wallet check');
});

test('Admin test mode blocks payment even after quote consent', async () => {
  const h=host({plan:planFixture(),adminMode:true});await h.flush();h.check();h.click('Pay 0.15 Pi for one Twin Laser charge');
  assert.equal(h.orders.length,0);assert.ok(text(h.tree).includes('Switch off Admin test mode before paying. Your check remains saved.'));
});

test('claimed, expired, revoked and malformed quotes cannot open new payments', async () => {
  for(const change of [{status:'claimed',paymentId:'existing-payment'},{status:'expired'},{status:'revoked'},{amount:1},{weaponModel:1},{network:'Pi Testnet'},{walletAddress:'not-a-wallet'}]){
    const h=host({plan:{...planFixture(),...change}});await h.flush();
    assert.equal(h.button('Pay 0.15 Pi for one Twin Laser charge').props.disabled,true,JSON.stringify(change));
    h.click('Pay 0.15 Pi for one Twin Laser charge');assert.equal(h.orders.length,0);
  }
});

test('a deliberate hold cancels an open check while public commerce is already held',async()=>{
  const h=host({plan:planFixture()});await h.flush();assert.equal(h.state.release.released,false);
  assert.equal(h.button('Cancel payment check').props.disabled,false);h.click('Cancel payment check');await h.flush();
  assert.deepEqual(h.posts,[{path:'/admin/mainnet-commerce-release',body:{action:'hold',revision:0}}]);
  assert.equal(h.state.acceptance.plan.status,'revoked');assert.equal(h.orders.length,0);
});

test('account and auth-epoch changes discard consent and reject late previous-account reads',async()=>{
  const h=host({defer:true});await h.flush();const old=h.requests.slice();h.values.set('auth-epoch','b');h.render({accountId:'pilot-b'});
  old[0].resolve({data:{enabled:true,released:true,ready:true,revision:9,checks}});
  old[1].resolve({data:{available:true,checks,plan:planFixture()}});await h.flush();
  assert.equal(h.button('Release ordinary purchases').props.disabled,true);assert.equal(h.button('Pay 0.15 Pi for one Twin Laser charge').props.disabled,true);
  h.unmount();for(const request of h.requests.slice(2))request.resolve();await h.flush();assert.equal(h.orders.length,0);
});

test('fresh pre-wallet validation rejects holds, target changes, expiry and retired owner scopes',async()=>{
  for(const change of ['hold','target','expiry','owner']){
    const h=host({plan:planFixture()});await h.flush();h.check();h.click('Pay 0.15 Pi for one Twin Laser charge');await h.flush();
    const validate=h.orders[0][4];
    if(change==='hold')h.state.acceptance.available=false;
    if(change==='target')h.state.acceptance.plan.appId='different-app';
    if(change==='expiry')h.state.acceptance.plan.expiresAt=new Date(Date.now()-1000).toISOString();
    if(change==='owner'){h.values.set('auth-epoch','retired');h.render({accountId:'pilot-b'});}
    assert.equal(await validate(),false,change);
  }
});

test('new commerce controls and scope explanations are explicitly translated in all nineteen languages',()=>{
  assert.equal(Object.keys(languages).length,19);
  for(const locale of Object.keys(languages))for(const key of mainnetCommerceKeys){
    assert.equal(hasExplicitTranslation(locale,key),true,`${locale}: ${key}`);assert.ok(translate(locale,key).trim());
  }
});


test('claimed payment recovery reconciles the existing id after expiry and holds without any new SDK order', async () => {
  const plan = { ...planFixture(), status: 'claimed', paymentId: 'existing-payment', expiresAt: new Date(Date.now()-60_000).toISOString() };
  const h = host({ plan, available: false }); await h.flush();
  assert.equal(h.button('Resume').props.disabled, false); h.click('Resume'); await h.flush();
  assert.deepEqual(h.posts, [{ path: '/payments/incomplete', body: { payment: { identifier: 'existing-payment' } } }]);
  assert.equal(h.orders.length, 0); assert.ok(text(h.tree).includes('purchase confirmed.'));
});

test('claimed payment reconciliation stays blocked in Admin test mode', async () => {
  const h = host({ plan: { ...planFixture(), status: 'claimed', paymentId: 'existing-payment' }, available: false, adminMode: true }); await h.flush();
  assert.equal(h.button('Resume').props.disabled, true); h.click('Resume'); await h.flush(); assert.equal(h.posts.length, 0);
});
