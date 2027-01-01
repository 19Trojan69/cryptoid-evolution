import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export { bossOutroAtSector, bossStoryAtSector, levelStoryAtSector, storyScenes } from './storyScenes';
      export { loadStorySubtitles, storyCues } from './storyCaptions';
      export { supportedLanguages } from '../../locales/config';
      export { BOSS_NAMES } from '../bossNames';
    `,
    resolveDir: fileURLToPath(new URL('.', import.meta.url)),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  write: false,
});
const { bossOutroAtSector, bossStoryAtSector, levelStoryAtSector, storyScenes,
  storyCues, loadStorySubtitles, supportedLanguages, BOSS_NAMES } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

test('the campaign provides all 50 boss pairs and briefings 2 through 50 at their existing handoffs', () => {
  assert.equal(Object.keys(storyScenes).length, 150);
  assert.equal(levelStoryAtSector(1), undefined);
  assert.equal(storyScenes.campaign.audio, 'campaign-intro-phrased-v5.mp3');
  const openingBriefings = ['level-two', 'level-three', 'level-four', 'level-five', 'level-six', 'level-seven', 'level-eight', 'level-nine'];
  for (const [index, name] of BOSS_NAMES.entries()) {
    const level = index + 1;
    const sector = level * 10;
    const intro = bossStoryAtSector(sector);
    const outro = bossOutroAtSector(sector);
    const briefing = levelStoryAtSector(sector - 9);
    if (level > 1) assert.equal(briefing, openingBriefings[level - 2] ?? `level-${level}`);
    assert.equal(levelStoryAtSector(sector - 8), undefined);
    assert.equal(bossStoryAtSector(sector - 1), undefined);
    assert.equal(bossOutroAtSector(sector - 1), undefined);
    assert.equal(intro, name.toLowerCase());
    assert.equal(outro, intro + '-outro');
    assert.equal(storyScenes[intro].boss.id, level);
    assert.equal(storyScenes[intro].boss.name, name);
    assert.equal(storyScenes[outro].boss.id, level);
    assert.equal(storyScenes[outro].boss.name, name);
    const { outline, ship } = storyScenes[intro].boss;
    const publicPath = path => path.startsWith('/') ? path : '/story/' + path;
    for (const asset of [outline, ship]) {
      assert.ok(statSync(new URL('../../../public' + publicPath(asset), import.meta.url)).size > 0);
    }
  }
  assert.equal(levelStoryAtSector(501), undefined);
  assert.equal(bossStoryAtSector(510), undefined);
  assert.equal(bossOutroAtSector(510), undefined);
  assert.equal(storyScenes['drazevorn-outro'].chapterTitle, 'Earth, We Read You');
  assert.ok(storyScenes['drazevorn-outro'].timing.duration >= 65);
});

test('each recording has complete timed captions in every selectable language', async () => {
  const locales = Object.keys(supportedLanguages);
  const translations = new Map(await Promise.all(locales.map(async locale => [locale, await loadStorySubtitles(locale)])));
  assert.equal(locales.length, 19);
  assert.equal(translations.get('en'), undefined);
  const verified = new Set();
  for (const [scene, { audio, timing }] of Object.entries(storyScenes)) {
    assert.ok(statSync(new URL('../../../public/story/' + audio, import.meta.url)).size > 0);
    assert.ok(!verified.has(audio), scene + ' must have its own recording');
    verified.add(audio);
    const cues = storyCues(scene, timing);
    assert.equal(cues.map(cue => cue.text).join(' '), timing.groups.flatMap(group => group.words).map(word => word.text).join(' '));
    for (const [index, cue] of cues.entries()) {
      assert.ok(cue.start < cue.end && cue.end <= timing.duration, scene + ' has an invalid cue');
      assert.ok(!index || cues[index - 1].end <= cue.start);
    }
    for (const locale of locales.filter(locale => locale !== 'en')) {
      const text = translations.get(locale)?.[scene];
      assert.equal(text?.length, cues.length, `${scene} has incomplete ${locale} subtitles`);
      assert.ok(text.every(line => line.trim()), `${scene} has empty ${locale} subtitles`);
    }
  }
});

test('the opening pauses briefly after spam and longer after Pilot, then plays the full musical tail', () => {
  const { timing } = storyScenes.campaign;
  const words = timing.groups.flatMap(group => group.words);
  assert.equal(timing.duration, 67.92);
  assert.equal(words.length, 112);
  assert.ok(words.every((w, i) => w.start < w.end && (!i || words[i - 1].end <= w.start)));
  const cues = storyCues('campaign', timing);
  assert.deepEqual(cues.map(c => c.start), [
    1.14, 6.86, 15.81, 19.78, 24.60, 27.51, 31.67, 38.18, 44.80, 49.02, 54.76, 59.42,
  ]);
  const stop = words.findIndex((word, index) => word.text === 'spam.' && words[index + 1]?.text === 'Forged');
  assert.ok(stop >= 0, 'the two original sentences must be consecutive');
  assert.equal(words[stop + 1].start, 17.31);
  const pause = words[stop + 1].start - words[stop].end;
  assert.ok(pause >= .45 && pause <= .55, 'leave about half a second after spam');
  assert.equal(cues.at(-1).text, 'Pilot, you are cleared for launch.');
  assert.ok(words.at(-5).start - words.at(-6).end > 2);
  assert.ok(timing.duration - words.at(-1).end >= 4.5);
});

test('levels 13 through 50 use reviewed recordings at all three story handoffs', () => {
  const block06Manifest = JSON.parse(readFileSync(new URL('../../../../docs/slate-block06-20261217/media-manifest.json', import.meta.url), 'utf8'));
  const reviewedBlock06 = new Map(block06Manifest.clips.map(clip => [clip.scene, clip.path.split('.').at(-1)]));
  assert.equal(reviewedBlock06.size, 15);
  const block07Manifest = JSON.parse(readFileSync(new URL('../../../../docs/slate-block07-20261218/media-manifest.json', import.meta.url), 'utf8'));
  const reviewedBlock07 = new Map(block07Manifest.clips.map(clip => [clip.scene, clip.path.split('.').at(-1)]));
  assert.equal(reviewedBlock07.size, 15);
  const block08Manifest = JSON.parse(readFileSync(new URL('../../../../docs/slate-block08-20261218/media-manifest.json', import.meta.url), 'utf8'));
  const reviewedBlock08 = new Map(block08Manifest.clips.map(clip => [clip.scene, clip.path.split('.').at(-1)]));
  assert.equal(reviewedBlock08.size, 15);
  const block09Manifest = JSON.parse(readFileSync(new URL('../../../../docs/slate-block09-20261219/media-manifest.json', import.meta.url), 'utf8'));
  const reviewedBlock09 = new Map(block09Manifest.clips.map(clip => [clip.scene, clip.path.split('.').at(-1)]));
  assert.equal(reviewedBlock09.size, 15);
  const block10Manifest = JSON.parse(readFileSync(new URL('../../../../docs/slate-block10-20261219/media-manifest.json', import.meta.url), 'utf8'));
  const reviewedBlock10 = new Map(block10Manifest.clips.map(clip => [clip.scene, clip.path.split('.').at(-1)]));
  assert.equal(reviewedBlock10.size, 12);
  const block11Manifest = JSON.parse(readFileSync(new URL('../../../../docs/slate-block11-20261222/media-manifest.json', import.meta.url), 'utf8'));
  const reviewedBlock11 = new Map(block11Manifest.clips.map(clip => [clip.scene, clip.path.split('.').at(-1)]));
  assert.equal(reviewedBlock11.size, 6);
  const replacements = new Map([
    [13, { block: '03', date: '20261215', briefing: 'level-13', intro: 'dornavik', outro: 'dornavik-outro' }],
    [14, { block: '03', date: '20261215', briefing: 'level-14', intro: 'velkrath', outro: 'velkrath-outro' }],
    [15, { block: '04', date: '20261216', briefing: 'level-15', intro: 'irdavoss', outro: 'irdavoss-outro' }],
    [16, { block: '04', date: '20261216', briefing: 'level-16', intro: 'rhazvorn', outro: 'rhazvorn-outro' }],
    [17, { block: '04', date: '20261216', briefing: 'level-17', intro: 'kelvash', outro: 'kelvash-outro' }],
    [18, { block: '04', date: '20261216', briefing: 'level-18', intro: 'othravel', outro: 'othravel-outro' }],
    [19, { block: '04', date: '20261216', briefing: 'level-19', intro: 'zarnvek', outro: 'zarnvek-outro' }],
    [20, { block: '05', date: '20261217', briefing: 'level-20', intro: 'vorathen', outro: 'vorathen-outro' }],
    [21, { block: '05', date: '20261217', briefing: 'level-21', intro: 'drazkell', outro: 'drazkell-outro' }],
    [22, { block: '05', date: '20261217', briefing: 'level-22', intro: 'nethrava', outro: 'nethrava-outro' }],
    [23, { block: '05', date: '20261217', briefing: 'level-23', intro: 'valdrek', outro: 'valdrek-outro' }],
    [24, { block: '05', date: '20261217', briefing: 'level-24', intro: 'korzeth', outro: 'korzeth-outro' }],
    [25, { block: '06', date: '20261217', briefing: 'level-25', intro: 'thervoss', outro: 'thervoss-outro' }],
    [26, { block: '06', date: '20261217', briefing: 'level-26', intro: 'akraveth', outro: 'akraveth-outro' }],
    [27, { block: '06', date: '20261217', briefing: 'level-27', intro: 'zelkharn', outro: 'zelkharn-outro' }],
    [28, { block: '06', date: '20261217', briefing: 'level-28', intro: 'odravik', outro: 'odravik-outro' }],
    [29, { block: '06', date: '20261217', briefing: 'level-29', intro: 'varnokh', outro: 'varnokh-outro' }],
    [30, { block: '07', date: '20261218', briefing: 'level-30', intro: 'kezravel', outro: 'kezravel-outro' }],
    [31, { block: '07', date: '20261218', briefing: 'level-31', intro: 'dravosk', outro: 'dravosk-outro' }],
    [32, { block: '07', date: '20261218', briefing: 'level-32', intro: 'thalzek', outro: 'thalzek-outro' }],
    [33, { block: '07', date: '20261218', briefing: 'level-33', intro: 'orvethra', outro: 'orvethra-outro' }],
    [34, { block: '07', date: '20261218', briefing: 'level-34', intro: 'kelzorn', outro: 'kelzorn-outro' }],
    [35, { block: '08', date: '20261218', briefing: 'level-35', intro: 'vashravel', outro: 'vashravel-outro' }],
    [36, { block: '08', date: '20261218', briefing: 'level-36', intro: 'zorveth', outro: 'zorveth-outro' }],
    [37, { block: '08', date: '20261218', briefing: 'level-37', intro: 'drelkash', outro: 'drelkash-outro' }],
    [38, { block: '08', date: '20261218', briefing: 'level-38', intro: 'nerthavel', outro: 'nerthavel-outro' }],
    [39, { block: '08', date: '20261218', briefing: 'level-39', intro: 'rhazkora', outro: 'rhazkora-outro' }],
    [40, { block: '09', date: '20261219', briefing: 'level-40', intro: 'velzhar', outro: 'velzhar-outro' }],
    [41, { block: '09', date: '20261219', briefing: 'level-41', intro: 'korthaven', outro: 'korthaven-outro' }],
    [42, { block: '09', date: '20261219', briefing: 'level-42', intro: 'azravel', outro: 'azravel-outro' }],
    [43, { block: '09', date: '20261219', briefing: 'level-43', intro: 'threvask', outro: 'threvask-outro' }],
    [44, { block: '09', date: '20261219', briefing: 'level-44', intro: 'dorzheva', outro: 'dorzheva-outro' }],
    [45, { block: '10', date: '20261219', briefing: 'level-45', intro: 'vezrakh', outro: 'vezrakh-outro' }],
    [46, { block: '10', date: '20261219', briefing: 'level-46', intro: 'orzhaven', outro: 'orzhaven-outro' }],
    [47, { block: '10', date: '20261219', briefing: 'level-47', intro: 'keldroth', outro: 'keldroth-outro' }],
    [48, { block: '10', date: '20261219', briefing: 'level-48', intro: 'zhavrek', outro: 'zhavrek-outro' }],
    [49, { block: '11', date: '20261222', briefing: 'level-49', intro: 'vorthaz', outro: 'vorthaz-outro' }],
    [50, { block: '11', date: '20261222', briefing: 'level-50', intro: 'drazevorn', outro: 'drazevorn-outro' }],
  ]);
  for (let level = 13; level <= 50; level++) {
    const bossSector = level * 10;
    const handoffs = {
      briefing: levelStoryAtSector(bossSector - 9),
      intro: bossStoryAtSector(bossSector),
      outro: bossOutroAtSector(bossSector),
    };
    for (const [kind, scene] of Object.entries(handoffs)) {
      const replacement = replacements.get(level);
      if (replacement) {
        assert.equal(scene, replacement[kind]);
        const extension = scene === 'valdrek-outro' ? 'wav'
          : replacement.block === '06' ? reviewedBlock06.get(scene)
          : replacement.block === '07' ? reviewedBlock07.get(scene)
          : replacement.block === '08' ? reviewedBlock08.get(scene)
          : replacement.block === '09' ? reviewedBlock09.get(scene)
          : replacement.block === '10' ? reviewedBlock10.get(scene)
          : replacement.block === '11' ? reviewedBlock11.get(scene) : 'mp3';
        assert.equal(storyScenes[scene].audio, `suno-block${replacement.block}-${replacement.date}/level-${level}-${kind}.${extension}`);
      } else {
        assert.equal(storyScenes[scene].audio, `recorded/level-${level}-${kind}.mp3`);
      }
    }
  }
});

test('the voice tracks retain their recorded cue timing and a quiet ending', () => {
  const importedBlocks = [
    { block: '02', date: '20261215', scenes: ['level-five', 'zeraveth', 'zeraveth-outro', 'level-six', 'orvask',
      'orvask-outro', 'level-seven', 'keldrava', 'keldrava-outro', 'level-eight', 'veshkorn',
      'veshkorn-outro', 'level-nine', 'neravoss', 'neravoss-outro'] },
    { block: '03', date: '20261215', scenes: ['level-10', 'thalverik', 'thalverik-outro', 'level-11', 'skorveth',
      'skorveth-outro', 'level-12', 'azhrel', 'azhrel-outro', 'level-13', 'dornavik',
      'dornavik-outro', 'level-14', 'velkrath', 'velkrath-outro'] },
    { block: '04', date: '20261216', scenes: ['level-15', 'irdavoss', 'irdavoss-outro', 'level-16', 'rhazvorn',
      'rhazvorn-outro', 'level-17', 'kelvash', 'kelvash-outro', 'level-18', 'othravel',
      'othravel-outro', 'level-19', 'zarnvek', 'zarnvek-outro'] },
    { block: '05', date: '20261217', scenes: ['level-20', 'vorathen', 'vorathen-outro', 'level-21', 'drazkell',
      'drazkell-outro', 'level-22', 'nethrava', 'nethrava-outro', 'level-23', 'valdrek',
      'valdrek-outro', 'level-24', 'korzeth', 'korzeth-outro'] },
    { block: '06', date: '20261217', scenes: ['level-25', 'thervoss', 'thervoss-outro', 'level-26', 'akraveth',
      'akraveth-outro', 'level-27', 'zelkharn', 'zelkharn-outro', 'level-28', 'odravik',
      'odravik-outro', 'level-29', 'varnokh', 'varnokh-outro'] },
    { block: '07', date: '20261218', scenes: ['level-30', 'kezravel', 'kezravel-outro', 'level-31', 'dravosk',
      'dravosk-outro', 'level-32', 'thalzek', 'thalzek-outro', 'level-33', 'orvethra',
      'orvethra-outro', 'level-34', 'kelzorn', 'kelzorn-outro'] },
    { block: '08', date: '20261218', scenes: ['level-35', 'vashravel', 'vashravel-outro', 'level-36', 'zorveth', 'zorveth-outro', 'level-37', 'drelkash', 'drelkash-outro', 'level-38', 'nerthavel', 'nerthavel-outro', 'level-39', 'rhazkora', 'rhazkora-outro'] },
    { block: '09', date: '20261219', scenes: ['level-40', 'velzhar', 'velzhar-outro', 'level-41', 'korthaven', 'korthaven-outro', 'level-42', 'azravel', 'azravel-outro', 'level-43', 'threvask', 'threvask-outro', 'level-44', 'dorzheva', 'dorzheva-outro'] },
    { block: '10', date: '20261219', scenes: ['level-45', 'vezrakh', 'vezrakh-outro', 'level-46', 'orzhaven', 'orzhaven-outro', 'level-47', 'keldroth', 'keldroth-outro', 'level-48', 'zhavrek', 'zhavrek-outro'] },
    { block: '11', date: '20261222', scenes: ['level-49', 'vorthaz', 'vorthaz-outro', 'level-50', 'drazevorn', 'drazevorn-outro'] },
  ];
  const imported = new Map();
  for (const { block, date, scenes } of importedBlocks) {
    const evidenceRoot = new URL(`../../../../docs/slate-block${block}-${date}/`, import.meta.url);
    const manifest = JSON.parse(readFileSync(new URL('media-manifest.json', evidenceRoot), 'utf8'));
    const alignment = JSON.parse(readFileSync(new URL('alignment.json', evidenceRoot), 'utf8'));
    assert.equal(manifest.sampleRate, 48000);
    assert.deepEqual(manifest.clips.map(clip => clip.scene), scenes);
    assert.deepEqual(alignment.map(item => item.scene), scenes);
    for (const [index, clip] of manifest.clips.entries()) {
      assert.ok(!imported.has(clip.scene), clip.scene + ' has duplicate recording evidence');
      imported.set(clip.scene, { clip, aligned: alignment[index], block, date });
    }
  }
  for (const [scene, { audio, timing }] of Object.entries(storyScenes)) {
    if (scene === 'campaign') continue;
    const groups = timing.groups;
    assert.ok(groups[0].words[0].start >= .5, scene + ' has no lead-in');
    assert.ok(timing.duration - groups.at(-1).words.at(-1).end >= 1.6, scene + ' has no ending tail');
    const recording = imported.get(scene);
    if (recording) {
      const { clip, aligned, block, date } = recording;
      const extension = block === '05' && scene === 'valdrek-outro' ? 'wav'
        : block === '06' || block === '07' || block === '08' || block === '09' || block === '10' || block === '11' ? clip.path.split('.').at(-1) : 'mp3';
      const expectedPath = `suno-block${block}-${date}/level-${String(aligned.level).padStart(2, '0')}-${aligned.kind}.${extension}`;
      assert.equal(audio, expectedPath, scene + ' must use its reviewed Block ' + block + ' recording');
      assert.equal(clip.path, 'frontend/public/story/' + expectedPath);
      assert.equal(groups.flatMap(group => group.words).length, aligned.words.length);
    }
    let wordOffset = 0;
    for (const [index, group] of groups.slice(0, -1).entries()) {
      const next = groups[index + 1];
      wordOffset += group.words.length;
      if (recording) {
        // ASR word boundaries estimate the recorded delivery. Shorter adjacent
        // estimates do not measure sample-exact silence. Preserve source positions;
        // Block 03 retains its separately reviewed original half-second gate.
        const { clip, aligned } = recording;
        const previousWord = group.words.at(-1), nextWord = next.words[0];
        const previousSource = aligned.words[wordOffset - 1], nextSource = aligned.words[wordOffset];
        const relativeSample = seconds => Math.round(seconds * 48000) - clip.sourceStartSample + clip.leadPadSamples;
        assert.equal(previousWord.text, previousSource.expected);
        assert.equal(nextWord.text, nextSource.expected);
        assert.equal(Math.round(previousWord.end * 48000), relativeSample(previousSource.end));
        assert.equal(Math.round(nextWord.start * 48000), relativeSample(nextSource.start));
        assert.ok(nextWord.start >= previousWord.end, scene + ' has overlapping recorded groups');
        if (recording.block === '03')
          assert.ok(nextWord.start - previousWord.end >= .5, scene + ' needs an audible pause');
      } else {
        assert.ok(next.words[0].start - group.words.at(-1).end >= .5, scene + ' needs an audible pause');
      }
    }
  }
});
