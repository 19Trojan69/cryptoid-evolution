import { translate, type TranslationParams } from '../i18n.ts';
import { complexScript, documentLanguage, localeDirection, resolveLocale, type Locale } from '../locales/config.ts';
import { deviceLanguages, languagePreferences, LANGUAGE_STORAGE_KEY } from '../locales/preferences.ts';

/** The two existing public layout tools use the same catalogs and preference as the game. */
export const localizeLayoutDocument = (document: Document, locale: Locale) => {
  document.documentElement.lang = documentLanguage(locale);
  document.documentElement.dir = localeDirection(locale);
  document.documentElement.dataset.complexScript = String(complexScript(locale));
  for (const element of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const source = element.dataset.i18n!;
    const params: TranslationParams = element.dataset.i18nParams ? JSON.parse(element.dataset.i18nParams) : {};
    element.textContent = translate(locale, source, params);
  }
  for (const element of document.querySelectorAll<HTMLElement>('[data-i18n-title]'))
    element.title = translate(locale, element.dataset.i18nTitle!);
  document.documentElement.dataset.layoutLocaleReady = locale;
};

export const startLayoutCheck = (document: Document, window: Window) => {
  let locale = resolveLocale(deviceLanguages(), languagePreferences.read());
  let status: 'empty' | 'changed' | 'unavailable' | null = 'empty';
  const result = document.querySelector<HTMLElement>('#result');
  const statusCopy = () => ({
    empty: translate(locale, 'No measurements yet.'),
    changed: translate(locale, 'View changed. Measure the layout again if needed.'),
    unavailable: translate(locale, 'This view could not be measured. Reload it and try again.'),
  });
  const render = () => {
    locale = resolveLocale(deviceLanguages(), languagePreferences.read());
    // Once measurements exist, preserve their machine-readable keys and values.
    if (result) result.removeAttribute('data-i18n');
    localizeLayoutDocument(document, locale);
    if (result && status) result.textContent = statusCopy()[status];
  };
  const showStatus = (next: typeof status) => {
    status = next;
    if (result && status) result.textContent = statusCopy()[status];
  };
  const storageUpdate = (event: StorageEvent) => {
    if (event.key === LANGUAGE_STORAGE_KEY || event.key === null) {
      languagePreferences.refresh();
      render();
    }
  };
  for (const event of ['cryptoid-language', 'languagechange', 'pageshow', 'focus']) window.addEventListener(event, render);
  window.addEventListener('storage', storageUpdate);
  render();

  if (document.documentElement.dataset.layoutCheck === 'mobile') {
    const frame = document.querySelector<HTMLIFrameElement>('#game')!;
    const size = document.querySelector<HTMLSelectElement>('#size')!;
    const route = document.querySelector<HTMLSelectElement>('#route')!;
    const resize = () => {
      const [width, height] = size.value.split(',').map(Number);
      frame.style.width = `${width}px`;
      frame.style.height = `${height}px`;
      showStatus('changed');
    };
    const reload = () => { frame.src = route.value; };
    size.addEventListener('change', resize);
    route.addEventListener('change', reload);
    document.querySelector('#reload')!.addEventListener('click', reload);
    document.querySelector('#measure')!.addEventListener('click', () => {
      try {
        const doc = frame.contentDocument!, win = frame.contentWindow!;
        const panels = [...doc.querySelectorAll<HTMLElement>('dialog[open],[role="dialog"][aria-modal="true"]')]
          .filter(element => element.getClientRects().length);
        const scope = panels.at(-1) || doc;
        const buttons = [...scope.querySelectorAll<HTMLElement>('button,summary,a.collection-download,a.admin-button')]
          .map(element => ({ element, rect: element.getBoundingClientRect() }))
          .filter(({ element, rect }) => rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < win.innerHeight
            && win.getComputedStyle(element).visibility !== 'hidden');
        const small = buttons.filter(({ rect }) => rect.width < 47.5 || rect.height < 47.5).map(({ element, rect }) => ({
          label: element.getAttribute('aria-label') || element.textContent?.trim().slice(0, 100) || '',
          width: Math.round(rect.width * 10) / 10, height: Math.round(rect.height * 10) / 10,
        }));
        status = null;
        // This is the existing diagnostic JSON schema, not user-facing prose.
        result!.textContent = JSON.stringify({
          path: win.location.pathname, viewport: { width: win.innerWidth, height: win.innerHeight },
          documentWidth: doc.documentElement.scrollWidth, horizontalOverflow: doc.documentElement.scrollWidth > win.innerWidth,
          scope: scope === doc ? 'page' : 'top dialog', visibleControls: buttons.length, controlsBelow48px: small,
          dialogs: panels.map(element => ({ class: element.className, width: Math.round(element.getBoundingClientRect().width),
            height: Math.round(element.getBoundingClientRect().height) })),
        }, null, 2);
      } catch { showStatus('unavailable'); }
    });
    resize();
  } else {
    const viewport = document.querySelector<HTMLSelectElement>('#viewport')!;
    const frame = document.querySelector<HTMLIFrameElement>('#galaxy-check')!;
    viewport.addEventListener('change', () => { frame.style.width = `${viewport.value}px`; });
  }
};

if (typeof document !== 'undefined' && document.documentElement.dataset.layoutCheck) startLayoutCheck(document, window);
