import assert from 'node:assert/strict';
import test from 'node:test';
import { componentHost } from '../../../scripts/componentTestHost.mjs';
import { storyFadeMs } from './storyFades.ts';
import { isValidSceneSubtitles, localizedStoryCrawl } from './storyLocalization.ts';
import { storyFontFamily } from './storyTextLayout.js';
import { documentLanguage } from '../../locales/config.ts';
import { translate } from '../../i18n.ts';

const definition = { title: 'Korvessa', audio: 'korvessa-intro.mp3', timing: { duration: 10, groups: [{ kind: 'story', words: [{ text: 'Pilot', start: .2, end: 9.4 }] }] } };
const cues = [{ text: 'Pilot', start: .2, end: 10 }];
const source = '/story/' + definition.audio;

function setup({ preview, userAgent = 'desktop', initiallyHidden = false, withAudio = true, startAudio, artwork = false, reducedMotion = false, locale = 'de', subtitlesEnabled = false, subtitleLoader = async language => ({ korvessa: [language === 'th' ? 'นักบิน' : language === 'fr' ? 'Pilote' : 'Pilotin'] }) } = {}) {
  let time = 1000;
  let sleepMs = 0;
  let activeLocale = locale;
  const presentations = [];
  let frameId = 0;
  const frames = new Map();
  const starts = [];
  const pauses = [];
  const unlocks = [];
  const preparations = [];
  const covers = [];
  const transitions = [];
  const drawings = [];
  const localizationFailures = [];
  const window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: reducedMotion }) });
  const document = Object.assign(new EventTarget(), { hidden: initiallyHidden, documentElement: { dataset: {} },
    fonts: { load: async () => [] } });
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ width: 430, height: 932 }),
    getContext: () => ({}) });
  const audio = Object.assign(new EventTarget(), { currentTime: 0, ended: false, error: null, load() {} });
  const player = {
    audio,
    currentSource: '/audio/battle-orbit.mp3',
    playing: true,
    outputStalled: () => false,
    volume: 60,
    setVolume(value) { this.volume = value; },
    unlock(restart) { unlocks.push(restart); return Promise.resolve(true); },
    play() {
      starts.push(audio.currentTime);
      if (startAudio) return startAudio(this, starts.length);
      this.playing = true;
      return Promise.resolve(true);
    },
    pause() { pauses.push(time); this.playing = false; },
  };
  const elements = { section: { focus() {} }, canvas };
  const host = componentHost('src/pages/story/StoryBriefing.tsx', 'StoryBriefing', {
    scene: 'korvessa', preview, withAudio, volume: 60, unlocked: false,
    prepareAudio: path => {
      preparations.push(path);
      player.currentSource = path;
      player.pause();
      player.setVolume(0);
      audio.currentTime = 0;
      return player;
    },
    onCovered: () => covers.push(time),
    onReturn: () => {
      transitions.push('reveal');
      player.currentSource = '/audio/dreadnought-duel.mp3';
      player.playing = true;
    },
    onFinish: () => transitions.push('finish'),
  }, {
    useMemo: factory => factory(), storyCues: () => cues, useLocale: () => ({ locale: activeLocale, t: text => translate(activeLocale, text) }),
    useStoryTitles: () => ({ pending: false, failed: false }),
    localizedStoryTitle: () => undefined, localizedStoryHeading: () => `${activeLocale} heading`,
    useCollectionLore: () => ({ pending: false, failed: false }), bossLore: () => undefined,
    loadStorySubtitles: subtitleLoader, isValidSceneSubtitles, localizedStoryCrawl, storyFontFamily, documentLanguage,
    reportLocalizationFailure: (language, key, reason) => localizationFailures.push({ language, key, reason }), storyCopy: () => ['Überspringen', 'Story-Vorspänne', 'Ton abspielen', 'Untertitel'],
    storySubtitlesEnabled: () => subtitlesEnabled,
    setStorySubtitlesEnabled: enabled => { subtitlesEnabled = enabled; },
    storyScenes: { korvessa: definition }, storyFadeMs,
    performance: { now: () => time }, Date: { now: () => time + sleepMs }, navigator: { userAgent },
    window, document, sessionStorage: new Map(),
    Image: class { async decode() { if (!artwork) throw new Error('Artwork unavailable in audio fixture'); } },
    createCinematic: (_context, _assets, _timing, _surface, _appearance, presentation) => {
      presentations.push(presentation);
      return { resize() {}, draw(seconds) { drawings.push(seconds); }, dispose() {} };
    },
    requestGameFrame(callback) { frames.set(++frameId, callback); return frameId; },
    cancelGameFrame: id => frames.delete(id),
    element(type, props, ...children) {
      if (props?.ref) props.ref.current = elements[type];
      return { type, props: { ...props, children: children.flat(Infinity) } };
    },
  });
  const find = name => host.nodes().find(node => node.props.className === name)?.props;
  return {
    ...host, player, audio, starts, pauses, unlocks, preparations, covers, transitions, drawings, localizationFailures, presentations,
    changeLocale(value) { activeLocale = value; host.update({}); },
    tick(ms) {
      time += ms;
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach(callback => callback(time));
      host.render();
    },
    elapseWithoutFrame(ms) { time += ms; },
    sleep(ms) { sleepMs += ms; },
    phase: () => find('story-briefing')['data-phase'],
    overlapping: () => find('story-briefing')['data-overlap'],
    retry: () => find('story-briefing-audio'),
    subtitleToggle: () => find('story-briefing-subtitles'),
    savedSubtitles: () => subtitlesEnabled,
    skip: () => find('story-briefing-skip').onClick(),
    hide() {
      document.hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
    },
    show() {
      document.hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pageshow'));
      window.dispatchEvent(new Event('focus'));
    },
  };
}

test('the briefing image starts blending in while the game is covered before the voice starts', async () => {
  const story = setup();
  story.tick(storyFadeMs.gameOut - storyFadeMs.briefingLead - 1);
  assert.equal(story.overlapping(), undefined);
  story.tick(1);
  assert.equal(story.phase(), 'covering');
  assert.equal(story.overlapping(), true);
  assert.deepEqual(story.starts, []);
  assert.deepEqual(story.covers, []);
  story.tick(storyFadeMs.briefingLead);
  await story.flush();
  assert.equal(story.phase(), 'briefing');
  assert.equal(story.overlapping(), undefined);
  assert.deepEqual(story.starts, [0]);
  assert.deepEqual(story.covers, [1000 + storyFadeMs.gameOut]);
  story.unmount();
});

test('a briefing resumes the same recording at its position after returning to the app', async () => {
  const story = setup();
  story.tick(storyFadeMs.gameOut - 1);
  assert.deepEqual(story.starts, []);
  story.tick(1);
  await story.flush();
  assert.deepEqual(story.starts, [0]);
  story.audio.currentTime = 1.45;
  story.tick(1450);
  assert.equal(story.player.volume, 60);
  story.hide();
  assert.equal(story.player.playing, false);
  story.tick(25_000);
  story.show();
  await story.flush();
  assert.deepEqual(story.preparations, [source]);
  assert.deepEqual(story.starts, [0, 1.45]);
  assert.equal(story.player.playing, true);
  assert.equal(story.retry(), undefined);
  story.unmount();
});

test('blocked autoplay keeps the crawl moving and a tap rejoins at its current time', async () => {
  const story = setup({ startAudio(player, attempt) { return Promise.resolve(player.playing = attempt > 1); } });
  story.tick(storyFadeMs.gameOut);
  await story.flush();
  story.tick(1500);
  story.retry().onClick();
  await story.flush();
  assert.deepEqual(story.starts, [0, 1.5]);
  assert.deepEqual(story.unlocks, [true]);
  assert.equal(story.retry(), undefined);
  story.skip();
  story.tick(storyFadeMs.briefingOut);
  story.tick(storyFadeMs.gameIn);
  assert.deepEqual(story.transitions, ['reveal', 'finish']);
  story.unmount();
  assert.equal(story.player.currentSource, '/audio/dreadnought-duel.mp3');
  assert.equal(story.player.playing, true);
});

test('a stalled start falls back and its late failure cannot silence a newer attempt', async () => {
  let rejectStart;
  const story = setup({ startAudio(player, attempt) {
    if (attempt === 1) return new Promise((_, reject) => { rejectStart = reject; });
    player.playing = true;
    return Promise.resolve(true);
  } });
  story.tick(storyFadeMs.gameOut);
  story.tick(3200);
  assert.ok(story.retry());
  story.hide();
  story.tick(8000);
  story.show();
  rejectStart(new Error('Previous playback request failed'));
  await story.flush();
  assert.deepEqual(story.starts, [0, 0]);
  assert.equal(story.player.playing, true);
  assert.equal(story.retry(), undefined);
  story.unmount();
});

test('muted briefings finish without preparing or retrying audio', () => {
  const story = setup({ withAudio: false });
  story.tick(storyFadeMs.gameOut);
  story.hide();
  story.show();
  assert.deepEqual(story.preparations, []);
  assert.equal(story.retry(), undefined);
  story.tick(10_000);
  assert.equal(story.phase(), 'leaving');
  story.tick(storyFadeMs.briefingOut);
  story.tick(storyFadeMs.gameIn);
  assert.deepEqual(story.transitions, ['reveal', 'finish']);
  story.unmount();
});

for (const preview of [undefined, {}]) {
  for (const duration of [12.6, NaN]) {
    test(`${preview ? 'preview' : 'game'} narration keeps its complete tail beyond the authored timeline with ${Number.isFinite(duration) ? 'loaded' : 'unavailable'} duration`, async () => {
      const story = setup({ preview, artwork: true });
      try {
        if (!preview) story.tick(storyFadeMs.gameOut);
        await story.flush();
        story.audio.duration = duration;
        story.audio.currentTime = 9.9;
        story.tick(9900);
        story.audio.currentTime = 10.3;
        story.tick(400);
        assert.equal(story.phase(), 'briefing');
        assert.equal(story.player.volume, 60, 'The original narration must not fade at the old timeline boundary');
        story.audio.currentTime = 12.6;
        story.tick(2300);
        assert.equal(story.phase(), 'briefing');
        assert.equal(story.player.volume, 60);
        assert.deepEqual(story.transitions, []);
        story.audio.ended = true;
        story.audio.dispatchEvent(new Event('ended'));
        story.render();
        assert.equal(story.phase(), 'leaving');
        story.tick(storyFadeMs.briefingOut / 2);
        assert.ok(story.player.volume > 0 && story.player.volume < 60);
        story.tick(storyFadeMs.briefingOut / 2);
        story.tick(storyFadeMs.gameIn);
        assert.deepEqual(story.transitions, ['reveal', 'finish']);
      } finally { story.unmount(); }
    });
  }
}

test('narration starts and resumes at original speed on the same recording', async () => {
  const rates = [];
  const story = setup({ startAudio(player) {
    rates.push([player.audio.playbackRate, player.audio.defaultPlaybackRate]);
    player.playing = true;
    return Promise.resolve(true);
  } });
  try {
    story.audio.playbackRate = story.audio.defaultPlaybackRate = 1.75;
    story.tick(storyFadeMs.gameOut);
    await story.flush();
    story.audio.currentTime = 1.25;
    story.tick(1250);
    story.hide();
    story.tick(20_000);
    story.audio.playbackRate = story.audio.defaultPlaybackRate = 1.4;
    story.show();
    await story.flush();
    assert.deepEqual(rates, [[1, 1], [1, 1]]);
    assert.deepEqual(story.starts, [0, 1.25]);
    assert.deepEqual(story.preparations, [source]);
  } finally { story.unmount(); }
});

test('waiting for a complete recording retains the stalled-audio escape and natural end transition', async () => {
  const stalled = setup();
  try {
    stalled.tick(storyFadeMs.gameOut);
    await stalled.flush();
    stalled.audio.currentTime = 10.3;
    stalled.tick(10_300);
    assert.equal(stalled.phase(), 'briefing');
    stalled.tick(3200);
    assert.ok(stalled.retry());
    stalled.tick(16);
    assert.equal(stalled.phase(), 'leaving');
  } finally { stalled.unmount(); }
  const ended = setup();
  try {
    ended.tick(storyFadeMs.gameOut);
    await ended.flush();
    ended.audio.duration = 8;
    ended.audio.currentTime = 8;
    ended.tick(8000);
    ended.audio.ended = true;
    ended.audio.dispatchEvent(new Event('ended'));
    ended.render();
    assert.equal(ended.phase(), 'leaving', 'A real ending does not wait for a guessed longer duration');
  } finally { ended.unmount(); }
});

for (const preview of [undefined, {}]) {
  test(`${preview ? 'preview' : 'game'} drains the known recording at normal pace after an early producer end`, async () => {
    const story = setup({ preview, artwork: true });
    try {
      if (!preview) story.tick(storyFadeMs.gameOut);
      await story.flush();
      story.audio.duration = 10;
      story.audio.currentTime = 10;
      story.tick(9000);
      story.audio.ended = true; story.player.playing = false;
      const pauses = story.pauses.length;
      story.audio.dispatchEvent(new Event('ended')); story.render();
      story.tick(999);
      assert.equal(story.phase(), 'briefing');
      assert.equal(story.player.volume, 60);
      assert.equal(story.pauses.length, pauses);
      story.tick(1);
      assert.equal(story.phase(), 'leaving');
      story.tick(storyFadeMs.briefingOut);
      story.tick(storyFadeMs.gameIn);
      assert.deepEqual(story.transitions, ['reveal', 'finish']);
    } finally { story.unmount(); }
  });
}

for (const finalPosition of [8, NaN, 0]) {
  test(`game producer end with unknown duration and final position ${String(finalPosition)} always retires the scene`, async () => {
    const story = setup({ artwork: true });
    try {
      story.tick(storyFadeMs.gameOut); await story.flush();
      story.audio.duration = NaN; story.audio.currentTime = 8; story.tick(8000);
      story.audio.currentTime = finalPosition; story.audio.ended = true; story.player.playing = false;
      story.audio.dispatchEvent(new Event('ended')); story.render();
      if (Number.isFinite(finalPosition) && finalPosition > 0) assert.equal(story.phase(), 'leaving');
      else { story.tick(2000); assert.equal(story.phase(), 'leaving'); }
      story.tick(storyFadeMs.briefingOut); story.tick(storyFadeMs.gameIn);
      assert.deepEqual(story.transitions, ['reveal', 'finish']);
    } finally { story.unmount(); }
  });
}

for (const preview of [undefined, {}]) {
  test(`${preview ? 'preview' : 'game'} healthy native progress starts the normal clock while the play promise is pending`, async () => {
    const story = setup({ preview, artwork: true, startAudio(player) {
      player.playing = true; return new Promise(() => {});
    } });
    try {
      if (!preview) story.tick(storyFadeMs.gameOut);
      await story.flush(); story.audio.duration = 10;
      for (let second = 1; second <= 10; second++) {
        story.audio.currentTime = second; story.tick(1000);
        assert.ok(story.drawings.at(-1) >= second - .064, `Healthy output stalled at ${story.drawings.at(-1)}s`);
        assert.equal(story.retry(), undefined);
      }
      story.audio.ended = true; story.player.playing = false;
      story.audio.dispatchEvent(new Event('ended')); story.render();
      assert.equal(story.phase(), 'leaving');
      story.tick(storyFadeMs.briefingOut); story.tick(storyFadeMs.gameIn);
      assert.deepEqual(story.transitions, ['reveal', 'finish']);
    } finally { story.unmount(); }
  });
}

test('late play fulfillment does not reset an already progressing native clock', async () => {
  let fulfill;
  const story = setup({ artwork: true, startAudio(player) {
    player.playing = true; return new Promise(resolve => { fulfill = resolve; });
  } });
  try {
    story.tick(storyFadeMs.gameOut); await story.flush();
    story.audio.currentTime = 1; story.tick(1000);
    story.elapseWithoutFrame(500); fulfill(true); await story.flush();
    story.audio.currentTime = 2; story.tick(500);
    assert.ok(story.drawings.at(-1) >= 1.936, `Late fulfillment discarded elapsed playback: ${story.drawings.at(-1)}`);
  } finally { story.unmount(); }
});

test('the crawl advances between media time samples and continues through the fade', async () => {
  const story = setup({ artwork: true });
  await story.flush();
  story.tick(storyFadeMs.gameOut);
  await story.flush();
  let previous = 0;
  for (let frame = 1; frame <= 75; frame++) {
    const frameMs = frame * 1000 / 60;
    const reportedMs = Math.floor(frameMs / 24) * 24;
    story.audio.currentTime = reportedMs / 1000;
    story.tick(1000 / 60);
    const displayed = story.drawings.at(-1);
    assert.ok(displayed > previous, `Frame ${frame} did not move forward`);
    assert.ok(displayed * 1000 - reportedMs <= 56.01);
    assert.ok(reportedMs - displayed * 1000 <= 64.01);
    previous = displayed;
  }
  story.skip();
  story.tick(120);
  assert.equal(story.phase(), 'leaving');
  assert.ok(story.drawings.at(-1) > previous);
  story.unmount();
});

test('reduced motion still gives audible tracks their full fade', async () => {
  const story = setup({ reducedMotion: true });
  story.tick(storyFadeMs.gameOut - 1);
  assert.deepEqual(story.starts, []);
  story.tick(1);
  await story.flush();
  story.audio.currentTime = .8;
  story.tick(800);
  assert.equal(story.player.volume, 60);
  story.skip();
  story.tick(storyFadeMs.briefingOut / 2);
  assert.equal(story.phase(), 'leaving');
  assert.ok(story.player.playing && story.player.volume > 0 && story.player.volume < 60);
  assert.deepEqual(story.transitions, []);
  story.tick(storyFadeMs.briefingOut / 2);
  assert.equal(story.phase(), 'returning');
  assert.deepEqual(story.transitions, ['reveal', 'finish']);
  story.unmount();
});

test('admin preview starts narration on the tap without muting the media element or rewinding', () => {
  const scene = 'korvessa-outro';
  const source = '/story/korvessa-outro.mp3';
  const playback = Promise.resolve(true);
  let primed;
  class PreviewPlayer {
    audio = { muted: false, loop: true, currentTime: 0 };
    constructor(src, volume) { this.currentSource = src; this.volume = volume; }
    pause() { this.paused = true; }
    unlock(restart) { this.restarted = restart; }
    setVolume(value) { this.volume = value; }
    play() {
      primed = { ...this.audio, volume: this.volume };
      this.audio.currentTime = .6;
      return playback;
    }
    close() { this.closed = true; }
  }
  const preview = componentHost('src/pages/AdminStoryScenes.tsx', 'AdminStoryScenes', {
    onStartPreview() {},
  }, {
    adminText: text => text, useAdminLocale: () => ({ t: text => text, locale: 'en' }),
    useStoryTitles: () => ({ pending: false, failed: false }), documentLanguage,
    localizedStoryTitle: scene => scene === 'campaign' ? 'Campaign' : 'Clear the Route',
    BOSS_NAMES: ['Varneth', 'Korvessa'],
    levelStoryAtSector: () => undefined,
    bossStoryAtSector: () => undefined,
    bossOutroAtSector: sector => sector === 20 ? scene : undefined,
    storyScenes: {
      campaign: { chapterTitle: 'Campaign', timing: { duration: 70 } },
      [scene]: { audio: 'korvessa-outro.mp3', chapterTitle: 'Clear the Route', timing: { duration: 28.44 } },
    },
    readPreference: () => null,
    MUSIC_STORAGE_KEY: 'music',
    readMusicVolume: () => 50,
    MusicPlayer: PreviewPlayer,
    StoryBriefing: Symbol('StoryBriefing'),
    useCallback: handler => handler,
    useLayoutEffect() {},
  });
  preview.nodes().find(node => node.type === 'button' &&
    node.props.children.some(child => child.props?.children.includes('Clear the Route'))).props.onClick();
  preview.render();
  const briefing = preview.nodes().find(node => node.type === preview.env.StoryBriefing);
  assert.equal(briefing.props.preview.playback, playback);
  assert.deepEqual(primed, { muted: false, loop: false, currentTime: 0, volume: 0 });
  const player = briefing.props.prepareAudio(source);
  assert.deepEqual(player.audio, { muted: false, loop: false, currentTime: .6 });
  assert.equal(briefing.props.prepareAudio('/other.mp3'), null);
  player.audio.currentTime = 28.44;
  briefing.props.onFinish();
  preview.render();
  assert.equal(player.paused, true);
  assert.ok(!player.closed);
  preview.nodes().find(node => node.type === 'button' &&
    node.props.children.some(child => child.props?.children.includes('Clear the Route'))).props.onClick();
  preview.render();
  const next = preview.nodes().find(node => node.type === preview.env.StoryBriefing);
  assert.equal(next.props.prepareAudio(source), player);
  assert.equal(primed.currentTime, 0);
  assert.equal(player.restarted, true);
  preview.unmount();
  assert.equal(player.closed, true);
});

test('admin preview keeps its crawl and offers audio retry when the media ends too early', async () => {
  const story = setup({ preview: {}, artwork: true });
  await story.flush();
  assert.equal(story.phase(), 'briefing');
  assert.deepEqual(story.starts, [0]);
  story.audio.currentTime = .6;
  story.tick(600);
  story.audio.currentTime = definition.timing.duration;
  story.audio.ended = true;
  story.tick(16);
  assert.equal(story.phase(), 'briefing');
  story.audio.dispatchEvent(new Event('ended'));
  story.tick(1000);
  assert.ok(story.retry());
  assert.ok(story.drawings.at(-1) > .6 && story.drawings.at(-1) < 2);
  assert.deepEqual(story.transitions, []);
  story.tick(8400);
  assert.equal(story.phase(), 'leaving');
  story.tick(storyFadeMs.briefingOut);
  story.tick(storyFadeMs.gameIn);
  assert.deepEqual(story.transitions, ['reveal', 'finish']);
  story.unmount();
});

test('admin preview retains the tap playback request while a recording loads', async () => {
  let loaded;
  const playback = new Promise(resolve => { loaded = resolve; });
  const story = setup({ preview: { playback } });
  story.tick(5000);
  assert.equal(story.retry(), undefined);
  assert.deepEqual(story.starts, []);
  story.player.playing = true;
  loaded(true);
  await story.flush();
  story.audio.currentTime = 1;
  story.tick(1000);
  assert.equal(story.phase(), 'briefing');
  assert.equal(story.retry(), undefined);
  assert.ok(story.player.volume > 0);
  story.unmount();
});


for (const [label, subtitleLoader] of [
  ['unavailable chunk', async () => { throw new Error('offline'); }],
  ['missing scene', async () => ({})],
  ['empty caption', async () => ({ korvessa: [''] })],
  ['missing cue', async () => ({ korvessa: [] })],
  ['invalid caption type', async () => ({ korvessa: [12] })],
]) {
  test(`a ${label} reports a localization failure without an English DOM caption`, async () => {
    const host = setup({ withAudio: false, artwork: true, locale: 'fr', subtitleLoader });
    try {
      await host.flush();
      host.tick(storyFadeMs.gameOut);
      host.tick(300);
      const text = host.nodes().flatMap(node => node.props.children ?? []).filter(child => typeof child === 'string');
      assert.equal(text.includes('Pilot'), false, 'English source text must never become the French subtitle');
      assert.ok(text.includes(translate('fr', 'Content unavailable. Please retry.')));
      assert.equal(host.presentations.length, 1);
      assert.deepEqual(host.presentations[0]().crawl, [], 'English source must never become the French canvas crawl');
      assert.equal(host.localizationFailures.length, 1);
      assert.equal(host.localizationFailures[0].language, 'fr');
      assert.equal(host.localizationFailures[0].key, 'story-subtitles/korvessa');
    } finally { host.unmount(); }
  });
}

test('subtitle retry can recover translated captions without restarting the scene or audio', async () => {
  let attempts = 0;
  const host = setup({ locale: 'fr', subtitleLoader: async () => {
    if (++attempts === 1) throw new Error('temporary chunk failure');
    return { korvessa: ['Pilote'] };
  } });
  try {
    await host.flush();
    host.tick(storyFadeMs.gameOut);
    const starts = host.starts.length;
    const retry = host.nodes().find(node => node.type === 'button' && node.props.children.includes(translate('fr', 'Retry')));
    assert.ok(retry);
    retry.props.onClick();
    await host.flush();
    host.audio.currentTime = .4;
    host.tick(400);
    assert.equal(attempts, 2);
    assert.equal(host.starts.length, starts);
    const caption = host.nodes().find(node => node.props.className === 'story-briefing-caption');
    assert.equal(caption?.props.children[0], 'Pilote');
    assert.equal(caption?.props.lang, 'fr');
    assert.equal(host.nodes().some(node => node.props.role === 'alert'), false);
  } finally { host.unmount(); }
});


test('changing the display language updates cinematic slates without restarting narration', async () => {
  const host = setup({ preview: {}, artwork: true });
  try {
    await host.flush();
    assert.equal(host.presentations.length, 1);
    const presentation = host.presentations[0];
    assert.equal(presentation().heading, 'de heading');
    assert.equal(presentation().crawl[0].text, 'Pilotin');
    const starts = host.starts.length, preparations = host.preparations.length;
    host.changeLocale('th');
    assert.deepEqual(presentation().crawl, [], 'A language switch clears the previous language before the target pack arrives');
    await host.flush();
    assert.equal(presentation().heading, 'th heading');
    assert.equal(presentation().language, 'th');
    assert.equal(presentation().crawl[0].text, 'นักบิน');
    assert.equal(presentation().crawl[0].start, cues[0].start);
    assert.equal(presentation().crawl[0].end, cues[0].end);
    assert.equal(host.presentations.length, 1);
    assert.equal(host.starts.length, starts);
    assert.equal(host.preparations.length, preparations);
  } finally { host.unmount(); }
});

for (const locale of ['de', 'en']) {
  test(`${locale} subtitles are optional without restarting the crawl or narration`, async () => {
    const host = setup({ preview: {}, artwork: true, locale });
    try {
      await host.flush();
      host.audio.currentTime = .4;
      host.tick(400);
      const expected = locale === 'en' ? 'Pilot' : 'Pilotin';
      const starts = host.starts.length, preparations = host.preparations.length;
      const presentation = host.presentations[0]();
      assert.equal(host.subtitleToggle()['aria-pressed'], false);
      assert.equal(host.nodes().some(node => node.props.className === 'story-briefing-subtitle'), false);
      assert.equal(host.nodes().find(node => node.props.className === 'story-briefing-transcript')?.props.children[0], expected);
      host.subtitleToggle().onClick();
      host.render();
      assert.equal(host.subtitleToggle()['aria-pressed'], true);
      assert.equal(host.savedSubtitles(), true);
      assert.equal(host.nodes().find(node => node.props.className === 'story-briefing-subtitle')?.props.children[0], expected);
      host.subtitleToggle().onClick();
      host.render();
      assert.equal(host.savedSubtitles(), false);
      assert.equal(host.nodes().some(node => node.props.className === 'story-briefing-subtitle'), false);
      assert.deepEqual(host.presentations[0](), presentation);
      assert.equal(host.presentations.length, 1);
      assert.equal(host.starts.length, starts);
      assert.equal(host.preparations.length, preparations);
      assert.equal(host.audio.currentTime, .4);
    } finally { host.unmount(); }
  });
}

test('a saved subtitle choice is respected on entry', async () => {
  const host = setup({ preview: {}, artwork: true, subtitlesEnabled: true });
  try {
    await host.flush();
    host.audio.currentTime = .4;
    host.tick(400);
    assert.equal(host.subtitleToggle()['aria-pressed'], true);
    assert.equal(host.nodes().find(node => node.props.className === 'story-briefing-subtitle')?.props.children[0], 'Pilotin');
  } finally { host.unmount(); }
});

test('the readable fallback remains visible with subtitles off when artwork fails or the canvas is lost', async () => {
  for (const artwork of [false, true]) {
    const host = setup({ preview: {}, withAudio: false, artwork });
    try {
      await host.flush();
      host.tick(400);
      if (artwork) {
        const canvas = host.nodes().find(node => node.type === 'canvas').props.ref.current;
        canvas.dispatchEvent(new Event('contextlost'));
        host.render();
      }
      assert.equal(host.subtitleToggle()['aria-pressed'], false);
      assert.equal(host.nodes().find(node => node.props.className === 'story-briefing-caption')?.props.children[0], 'Pilotin');
      assert.equal(host.nodes().some(node => node.props.className === 'story-briefing-subtitle'), false);
    } finally { host.unmount(); }
  }
});


// Defensive controls for a browser's source/decoder clock running ahead of
// normal playback. Monotonic time below always advances at real 1x elapsed
// intervals; only the reported source clock carries the read-ahead defect.
// These component controls do not establish the pace of captured output PCM.
for (const preview of [undefined, {}]) {
  const mode = preview ? 'preview' : 'game';
  test(`${mode} cold playback does not advance the crawl by a decoder read-ahead second`, async () => {
    const story = setup({ preview, artwork: true });
    try {
      if (!preview) story.tick(storyFadeMs.gameOut);
      await story.flush();
      story.audio.duration = 10;
      story.audio.currentTime = 1.032;
      story.tick(50);
      assert.equal(story.audio.playbackRate, 1);
      assert.equal(story.audio.defaultPlaybackRate, 1);
      assert.equal(story.phase(), 'briefing');
      assert.ok(story.drawings.at(-1) <= .114,
        `Only 50 ms has elapsed; the crawl jumped to ${story.drawings.at(-1)} seconds`);
      assert.deepEqual(story.transitions, []);
    } finally { story.unmount(); }
  });

  test(`${mode} resumed playback rejects decoder read-ahead without counting hidden time`, async () => {
    const story = setup({ preview, artwork: true });
    try {
      if (!preview) story.tick(storyFadeMs.gameOut);
      await story.flush();
      story.audio.duration = 10;
      story.audio.currentTime = 1;
      story.tick(1000);
      const before = story.drawings.at(-1);
      story.hide();
      story.tick(25_000);
      story.show();
      await story.flush();
      assert.deepEqual(story.starts, [0, 1]);
      story.audio.currentTime = 2.032;
      story.tick(50);
      assert.equal(story.audio.playbackRate, 1);
      assert.equal(story.phase(), 'briefing');
      assert.ok(story.drawings.at(-1) - before <= .114,
        `Only 50 ms of resumed play has elapsed; the crawl advanced ${story.drawings.at(-1) - before} seconds`);
      assert.deepEqual(story.preparations, [source]);
      assert.deepEqual(story.transitions, []);
    } finally { story.unmount(); }
  });

  test(`${mode} a read-ahead ended event cannot fade or pause a known-duration recording before normal time passes`, async () => {
    const story = setup({ preview, artwork: true });
    try {
      if (!preview) story.tick(storyFadeMs.gameOut);
      await story.flush();
      story.audio.duration = 10;
      story.audio.currentTime = .4;
      story.tick(400);
      assert.equal(story.player.volume, 60);
      const pausesBeforeEnd = story.pauses.length;
      story.audio.currentTime = 10;
      story.audio.ended = true;
      story.player.playing = false;
      story.audio.dispatchEvent(new Event('ended'));
      story.render();
      story.tick(50);
      assert.equal(story.phase(), 'briefing',
        'A decoder end after only 450 ms must not start the scene fade');
      assert.equal(story.pauses.length, pausesBeforeEnd,
        'Pausing the shared player here can discard audio still queued for output');
      assert.equal(story.player.volume, 60,
        'A decoder end must not fade the remaining normal-speed output');
      assert.deepEqual(story.transitions, []);
    } finally { story.unmount(); }
  });
}

for (const preview of [undefined, {}]) {
  const mode = preview ? 'preview' : 'game';
  test(`${mode} a confirmed first-frame stall retries once without seeking or skipping narration`, async () => {
    for (const frozen of [.000804, .001701425, .001739, .003419, .006305]) {
      const story = setup({ preview, artwork: true });
      try {
        if (!preview) story.tick(storyFadeMs.gameOut);
        await story.flush();
        story.audio.duration = 10;
        story.audio.currentTime = frozen;
        story.tick(16);
        story.tick(1199);
        assert.deepEqual(story.starts, [0]);
        story.tick(1);
        await story.flush();
        assert.deepEqual(story.starts, [0, frozen]);
        assert.deepEqual(story.preparations, [source]);
        assert.equal(story.audio.playbackRate, 1);
        assert.equal(story.retry(), undefined);
        assert.ok(story.drawings.at(-1) <= .070);
        story.audio.currentTime = 1;
        story.tick(1000);
        assert.equal(story.phase(), 'briefing');
        story.audio.currentTime = 10;
        story.audio.ended = true;
        story.player.playing = false;
        story.tick(9000);
        assert.equal(story.phase(), 'leaving');
        assert.equal(story.starts.length, 2);
      } finally { story.unmount(); }
    }
  });

  // WebKit can announce 'playing' at a partial first sample and hold that
  // position even while its output clock advances (slates 052 and 127).
  test(`${mode} a frozen 19–24 ms start gets one nudge with the original 3200 ms deadline`, async () => {
    for (const frozen of [.022329695, .0198, .024]) {
      const story = setup({ preview, artwork: true });
      try {
        if (!preview) story.tick(storyFadeMs.gameOut);
        await story.flush();
        story.audio.currentTime = frozen;
        story.tick(386);
        story.tick(227);
        story.tick(972);
        assert.deepEqual(story.starts, [0]);
        story.tick(1);
        await story.flush();
        assert.deepEqual(story.starts, [0, frozen]);
        assert.deepEqual(story.preparations, [source]);
        assert.equal(story.audio.playbackRate, 1);
        assert.ok(story.drawings.at(-1) <= frozen + .056 + 1e-9);
        story.tick(1999);
        assert.equal(story.retry(), undefined);
        story.tick(1);
        assert.ok(story.retry());
        assert.deepEqual(story.starts, [0, frozen]);
      } finally { story.unmount(); }
    }
  });

  test(`${mode} slate 127 reaches its natural end after recovering from the first sample`, async () => {
    const story = setup({ preview });
    try {
      if (!preview) story.tick(storyFadeMs.gameOut);
      await story.flush();
      story.audio.duration = 20.568;
      story.audio.currentTime = .022329695;
      story.tick(386);
      story.tick(1200);
      await story.flush();
      story.audio.currentTime = 1.272;
      story.tick(1200);
      assert.equal(story.retry(), undefined);
      assert.equal(story.phase(), 'briefing');
      story.audio.currentTime = story.audio.duration;
      story.audio.ended = true;
      story.player.playing = false;
      story.tick(19300);
      assert.equal(story.phase(), 'leaving');
      assert.deepEqual(story.starts, [0, .022329695]);
    } finally { story.unmount(); }
  });

  test(`${mode} an advancing track, zero, later positions and a resumed track are never nudged`, async () => {
    for (const state of ['advancing', 'zero', 'later', 'resume']) {
      const story = setup({ preview });
      try {
        if (!preview) story.tick(storyFadeMs.gameOut);
        await story.flush();
        story.audio.currentTime = state === 'zero' ? 0 : state === 'later' ? .025 : .024;
        story.tick(16);
        if (state === 'advancing') {
          story.audio.currentTime = 1.272;
          story.tick(249);
        }
        if (state === 'resume') {
          story.hide(); story.tick(5000); story.show(); await story.flush();
        }
        const starts = [...story.starts];
        story.tick(1250);
        assert.deepEqual(story.starts, starts);
        assert.equal(story.retry(), undefined);
      } finally { story.unmount(); }
    }
  });

  test(`${mode} a persistent stall keeps the original fallback and never loops`, async () => {
    const story = setup({ preview });
    try {
      if (!preview) story.tick(storyFadeMs.gameOut);
      await story.flush();
      story.audio.currentTime = .003;
      story.tick(16);
      story.tick(1200);
      await story.flush();
      story.tick(1200);
      assert.deepEqual(story.starts, [0, .003]);
      story.tick(800);
      assert.ok(story.retry());
      story.tick(500);
      assert.equal(story.starts.length, 2);
    } finally { story.unmount(); }
  });
}

// Tiny movements of the native media clock were observed after a single retry.
// Exercise that trace separately from successful full-length browser playback.
for (const preview of [false, true]) {
  test((preview ? 'preview' : 'game') + ' a second frozen WebKit sample offers a manual retry without looping', async () => {
    for (const [first, second] of [[.00285726, .004153098], [.003568504, .00474155], [.000985097, .002048962]]) {
      const story = setup({ preview });
      try {
        if (!preview) story.tick(storyFadeMs.gameOut);
        await story.flush();
        story.audio.currentTime = first;
        story.tick(16);
        story.tick(1200);
        await story.flush();
        assert.deepEqual(story.starts, [0, first]);
        story.audio.currentTime = second;
        story.tick(16);
        story.tick(1200);
        story.tick(2000);
        assert.equal(story.phase(), 'briefing');
        assert.ok(story.retry());
        assert.equal(story.player.playing, false);
        assert.equal(story.starts.length, 2);
        story.retry().onClick();
        await story.flush();
        assert.equal(story.player.playing, true);
        assert.equal(story.audio.playbackRate, 1);
        assert.equal(story.starts.length, 3);
        assert.deepEqual(story.preparations, [source]);
        story.audio.currentTime = 1.2;
        story.tick(1200);
        assert.equal(story.retry(), undefined);
        assert.equal(story.starts.length, 3);
      } finally { story.unmount(); }
    }
  });
}

test('a read-only browser can re-enable briefings and independently toggle the extra subtitles in this tab', async t => {
  const prior = globalThis.localStorage;
  t.after(() => { globalThis.localStorage = prior; });
  globalThis.localStorage = {
    getItem: () => 'off',
    setItem() { throw Error('full'); },
  };
  const prefs = await import('./storyPreferences.ts?readonly');
  assert.equal(prefs.storyBriefingsEnabled(), false);
  prefs.setStoryBriefingsEnabled(true);
  assert.equal(prefs.storyBriefingsEnabled(), true);
  assert.equal(prefs.storySubtitlesEnabled(), false);
  prefs.setStorySubtitlesEnabled(true);
  prefs.setStoryBriefingsEnabled(false);
  assert.equal(prefs.storyBriefingsEnabled(), false);
  assert.equal(prefs.storySubtitlesEnabled(), true);
});

test('admin hearing check honours a muted tab when browser preferences are read-only', async t => {
  const prior = globalThis.localStorage;
  t.after(() => { globalThis.localStorage = prior; });
  const storage = { getItem: () => 'on', setItem() { throw Error('full'); } };
  globalThis.localStorage = storage;
  const { readPreference, savePreference } = await import('../../lib/browserStorage.ts?muted');
  savePreference('music', 'off');
  const preview = componentHost('src/pages/AdminStoryScenes.tsx', 'AdminStoryScenes', { onStartPreview() {} }, {
    useAdminLocale: () => ({t: key => key, locale:'en'}), documentLanguage,
    useStoryTitles: () => ({}), localizedStoryTitle: () => 'Campaign', BOSS_NAMES: [],
    storyScenes: { campaign: { audio: 'intro.mp3', timing: { duration: 74 } } },
    localStorage: storage, readPreference, MUSIC_STORAGE_KEY: 'music', readMusicVolume: () => 50,
    MusicPlayer: class { constructor() { throw Error('muted preview must stay quiet'); } },
    StoryBriefing: Symbol('StoryBriefing'), useCallback: handler => handler, useLayoutEffect() {},
  });
  preview.nodes().find(node => node.type === 'button').props.onClick();
  preview.render();
  const scene = preview.nodes().find(node => node.type === preview.env.StoryBriefing);
  assert.equal(scene.props.withAudio, false);
  assert.equal(scene.props.preview.volume, 0);
  preview.unmount();
});

test('narration starts its gain envelope without waiting for a frame, also on resume and preview', async () => {
  for (const preview of [undefined, { playback: Promise.resolve(true) }]) {
    const story = setup({ preview });
    if (!preview) story.tick(storyFadeMs.gameOut);
    await story.flush();
    const starts = story.starts.length;
    story.elapseWithoutFrame(3100);
    assert.equal(story.player.volume, 60, 'the audio must not play silently while frames are delayed');
    assert.equal(story.audio.playbackRate, 1);
    assert.equal(story.starts.length, starts);
    story.audio.currentTime = 3.1;
    story.hide();
    assert.equal(story.player.playing, false);
    story.show();
    await story.flush();
    assert.equal(story.player.volume, 60);
    assert.equal(story.starts.length, starts + 1);
    story.unmount();
  }
});

test('a preview hidden before its first render drops the stale play request on return', async () => {
  const story = setup({ preview: { playback: new Promise(() => {}) }, initiallyHidden: true });
  try {
    assert.equal(story.player.playing, false);
    assert.equal(story.starts.length, 0);
    story.show(); await story.flush();
    assert.deepEqual(story.starts, [0]);
    assert.equal(story.player.playing, true);
  } finally { story.unmount(); }
});

test('moving subtitles cannot conceal stalled output indefinitely and a tap rejoins without rewinding', async () => {
  const story = setup({ preview: {} });
  try {
    await story.flush();
    story.player.outputStalled = () => true;
    story.audio.currentTime = 2; story.tick(2000);
    assert.equal(story.retry(), undefined);
    story.audio.currentTime = 3.2; story.tick(1200);
    assert.ok(story.retry());
    assert.equal(story.player.playing, false);
    story.tick(300);
    story.player.outputStalled = () => false;
    story.retry().onClick(); await story.flush();
    assert.deepEqual(story.starts, [0, 3.5]);
    assert.equal(story.retry(), undefined);
    assert.deepEqual(story.unlocks, [true]);
  } finally { story.unmount(); }
});

test('after a completed preview and backgrounding, a tap must not reuse a dead output', async t => {
  const { MusicPlayer } = await import('../musicPlayback.ts');
  const doc = Object.assign(new EventTarget(), { hidden: false, visibilityState: 'visible' });
  const win = new EventTarget();
  const elements = [], contexts = [];
  class Media extends EventTarget {
    paused = true; currentTime = 0; ended = false; error = null; plays = 0;
    constructor(src) { super(); this.src = src; elements.push(this); }
    async play() { this.plays++; this.paused = false; }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
  }
  class Context {
    currentTime = 0; state = 'running'; destination = {};
    constructor() { contexts.push(this); }
    createGain() { return { gain: { value: 0, setTargetAtTime(v) { this.value = v; } }, connect() {}, disconnect() {} }; }
    createMediaElementSource() { return { connect: n => n, disconnect() {} }; }
    async suspend() { this.state = 'suspended'; }
    async resume() { if (this.retired) throw Error('interrupted output'); this.state = 'running'; }
    async close() { this.state = 'closed'; }
  }
  for (const [k,v] of Object.entries({ document:doc, window:win, Audio:Media, AudioContext:Context })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value:v, configurable:true });
    t.after(() => { if (saved) Object.defineProperty(globalThis,k,saved); else delete globalThis[k]; });
  }
  const scene = 'level-25', src = '/story/briefing.mp3';
  const admin = componentHost('src/pages/AdminStoryScenes.tsx', 'AdminStoryScenes', { onStartPreview() {} }, {
    useAdminLocale: () => ({ t: x => x, locale: 'de' }), useStoryTitles: () => ({}), documentLanguage,
    localizedStoryTitle: s => s, BOSS_NAMES: ['Thervoss'], levelStoryAtSector: () => scene,
    bossStoryAtSector: () => undefined, bossOutroAtSector: () => undefined,
    storyScenes: { campaign: {timing: {duration:60}}, [scene]: {audio:'briefing.mp3',timing:{duration:21.88}} },
    readPreference: () => null, MUSIC_STORAGE_KEY:'music', readMusicVolume:()=>50,
    MusicPlayer, StoryBriefing: Symbol('StoryBriefing'), useCallback: f=>f, useLayoutEffect() {},
  });
  t.after(() => admin.unmount());
  const start = () => {
    admin.nodes().filter(n => n.type === 'button')[1].props.onClick();
    admin.render();
    return admin.nodes().find(n=>n.type===admin.env.StoryBriefing).props;
  };
  const first = start();
  assert.equal(await first.preview.playback, true);
  contexts[0].currentTime = elements[0].currentTime = 21.88;
  elements[0].ended = true;
  first.onFinish(); admin.render();
  doc.hidden = true; doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange')); win.dispatchEvent(new Event('pagehide'));
  contexts[0].retired = true;
  doc.hidden = false; doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange')); win.dispatchEvent(new Event('pageshow'));
  assert.equal(elements.length, 1);
  assert.equal(elements[0].plays, 1);
  const next = start();
  assert.equal(await next.preview.playback, true);
  assert.equal(contexts[0].state, 'closed');
  assert.equal(elements.length, 2);
  assert.equal(elements[0].paused, true);
  assert.equal(elements[1].plays, 1);
  assert.equal(elements[1].loop, false);
  assert.equal(elements[1].currentTime, 0);
  assert.equal(next.prepareAudio(src).audio, elements[1]);
  next.onFinish(); admin.render();
  const again = start();
  assert.equal(await again.preview.playback, true);
  assert.equal(elements.length, 2, 'ordinary replays retain the healthy graph');
  assert.equal(elements[1].plays, 2);
  const old = again.prepareAudio(src);
  assert.equal(again.preview.retryPlayer(old), null, 'never replace a playing output');
  old.pause();
  const fresh = again.preview.retryPlayer(old);
  assert.equal(contexts[1].state, 'closed');
  assert.equal(again.prepareAudio(src), fresh);
  assert.equal(fresh.audio.loop, false);
  assert.equal(again.preview.retryPlayer(old), null, 'late callbacks cannot replace the retry');
  assert.equal(elements.length, 3);
  const direct = again.preview.retryPlayer(fresh, true);
  direct.audio.currentTime = 12.5;
  const unlock = direct.unlock(true);
  const playing = direct.play();
  assert.equal(direct.audio.paused, false);
  assert.equal(direct.audio.muted, false);
  assert.equal(direct.audio.volume, .5);
  assert.equal(direct.audio.loop, false);
  assert.equal(direct.audio.currentTime, 12.5);
  assert.equal(await unlock, true);
  assert.equal(await playing, true);
  assert.equal(direct.outputStalled(), false);
  assert.equal(contexts.length, 2, 'the native preview must not bind to a new Web Audio graph');
  Object.defineProperty(direct.audio, 'volume', { set() { throw Error('hardware volume'); } });
  direct.setVolume(0);
  assert.equal(direct.audio.muted, true);
  direct.setVolume(50);
  assert.equal(direct.audio.muted, false);
  again.onFinish(); admin.render();
  assert.equal(direct.audio.paused, true);
  assert.equal(again.prepareAudio(src), null);
  const ordinary = start();
  assert.equal(await ordinary.preview.playback, true);
  assert.equal(contexts.length, 3, 'the next normal preview keeps gain control');
  assert.equal(ordinary.prepareAudio(src).directPreview, false);
});

test('a manual preview retry rejoins the current caption on the new output and ignores late events', async () => {
  const starts = [];
  let fresh;
  const story = setup({
    startAudio(player) { player.playing = false; return Promise.resolve(false); },
    preview: {
      retryPlayer(old) {
        fresh = {
          ...old,
          audio: Object.assign(new EventTarget(), { currentTime: 0, ended: false, error: null }),
          play() { starts.push(this.audio.currentTime); this.playing = true; return Promise.resolve(true); },
        };
        return fresh;
      },
    },
  });
  try {
    await story.flush();
    story.tick(1500);
    story.retry().onClick();
    await story.flush();
    assert.deepEqual(starts, [1.5]);
    assert.equal(fresh.audio.playbackRate, 1);
    assert.equal(fresh.volume, 60);
    assert.equal(story.retry(), undefined);
    story.audio.ended = true;
    story.audio.error = new Error('retired');
    story.audio.dispatchEvent(new Event('ended'));
    story.audio.dispatchEvent(new Event('error'));
    fresh.audio.currentTime = 1.8;
    story.tick(300);
    assert.equal(story.retry(), undefined);
    assert.deepEqual(story.transitions, []);
    assert.deepEqual(story.starts, [0]);
    assert.equal(fresh.playing, true);
    fresh.audio.error = new Error('interrupted');
    fresh.audio.dispatchEvent(new Event('error'));
    await story.flush();
    assert.ok(story.retry());
  } finally { story.unmount(); }
});

test('long iPhone preview return holds the current line until a tap starts fresh audio at that position', async () => {
  const starts = [];
  let fresh;
  const story = setup({ userAgent: 'iPhone', artwork: true, preview: {
    retryPlayer(old, directPreview) {
      assert.equal(old.playing, false);
      fresh = { ...old, directPreview, audio: Object.assign(new EventTarget(), { currentTime: 0, ended: false, error: null }),
        play() { starts.push(this.audio.currentTime); this.playing = true; return Promise.resolve(true); } };
      return fresh;
    },
  } });
  try {
    await story.flush();
    story.audio.currentTime = 1.45; story.tick(1450);
    const before = story.drawings.at(-1);
    assert.equal(before, 1.45);
    story.hide();
    story.sleep(29_500);
    story.hide(); // late duplicate pagehide must not reset the clock
    story.sleep(500);
    story.show(); story.show(); await story.flush();
    assert.ok(story.retry());
    story.audio.currentTime = 9; // old media time cannot drive the visible text
    story.tick(20_000);
    assert.equal(story.drawings.at(-1), before);
    assert.deepEqual(story.transitions, []);
    assert.deepEqual(story.starts, [0]);
    assert.equal(fresh, undefined);
    story.hide(); story.sleep(200); story.show(); await story.flush();
    const tap = story.retry().onClick;
    tap(); tap(); await story.flush();
    assert.deepEqual(starts, [1.45]);
    assert.deepEqual(story.unlocks, [true]);
    assert.equal(fresh.directPreview, true);
    assert.equal(fresh.audio.playbackRate, 1);
    assert.equal(fresh.volume, 60);
    assert.equal(story.retry(), undefined);
    story.audio.error = Error('retired'); story.audio.dispatchEvent(new Event('error'));
    story.tick(400);
    assert.equal(story.drawings.at(-1), before);
    fresh.audio.currentTime = 1.65; story.tick(200);
    assert.equal(story.drawings.at(-1), 1.65);
    assert.deepEqual(story.transitions, []);
  } finally { story.unmount(); }
});

test('blocked iPhone preview retries keep the saved position and leave Skip usable', async () => {
  const story = setup({ userAgent: 'iPhone', preview: {}, startAudio(player, n) {
    player.playing = n === 1;
    return Promise.resolve(player.playing);
  } });
  try {
    await story.flush();
    story.audio.currentTime = 2; story.tick(2000);
    story.hide(); story.tick(3000); story.show(); await story.flush();
    for (let i = 0; i < 2; i++) {
      story.tick(15_000);
      story.retry().onClick(); await story.flush();
      story.show(); await story.flush();
    }
    assert.deepEqual(story.starts, [0, 2, 2]);
    assert.ok(story.retry());
    story.skip(); story.tick(storyFadeMs.briefingOut); story.tick(storyFadeMs.gameIn);
    assert.deepEqual(story.transitions, ['reveal', 'finish']);
  } finally { story.unmount(); }
});

test('short iPhone preview switches and long in-game briefings keep automatic resume', async () => {
  for (const preview of [{}, undefined]) {
    const story = setup({ userAgent: 'iPhone', preview });
    try {
      if (!preview) story.tick(storyFadeMs.gameOut);
      await story.flush();
      story.audio.currentTime = 1; story.tick(1000);
      story.hide(); story.sleep(preview ? 2999 : 45_000); story.show(); await story.flush();
      assert.equal(story.retry(), undefined);
      assert.deepEqual(story.starts, [0, 1]);
    } finally { story.unmount(); }
  }
});

test('long iPhone return cannot enable sound or block a deliberately silent preview', async () => {
  const story = setup({ userAgent: 'iPhone', preview: {}, withAudio: false });
  try {
    story.tick(1000); story.hide(); story.sleep(60_000); story.show(); await story.flush();
    assert.equal(story.retry(), undefined);
    assert.deepEqual(story.preparations, []);
    story.tick(9000);
    assert.equal(story.phase(), 'leaving');
  } finally { story.unmount(); }
});

test('a late initial preview request and a frozen retry cannot advance the held iPhone caption', async () => {
  const first = Promise.withResolvers();
  let replacements = 0;
  const story = setup({ userAgent: 'iPhone', preview: {
    playback: first.promise,
    retryPlayer(old) { replacements++; return old; },
  }, initiallyHidden: true, artwork: true });
  try {
    story.sleep(30_000); story.show(); await story.flush();
    first.resolve(true); await story.flush();
    assert.ok(story.retry());
    assert.deepEqual(story.starts, []);
    story.retry().onClick(); await story.flush();
    assert.equal(replacements, 1);
    story.tick(3200); await story.flush();
    assert.ok(story.retry());
    story.tick(20_000);
    story.retry().onClick(); await story.flush();
    assert.deepEqual(story.starts, [0, 0]);
    assert.deepEqual(story.transitions, []);
  } finally { story.unmount(); }
});

test('three iPhone preview attempts cannot consume the three silent seconds while output is frozen', async () => {
  const story = setup({ userAgent: 'iPhone', preview: {}, artwork: true });
  try {
    await story.flush();
    story.audio.currentTime = 1.45; story.tick(1450);
    story.hide(); story.sleep(30_000); story.show(); await story.flush();
    story.player.renderTime = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      story.retry().onClick(); await story.flush();
      for (let i = 1; i <= 16; i++) {
        story.player.outputStalled = () => i >= 10;
        story.audio.currentTime = 1.45 + i * .2;
        story.tick(200);
        assert.equal(story.drawings.at(-1), 1.45);
      }
      assert.ok(story.retry());
    }
    assert.deepEqual(story.starts, [0, 1.45, 1.45, 1.45]);
    assert.deepEqual(story.transitions, []);
  } finally { story.unmount(); }
});

test('failed iOS replacement and a stalled native seek retain the line for the next tap', async () => {
  let attempts = 0, current;
  const starts = [];
  const story = setup({ userAgent: 'iPhone', preview: {
    retryPlayer(old, directPreview) {
      if (++attempts === 1) throw Error('unavailable');
      current = { ...old, directPreview, audio: Object.assign(new EventTarget(), { currentTime: 0 }),
        play() { starts.push([this.audio.currentTime, this.volume]); this.playing = true; return Promise.resolve(true); } };
      return current;
    },
  }, artwork: true });
  try {
    await story.flush();
    story.audio.currentTime = 2; story.tick(2000);
    story.hide(); story.sleep(9000); story.show(); await story.flush();
    story.retry().onClick(); await story.flush();
    story.tick(5000);
    assert.deepEqual(story.starts, [0]);
    assert.ok(story.retry());
    story.retry().onClick(); await story.flush();
    current.audio.currentTime = 2.022;
    story.tick(100);
    story.tick(3200);
    assert.equal(story.drawings.at(-1), 2);
    assert.ok(story.retry());
    story.retry().onClick(); await story.flush();
    current.audio.currentTime = 2.25; story.tick(250);
    assert.deepEqual(starts, [[2, 60], [2, 60]]);
    assert.equal(story.drawings.at(-1), 2.25);
  } finally { story.unmount(); }
});
