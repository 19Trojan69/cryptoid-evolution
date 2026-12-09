import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { drawStoryLabel, storyLabelLines, storyGraphemes, storyCrawlPieces } from './storyTextLayout.js';
import { createCinematic } from './cinematic.js';

const { outputFiles } = buildSync({ stdin: { contents: `
  export { storyScenes } from './storyScenes';
  export { storyCues, loadStorySubtitles } from './storyCaptions';
  export { localizedStoryCrawl } from './storyLocalization';
  export { loadStoryTitles, isValidStoryTitlePack, localizedStoryTitle, localizedStoryHeading } from '../../locales/storyTitles';
  export { bossLore } from '../bossLore';
  export { supportedLocaleCodes } from '../../locales/config';
  export { getLocalizationFailures, resetLocalizationFailures } from '../../i18n';
`, resolveDir: fileURLToPath(new URL('.', import.meta.url)), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', write: false });
const { storyScenes, storyCues, loadStorySubtitles, localizedStoryCrawl, loadStoryTitles, isValidStoryTitlePack, localizedStoryTitle, localizedStoryHeading,
  bossLore, supportedLocaleCodes, getLocalizationFailures, resetLocalizationFailures } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

test('all 150 chapter titles and cinematic slates use the selected language and existing boss dossier titles', async () => {
  resetLocalizationFailures();
  for (const locale of supportedLocaleCodes) {
    const pack = await loadStoryTitles(locale);
    assert.equal(isValidStoryTitlePack(locale, pack), true);
    const lorePath = new URL(`../../../public/collection-lore/${locale}.json`, import.meta.url);
    const lore = fs.existsSync(lorePath) ? JSON.parse(fs.readFileSync(lorePath, 'utf8')) : undefined;
    for (const [scene, definition] of Object.entries(storyScenes)) {
      const title = localizedStoryTitle(scene, locale, pack);
      assert.equal(typeof title, 'string', `${locale}/${scene}`);
      assert.ok(title.trim());
      if (locale !== 'en') assert.notEqual(title, definition.chapterTitle, `${locale}/${scene}`);
      const heading = localizedStoryHeading(scene, definition.heading, locale, pack);
      assert.equal(typeof heading, 'string');
      assert.ok(heading.trim(), `${locale}/${scene} heading`);
      if (definition.boss) assert.ok(bossLore(definition.boss.id, locale, lore)?.title.trim(), `${locale}/${scene} boss title`);
    }
  }
  assert.deepEqual(getLocalizationFailures(), []);
});

test('all nineteen languages reuse every complete cue for the canvas without changing narration timing or assets', async () => {
  const original = JSON.stringify(storyScenes);
  const exceptions = JSON.parse(fs.readFileSync(new URL('../../locales/domainIdentityExceptions.json', import.meta.url), 'utf8'));
  let checked = 0;
  for (const locale of supportedLocaleCodes) {
    const pack = await loadStorySubtitles(locale);
    for (const [scene, definition] of Object.entries(storyScenes)) {
      const cues = storyCues(scene, definition.timing);
      const expected = locale === 'en' ? cues.map(cue => cue.text) : pack[scene];
      const crawl = localizedStoryCrawl(cues, expected, definition.timing);
      assert.equal(crawl.length, cues.length, `${locale}/${scene}`);
      assert.deepEqual(crawl.map(cue => cue.text), expected);
      assert.deepEqual(crawl.map(({ start, end }) => [start, end]), cues.map(({ start, end }) => [start, end]));
      if (locale !== 'en') for (const [index, cue] of crawl.entries()) if (cue.text === cues[index].text) {
        const exception = exceptions[`subtitle:${scene}:${index}`];
        assert.ok(exception?.source === cue.text && exception.locales.includes(locale) && exception.reason, `${locale}/${scene}/${index}: only a documented proper-name exception may stay unchanged`);
      }
      checked += crawl.length;
    }
  }
  assert.equal(checked, 789 * 19);
  assert.equal(JSON.stringify(storyScenes), original, 'Original timing, audio paths, artwork and scene configuration are immutable');
});

const canvasContext = () => {
  const calls = [];
  const target = { calls, measureText: text => ({ width: storyGraphemes(text, 'th').length * 9 }),
    fillText(text, x, y) { calls.push({ text, x, y, font: this.font }); },
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
  };
  return new Proxy(target, { get: (value, key) => key in value ? value[key] : () => {} });
};
const withoutSpacing = text => text.replace(/\s+/gu, '');

test('the real cinematic renderer draws selected-language lines and never an unloaded English fallback', async () => {
  const timing = { duration: 10, groups: [{ kind: 'story', words: [{ text: 'English source fixture.', start: .5, end: 4.5 }] }] };
  const original = JSON.stringify(timing);
  for (const locale of supportedLocaleCodes) {
    const pack = await loadStorySubtitles(locale);
    const text = locale === 'en' ? timing.groups[0].words[0].text : pack.campaign[0];
    const ctx = canvasContext();
    let presentation = { heading: '', language: locale === 'zh' ? 'zh-Hans' : locale, crawl: [] };
    let surfaces = 0;
    const cinematic = createCinematic(ctx, { nebula: { width: 10, height: 10 } }, timing,
      () => { surfaces++; return { getContext: () => canvasContext(), width: 1, height: 1 }; },
      { seed: 17, variant: 0 }, () => presentation);
    cinematic.resize(390, 844);
    if (locale !== 'en') {
      cinematic.draw(1, true);
      assert.deepEqual(ctx.calls, [], `${locale}: pending translations may not draw English`);
      presentation = { ...presentation, crawl: localizedStoryCrawl([{ start: .5, end: 4.5 }], [text], timing) };
    }
    ctx.calls.length = 0;
    for (let time = .5; time <= 4.5; time += .02) cinematic.draw(time, true);
    const rendered = [...new Set(ctx.calls.map(call => call.text))].join('');
    assert.equal(withoutSpacing(rendered), withoutSpacing(text), locale);
    assert.equal(surfaces, 1, 'Updating the text must not rebuild backdrop or restart the cinematic');
    assert.ok(ctx.calls.every(call => !/^\p{M}/u.test(call.text)), locale);
    if (locale === 'th') assert.ok(ctx.calls.every(call => call.font.includes('Noto Sans Thai')));
    if (locale === 'zh') assert.ok(ctx.calls.every(call => call.font.includes('Noto Sans CJK SC')));
    const pieces = storyCrawlPieces(text.normalize('NFD'), presentation.language);
    assert.equal(pieces.join(''), text.normalize('NFD'));
    assert.ok(pieces.every(piece => !/^\p{M}/u.test(piece)), `${locale}: vortex pieces preserve combining marks`);
    cinematic.dispose();
  }
  assert.equal(JSON.stringify(timing), original);
});

test('missing, stale, empty and English-copied chapter titles cannot load as a valid target pack', async () => {
  const original = await loadStoryTitles('fr');
  for (const mutate of [
    pack => { delete pack.entries['chapter-000']; },
    pack => { pack.sourceHash = 'outdated'; },
    pack => { pack.entries['chapter-000'] = ''; },
    pack => { pack.entries['chapter-000'] = 'Cleared for Launch'; },
    pack => { pack.entries['chapter-000'] = 42; },
  ]) {
    const pack = structuredClone(original); mutate(pack);
    assert.equal(isValidStoryTitlePack('fr', pack), false);
  }
  assert.equal(localizedStoryTitle('campaign', 'fr'), undefined, 'unloaded French title must not expose English');
});

const graphemeCount = text => [...new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(text)].length;
const context = () => ({ calls: [], measureText: text => ({ width: graphemeCount(text) * 9 }), fillText(...args) { this.calls.push(args); } });

test('long localized canvas labels wrap inside the viewport without splitting combining marks', () => {
  for (const [locale, text] of [
    ['de', 'DIE LETZTE VERBINDUNG ZWISCHEN DEN VERLASSENEN KOLONIEN'],
    ['th', 'ผู้พิทักษ์สัญญาณสุดท้ายของอาณานิคมที่ห่างไกล'],
    ['zh-Hans', '守护遥远殖民地之间最后的通信信号让每一座前哨都能听见彼此'],
    ['vi', 'TÍN HIỆU CUỐI CÙNG GIỮA CÁC THUỘC ĐỊA'.normalize('NFD')],
  ]) {
    const ctx = context();
    const lines = storyLabelLines(ctx, text, 1, 180, locale);
    assert.ok(lines.length > 1, locale);
    assert.ok(lines.every(line => !/^\p{M}/u.test(line)), locale);
    for (const line of lines) assert.ok(ctx.measureText(line).width + (/^(th|zh)/.test(locale) ? 0 : Math.max(0, graphemeCount(line) - 1)) <= 180);
    drawStoryLabel(ctx, text, 160, 100, 1, 180, 18, locale);
    assert.ok(ctx.calls.length);
    if (locale === 'th') assert.equal(ctx.calls.length, lines.length, 'Thai font shaping requires complete lines');
    assert.ok(ctx.calls.every(([label]) => !/^\p{M}/u.test(label)), locale);
  }
});
