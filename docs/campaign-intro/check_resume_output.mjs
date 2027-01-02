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
  import { MusicPlayer, audioReturnCount, recoverMediaSession } from '/src/pages/musicPlayback';
  import { readEffectsVolume, readMusicVolume, MUSIC_STORAGE_KEY } from '/src/pages/musicPreferences';
  import { savePreference } from '/src/lib/browserStorage';
  import { ownerAudioDisabled } from '/src/pages/ownerAudioAudit';
  import { weaponResumeStepMs } from '/src/pages/weaponReloadTiming';

  const stateRef = {current:{status:'paused', sector:1, weaponSource:'standard'}};
  const soundRef = {current:null}, musicRef = {current:null}, bossSummaryRef = {current:null};
  // Isolate effects with the soundtrack off. The Home test enables it separately.
  const musicEnabled = false, weaponMenuOpen = false, weaponShopPaymentBusy = false, technicalPause = false;
  const resumedAudioReturnRef = {current:audioReturnCount()}, lastFrameRef = {current:0};
  const useCallback = fn => fn, clearControls = () => {}, setTechnicalPause = () => {}, setWeaponMenuOpen = () => {};
  const setGame = state => soundRef.current.setPaused(state.status !== 'playing');
  let weaponCountdown = null, weaponCountdownStep = 1000, cleanup;
  const setWeaponCountdownStep = value => weaponCountdownStep = value;
  const setWeaponCountdown = value => {
    cleanup?.();
    weaponCountdown = value;
    cleanup = (${game.effect('if (weaponCountdown === null) return;')})();
  };
  ${game.declarations('startEffects','unlockAudioForResume','resumeWeaponSelection')}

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
  let fxMeter, homeMeter, homeContext, hidden = false, previous;
  Object.defineProperties(document, {
    hidden: {get: () => hidden},
    visibilityState: {get: () => hidden ? 'hidden' : 'visible'},
  });
  const api = window.signals = {
    hide() {
      previous = soundRef.current.context;
      stateRef.current.status = 'paused';
      soundRef.current.setPaused(true);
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
    get home() { return homeMusicRef.current; },
    get tap() { return musicNeedsTap; },
    async shot() {
      let peak = 0;
      soundRef.current.play('laser');
      const end = performance.now() + 700;
      while (performance.now() < end) {
        peak = Math.max(peak, fxMeter());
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
    close() { cleanup?.(); closeSync?.(); homeMusicRef.current?.close(); homeContext?.close(); }
  };
  button('Resume', () => {
    resumeWeaponSelection();
    fxMeter = meter(soundRef.current.context, soundRef.current.effectsBus);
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
  assert.deepEqual(result.errors, []);
}
