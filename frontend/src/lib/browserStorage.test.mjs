import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dismissStorageWarning, reportStorageFailure, storageLimited, hasStorageWarning, readPreference, savePreference, watchStorage } from './browserStorage.ts';
import { readMusicVolume, readEffectsVolume, MUSIC_VOLUME_KEY, EFFECTS_VOLUME_KEY, resetAudioVolumeDefaults } from '../pages/musicPreferences.ts';
import { readControlZone, CONTROL_ZONE_KEY } from '../pages/controlPreferences.ts';

test('full storage preserves existing volume, uses the missing default and keeps control changes within this tab', async t => {
  const values = new Map([[MUSIC_VOLUME_KEY, '0']]);
  let blocked = true, notices = 0;
  const previous = globalThis.localStorage;
  const stop = watchStorage(() => notices++);
  t.after(() => { stop(); globalThis.localStorage = previous; });
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) { if (blocked) throw Error('full'); values.set(key, value); },
  };
  resetAudioVolumeDefaults();
  assert.equal(readMusicVolume(), 0);
  assert.equal(readEffectsVolume(), 35);
  savePreference(CONTROL_ZONE_KEY, 'wide');
  assert.equal(readControlZone(), 'wide');
  assert.equal(values.has(CONTROL_ZONE_KEY), false);
  assert.equal(hasStorageWarning(), true);
  await Promise.resolve();
  assert.equal(notices, 1);
  blocked = false;
  savePreference(CONTROL_ZONE_KEY, 'compact');
  resetAudioVolumeDefaults();
  assert.equal(values.get(MUSIC_VOLUME_KEY), '0');
  assert.equal(values.get(EFFECTS_VOLUME_KEY), '35');
  assert.equal(readPreference(CONTROL_ZONE_KEY), 'compact');
  values.set(CONTROL_ZONE_KEY, 'normal');
  assert.equal(readControlZone(), 'normal');
});

test('a failed read cannot turn an existing audio preference into a default write', t => {
  const previous = globalThis.localStorage;
  t.after(() => { globalThis.localStorage = previous; });
  let writes = 0;
  globalThis.localStorage = { getItem() { throw Error('denied'); }, setItem() { writes++; } };
  resetAudioVolumeDefaults();
  assert.equal(readMusicVolume(), 50);
  assert.equal(readEffectsVolume(), 35);
  assert.equal(writes, 0);
  assert.equal(hasStorageWarning(), true);
});

test('dismissing the storage notice keeps the warning in the leave prompt without interrupting every hit', () => {
  reportStorageFailure();
  dismissStorageWarning();
  reportStorageFailure();
  assert.equal(hasStorageWarning(), false);
  assert.equal(storageLimited(), true);
});

test('unreadable inventory or interrupted legacy migration never opens a false empty Testnet profile', async t => {
  const prior = globalThis.window;
  t.after(() => { if (prior === undefined) delete globalThis.window; else globalThis.window = prior; });
  const values = new Map([['cryptoid_shard_balance', '37'], ['cryptoid_shard_balance_mainnet', '18']]);
  let deny = true, full = false;
  globalThis.window = {
    location: { hostname: 'isolated-testnet.example' },
    sessionStorage: { getItem: () => null },
    localStorage: {
      getItem(key) {
        if (deny && key === 'cryptoid_shard_balance_testnet') throw Error('denied');
        return values.get(key) ?? null;
      },
      setItem(key, value) { if (full) throw Error('full'); values.set(key, value); },
    },
  };
  assert.equal((await import('../pages/shipFleet.ts?denied')).shipStorageReady, false);
  deny = false; full = true;
  assert.equal((await import('../pages/shipFleet.ts?quota')).shipStorageReady, false);
  assert.equal(values.get('cryptoid_shard_balance'), '37');
  assert.equal(values.has('cryptoid_shard_balance_testnet'), false);
  full = false;
  assert.equal((await import('../pages/shipFleet.ts?retry')).shipStorageReady, true);
  assert.equal(values.get('cryptoid_shard_balance_testnet'), '37');
  assert.equal(values.get('cryptoid_shard_balance_mainnet'), '18');
});
