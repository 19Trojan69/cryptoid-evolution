import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { supportedLocaleCodes } from '../locales/config.ts';
import { getLocalizationFailures, resetLocalizationFailures, translate } from '../i18n.ts';
import { collectionLoreContract, isValidCollectionLore, supplementalCollectionLocales } from './collectionLore.ts';
import { bossCard, shipCard } from './collectionData.ts';
import { bossName } from './bossNames.ts';
import { playerSkins } from './shipFleet.ts';

assert.equal(supportedLocaleCodes.length, 19, 'all supported languages belong in the card matrix');
assert.equal(playerSkins.length, 20, 'all 20 ship models belong in the card matrix');
assert.equal(Object.keys(collectionLoreContract.bosses).length, 50, 'all 50 boss dossiers belong in the card matrix');

function completeText(value, location, unavailable) {
  assert.equal(typeof value, 'string', `${location}: invalid text type`);
  assert.ok(value.trim(), `${location}: empty text`);
  assert.notEqual(value, unavailable, `${location}: unavailable content`);
  assert.doesNotMatch(value, /\{[A-Za-z_][A-Za-z_0-9]*\}/, `${location}: unexpanded placeholder`);
}

function completeCard(card, location, { paragraphs, stats, minimumEquipment }, unavailable) {
  for (const field of ['key', 'name', 'subtitle', 'serial', 'category', 'image', 'background']) {
    completeText(card[field], `${location}/${field}`, unavailable);
  }
  assert.equal(card.story.length, paragraphs, `${location}: incomplete story`);
  assert.equal(card.stats.length, stats, `${location}: incomplete statistics`);
  assert.ok(card.equipment.length >= minimumEquipment, `${location}: incomplete equipment`);
  for (const [index, text] of card.story.entries()) completeText(text, `${location}/story/${index}`, unavailable);
  for (const [index, text] of card.equipment.entries()) completeText(text, `${location}/equipment/${index}`, unavailable);
  for (const [index, row] of card.stats.entries()) {
    assert.equal(row.length, 2, `${location}/stats/${index}: incomplete label/value pair`);
    row.forEach((text, column) => completeText(text, `${location}/stats/${index}/${column}`, unavailable));
  }
}

for (const locale of supportedLocaleCodes) {
  test(`${locale}: all 50 boss cards and 60 ship cards compose complete content without localization failures`, () => {
    // Load the actual shipping files, including their source hashes, rather than invented test translations.
    // The five inline catalog languages intentionally follow their actual production path without a pack.
    const pack = supplementalCollectionLocales.has(locale)
      ? JSON.parse(readFileSync(new URL(`../../public/collection-lore/${locale}.json`, import.meta.url), 'utf8'))
      : undefined;
    if (pack) assert.ok(isValidCollectionLore(locale, pack), `${locale}: invalid real collection lore file`);
    resetLocalizationFailures();
    const unavailable = translate(locale, 'Content unavailable. Please retry.');
    const keys = new Set();
    const bossTitles = new Set();
    for (let id = 1; id <= 50; id++) {
      const card = bossCard(id, locale, pack);
      const location = `${locale}/boss/${id}`;
      completeCard(card, location, { paragraphs: 2, stats: 3, minimumEquipment: 5 }, unavailable);
      assert.equal(card.name, bossName(id), `${location}: a proper name was changed`);
      assert.equal(card.bossId, id);
      assert.equal(card.category, translate(locale, 'HOSTILE · BOSS'));
      assert.equal(card.stats[0][1], `${id}/50`);
      if (pack) {
        assert.equal(card.subtitle, pack.bosses[id][0]);
        assert.deepEqual(card.story, pack.bosses[id].slice(1));
      }
      keys.add(card.key);
      bossTitles.add(card.subtitle);
    }
    assert.equal(bossTitles.size, 50, `${locale}: boss titles must remain distinct`);
    for (const ship of playerSkins) {
      for (const stage of [1, 2, 3]) {
        const card = shipCard(ship.id, stage, locale, pack);
        const location = `${locale}/ship/${ship.id}/${stage}`;
        completeCard(card, location, { paragraphs: stage === 1 ? 2 : 3, stats: 2, minimumEquipment: 3 }, unavailable);
        assert.equal(card.name, ship.name, `${location}: a proper name was changed`);
        assert.equal(card.tier, stage);
        if (stage === 3) assert.equal(card.stats[0][1], translate(locale, 'Rapid Twin'));
        assert.equal(card.category, translate(locale, ['STANDARD', 'ADVANCED', 'ELITE'][stage - 1]));
        if (pack) assert.equal(card.story[0], pack.ships[ship.id][stage === 1 ? 0 : stage]);
        keys.add(card.key);
      }
    }
    assert.equal(keys.size, 110, `${locale}: every original collection card must be represented exactly once`);
    // This catches translated text passed back through t(), even when the visible result happens to look right.
    assert.deepEqual(getLocalizationFailures(), [], `${locale}: card construction used an emergency fallback`);
    resetLocalizationFailures();
  });
}
