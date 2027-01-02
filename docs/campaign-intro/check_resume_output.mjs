// Test-only browser fixture. Exercise the real Resume and Home handlers without
// a signed-in user, game state mutations on a server, or external requests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../frontend/package.json', import.meta.url));
const ts = require('typescript');

function controls(file) {
  const url = new URL('../../frontend/src/pages/' + file, import.meta.url);
  const source = ts.createSourceFile(file, readFileSync(url, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const variables = new Map(), effects = [];
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer)
      variables.set(node.name.text, node.initializer.getText(source));
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'useEffect')
      effects.push(node.arguments[0].getText(source));
    ts.forEachChild(node, visit);
  }
  visit(source);
  return {
    declarations: (...names) => names.map(name => {
      assert.ok(variables.has(name), name);
      return 'const ' + name + ' = ' + variables.get(name) + ';';
    }).join('\n'),
    effect: marker => {
      const match = effects.filter(text => text.includes(marker));
      assert.equal(match.length, 1, marker);
      return match[0];
    },
  };
}

const game = controls('GamePage.tsx'), shop = controls('Shop.tsx');
export const outputFixture = `
  import { GameAudio, takePrimedGameAudio } from '/src/pages/gameAudio';
  import { MusicPlayer, audioReturnCount, recoverMediaSession, takeHandoffGameMusic } from '/src/pages/musicPlayback';
  import { readEffectsVolume, readMusicVolume, MUSIC_STORAGE_KEY } from '/src/pages/musicPreferences';
  import { savePreference } from '/src/lib/browserStorage';
  import { ownerAudioDisabled } from '/src/pages/ownerAudioAudit';
  import { weaponResumeStepMs } from '/src/pages/weaponReloadTiming';
  import { storyFadeMs } from '/src/pages/story/storyFades';

  const stateRef = {current:{status:'paused', sector:1, weaponSource:'standard', encounter:'normal', effects:[]}};
  const soundRef = {current:null}, musicRef = {current:null}, bossSummaryRef = {current:null};
  // Keep the original effects-only case, then mount both outputs in a fresh document.
  const musicEnabled = new URLSearchParams(location.search).has('mission');
  const weaponMenuOpen = false, weaponShopPaymentBusy = false, technicalPause = false;
  const resumedAudioReturnRef = {current:audioReturnCount()}, lastFrameRef = {current:0};
  const useCallback = fn => fn, clearControls = () => {}, setTechnicalPause = () => {}, setWeaponMenuOpen = () => {};
  const game = stateRef.current, storyRef = {current:null}, renewPausedMusicRef = {current:null};
  const backgroundHiddenAtRef = {current:0}, slowFramesRef = {current:0}, saveCombatRef = {current:async () => {}};
  const setSaveNotice = message => { throw Error(message); };
  const completionMusicVisibleRef = {current:false}, fadeMusicAfterStoryRef = {current:false};
  const regularMusicPositionRef = {current:0}, bossVictoryFinishedRef = {current:false}, bossVictoryPendingRef = {current:false};
  const story = null, storyReturning = false, completionMusicVisible = false;
  const hasCompletionMusic = false, bonusMusicEnding = false, hasBonusMusic = false;
  const COMPLETION_MUSIC_SOURCE = '/audio/level-complete.mp3', BONUS_MUSIC_SOURCE = '/audio/bonus-orbit.mp3';
  const applyTrack = ${game.effect('const desiredSource = game.status')};
  const setGame = state => {
    soundRef.current.setPaused(state.status !== 'playing');
    if (musicEnabled) applyTrack();
  };
  let weaponCountdown = null, weaponCountdownStep = 1000, cleanup;
  const setWeaponCountdownStep = value => weaponCountdownStep = value;
  const setWeaponCountdown = value => {
    cleanup?.();
    weaponCountdown = value;
    cleanup = (${game.effect('if (weaponCountdown === null) return;')})();
  };
  ${game.declarations('startEffects','unlockAudioForResume','resumeWeaponSelection','retryAudio')}
  const retryAudioRef = {current:retryAudio}, startEffectsRef = {current:startEffects};
  const rewardCardsRef = {current:[]}, keysRef = {current:new Set()};

  const homeMusicRef = {current:null}, musicEnabledRef = {current:true}, musicHandedOffRef = {current:false};
  let musicNeedsTap = false, closeSync;
  const setMusicNeedsTap = flag => musicNeedsTap = flag;
  const setMusicEnabled = flag => musicEnabledRef.current = flag;
  ${shop.declarations('startHomeMusic','toggleHomeMusic')}

  // A second branch at zero gain measures decoded samples, without playing
  // them twice. Never bind a direct Home element to a MediaElementSource.
  function meter(context, source) {
    const analyser = context.createAnalyser(), zero = context.createGain();
    analyser.fftSize = 8192;
    zero.gain.value = 0;
    source.connect(analyser).connect(zero).connect(context.destination);
    const data = new Float32Array(analyser.fftSize);
    return () => {
      analyser.getFloatTimeDomainData(data);
      let peak = 0;
      for (const sample of data) peak = Math.max(peak, Math.abs(sample));
      return peak;
    };
  }
  const button = (label, action) => {
    const node = document.createElement('button');
    node.textContent = label;
    node.onclick = action;
    document.body.appendChild(node);
  };
  let fxMeter, musicMeter, homeMeter, homeContext, hidden = false, previous;
  Object.defineProperties(document, {
    hidden: {get: () => hidden},
    visibilityState: {get: () => hidden ? 'hidden' : 'visible'},
  });
  const closeMusic = musicEnabled && (${game.effect('const finishVictoryMusic =')})();
  const closeLifecycle = musicEnabled && (${game.effect('const pauseAfterBackground =')})();
  const api = window.signals = {
    hide() {
      previous = soundRef.current.context;
      if (!musicEnabled) {
        stateRef.current.status = 'paused';
        soundRef.current.setPaused(true);
      }
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
    },
    show() {
      hidden = false;
      window.dispatchEvent(new Event('pageshow'));
      document.dispatchEvent(new Event('visibilitychange'));
    },
    get state() { return stateRef.current.status; },
    get countdown() { return weaponCountdown; },
    get renewed() { return soundRef.current.context !== previous; },
    get ready() { return soundRef.current?.running && soundRef.current.samples.has('shot-single'); },
    get silent() { return fxMeter() === 0 && !soundRef.current.activeVoiceCount; },
    get musicSilent() { return musicMeter() === 0; },
    async missionSignal() {
      const player = musicRef.current, start = player.audio.currentTime, clock = player.renderTime;
      const end = performance.now() + 7000;
      let musicPeak = 0, sustained = 0;
      // The decoder can jump ahead while the output device is still starting.
      // Require actual rendering and measure again while firing the first shot.
      const active = () => player.playing && !player.audio.muted && !player.audio.error;
      while (performance.now() < end) {
        const level = musicMeter();
        musicPeak = Math.max(musicPeak, level);
        if (active() && level > .00001 && player.audio.currentTime > start + .4 &&
            player.renderTime > clock + .4) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const playing = active(), atShot = player.renderTime;
      const laserPeak = await this.shot(() => {
        if (player.renderTime > atShot + .25) sustained = Math.max(sustained, musicMeter());
      });
      return { musicPeak, mediaAdvance: player.audio.currentTime - start,
        renderAdvance: player.renderTime - clock, sustained, laserPeak,
        playing: playing && active(), paused:player.audio.paused, muted:player.audio.muted,
        state:player.context?.state, mediaError:player.audio.error?.code, ready:player.audio.readyState };
    },
    get home() { return homeMusicRef.current; },
    get tap() { return musicNeedsTap; },
    async shot(sample) {
      let peak = 0;
      soundRef.current.play('laser');
      const end = performance.now() + 700;
      while (performance.now() < end) {
        peak = Math.max(peak, fxMeter());
        sample?.();
        await new Promise(resolve => setTimeout(resolve, 12));
      }
      return peak;
    },
    async homePeak() {
      const end = performance.now() + 5000;
      let peak = 0;
      while (performance.now() < end && peak <= .00001) {
        peak = Math.max(peak, homeMeter());
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      return peak;
    },
    close() {
      cleanup?.(); closeSync?.(); homeMusicRef.current?.close(); homeContext?.close();
      if (musicEnabled) { closeLifecycle(); closeMusic(); soundRef.current.close(); }
    }
  };
  if (musicEnabled) button('Launch', () => {
    stateRef.current.status = 'playing';
    void startEffects();
    setGame(stateRef.current);
    fxMeter = meter(soundRef.current.context, soundRef.current.effectsBus);
    musicMeter = meter(musicRef.current.context, musicRef.current.gain);
  });
  button('Resume', () => {
    resumeWeaponSelection();
    fxMeter = meter(soundRef.current.context, soundRef.current.effectsBus);
    if (musicEnabled) musicMeter = meter(musicRef.current.context, musicRef.current.gain);
  });
  button('Home', () => {
    soundRef.current.close();
    homeMusicRef.current = new MusicPlayer('/audio/light-the-void.mp3', readMusicVolume());
    closeSync = (${shop.effect('music?.checkHomeProgress')})();
    startHomeMusic();
  });
  button('Tap for music', toggleHomeMusic);
  button('Measure', () => {
    const stream = homeMusicRef.current.audio.captureStream();
    homeContext = new AudioContext();
    void homeContext.resume();
    homeMeter = meter(homeContext, homeContext.createMediaStreamSource(stream));
  });
`;

export async function checkResumeOutput(page, origin, engine, result) {
  const clicks = name => page.getByRole('button', { name, exact: true }).click();
  const values = result.output = { returns: [] };
  const wait = predicate => page.waitForFunction(predicate, null, {timeout: 15000});
  await page.goto(origin + '/opening?output=1');
  await clicks('Resume');
  await wait(() => signals.ready && signals.state === 'playing');
  values.before = await page.evaluate(() => signals.shot());
  assert.ok(values.before > .00001, 'Missing initial laser signal');
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => signals.hide());
    await page.waitForTimeout(30000);
    await page.evaluate(() => signals.show());
    await clicks('Resume');
    if (i === 1) {
      await page.evaluate(() => signals.hide());
      await page.waitForTimeout(3500);
      await page.evaluate(() => signals.show());
      await wait(() => signals.countdown === null);
      assert.equal(await page.evaluate(() => signals.state), 'paused');
      values.secondPause = true;
      await clicks('Resume');
    }
    await wait(() => signals.ready);
    assert.ok(await page.evaluate(() => signals.renewed && signals.state === 'paused' && signals.silent));
    await wait(() => signals.state === 'playing');
    const peak = await page.evaluate(() => signals.shot());
    values.returns.push(peak);
    assert.ok(peak > .00001, 'Missing resumed laser signal');
  }
  await clicks('Home');
  await wait(() => signals.tap || signals.home.playing && signals.home.audio.currentTime > .2);
  values.homeTap = await page.evaluate(() => signals.tap);
  if (values.homeTap) await clicks('Tap for music');
  await wait(() => signals.home.audio.currentTime > 4 && signals.home.playing && !signals.home.audio.muted);
  values.homeTime = await page.evaluate(() => signals.home.audio.currentTime);
  assert.ok(await page.evaluate(() => signals.home.renderTime === undefined && !signals.home.audio.error));
  if (engine === 'chromium') {
    await clicks('Measure');
    values.homePeak = await page.evaluate(() => signals.homePeak());
    assert.ok(values.homePeak > .00001, 'Missing signal in the native home media stream');
  }
  await page.evaluate(() => signals.close());
  await checkOtherApp(page, origin, values, result.errors);
  assert.deepEqual(result.errors, []);
}

// Keep the game document alive. A separate context navigates between local
// documents, briefly using its own audio output before navigating away.
async function checkOtherApp(page, origin, values, errors) {
  const probe = values.navigation = { returns: [] };
  await page.goto(origin + '/opening?output=1&mission=1');
  const missionUrl = page.url();
  const resume = async () => {
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    // No other input to the game before checking both signals.
    await page.waitForTimeout(500);
    assert.ok(await page.evaluate(() => signals.state === 'paused' && signals.silent && signals.musicSilent),
      'Unexpected signal in Resume countdown');
    await page.waitForFunction(() => signals.state === 'playing' && signals.ready, null, {timeout: 15000});
    return page.evaluate(() => signals.missionSignal());
  };
  const checkSignal = signal => {
    assert.ok(signal.playing && signal.mediaAdvance > .4 && signal.renderAdvance > .4 &&
      signal.musicPeak > .00001 && signal.sustained > .00001, 'Missing mission music: ' + JSON.stringify(signal));
    assert.ok(signal.laserPeak > .00001, 'Missing laser with mission music enabled');
  };
  await page.getByRole('button', { name: 'Launch', exact: true }).click();
  await page.waitForFunction(() => signals.ready && signals.state === 'playing', null, {timeout: 15000});
  probe.before = await page.evaluate(() => signals.missionSignal());
  const otherApp = await page.context().browser().newContext();
  try {
    await otherApp.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() !== 'GET' || url.origin !== origin || !/^\/other-app\/[123]$/.test(url.pathname)) {
        errors.push('Unexpected request in the second application');
        return route.abort();
      }
      const step = Number(url.pathname.at(-1));
      const body = '<!doctype html><title>Page ' + step + '</title><h1>Page ' + step + '</h1>' +
        '<link rel="icon" href="data:,">' +
        (step === 2 ? '<button onclick="const c=window.output=new AudioContext(),o=c.createOscillator(),g=c.createGain();g.gain.value=.005;o.connect(g).connect(c.destination);o.start();c.resume()">Audio</button>' : '');
      return route.fulfill({ contentType: 'text/html', body });
    });
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => signals.hide());
      const other = await otherApp.newPage();
      other.on('pageerror', error => errors.push(error.message));
      await other.bringToFront();
      for (const step of [1, 2, 3]) {
        await other.goto(origin + '/other-app/' + step);
        assert.equal(await other.title(), 'Page ' + step);
        if (step === 2) {
          await other.getByRole('button', {name:'Audio'}).click();
          await other.waitForFunction(() => window.output?.currentTime > .4, null, {timeout: 10000});
        }
      }
      await other.goBack();
      assert.equal(await other.title(), 'Page 2');
      await other.waitForTimeout(i === 0 ? 3500 : 30000);
      await other.close();
      await page.bringToFront();
      assert.equal(page.url(), missionUrl);
      await page.evaluate(() => signals.show());
      assert.equal(await page.evaluate(() => signals.state), 'paused');
      const signal = await resume();
      probe.returns.push(signal);
      assert.ok(await page.evaluate(() => signals.renewed));
    }
    checkSignal(probe.before);
    for (const signal of probe.returns) checkSignal(signal);
    await page.evaluate(() => signals.close());
  } finally {
    await otherApp.close();
  }
}
