import { savePreference } from "../lib/browserStorage.ts";
import "./controlCenter.css";
import { requestGameFrame, cancelGameFrame } from '../lib/frameScheduler';
import { useEffect, useState } from "react";
import LanguagePicker from "../components/LanguagePicker";
import { languages, useLocale } from "../i18n";
import { saveControlHand, CONTROL_SENSITIVITY_KEY, CONTROL_ZONE_KEY, SHIP_START_KEY, readControlHand, readControlSensitivity, readControlZone, readShipStart, type ControlHand, type ControlSensitivity, type ControlZone, type ShipStart } from "./controlPreferences";
import { VIBRATION_KEY, readVibrationEnabled, supportsVibration, gameHaptics } from "./gameHaptics";
import { requestGameFullscreen } from "./gameFullscreen";
import MusicVolumeSlider from "./MusicVolumeSlider";
import { MOTION_STORAGE_KEY, applySavedDisplaySettings, readReducedEffects, type SettingsSection } from './displaySettings';
import { storyBriefingsEnabled, setStoryBriefingsEnabled, storySubtitlesEnabled, setStorySubtitlesEnabled } from "./story/storyPreferences";
import { storyCopy } from "./story/storyCopy";
type Props = { musicVolume: number; effectsVolume: number; changeMusicVolume: (value: number) => void; changeEffectsVolume: (value: number) => void; onChange?: () => void; idPrefix: string; initialSection?: SettingsSection; compactMobile?: boolean };
export default function SystemSettings({ musicVolume, effectsVolume, changeMusicVolume, changeEffectsVolume, onChange, idPrefix, initialSection, compactMobile = false }: Props) {
  const { locale, automatic, t } = useLocale();
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [briefings, setBriefings] = useState(storyBriefingsEnabled);
  const [subtitles, setSubtitles] = useState(storySubtitlesEnabled);
  const [reducedEffects, setReducedEffects] = useState(readReducedEffects);
  const [fullscreenStatus, setFullscreenStatus] = useState("");
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => { applySavedDisplaySettings(); setReducedEffects(readReducedEffects()); };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const fullScreen = () => {
    void requestGameFullscreen().then(result => setFullscreenStatus(result === "unavailable" ? "This browser does not support full screen. Use the installed app for a view without the address bar." : result === "denied" ? "The browser did not allow full screen. You can continue playing in this view." : ""));
  };
  const [controlHand, setControlHand] = useState<ControlHand>(readControlHand);
  const [controlSensitivity, setControlSensitivity] = useState<ControlSensitivity>(readControlSensitivity);
  const [controlZone, setControlZone] = useState<ControlZone>(readControlZone);
  const [vibrationEnabled, setVibrationEnabled] = useState(readVibrationEnabled);
  const [shipStart, setShipStart] = useState<ShipStart>(readShipStart);
  const [mobileSection, setMobileSection] = useState<SettingsSection | null>(initialSection ?? null);
  const openMobileSection = (section: SettingsSection | null) => {
    setMobileSection(section);
    requestGameFrame(() => {
      const target = document.getElementById(section ? `${idPrefix}-settings-${section}` : `${idPrefix}-settings-overview`);
      target?.scrollIntoView({ block: "nearest" });
      if (section) target?.focus({ preventScroll: true });
      else target?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    });
  };
  useEffect(() => {
    if (!initialSection) return;
    const frame = requestGameFrame(() => { const section = document.getElementById(`${idPrefix}-settings-${initialSection}`); section?.scrollIntoView({ block: "start" }); section?.focus({ preventScroll: true }); });
    return () => cancelGameFrame(frame);
  }, [idPrefix, initialSection]);
  const sections = ["audio", "controls", "display", "language"] as const;
  const label = (section: SettingsSection) => t(section === "audio" ? "Music & effects" : section === "controls" ? "Controls" : section === "language" ? "Language" : "Display");
  const summary = (section: SettingsSection) => section === "audio" ? `${musicVolume}% / ${effectsVolume}%`
    : section === "controls" ? t(controlHand === "right" ? "Right-handed" : "Left-handed")
    : section === "language" ? `${automatic ? `${t("Automatic (device language)")} · ` : ""}${languages[locale]}`
    : t(reducedEffects ? "Reduced effects" : "Standard effects");
  return <div className="control-center" data-compact={compactMobile}>
          <header className="control-center-heading"><h2>{t("Control Center")}</h2><p>{t("SYSTEM / SETTINGS")}</p></header>
          <nav className="control-center-nav mobile-settings-nav" id={`${idPrefix}-settings-overview`} aria-label={t("Control Center")}>
            {mobileSection ? <button type="button" className="mobile-settings-back" onClick={() => openMobileSection(null)}>← {t("All settings")}</button> : sections.map(section => <button key={section} type="button" className="control-center-tile" aria-controls={`${idPrefix}-settings-${section}`} aria-expanded={false} onClick={() => openMobileSection(section)}><span className="control-center-icon" aria-hidden="true">{section === "audio" ? "♫" : section === "controls" ? "✥" : section === "display" ? "◌" : "◎"}</span><b>{label(section)}</b><span className="control-center-value">{summary(section)}</span><i aria-hidden="true">›</i></button>)}
          </nav>
          <div className={`system-menu-section${compactMobile ? " mobile-settings-section" : ""}`} hidden={mobileSection !== "language"} data-mobile-active={mobileSection === "language"} id={`${idPrefix}-settings-language`} tabIndex={-1}>
            <div className="system-menu-heading"><strong>{t('Language')}</strong><small>{t('Current language')}: {languages[locale]}</small></div>
            <button type="button" className="language-trigger language-change" aria-haspopup="dialog" onClick={() => setLanguageMenuOpen(true)}><span aria-hidden="true">◎</span><b>{automatic ? t('Automatic (device language)') : languages[locale]}</b><i aria-hidden="true">⌄</i></button>
            {languageMenuOpen && <LanguagePicker onClose={() => setLanguageMenuOpen(false)} />}
          </div>
          <div className={`system-menu-section system-quick-settings${compactMobile ? " mobile-settings-section" : ""}`} hidden={mobileSection !== "controls"} data-mobile-active={mobileSection === "controls"} id={`${idPrefix}-settings-controls`} tabIndex={-1}>
            <div className="system-menu-heading"><strong>{t('Controls')}</strong><small>{t('Move with one thumb; activate power-ups with the other.')}</small></div>
            <button className="system-setting" type="button" aria-pressed={controlHand === "right"} onClick={() => { saveControlHand("right"); setControlHand("right"); onChange?.(); }}><span aria-hidden="true">◁</span><b>{t('Right-handed controls')}</b></button>
            <button className="system-setting" type="button" aria-pressed={controlHand === "left"} onClick={() => { saveControlHand("left"); setControlHand("left"); onChange?.(); }}><span aria-hidden="true">▷</span><b>{t('Left-handed controls')}</b></button>
            <div className="control-choice-group" role="group" aria-label={t('Touch sensitivity')}>
              <strong>{t('Touch sensitivity')}</strong>
              {(["gentle", "normal", "fast"] as const).map(value => <button key={value} className="system-setting" type="button" aria-pressed={controlSensitivity === value} onClick={() => { savePreference(CONTROL_SENSITIVITY_KEY, value); setControlSensitivity(value); onChange?.(); }}><b>{t(value === "gentle" ? "Gentle" : value === "normal" ? "Normal" : "Fast")}</b></button>)}
            </div>
            <div className="control-choice-group" role="group" aria-label={t('Control area')}>
              <strong>{t('Control area')}</strong>
              <p>{t("The control area changes vertical reach. Steering is available across its full width.")}</p>
              {(["compact", "normal", "wide"] as const).map(value => <button key={value} className="system-setting" type="button" aria-pressed={controlZone === value} onClick={() => { savePreference(CONTROL_ZONE_KEY, value); setControlZone(value); onChange?.(); }}><b>{t(value === "compact" ? "Compact" : value === "normal" ? "Normal" : "Wide")}</b></button>)}
            </div>
            <div className="control-choice-group ship-start-choice-group" role="group" aria-label={t('Ship start position')}>
              <strong>{t('Ship start position')}</strong>
              {(["higher", "touch"] as const).map(value => <button key={value} className="system-setting" type="button" aria-pressed={shipStart === value} onClick={() => { savePreference(SHIP_START_KEY, value); setShipStart(value); onChange?.(); }}><b>{t(value === "higher" ? "Above finger" : "Under finger")}</b></button>)}
            </div>
          </div>
          <div className={`system-menu-section system-quick-settings${compactMobile ? " mobile-settings-section" : ""}`} hidden={mobileSection !== "audio"} data-mobile-active={mobileSection === "audio"} id={`${idPrefix}-settings-audio`} tabIndex={-1}>
            <div className="system-menu-heading"><strong>{t('Music volume')}</strong></div>
            <MusicVolumeSlider id={`${idPrefix}-music-volume`} label={t('Music volume')} value={musicVolume} onChange={changeMusicVolume} />
            <MusicVolumeSlider id={`${idPrefix}-effects-volume`} label={t('Effects volume')} value={effectsVolume} onChange={changeEffectsVolume} />
          </div>
          <div className={`system-menu-section system-quick-settings${compactMobile ? " mobile-settings-section" : ""}`} hidden={mobileSection !== "display"} data-mobile-active={mobileSection === "display"} id={`${idPrefix}-settings-display`} tabIndex={-1}>
            <div className="system-menu-heading"><strong>{t('Display')}</strong></div>
            <button className="system-setting phone-fullscreen-setting" type="button" onClick={fullScreen}><span aria-hidden="true">⛶</span><b>{t('Full screen')}</b></button>
            {fullscreenStatus && <p role="status" className="fullscreen-status phone-fullscreen-setting">{t(fullscreenStatus)}</p>}
            <button className="system-setting" type="button" disabled={!supportsVibration()} aria-pressed={vibrationEnabled && supportsVibration()} onClick={() => { const enabled = !vibrationEnabled; savePreference(VIBRATION_KEY, enabled ? "on" : "off"); setVibrationEnabled(enabled); onChange?.(); if (!enabled) gameHaptics.stop(); }}><span aria-hidden="true">≋</span><b>{t(!supportsVibration() ? "Vibration unavailable" : vibrationEnabled ? "Vibration on" : "Vibration off")}</b></button>
            <button className="system-setting" type="button" aria-pressed={briefings} onClick={() => {
              setStoryBriefingsEnabled(!briefings); setBriefings(!briefings);
            }}><span aria-hidden="true">▤</span><b>{storyCopy(locale)[1]}</b></button>
            <button className="system-setting" type="button" aria-pressed={subtitles} onClick={() => {
              setStorySubtitlesEnabled(!subtitles); setSubtitles(!subtitles);
            }}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="1.5" y="4" width="21" height="16" rx="2" /><path d="M10 9.4a3.5 3.5 0 1 0 0 5.2M19 9.4a3.5 3.5 0 1 0 0 5.2" /></svg><b>{storyCopy(locale)[3]}</b></button>
            <button className="system-setting" type="button" aria-pressed={reducedEffects} onClick={() => { const reduced = !reducedEffects; savePreference(MOTION_STORAGE_KEY, reduced ? "1" : "0"); applySavedDisplaySettings(); setReducedEffects(readReducedEffects()); if (reduced) gameHaptics.stop(); onChange?.(); }}><span aria-hidden="true">◌</span><b>{t(reducedEffects ? 'Reduced effects' : 'Standard effects')}</b></button>
          </div>
  </div>;
}
