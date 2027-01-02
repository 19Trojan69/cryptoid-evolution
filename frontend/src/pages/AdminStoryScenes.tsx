import { readPreference } from '../lib/browserStorage';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAdminLocale } from '../adminLocale';
import { documentLanguage } from '../locales/config';
import { localizedStoryTitle, useStoryTitles } from '../locales/storyTitles';
import { BOSS_NAMES } from './bossNames';
import { MusicPlayer } from './musicPlayback';
import { MUSIC_STORAGE_KEY, readMusicVolume } from './musicPreferences';
import StoryBriefing from './story/StoryBriefing';
import { bossOutroAtSector, bossStoryAtSector, levelStoryAtSector, storyScenes, type StoryScene } from './story/storyScenes';

const levels = BOSS_NAMES.flatMap((name, index) => {
  const level = index + 1;
  const bossSector = level * 10;
  const briefing = levelStoryAtSector(bossSector - 9);
  const intro = bossStoryAtSector(bossSector);
  const outro = bossOutroAtSector(bossSector);
  return briefing || intro || outro ? [{ level, name, briefing, intro, outro }] : [];
});
const ignoreReturn = () => {};

export default function AdminStoryScenes({ onStartPreview }: { onStartPreview: () => void }) {
  const { t: adminText, locale } = useAdminLocale();
  const titles = useStoryTitles(locale);
  const seconds = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const [preview, setPreview] = useState<{ scene: StoryScene; volume: number; unlocked: boolean; playback?: Promise<boolean>; retryPlayer: (old: MusicPlayer, directPreview?: boolean) => MusicPlayer | null } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const playerRef = useRef<MusicPlayer | null>(null);

  useEffect(() => () => playerRef.current?.close(), []);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!preview || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [preview]);

  // The host can strand the whole output after an app switch. An idle
  // preview owns no playback position that must survive that interruption.
  useEffect(() => {
    if (preview || typeof document === 'undefined' || typeof window === 'undefined') return;
    const release = () => {
      const idle = playerRef.current;
      if (!idle?.audio.paused) return;
      playerRef.current = null;
      idle.close();
    };
    const hidden = () => {
      if (document.hidden || document.visibilityState === 'hidden') release();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', release);
    hidden();
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', release);
    };
  }, [preview]);

  const start = (scene: StoryScene, unlocked = false) => {
    onStartPreview();
    const volume = readPreference(MUSIC_STORAGE_KEY) === 'off' ? 0 : readMusicVolume();
    // Healthy foreground replays reuse the unlocked graph. A new preview
    // starts only on this tap, never when the app merely becomes visible.
    let player = playerRef.current;
    if (volume > 0) {
      const source = '/story/' + storyScenes[scene].audio;
      if (player) {
        player.pause();
        player.setVolume(0);
        if (player.currentSource !== source) player.setSource(source);
        else if (player.audio.error) player.audio.load();
        else player.audio.currentTime = 0;
        // A previous automatic recovery might never settle. Re-arm in the
        // new tap before starting media, including on a different scene.
        void player.unlock(true);
      } else player = new MusicPlayer(source, 0);
      player.audio.loop = false;
    } else {
      player?.close();
      player = null;
    }
    playerRef.current = player;
    // Keep the playback request made during the tap. The briefing fades in its gain.
    const retryPlayer = (old: MusicPlayer, directPreview = false) => {
      if (volume <= 0 || playerRef.current !== old || !old.audio.paused) return null;
      const next = new MusicPlayer(old.currentSource, directPreview ? volume : 0, { directPreview });
      next.audio.loop = false;
      playerRef.current = next;
      old.close();
      return next;
    };
    setPreview({ scene, volume, unlocked, playback: player?.play(), retryPlayer });
  };
  const prepareAudio = useCallback((source: string) => {
    const player = playerRef.current;
    return player?.currentSource === source ? player : null;
  }, []);
  const finish = useCallback(() => {
    const player = playerRef.current;
    if (player?.directPreview) {
      playerRef.current = null;
      player.close();
    } else player?.pause();
    setPreview(null);
  }, []);

  const sceneButton = (scene: StoryScene, label: string, unlocked = false) => (
    <button className="admin-button admin-story-scene" type="button" aria-haspopup="dialog" onClick={() => start(scene, unlocked)}>
      <span>{adminText(label)}</span>
      <strong lang={documentLanguage(locale)}>{localizedStoryTitle(scene, locale, titles.pack)}</strong>
      <small>{seconds.format(storyScenes[scene].timing.duration)} s</small>
    </button>
  );

  return <section className="admin-panel" aria-labelledby="admin-story-heading">
    <h2 id="admin-story-heading">{adminText('Story-Szenen')}</h2>
    {titles.failed && <div role="alert"><p>{adminText('Content unavailable. Please retry.')}</p>
      <button className="admin-button" type="button" onClick={titles.retry}>{adminText('Retry')}</button></div>}
    <div className="admin-story-grid">
      {sceneButton('campaign', 'Spieleinleitung · Beim Start')}
    </div>
    {levels.map(({ level, name, briefing, intro, outro }) => (
      <section className="admin-story-level" key={level}>
        <h3>{`${adminText('Level')} ${level.toLocaleString(locale)} · ${name}`}</h3>
        <div className="admin-story-grid">
          {briefing && sceneButton(briefing, 'Level-Briefing')}
          {intro && sceneButton(intro, 'Boss-Intro')}
          {outro && sceneButton(outro, 'Boss-Outro', true)}
        </div>
      </section>
    ))}
    {preview && <dialog ref={dialogRef} className="admin-story-preview" aria-label={localizedStoryTitle(preview.scene, locale, titles.pack) ?? adminText('Story-Szenen')}
      onCancel={event => { event.preventDefault(); finish(); }}>
      <StoryBriefing preview={preview} scene={preview.scene} withAudio={preview.volume > 0} volume={preview.volume}
        unlocked={preview.unlocked} prepareAudio={prepareAudio} onReturn={ignoreReturn} onFinish={finish} />
    </dialog>}
  </section>;
}
