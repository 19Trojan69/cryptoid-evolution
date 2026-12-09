import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isValidCollectionLore, supplementalCollectionLocales } from '../pages/collectionLore.ts';
import { bossLore, bossLoreEn } from '../pages/bossLore.ts';
import { playerShipStory, shipStories } from '../pages/shipLore.ts';
import { getLocalizationFailures, resetLocalizationFailures, translate } from '../i18n.ts';

const load = locale => JSON.parse(fs.readFileSync(new URL(`../../public/collection-lore/${locale}.json`, import.meta.url), 'utf8'));

test('every supplemental collection pack passes the runtime download contract', () => {
  for (const locale of supplementalCollectionLocales) {
    const pack = load(locale);
    assert.equal(isValidCollectionLore(locale, pack), true, locale);
    assert.deepEqual(bossLore(1, locale, pack), { title: pack.bosses[1][0], story: pack.bosses[1].slice(1) });
    const id = Object.keys(pack.ships)[0];
    assert.deepEqual(playerShipStory(id, 1, locale, pack), pack.ships[id].slice(0, 2));
  }
});

for (const [label, mutate] of [
  ['missing boss', pack => { delete pack.bosses[50]; }],
  ['missing ship', pack => { delete pack.ships[Object.keys(pack.ships)[0]]; }],
  ['empty story', pack => { pack.bosses[1][1] = ''; }],
  ['incorrect paragraph count', pack => { pack.bosses[1].pop(); }],
  ['wrong paragraph type', pack => { pack.bosses[1][1] = 12; }],
  ['mismatched locale', pack => { pack.locale = 'de'; }],
  ['stale English revision', pack => { pack.sourceHash = 'obsolete'; }],
  ['duplicate titles', pack => { pack.bosses[2][0] = pack.bosses[1][0]; }],
]) {
  test(`a downloaded pack with ${label} cannot reach card rendering`, () => {
    const pack = load('fr');
    mutate(pack);
    assert.equal(isValidCollectionLore('fr', pack), false);
  });
}

test('missing or malformed collection lore cannot silently produce English card content', () => {
  for (const locale of supplementalCollectionLocales) {
    resetLocalizationFailures();
    const id = Object.keys(shipStories)[0];
    const dossier = bossLore(1, locale);
    const ship = playerShipStory(id, 1, locale);
    assert.notEqual(dossier.title, bossLoreEn[0].title);
    assert.deepEqual(dossier, { title: translate(locale, 'Content unavailable. Please retry.'), story: [] });
    assert.deepEqual(ship, [translate(locale, 'Content unavailable. Please retry.')]);
    assert.equal(getLocalizationFailures().length, 2);
    assert.ok(getLocalizationFailures().every(failure => failure.locale === locale && failure.reason === 'missing'));
  }
  resetLocalizationFailures();
});
