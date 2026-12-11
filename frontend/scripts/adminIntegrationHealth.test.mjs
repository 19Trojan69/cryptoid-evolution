import test from 'node:test';
import assert from 'node:assert/strict';
import { componentHost } from './componentTestHost.mjs';
import { adminText } from '../src/adminLocale.ts';
import { localizedIntegrationDetail } from '../src/locales/integrationDetail.ts';
import { integrationQuality, INTEGRATION_REFRESH_MS, RESPONSE_SCALE_MS, startIntegrationPolling } from '../src/pages/adminIntegrationHealth.ts';
import { readinessLabel, readinessReason, readinessLabels, readinessReasons } from '../src/pages/mainnetReadinessCopy.ts';
import { mainnetReadinessTranslations } from '../src/locales/mainnetReadiness.ts';
import { hasExplicitTranslation, translate } from '../src/i18n.ts';

const check = (responseMs, status = 'ok') => ({ id: 'database', label: 'MongoDB-Verbindung', status, responseMs, detail: 'Leseabfrage' });
const report = n => ({ checkedAt: `2026-11-19T09:03:${String(n).padStart(2, '0')}Z`, checks: [check(98)],
  nfts: { purchasable: false, ownerReleased: false, walletSigning: 'not_verified', reservationMode: false, checks: [], explanation: 'Noch offen' } });

function clockHost() {
  let visible = true, online = true, subscriber = null, time = 0, nextId = 1;
  const timers = new Map();
  const host = {
    isVisible: () => visible, isOnline: () => online,
    subscribe(fn) { subscriber = fn; return () => { subscriber = null; }; },
    setTimer(fn, delay) { const id = nextId++; timers.set(id, { fn, at: time + delay }); return id; },
    clearTimer(id) { timers.delete(id); },
  };
  return { host, timers,
    get subscribed() { return Boolean(subscriber); },
    visibility(value) { visible = value; subscriber?.(); },
    connectivity(value) { online = value; subscriber?.(); },
    advance(ms) {
      const until = time + ms;
      while (true) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > until) break;
        time = next[1].at; timers.delete(next[0]); next[1].fn();
      }
      time = until;
    },
  };
}
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };

test('readiness distinguishes configuration, wallet, checkout, Pi approval and NFT evidence in every locale', () => {
  assert.equal(Object.keys(readinessLabels).length, 9);
  const keys = [...Object.values(readinessLabels), ...Object.values(readinessReasons), 'Alle Voraussetzungen bleiben gemeinsam verpflichtend.', 'Nachweis fehlt oder ist nicht prüfbar.'];
  assert.equal(Object.keys(mainnetReadinessTranslations).length, 19);
  for (const [locale, entries] of Object.entries(mainnetReadinessTranslations)) for (const key of keys) {
    assert.equal(typeof entries[key], 'string', `${locale}: ${key}`);
    assert.ok(entries[key].trim(), `${locale}: ${key}`);
    assert.ok(hasExplicitTranslation(locale, key), `${locale}: ${key}`);
    assert.equal(translate(locale, key), entries[key]);
  }
  assert.match(readinessReason({id:'piPayments',ready:true,reason:'configured'}), /kein Zahlungsnachweis/);
  assert.notEqual(readinessReason({id:'piPayments',ready:true,reason:'configured'}), readinessReason({id:'walletCheckout',ready:true,reason:'verified_existing_receipt'}));
  const unknown = {id:'provider-secret-token',ready:false,reason:'https://secret.invalid/key'};
  assert.equal(readinessLabel(unknown.id), 'Nachweis fehlt oder ist nicht prüfbar.');
  assert.equal(readinessReason(unknown), 'Nachweis fehlt oder ist nicht prüfbar.');
});

test('release view keeps the global gate disabled and explains actual unmet capabilities', async () => {
  const pending = [], writes = [];
  const h = componentHost('src/pages/AdminMainnetRelease.tsx', 'AdminMainnetRelease', {}, {
    adminText, useAdminLocale: () => ({t: adminText, locale: "de"}), useCallback: fn => fn, readinessLabel, readinessReason,
    axiosClient: { get: () => new Promise(resolve => pending.push(resolve)), post: (...args) => { writes.push(args); throw Error('unexpected release'); } },
  });
  await h.flush();
  pending[0]({data:{enabled:false,released:false,revision:2,ready:false,checks:[
    {id:'piPayments',ready:true,reason:'configured'},
    {id:'walletConnection',ready:false,reason:'approved_wallet_evidence_required'},
    {id:'nftIssuance',ready:false,reason:'pi_nft_issuance_not_established'},
  ]}});
  await h.flush();
  const text = JSON.stringify(h.nodes());
  assert.match(text, /kein Zahlungsnachweis/);
  assert.match(text, /App-Wallet muss belegt/);
  assert.match(text, /Pi-NFT-Ausgabeweg ist noch nicht belegt/);
  const release = h.nodes().find(n => n.type === 'button' && JSON.stringify(n.props.children).includes('Mainnet vollständig freigeben'));
  assert.equal(release.props.disabled, true);
  await release.props.onClick();
  assert.equal(writes.length, 0);
  h.unmount();
});

test('a confirmed operator hold explains an unavailable readiness inspection and keeps new release disabled', async () => {
  const writes = [], reads = [];
  const h = componentHost('src/pages/AdminMainnetRelease.tsx', 'AdminMainnetRelease', {}, {
    adminText, useAdminLocale: () => ({t: adminText, locale: "de"}), useCallback: fn => fn, readinessLabel, readinessReason,
    axiosClient: {
      get: () => new Promise(resolve => reads.push(resolve)),
      post: async (path, body) => {
        writes.push({ path, body });
        return { data: { enabled: false, released: false, revision: 8, ready: false,
          checks: [{ id: 'readinessInspection', ready: false, reason: 'readiness_inspection_unavailable' }] } };
      },
    },
  });
  await h.flush();
  reads[0]({ data: { enabled: false, released: true, revision: 7, ready: false,
    checks: [{ id: 'readinessInspection', ready: false, reason: 'readiness_inspection_unavailable' }] } });
  await h.flush();
  const hold = h.nodes().find(n => n.type === 'button' && JSON.stringify(n.props.children).includes('Freigabe zurücknehmen'));
  assert.equal(hold.props.disabled, false);
  hold.props.onClick();
  await h.flush();
  assert.deepEqual(writes, [{ path: '/admin/mainnet-release', body: { action: 'hold', revision: 7 } }]);
  const text = JSON.stringify(h.nodes());
  assert.match(text, /Prüfung der Mainnet-Bereitschaft/);
  assert.match(text, /Die Mainnet-Bereitschaft kann derzeit nicht geprüft werden\. Neue Käufe bleiben gesperrt\./);
  assert.doesNotMatch(text, /Vollbetrieb freigegeben|readiness_inspection_unavailable/);
  const blocked = h.nodes().find(n => n.type === 'button' && JSON.stringify(n.props.children).includes('Mainnet vollständig freigeben'));
  assert.equal(blocked.props.disabled, true);
  blocked.props.onClick();
  await h.flush();
  assert.equal(writes.length, 1);
  h.unmount();
});

function polling() {
  const clock = clockHost(), requests = [], results = [], errors = [], busy = [], modes = [];
  const poll = startIntegrationPolling({ host: clock.host,
    request: signal => new Promise((resolve, reject) => requests.push({ signal, resolve, reject })),
    onResult: result => results.push(result), onError: error => { errors.push(error); return error !== 'denied'; },
    onBusy: value => busy.push(value), onMode: mode => modes.push(mode),
  });
  return { ...clock, clock, requests, results, errors, busy, modes, ...poll };
}

test('NFT preparation keeps prepared product mappings distinct from a working checkout', async () => {
  let respond;
  const h = componentHost('src/pages/AdminNftPreparation.tsx', 'AdminNftPreparation', {}, {
    adminText, useAdminLocale: () => ({t: adminText, locale: "de"}), useCallback: fn => fn,
    axiosClient: {get: () => new Promise(resolve => {respond = resolve;})},
  });
  await h.flush();
  respond({data:{phase:'preparation',publishable:false,catalogHash:'test',summary:{total:500,bosses:200,ships:60,retro:240,
    missingImageUris:500,missingMetadataUris:500,missingDescriptions:0,unlinkedNftProducts:0,preparedNftProducts:390,silhouetteDesigns:98}}});
  await h.flush();
  const text = JSON.stringify(h.nodes());
  assert.match(text, /390 NFT-Editionen brauchen noch eine Kaufanbindung/);
  assert.equal(h.nodes().some(node => node.props.children?.includes('0 NFT-Editionen brauchen noch eine Kaufanbindung')), false);
  h.unmount();
});

test('latency thresholds include the screenshot values and exact color boundaries', () => {
  for (const [ms, tone] of [[0, 'good'], [98, 'good'], [284, 'good'], [500, 'good'], [501, 'fair'], [592, 'fair'], [1000, 'fair'], [1001, 'slow'], [2500, 'slow'], [2501, 'bad'], [4000, 'bad'], [9000, 'bad']]) {
    assert.equal(integrationQuality(check(ms)).tone, tone, String(ms));
  }
});

test('unknown evidence stays neutral, failures turn red, warnings never look healthy, stale values lose their glow', () => {
  assert.equal(integrationQuality(check(592, 'unknown')).tone, 'unknown');
  assert.equal(integrationQuality(check(592, 'unknown')).responseMs, null);
  assert.equal(integrationQuality(check(2, 'error')).tone, 'bad');
  assert.equal(integrationQuality(check(2, 'warning')).tone, 'slow');
  for (const status of ['ok', 'warning', 'error', 'unknown']) {
    assert.equal(integrationQuality(check(98, status), true).tone, 'unknown');
    assert.equal(integrationQuality(check(98, status), true).responseMs, null);
  }
  for (const ms of [-1, NaN, Infinity]) assert.equal(integrationQuality(check(ms)).tone, 'unknown');
});

test('one immediate read, no overlap, then a single 15-second timer after completion', async () => {
  const p = polling();
  assert.equal(p.requests.length, 1);
  p.refresh(); p.advance(60_000);
  assert.equal(p.requests.length, 1);
  assert.equal(p.timers.size, 0);
  p.requests[0].resolve('first'); await flush();
  assert.deepEqual(p.results, ['first']);
  assert.equal(p.timers.size, 1);
  p.advance(INTEGRATION_REFRESH_MS - 1);
  assert.equal(p.requests.length, 1);
  p.advance(1);
  assert.equal(p.requests.length, 2);
  p.advance(60_000);
  assert.equal(p.requests.length, 2);
  p.stop();
});

test('backgrounding cancels reads, return checks immediately, stale replies cannot overwrite newer data', async () => {
  const p = polling();
  p.visibility(false);
  assert.equal(p.requests[0].signal.aborted, true);
  p.advance(120_000);
  assert.equal(p.requests.length, 1);
  assert.equal(p.modes.at(-1), 'hidden');
  p.visibility(true);
  assert.equal(p.requests.length, 2);
  p.requests[1].resolve('current'); await flush();
  p.requests[0].resolve('obsolete'); await flush();
  assert.deepEqual(p.results, ['current']);
  assert.equal(p.timers.size, 1);
  p.stop();
});

test('offline cancels the next timer and reconnect performs an immediate check', async () => {
  const p = polling(); p.requests[0].resolve('first'); await flush();
  p.connectivity(false);
  assert.equal(p.timers.size, 0);
  p.advance(120_000);
  assert.equal(p.requests.length, 1);
  assert.equal(p.modes.at(-1), 'offline');
  p.connectivity(true);
  assert.equal(p.requests.length, 2);
  p.stop();
});

test('transient failures retry, authorization denial stops, explicit refresh can check a restored session', async () => {
  const p = polling(); p.requests[0].reject('temporary'); await flush();
  assert.equal(p.timers.size, 1);
  p.advance(INTEGRATION_REFRESH_MS);
  p.requests[1].reject('denied'); await flush();
  assert.equal(p.modes.at(-1), 'blocked');
  assert.equal(p.timers.size, 0);
  p.visibility(false); p.visibility(true); p.advance(120_000);
  assert.equal(p.requests.length, 2);
  p.refresh(); assert.equal(p.requests.length, 3);
  p.requests[2].resolve('restored'); await flush();
  assert.deepEqual(p.results, ['restored']); p.stop();
});

test('unmount removes listeners, aborts a pending read and rejects its late response', async () => {
  const p = polling(); p.stop();
  assert.equal(p.clock.subscribed, false);
  assert.equal(p.requests[0].signal.aborted, true);
  const busyBefore = [...p.busy];
  p.requests[0].resolve('late'); await flush(); p.advance(120_000);
  assert.deepEqual(p.results, []);
  assert.deepEqual(p.busy, busyBefore);
  assert.equal(p.timers.size, 0);
  p.refresh(); assert.equal(p.requests.length, 1);
});

test('actual cards render readable ratings, truthful capped meter values and neutral unavailable states', () => {
  const env = { adminText, useAdminLocale: () => ({t: adminText, locale: "de"}), integrationQuality, localizedIntegrationDetail, RESPONSE_SCALE_MS };
  for (const [ms, tone] of [[98, 'good'], [592, 'fair'], [1800, 'slow'], [3000, 'bad'], [9000, 'bad']]) {
    const h = componentHost('src/pages/AdminIntegrationHealth.tsx', 'IntegrationHealthCheck', { check: check(ms) }, env);
    assert.ok(h.nodes().some(n => n.props.className === `admin-health-check ${tone}`));
    const meter = h.nodes().find(n => n.props.role === 'meter');
    assert.equal(meter.props['aria-valuenow'], Math.min(ms, RESPONSE_SCALE_MS));
    assert.match(meter.props['aria-valuetext'], /ms/);
    assert.ok(h.nodes().find(n => n.props.className === 'admin-health-quality').props.children[0]);
    h.unmount();
  }
  for (const props of [{ check: check(592, 'unknown') }, { check: check(98), stale: true }]) {
    const h = componentHost('src/pages/AdminIntegrationHealth.tsx', 'IntegrationHealthCheck', props, env);
    assert.equal(h.nodes().some(n => n.props.role === 'meter'), false);
    assert.ok(h.nodes().some(n => n.props.className === 'admin-health-check unknown'));
    h.unmount();
  }
});

test('only a current, server-approved session prompt offers explicit sign-in and rechecks after returning', async () => {
  const clock = clockHost(), requests = [];
  let attempts = 0;
  const onSignIn = async () => { attempts++; };
  const h = componentHost('src/pages/AdminIntegrationHealth.tsx', 'AdminIntegrationHealth', { onSignIn }, {
    adminText, useAdminLocale: () => ({ t: adminText, locale: "de" }), browserIntegrationPollingHost: () => clock.host,
    startIntegrationPolling, window: {}, isAxiosError: () => false,
    axiosClient: { get(path, { signal }) {
      assert.equal(path, '/admin/integration-health');
      return new Promise(resolve => requests.push({ signal, resolve }));
    } },
  });
  const retry = () => h.nodes().find(n => n.type === 'button' && n.props.children.includes('Mit Pi anmelden'));
  const respond = async (status, offerPiSignIn, id = 'piAuth') => {
    requests.at(-1).resolve({ data: { ...report(23), offerPiSignIn, checks: [{ ...check(70, status), id }] } });
    await h.flush();
  };
  for (const record of [['unknown', false], ['unknown', undefined], ['error', true], ['unknown', true, 'piPayments']]) {
    await respond(...record);
    assert.equal(retry(), undefined);
    clock.advance(INTEGRATION_REFRESH_MS);
  }
  await respond('unknown', true);
  assert.equal(attempts, 0);
  assert.equal(retry().props.disabled, false);
  h.update({ onSignIn: undefined });
  assert.equal(retry(), undefined);
  h.update({ onSignIn });
  clock.visibility(false); await h.flush();
  assert.equal(retry(), undefined);
  clock.visibility(true); await respond('unknown', true);
  retry().props.onClick();
  assert.equal(attempts, 1);
  h.update({ signingIn: true });
  assert.equal(retry(), undefined);
  assert.equal(clock.timers.size, 0);
  const before = requests.length;
  h.update({ signingIn: false });
  assert.equal(requests.length, before + 1);
  await respond('ok', false);
  assert.equal(retry(), undefined);
  assert.equal(attempts, 1);
  h.unmount();
});

function sessionHealthPanel() {
  const clock = clockHost(), requests = [];
  let attempts = 0;
  const h = componentHost('src/pages/AdminIntegrationHealth.tsx', 'AdminIntegrationHealth', {
    onSignIn: async () => { attempts++; },
  }, {
    adminText, useAdminLocale: () => ({ t: adminText, locale: 'de' }),
    browserIntegrationPollingHost: () => clock.host, startIntegrationPolling, window: {},
    isAxiosError: error => error?.isAxiosError === true,
    axiosClient: { get(path, { signal }) {
      assert.equal(path, '/admin/integration-health');
      return new Promise((resolve, reject) => requests.push({ signal, resolve, reject }));
    } },
  });
  return { h, clock, requests, get attempts() { return attempts; },
    retry: () => h.nodes().find(n => n.type === 'button' && n.props.children.includes('Mit Pi anmelden')),
    cards: () => h.nodes().filter(n => typeof n.type === 'function' && n.type.name === 'IntegrationHealthCheck'),
    busy: () => h.nodes().some(n => n.props.role === 'status' && n.props.children.includes('Verbindungen werden abgefragt …')),
    errors: () => h.nodes().filter(n => n.props.role === 'alert'),
    respond: async (request, status, offerPiSignIn, detail) => {
      request.resolve({ data: { ...report(status === 'ok' ? 52 : 23), offerPiSignIn,
        checks: [{ ...check(70, status), id: 'piAuth', detail }] } });
      await h.flush();
    },
  };
}

test('sign-in retires pending health reads even when obsolete results settle during or after authentication', async t => {
  for (const outcome of ['resolve', 'reject']) for (const timing of ['during sign-in', 'after current result']) {
    await t.test(`${outcome} ${timing}`, async st => {
      const p = sessionHealthPanel();
      st.after(() => p.h.unmount());
      await p.respond(p.requests[0], 'unknown', true, 'previous offer');
      assert.ok(p.retry());
      p.clock.advance(INTEGRATION_REFRESH_MS); await p.h.flush();
      const obsolete = p.requests[1];
      assert.equal(p.busy(), true);
      assert.equal(p.retry().props.disabled, true);

      p.h.update({ signingIn: true });
      assert.equal(obsolete.signal.aborted, true);
      assert.equal(p.retry(), undefined);
      assert.equal(p.cards().length, 0);
      assert.equal(p.busy(), false);
      assert.equal(p.clock.timers.size, 0);
      const settleObsolete = async () => {
        if (outcome === 'resolve') await p.respond(obsolete, 'unknown', true, 'obsolete offer');
        else { obsolete.reject({ isAxiosError: true, response: { status: 403 } }); await p.h.flush(); }
      };
      if (timing === 'during sign-in') {
        await settleObsolete();
        assert.equal(p.retry(), undefined);
        assert.equal(p.cards().length, 0);
        assert.equal(p.busy(), false);
        assert.equal(p.errors().length, 0);
        assert.equal(p.clock.timers.size, 0);
        p.clock.advance(INTEGRATION_REFRESH_MS);
        assert.equal(p.requests.length, 2);
      }

      p.h.update({ signingIn: false });
      assert.equal(p.requests.length, 3);
      assert.equal(p.busy(), true);
      await p.respond(p.requests[2], 'ok', false, 'current confirmed account');
      assert.equal(p.cards()[0].props.check.detail, 'current confirmed account');
      assert.equal(p.cards()[0].props.stale, false);
      const currentView = JSON.stringify(p.h.nodes());
      const currentTimers = [...p.clock.timers.entries()];
      if (timing === 'after current result') await settleObsolete();
      assert.equal(JSON.stringify(p.h.nodes()), currentView);
      assert.deepEqual([...p.clock.timers.entries()], currentTimers);
      assert.equal(p.retry(), undefined);
      assert.equal(p.errors().length, 0);
      assert.equal(p.busy(), false);
      assert.equal(p.clock.timers.size, 1);
      assert.equal(p.attempts, 0, 'health reads and lifecycle changes never initiate sign-in');
    });
  }
});

test('offline and failed refreshes retire a previous sign-in offer until a fresh server-approved result', async t => {
  const p = sessionHealthPanel();
  t.after(() => p.h.unmount());
  await p.respond(p.requests[0], 'unknown', true, 'initial offer');
  assert.ok(p.retry());
  p.clock.connectivity(false); await p.h.flush();
  assert.equal(p.retry(), undefined);
  assert.equal(p.cards()[0].props.stale, true);
  assert.equal(p.clock.timers.size, 0);
  p.clock.advance(2 * INTEGRATION_REFRESH_MS);
  assert.equal(p.requests.length, 1);

  p.clock.connectivity(true); await p.h.flush();
  assert.equal(p.requests.length, 2);
  assert.equal(p.retry(), undefined, 'reconnection alone cannot restore the old offer');
  await p.respond(p.requests[1], 'unknown', true, 'fresh offer');
  assert.equal(p.retry().props.disabled, false);
  p.clock.advance(INTEGRATION_REFRESH_MS); await p.h.flush();
  assert.equal(p.retry().props.disabled, true);
  p.requests[2].reject(Error('temporary transport failure')); await p.h.flush();
  assert.equal(p.retry(), undefined);
  assert.equal(p.cards()[0].props.stale, true);
  assert.equal(p.errors().length, 1);
  assert.equal(p.clock.timers.size, 1);

  p.clock.advance(INTEGRATION_REFRESH_MS); await p.h.flush();
  assert.equal(p.retry(), undefined);
  await p.respond(p.requests[3], 'unknown', true, 'latest approved offer');
  assert.equal(p.retry().props.disabled, false);
  assert.equal(p.cards()[0].props.stale, false);
  assert.equal(p.errors().length, 0);
  assert.equal(p.attempts, 0);
});

test('actual panel keeps the last result during refresh, marks failures stale and clears it after access denial', async () => {
  const clock = clockHost(), requests = [];
  const h = componentHost('src/pages/AdminIntegrationHealth.tsx', 'AdminIntegrationHealth', {}, {
    adminText, useAdminLocale: () => ({t: adminText, locale: "de"}), browserIntegrationPollingHost: () => clock.host,
    startIntegrationPolling, integrationQuality, localizedIntegrationDetail, RESPONSE_SCALE_MS,
    window: {}, isAxiosError: error => error?.isAxiosError === true,
    axiosClient: { get(path, config) {
      assert.equal(path, '/admin/integration-health');
      return new Promise((resolve, reject) => requests.push({ ...config, resolve, reject }));
    } },
  });
  const cards = () => h.nodes().filter(n => typeof n.type === 'function' && n.type.name === 'IntegrationHealthCheck');
  requests[0].resolve({ data: report(21) }); await h.flush();
  assert.equal(cards().length, 1); assert.equal(cards()[0].props.stale, false);
  clock.advance(INTEGRATION_REFRESH_MS); await h.flush();
  assert.equal(cards().length, 1, 'refresh does not remove the report');
  requests[1].reject(Error('offline')); await h.flush();
  assert.equal(cards()[0].props.stale, true);
  assert.ok(h.nodes().some(n => n.props.role === 'alert'));
  clock.advance(INTEGRATION_REFRESH_MS);
  requests[2].resolve({ data: report(52) }); await h.flush();
  assert.equal(cards()[0].props.stale, false);
  assert.equal(h.nodes().some(n => n.props.role === 'alert'), false);
  clock.advance(INTEGRATION_REFRESH_MS);
  requests[3].reject({ isAxiosError: true, response: { status: 403 } }); await h.flush();
  assert.equal(cards().length, 0); assert.equal(clock.timers.size, 0);
  h.unmount();
});
