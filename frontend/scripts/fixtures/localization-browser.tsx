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
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router-dom';
import { getLocalizationFailures, reportLocalizationFailure, resetLocalizationFailures, useLocale } from '../../src/i18n';
import { documentLanguage, supportedLocaleCodes } from '../../src/locales/config';
import { axiosClient } from '../../src/lib/axiosClient';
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
import { ADMIN_MODE_KEY, playerSkins, shipSaveNetwork } from '../../src/pages/shipFleet';
import { hangarCatalog } from '../../../backend/src/hangarCatalog';
import NftLocalizedText, { useNftCopy } from '../../src/pages/NftLocalizedText';
import nftSources from '../../src/locales/nft/sources.json';
import PremiumBossNftPreview from '../../src/pages/PremiumBossNftPreview';
import { premiumBossCard } from '../../../backend/src/premiumBossNft';
import SystemSettings from '../../src/pages/SystemSettings';
import AdminStoryScenes from '../../src/pages/AdminStoryScenes';
import AdminPage from '../../src/pages/AdminPage';
import adminPageSource from '../../src/pages/AdminPage.tsx?raw';
import { adminText } from '../../src/adminLocale';
import { updateOwnerLifecycleAccess } from '../../src/lib/ownerLifecycle';
import { createCinematic } from '../../src/pages/story/cinematic.js';
import { storyScenes, type StoryScene } from '../../src/pages/story/storyScenes';
import { loadStorySubtitles, storyCues } from '../../src/pages/story/storyCaptions';
import { isValidSceneSubtitles, localizedStoryCrawl } from '../../src/pages/story/storyLocalization';
import { storyFontFamily, storyGraphemes } from '../../src/pages/story/storyTextLayout.js';
import { localizedStoryHeading, localizedStoryTitle, useStoryTitles } from '../../src/locales/storyTitles';
import { bossLore } from '../../src/pages/bossLore';

const noop = () => {};
const transport: { method: string; path: string }[] = [];

type AdminFixtureNetwork = 'mainnet' | 'testnet' | 'unknown';
type AdminFixtureStatus = 'confirmed' | 'pending' | 'cancelled';
type AdminFixtureSection = 'payments' | 'checks' | 'diagnostics' | 'usage';
const adminFixtureState = { active: false, section: null as AdminFixtureSection | null, blockedAudioActivations: 0 };
const adminFixtureNetworks: AdminFixtureNetwork[] = ['mainnet', 'testnet', 'unknown'];
const adminFixtureStatuses: AdminFixtureStatus[] = ['confirmed', 'pending', 'cancelled'];
const adminAudioTable = adminPageSource.match(/const audioTests = \[([\s\S]*?)\] as const;/)?.[1];
if (!adminAudioTable) throw Error('Actual AdminPage audio source table is unavailable');
const adminAudioSources = [...adminAudioTable.matchAll(/\[\s*"([^"]+)"\s*,\s*"[^"]+"\s*\]/g)].map(match => match[1]);
const receiptStart = adminPageSource.indexOf('["Produkt", selectedPayment.productName]');
const receiptEnd = adminPageSource.indexOf('].map(([label, value])', receiptStart);
if (receiptStart < 0 || receiptEnd < receiptStart) throw Error('Actual AdminPage receipt source table is unavailable');
const adminReceiptSources = [...adminPageSource.slice(receiptStart, receiptEnd).matchAll(/\[\s*"([^"]+)"\s*,/g)].map(match => match[1]);

function syntheticAdminPayment(networkKey: AdminFixtureNetwork, status: AdminFixtureStatus) {
  const missing = status === 'pending', testPayment = networkKey === 'testnet';
  const priced = !missing && !testPayment;
  const createdAt = missing ? null : '2026-12-09T12:30:00.000Z';
  const receivedAt = missing ? null : '2026-12-09T12:31:00.000Z';
  return {
    id: 'qa-' + networkKey + '-' + status,
    username: missing ? null : 'LOCALIZATION_QA', quantity: missing ? null : 2,
    network: networkKey === 'mainnet' ? 'Pi Network' : testPayment ? 'Pi Testnet' : 'unknown',
    status, productId: 'qa-grey-scout', productName: 'GREY SCOUT', userUid: 'qa-owner-0001',
    amountPi: missing ? null : 1.25, createdAt, approvedAt: createdAt, completedAt: receivedAt, receivedAt,
    receiptSource: missing ? null : 'QA-FIXTURE', txid: missing ? null : '1'.repeat(64),
    fromAddress: missing ? null : 'G' + 'A'.repeat(55), toAddress: missing ? null : 'G' + 'B'.repeat(55),
    memo: missing ? '' : 'QA-RECEIPT-0001', valuation: null,
    purchasePrice: { availability: testPayment ? 'test_payment' : priced ? 'available' : 'unavailable',
      purchaseAt: createdAt, usdPerPi: priced ? 0.8 : null, eurPerPi: priced ? 0.75 : null,
      usdAmount: priced ? 1 : null, eurAmount: priced ? 0.9375 : null,
      source: priced ? 'QA-QUOTE' : null, quotedAt: priced ? createdAt : null, eurMethod: priced ? 'provider_quote' : null },
    receiptPrice: { availability: priced ? 'available' : 'unavailable', receivedAt,
      usdPerPi: priced ? 0.82 : null, eurPerPi: priced ? 0.76 : null,
      usdAmount: priced ? 1.025 : null, eurAmount: priced ? 0.95 : null,
      source: priced ? 'QA-RECEIPT-QUOTE' : null, quotedAt: priced ? receivedAt : null },
  };
}
const adminReceiptCases = adminFixtureNetworks.flatMap(networkKey => adminFixtureStatuses.map(status => ({
  networkKey, status, missingFields: status === 'pending', payment: syntheticAdminPayment(networkKey, status),
})));

function adminLedger(params: Record<string, unknown> | undefined) {
  const network = String(params?.network ?? 'mainnet'), status = String(params?.status ?? 'all');
  const payments = adminReceiptCases.filter(item => item.networkKey === network && (status === 'all' || item.status === status)).map(item => item.payment);
  return { payments, total: payments.length, page: 1, pageSize: 25,
    summary: adminFixtureNetworks.map(network => ({ _id: network, total: 3, confirmed: 1, confirmedPi: 1.25, missingAmounts: 1 })) };
}

/** Expected values are data assertions; AdminPage alone supplies every rendered receipt row. */
function expectedReceiptFields(payment: ReturnType<typeof syntheticAdminPayment>, locale: ReturnType<typeof useLocale>['locale']) {
  const t = (source: string) => adminText(source, {}, locale);
  const number = (value: number | null) => value === null ? t('Nicht dokumentiert') : value.toLocaleString(locale, { maximumFractionDigits: 7 });
  const date = (value: string | null) => value === null ? t('Nicht dokumentiert')
    : new Date(value).toLocaleString(locale, { timeZone: 'Europe/Vienna', timeZoneName: 'shortOffset' });
  const absent = (value: string | null, source: string) => value || t(source);
  const values: Record<string, string> = {
    'Produkt': payment.productName, 'Product ID': payment.productId, 'Quantity': number(payment.quantity),
    'Username': absent(payment.username, 'Not recorded'), 'Purchase time': date(payment.purchasePrice.purchaseAt),
    'Pi-Kurs am Wallet-Eingang (EUR)': number(payment.receiptPrice.eurPerPi),
    'Eingangsgegenwert (EUR)': number(payment.receiptPrice.eurAmount),
    'Pi-Kurs am Wallet-Eingang (USD)': number(payment.receiptPrice.usdPerPi),
    'Eingangsgegenwert (USD)': number(payment.receiptPrice.usdAmount),
    'Kursquelle am Wallet-Eingang': absent(payment.receiptPrice.source, 'Not available'),
    'Kurszeit am Wallet-Eingang': date(payment.receiptPrice.quotedAt),
    'Historical Pi price (USD)': number(payment.purchasePrice.usdPerPi),
    'Historical Pi price (EUR)': number(payment.purchasePrice.eurPerPi),
    'Purchase value (USD)': number(payment.purchasePrice.usdAmount),
    'Purchase value (EUR)': number(payment.purchasePrice.eurAmount),
    'Price source': absent(payment.purchasePrice.source, 'Not available'),
    'Price timestamp': date(payment.purchasePrice.quotedAt),
    'Historical price': t(payment.purchasePrice.availability === 'test_payment' ? 'Test payment: no monetary value'
      : payment.purchasePrice.availability === 'available' ? 'Available' : 'Not available'),
    'EUR method': t(payment.purchasePrice.eurMethod === 'provider_quote' ? 'Direct EUR quote from provider' : 'Not available'),
    'Status': t({ confirmed: 'Bestätigt', pending: 'Offen', cancelled: 'Storniert' }[payment.status]),
    'Netzwerk': t(payment.network === 'Pi Network' ? 'Mainnet' : payment.network === 'Pi Testnet' ? 'Testnet' : 'Ungeklärt'),
    'Betrag': number(payment.amountPi) + (payment.amountPi === null ? '' : payment.network === 'Pi Testnet' ? ' Test-Pi' : ' Pi'),
    'Wallet-Eingang': date(payment.receivedAt), 'Zahlung angelegt': date(payment.createdAt), 'App-Abschluss': date(payment.completedAt),
    'Pi-Zahlungs-ID': payment.id, 'Blockchain-TXID': absent(payment.txid, 'Not recorded'),
    'Sender-Wallet': absent(payment.fromAddress, 'Not recorded'), 'Empfänger-Wallet': absent(payment.toAddress, 'Not recorded'),
    'Pi-Konto-ID': payment.userUid, 'Beschreibung': payment.memo || '—',
  };
  return adminReceiptSources.map(source => {
    if (!Object.hasOwn(values, source)) throw Error('Receipt expectation missing for ' + source);
    return { source, label: t(source), value: values[source] };
  });
}

function adminFixtureEvidence(locale: ReturnType<typeof useLocale>['locale']) {
  return {
    active: adminFixtureState.active, section: adminFixtureState.section, syntheticOnly: true as const,
    visibleNetworks: shipSaveNetwork === 'mainnet' ? ['mainnet', 'unknown'] : adminFixtureNetworks,
    audioPlayback: 'blocked-before-handler' as const, blockedAudioActivations: adminFixtureState.blockedAudioActivations,
    audioLabels: adminAudioSources.map(source => ({ source, text: adminText(source, {}, locale) })),
    receipts: adminReceiptCases.map(item => ({ id: item.payment.id, ...item, fields: expectedReceiptFields(item.payment, locale) })),
  };
}

axiosClient.defaults.adapter = async config => {
  const method = String(config.method ?? 'get').toUpperCase();
  const path = config.url ?? '';
  transport.push({ method, path });
  if (method !== 'GET') throw new Error('Writes forbidden in localization fixture');
  const usage = adminFixtureState.active && adminFixtureState.section === 'usage' && path === '/admin/usage';
  if (path.startsWith('/admin/') && adminFixtureState.active && !usage && !['/admin/status', '/admin/payments'].includes(path))
    throw new Error('Unexpected admin read in localization fixture: ' + path);
  const data = path === '/user/me' ? adminFixtureState.active
    ? { user: { uid: 'qa-owner-0001', username: 'LOCALIZATION_QA', roles: [] }, canAdmin: true, adminMode: false }
    : { user: null, canAdmin: false, adminMode: false }
    : path === '/admin/status' && adminFixtureState.active ? { canAdmin: true, username: 'LOCALIZATION_QA',
      services: { database: true, mainnetPayments: true, testnetPayments: false },
      game: { sections: 500, levels: 50, bosses: 50, ships: 20, stages: 3 } }
    : usage ? { since: '2026-12-29T05:00:00Z', until: '2026-12-29T06:00:00Z',
        rows: [{ hour: '2026-12-29T05:00:00Z', browser: 'pi', network: config.params?.network, visits: 1, activeSeconds: 30, gameSeconds: 0 }] }
    : path === '/admin/payments' && adminFixtureState.active ? adminLedger(config.params)
    : path === '/galaxy-minigames' ? { owner: null, levels: Array.from({ length: 40 }, (_, index) => (index + 1) * 5), stations: [],
      labels: { ...arcadePanelLabels(arcadeLocale(String(config.params?.lang ?? 'en'))), stickers: arcadeStickerLabels(arcadeLocale(String(config.params?.lang ?? 'en'))) } }
    : path.includes('catalog') ? { offers: hangarCatalog, mainnetReleased: false }
    : path.includes('leaderboard') ? { entries: [], total: 0 }
    : /^\/admin\/nft-collection\/bosses\/50\/(platinum|diamond)$/.test(path) ? { wins: 3, eligible: true, design: 'silhouette' }
    : {};
  return { data, status: 200, statusText: 'OK', headers: {}, config };
};


/** Exercise the real route and auth hook using only this fixture's in-memory GET transport. */
function AdminSurface({ section }: { section: AdminFixtureSection }) {
  const [params, setParams] = useSearchParams();
  const [prepared, setPrepared] = useState(false);
  useEffect(() => {
    const previousSession = localStorage.getItem('cryptoid_pi_session');
    const previousMode = sessionStorage.getItem(ADMIN_MODE_KEY);
    adminFixtureState.active = true; adminFixtureState.section = section; adminFixtureState.blockedAudioActivations = 0;
    localStorage.setItem('cryptoid_pi_session', 'localization-fixture-only');
    setPrepared(true);
    return () => {
      adminFixtureState.active = false; adminFixtureState.section = null;
      if (previousSession === null) localStorage.removeItem('cryptoid_pi_session');
      else localStorage.setItem('cryptoid_pi_session', previousSession);
      if (previousMode === null) sessionStorage.removeItem(ADMIN_MODE_KEY);
      else sessionStorage.setItem(ADMIN_MODE_KEY, previousMode);
      updateOwnerLifecycleAccess(false);
    };
  }, [section]);
  useEffect(() => {
    if (params.get('view') !== section) setParams({ view: section }, { replace: true });
  }, [params, section, setParams]);
  return <div data-qa-admin-view={section} data-qa-admin-session={prepared ? 'synthetic' : 'pending'}
    onClickCapture={event => {
      if (event.target instanceof Element && event.target.closest('.admin-sound-grid > button')) {
        event.preventDefault(); event.stopPropagation(); adminFixtureState.blockedAudioActivations++;
      }
    }}
    onSubmitCapture={event => { event.preventDefault(); event.stopPropagation(); }}>
    {prepared && params.get('view') === section && <AdminPage/>}
  </div>;
}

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
      onBuyStandard={noop} onEquipPreview={noop} onOpenShop={noop}/>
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
  window.localizationQA = {
    ...window.localizationQA, locale: selected.locale, automatic: selected.automatic,
    view, setView, choose: selected.choose,
    failures: getLocalizationFailures, resetFailures: resetLocalizationFailures,
    transport: () => transport, supported: supportedLocaleCodes, network: shipSaveNetwork,
    adminFixtureEvidence: () => adminFixtureEvidence(selected.locale),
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
    {view === 'admin-receipts' && <AdminSurface section="payments"/>}
    {view === 'admin-checks' && shipSaveNetwork === 'testnet' && <AdminSurface section="checks"/>}
    {view === 'admin-diagnostics' && shipSaveNetwork === 'testnet' && <AdminSurface section="diagnostics"/>}
    {view === 'admin-usage' && shipSaveNetwork === 'testnet' && <AdminSurface section="usage"/>}
    {view === 'admin-scenes' && <main className="admin-shell"><AdminStoryScenes onStartPreview={noop}/></main>}
    {view === 'story-campaign' && <StoryFrame scene="campaign"/>}
    {view === 'story-boss' && <StoryFrame scene="drazevorn"/>}
  </>;
}

const router = createMemoryRouter([{ path: '*', element: <App/> }], { initialEntries: ['/'] });
createRoot(document.getElementById('root')!).render(<RouterProvider router={router}/>);

declare global {
  interface Window { localizationQA: {
    locale: string; automatic: boolean; view: string; setView(view: string): void;
    choose: ReturnType<typeof useLocale>['choose']; failures: typeof getLocalizationFailures;
    resetFailures: typeof resetLocalizationFailures; transport(): typeof transport; supported: readonly string[]; network: string;
    adminFixtureEvidence(): ReturnType<typeof adminFixtureEvidence>;
    gameDiagnostics(): { reason: string; errorName: string; frameMs?: number }[];
    exportCard?: () => Promise<{ bytes: number; width: number; height: number; type: string }>;
  }; }
}
