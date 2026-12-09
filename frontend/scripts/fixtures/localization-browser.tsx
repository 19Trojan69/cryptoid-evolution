/** Real UI components with synthetic, read-only transport. Never shipped or connected to accounts. */
// Match main.tsx: global styles load before the lazily mounted route styles.
import '../../src/index.css';
import '../../src/gameViewport.css';
import '../../src/mobileMenus.css';
import '../../src/floatingNotices.css';
import '../../src/quickAccessMobile.css';
import '../../src/missionDialogMobile.css';
import '../../src/homeTypeMobile.css';
import '../../src/mobileDeepMenus.css';
import '../../src/hudDepth.css';
import '../../src/locales/typography.css';
import '../../src/selectionControls.css';
import '../../src/fleetMenus.css';
import '../../src/smartphoneUi.css';
import '../../src/pages/feedbackCompact.css';
import '../../src/cockpitMenus.css';
import '../../src/pages/admin.css';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { getLocalizationFailures, reportLocalizationFailure, resetLocalizationFailures, useLocale } from '../../src/i18n';
import { documentLanguage, supportedLocaleCodes } from '../../src/locales/config';
import { axiosClient } from '../../src/lib/axiosClient';
import LanguagePicker from '../../src/components/LanguagePicker';
import TermsDialog from '../../src/components/TermsDialog';
import LegalPage from '../../src/pages/LegalPage';
import Shop from '../../src/pages/Shop';
import GamePage from '../../src/pages/GamePage';
import GalaxyMap from '../../src/pages/GalaxyMap';
import { arcadeLocale } from '../../../backend/src/galaxyArcadeCopy';
import { arcadePanelLabels } from '../../../backend/src/galaxyArcadeLanguages';
import { arcadeStickerLabels } from '../../../backend/src/galaxyArcadeStickerCopy';
import { GAME_DIAGNOSTICS_KEY } from '../../src/pages/gameDiagnostics';
import GameGuide from '../../src/pages/GameGuide';
import BossDossier from '../../src/pages/BossDossier';
import CollectionCardView from '../../src/pages/CollectionCardView';
import { bossCard, shipCard } from '../../src/pages/collectionData';
import { useCollectionLore, CollectionLoreStatus } from '../../src/pages/useCollectionLore';
import { exportCollectionCard } from '../../src/pages/collectionExport';
import ShipSelectionPanel from '../../src/pages/ShipSelectionPanel';
import { playerSkins, shipSaveNetwork } from '../../src/pages/shipFleet';
import { hangarCatalog } from '../../../backend/src/hangarCatalog';
import NftLocalizedText, { useNftCopy } from '../../src/pages/NftLocalizedText';
import nftSources from '../../src/locales/nft/sources.json';
import PremiumBossNftPreview from '../../src/pages/PremiumBossNftPreview';
import { premiumBossCard } from '../../../backend/src/premiumBossNft';
import SystemSettings from '../../src/pages/SystemSettings';
import AdminStoryScenes from '../../src/pages/AdminStoryScenes';
import { createCinematic } from '../../src/pages/story/cinematic.js';
import { storyScenes, type StoryScene } from '../../src/pages/story/storyScenes';
import { loadStorySubtitles, storyCues } from '../../src/pages/story/storyCaptions';
import { isValidSceneSubtitles, localizedStoryCrawl } from '../../src/pages/story/storyLocalization';
import { storyFontFamily, storyGraphemes } from '../../src/pages/story/storyTextLayout.js';
import { localizedStoryHeading, localizedStoryTitle, useStoryTitles } from '../../src/locales/storyTitles';
import { bossLore } from '../../src/pages/bossLore';

const noop = () => {};
const transport: { method: string; path: string }[] = [];
axiosClient.defaults.adapter = async config => {
  const method = String(config.method ?? 'get').toUpperCase();
  const path = config.url ?? '';
  transport.push({ method, path });
  if (method !== 'GET') throw new Error('Writes forbidden in localization fixture');
  const data = path === '/user/me' ? { user: null, canAdmin: false, adminMode: false }
    : path === '/galaxy-minigames' ? { owner: null, levels: Array.from({ length: 40 }, (_, index) => (index + 1) * 5), stations: [],
      labels: { ...arcadePanelLabels(arcadeLocale(String(config.params?.lang ?? 'en'))), stickers: arcadeStickerLabels(arcadeLocale(String(config.params?.lang ?? 'en'))) } }
    : path.includes('catalog') ? { offers: hangarCatalog, mainnetReleased: false }
    : path.includes('leaderboard') ? { entries: [], total: 0 }
    : /^\/admin\/nft-collection\/bosses\/50\/(platinum|diamond)$/.test(path) ? { wins: 3, eligible: true, design: 'silhouette' }
    : {};
  return { data, status: 200, statusText: 'OK', headers: {}, config };
};

function Card({ boss }: { boss: boolean }) {
  const { locale } = useLocale();
  const language = useCollectionLore(locale);
  const card = !language.pending && !language.failed
    ? boss ? bossCard(50, locale, language.lore) : shipCard('grey-scout', 3, locale, language.lore)
    : undefined;
  useEffect(() => {
    window.localizationQA.exportCard = card ? async () => {
      const blob = await exportCollectionCard(card, locale, 3);
      const url = URL.createObjectURL(blob);
      try {
        const image = new Image(); image.src = url; await image.decode();
        return { bytes: blob.size, width: image.naturalWidth, height: image.naturalHeight, type: blob.type };
      } finally { URL.revokeObjectURL(url); }
    } : undefined;
    return () => { window.localizationQA.exportCard = undefined; };
  }, [card, locale]);
  if (!card) return <CollectionLoreStatus failed={language.failed} retry={language.retry}/>;
  return <main style={{ maxWidth: 720, margin: 'auto', padding: 12 }} data-card-ready>
    <CollectionCardView card={card} stars={3}/>
  </main>;
}

function NftCopy() {
  const copy = useNftCopy();
  const indices = [0, 49, 50, 109, 110, 111, 308, 309, 310, 349, 350, 351, 352, 353];
  return <main className="boss-nft-page" data-nft-ready={!copy.pending && !copy.failed}
    data-nft-visual-samples={indices.length}
    data-nft-count={!copy.pending && !copy.failed ? nftSources.entries.filter(entry => copy.text(entry.source)).length : 0}>
    {indices.map(index => <p key={index}><NftLocalizedText source={nftSources.entries[index].source}/></p>)}
  </main>;
}

function HomeSurface({ children }: { children: ReactNode }) {
  return <main className="app-shell landing-shell cinematic-home">{children}</main>;
}

/** Only the production cloak CSS and translated attribute; no game-state mutation. */
function CloakedLabel() {
  const { t } = useLocale();
  return <main style={{ padding: 24, minHeight: '100dvh', background: '#030e1b' }}>
    <p>{t('PHASED')}</p>
    <div style={{ position: 'relative', height: 280 }}>
      <div className="asteroid cryptoid cryptoid-medium cryptoid-ghostCoin cryptoid-cloaked"
        data-qa-cloaked-label data-phase-label={t('PHASED')}
        style={{ position: 'absolute', left: '50%', top: 150, width: 80, height: 80, transform: 'translateX(-50%)' }}>
        <div className="asteroid-shape" aria-hidden="true"/>
      </div>
    </div>
  </main>;
}

function Hangar() {
  const { locale, t } = useLocale();
  const [stage, setStage] = useState<1 | 2 | 3>(3);
  return <HomeSurface><div className="shop-overlay" role="dialog" aria-modal="true" aria-label={t('Shop and hangar')}>
    <div className="shop-modal"><div className="shop-modal-body"><section className="ship-shop">
    <ShipSelectionPanel view="shop" skin={playerSkins[0]} focusStage={stage} ownedStage={3}
      fleet={{ 'grey-scout': { original: 1, silver: 1, bronze: 1, gold: 1 } }} shards={12345}
      locale={locale} t={t} offers={hangarCatalog.filter(offer => offer.kind === 'ship_upgrade')}
      paymentNetwork={shipSaveNetwork}
      message="" selectedSkinId="grey-scout" selectedStage={3} onStageChange={setStage}
      onColorChange={noop} onBuyStandard={noop} onEquipPreview={noop} onOpenShop={noop}/>
    </section></div></div></div></HomeSurface>;
}

/** One actual cinematic frame at the longest translated cue, with no audio object or timer. */
function StoryFrame({ scene }: { scene: StoryScene }) {
  const { locale, t } = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const definition = storyScenes[scene];
  const titles = useStoryTitles(locale);
  const language = useCollectionLore(locale, Boolean(definition.boss));
  const identity = `${locale}:${scene}`;
  const [result, setResult] = useState<{ identity: string; caption?: string; seconds?: number; failed?: boolean }>();
  useEffect(() => {
    if (titles.pending || titles.failed || language.pending || language.failed) return;
    let active = true, cinematic: ReturnType<typeof createCinematic> | undefined;
    const image = async (name: string) => {
      const value = new Image(); value.src = name.startsWith('/') ? name : '/story/' + name;
      await value.decode(); return value;
    };
    void (async () => {
      const [subtitles, nebula, outline, ship] = await Promise.all([
        locale === 'en' ? undefined : loadStorySubtitles(locale), image('nebula.webp'),
        definition.boss ? image(definition.boss.outline) : undefined,
        definition.boss ? image(definition.boss.ship) : undefined,
        document.fonts.load(`600 20px ${storyFontFamily(documentLanguage(locale))}`),
      ]);
      const cues = storyCues(scene, definition.timing);
      if (locale !== 'en' && !isValidSceneSubtitles(subtitles, scene, cues.length)) throw Error('Localized story-frame cues are incomplete');
      const text = locale === 'en' ? cues.map(cue => cue.text) : subtitles![scene]!;
      const index = text.reduce((longest, line, next) => storyGraphemes(line, locale).length > storyGraphemes(text[longest], locale).length ? next : longest, 0);
      const lastWord = definition.timing.groups.at(-1)!.words.at(-1)!.end;
      const seconds = (cues[index].start + Math.min(cues[index].end, lastWord)) / 2;
      if (!active || !canvas.current) return;
      const context = canvas.current.getContext('2d');
      if (!context) throw Error('Canvas unavailable');
      const { width, height } = canvas.current.getBoundingClientRect();
      const ratio = Math.min(devicePixelRatio || 1, 1.25);
      canvas.current.width = Math.round(width * ratio); canvas.current.height = Math.round(height * ratio);
      const dossier = definition.boss ? bossLore(definition.boss.id, locale, language.lore) : undefined;
      cinematic = createCinematic(context, { nebula, outline, ship, muzzles: definition.boss?.muzzles }, definition.timing,
        (w, h) => { const surface = document.createElement('canvas'); surface.width = w; surface.height = h; return surface; },
        { seed: 17, variant: 0 }, {
          heading: localizedStoryHeading(scene, definition.heading, locale, titles.pack), language: documentLanguage(locale),
          crawl: locale === 'en' ? undefined : localizedStoryCrawl(cues, text, definition.timing),
          ...(definition.boss ? { boss: { id: definition.boss.id, name: definition.boss.name,
            label: `${t('Boss')} ${new Intl.NumberFormat(documentLanguage(locale), { minimumIntegerDigits: 2, useGrouping: false }).format(definition.boss.id)}`,
            subtitle: dossier?.title ?? '' } } : {}),
        });
      cinematic.resize(canvas.current.width, canvas.current.height, ratio);
      cinematic.draw(seconds, false, true);
      setResult({ identity, caption: text[index], seconds });
    })().catch(() => {
      if (!active) return;
      reportLocalizationFailure(locale, `verification-story-frame/${scene}`, 'missing');
      setResult({ identity, failed: true });
    });
    return () => { active = false; cinematic?.dispose(); };
  }, [definition, scene, locale, identity, titles.pending, titles.failed, titles.pack, language.pending, language.failed, language.lore]);
  const current = result?.identity === identity ? result : undefined;
  return <section className="story-briefing" data-phase="briefing" role="dialog" aria-modal="true"
    aria-label={localizedStoryTitle(scene, locale, titles.pack)} data-story-frame-ready={Boolean(current?.caption) || undefined}
    data-story-language={documentLanguage(locale)} data-story-seconds={current?.seconds} data-story-audio="not-played">
    <div className="story-briefing-content"><div className="story-briefing-frame" data-ready={Boolean(current?.caption) || undefined}>
      <canvas ref={canvas} lang={documentLanguage(locale)} aria-hidden="true" />
      {current?.caption && <p className="story-briefing-subtitle" data-translated={locale !== 'en' || undefined} lang={documentLanguage(locale)}>{current.caption}</p>}
      {(current?.failed || titles.failed || language.failed) && <p role="alert">{t('Content unavailable. Please retry.')}</p>}
    </div></div>
  </section>;
}

function App() {
  const selected = useLocale();
  const [view, setView] = useState('home');
  const [picker, setPicker] = useState(false);
  window.localizationQA = {
    ...window.localizationQA, locale: selected.locale, automatic: selected.automatic,
    view, setView, openLanguage: () => setPicker(true), choose: selected.choose,
    failures: getLocalizationFailures, resetFailures: resetLocalizationFailures,
    transport: () => transport, supported: supportedLocaleCodes, network: shipSaveNetwork,
    gameDiagnostics: () => JSON.parse(localStorage.getItem(GAME_DIAGNOSTICS_KEY) ?? '[]'),
  };
  const close = () => setView('home');
  return <>
    <output data-qa-locale={selected.locale} data-qa-view={view} hidden>{selected.locale}</output>
    {view === 'home' && <Shop/>}
    {view === 'game' && <GamePage/>}
    {view === 'galaxy' && <GalaxyMap/>}
    {view === 'cloaked' && <CloakedLabel/>}
    {view === 'guide' && <HomeSurface><GameGuide onClose={close} initialTopic="overview" backLabel="Close" onNavigate={noop}
      nftPreviewAvailable ownerTestnet={shipSaveNetwork === 'testnet'} standardModelsAvailable={20} bossWins={{ 1: 3, 50: 3 }}/></HomeSurface>}
    {view === 'dossier' && <BossDossier id={50} stars={3} onClose={close}/>}
    {view === 'card-boss' && <Card boss/>}
    {view === 'card-ship' && <Card boss={false}/>}
    {view === 'ship' && <Hangar/>}
    {view === 'nft' && <NftCopy/>}
    {(view === 'nft-platinum' || view === 'nft-diamond') && <main className="admin-shell"><section className="admin-panel admin-nft-collection">
      <PremiumBossNftPreview card={premiumBossCard(50, view === 'nft-diamond' ? 'diamond' : 'platinum')!}/>
    </section></main>}
    {view === 'legal-terms' && <HomeSurface><TermsDialog onClose={close} onBack={close}/></HomeSurface>}
    {(view === 'legal-terms-page' || view === 'legal-privacy') && <LegalPage kind={view === 'legal-privacy' ? 'privacy' : 'terms'}/>}
    {view === 'settings' && <HomeSurface><div className="system-menu-overlay" role="dialog" aria-modal="true" aria-label={selected.t('System menu')}>
      <section className="system-menu-panel"><SystemSettings musicVolume={0} effectsVolume={0} changeMusicVolume={noop}
        changeEffectsVolume={noop} idPrefix="localization" initialSection="language" compactMobile/></section>
    </div></HomeSurface>}
    {view === 'admin-scenes' && <main className="admin-shell"><AdminStoryScenes onStartPreview={noop}/></main>}
    {view === 'story-campaign' && <StoryFrame scene="campaign"/>}
    {view === 'story-boss' && <StoryFrame scene="drazevorn"/>}
    {picker && <LanguagePicker onClose={() => setPicker(false)}/>}
  </>;
}

const router = createMemoryRouter([{ path: '*', element: <App/> }], { initialEntries: ['/'] });
createRoot(document.getElementById('root')!).render(<RouterProvider router={router}/>);

declare global {
  interface Window { localizationQA: {
    locale: string; automatic: boolean; view: string; setView(view: string): void; openLanguage(): void;
    choose: ReturnType<typeof useLocale>['choose']; failures: typeof getLocalizationFailures;
    resetFailures: typeof resetLocalizationFailures; transport(): typeof transport; supported: readonly string[]; network: string;
    gameDiagnostics(): { reason: string; errorName: string; frameMs?: number }[];
    exportCard?: () => Promise<{ bytes: number; width: number; height: number; type: string }>;
  }; }
}
