import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { supportedLocaleCodes } from '../locales/config.ts';
import { getLocalizationFailures, resetLocalizationFailures, translate } from '../i18n.ts';
import { collectionLoreContract, isValidCollectionLore, supplementalCollectionLocales } from './collectionLore.ts';
import { playerShipStory } from './shipLore.ts';

const shipIds = Object.keys(collectionLoreContract.ships);
assert.equal(supportedLocaleCodes.length, 19, 'the story matrix must cover every supported language');
assert.equal(shipIds.length, 20, 'the story matrix must cover every ship model');

for (const locale of supportedLocaleCodes) {
  test(`${locale}: all 20 ship stories across 3 stages render without localization fallback`, () => {
    // Exercise the actual production path: 14 downloaded packs and 5 authored inline catalogs.
    const pack = supplementalCollectionLocales.has(locale)
      ? JSON.parse(readFileSync(new URL(`../../public/collection-lore/${locale}.json`, import.meta.url), 'utf8'))
      : undefined;
    if (pack) assert.ok(isValidCollectionLore(locale, pack), `${locale}: invalid real lore file`);
    resetLocalizationFailures();
    const distinctStories = new Map([1, 2, 3].map(stage => [stage, new Set()]));
    for (const id of shipIds) {
      for (const stage of [1, 2, 3]) {
        const paragraphs = playerShipStory(id, stage, locale, pack);
        assert.equal(paragraphs.length, stage === 1 ? 2 : 3, `${locale}/${id}/${stage}: incomplete story`);
        for (const paragraph of paragraphs) {
          assert.equal(typeof paragraph, 'string');
          assert.ok(paragraph.trim(), `${locale}/${id}/${stage}: empty paragraph`);
          assert.notEqual(paragraph, translate(locale, 'Content unavailable. Please retry.'));
        }
        if (pack) {
          assert.equal(paragraphs[0], pack.ships[id][stage === 1 ? 0 : stage]);
          if (stage === 1) assert.equal(paragraphs[1], pack.ships[id][1]);
        }
        distinctStories.get(stage).add(paragraphs[0]);
      }
    }
    for (const [stage, values] of distinctStories) {
      assert.equal(values.size, shipIds.length, `${locale}/${stage}: ship-specific stories must remain distinct`);
    }
    // A second translate() on an already translated upgrade used to fail here for ES/ZH/VI.
    assert.deepEqual(getLocalizationFailures(), [], `${locale}: story construction used an emergency fallback`);
    resetLocalizationFailures();
  });
}

test('an unavailable required ship lore file is reported and never replaced with an English story', () => {
  resetLocalizationFailures();
  const paragraphs = playerShipStory(shipIds[0], 2, 'fr');
  assert.deepEqual(paragraphs, [translate('fr', 'Content unavailable. Please retry.')]);
  assert.ok(getLocalizationFailures().some(failure => failure.locale === 'fr' && failure.reason === 'missing'));
  assert.notDeepEqual(paragraphs, playerShipStory(shipIds[0], 2, 'en'));
  resetLocalizationFailures();
});
