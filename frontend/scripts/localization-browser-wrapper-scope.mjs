/** Self-contained browser observation; limited to the two actual public QA wrappers. */
export function inspectStandaloneViewport(name) {
  const definitions = { mobile: { page: 'mobile-layout-check.html', frame: 'game' }, galaxy: { page: 'galaxy-layout-check.html', frame: 'galaxy-check' } };
  const definition = definitions[name];
  if (!definition) throw Error('Unknown standalone wrapper');
  const rect = node => {
    const value = node.getBoundingClientRect();
    return { left: value.left, top: value.top, right: value.right, bottom: value.bottom, width: value.width, height: value.height };
  };
  const painted = node => {
    for (let parent = node; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    }
    return true;
  };
  const inside = (value, node) => {
    if (!painted(node) || value.width <= 0 || value.height <= 0
      || value.left < -1 || value.top < -1 || value.right > innerWidth + 1 || value.bottom > innerHeight + 1) return false;
    for (let parent = node; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent), box = parent.getBoundingClientRect();
      if (/(hidden|clip|auto|scroll)/.test(style.overflowX)
        && (value.left < box.left + parent.clientLeft - 1 || value.right > box.left + parent.clientLeft + parent.clientWidth + 1)) return false;
      if (/(hidden|clip|auto|scroll)/.test(style.overflowY)
        && (value.top < box.top + parent.clientTop - 1 || value.bottom > box.top + parent.clientTop + parent.clientHeight + 1)) return false;
    }
    return true;
  };
  const visibleIntersection = (value, node) => {
    const area = { left: Math.max(0, value.left), top: Math.max(0, value.top),
      right: Math.min(innerWidth, value.right), bottom: Math.min(innerHeight, value.bottom) };
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent), box = parent.getBoundingClientRect();
      if (/(hidden|clip|auto|scroll)/.test(style.overflowX)) {
        area.left = Math.max(area.left, box.left + parent.clientLeft);
        area.right = Math.min(area.right, box.left + parent.clientLeft + parent.clientWidth);
      }
      if (/(hidden|clip|auto|scroll)/.test(style.overflowY)) {
        area.top = Math.max(area.top, box.top + parent.clientTop);
        area.bottom = Math.min(area.bottom, box.top + parent.clientTop + parent.clientHeight);
      }
    }
    return { ...area, width: Math.max(0, area.right - area.left), height: Math.max(0, area.bottom - area.top) };
  };
  const localizedNodes = [...document.querySelectorAll('[data-i18n]')].map((node, index) => {
    const kind = node.tagName === 'TITLE' ? 'document-title' : node.tagName === 'OPTION' ? 'native-option' : 'dom-text';
    const source = node.dataset.i18n, text = node.textContent;
    if (kind === 'document-title') return { index, source, text, kind, rangeCount: 1, visibleRanges: [0], visibilityScope: 'document-title-metadata' };
    if (kind === 'native-option') {
      const select = node.closest('select');
      return { index, source, text, kind, rangeCount: 1, visibleRanges: select && inside(select.getBoundingClientRect(), select) ? [0] : [],
        visibilityScope: 'native-select-control-reachable; popup-options-not-visually-opened' };
    }
    const range = document.createRange(); range.selectNodeContents(node);
    const ranges = [...range.getClientRects()].filter(value => value.width > 0 && value.height > 0);
    return { index, source, text, kind, rangeCount: ranges.length,
      visibleRanges: ranges.flatMap((value, index) => inside(value, node) ? [index] : []), visibilityScope: 'actual-dom-glyph-ranges' };
  });
  const controls = [...document.querySelectorAll('button,select,a[href]')].map((node, index) => ({
    index, tag: node.tagName, id: node.id, reachable: inside(node.getBoundingClientRect(), node), bounds: rect(node),
  }));
  let visibleOuterTextNodes = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const parent = node.parentElement;
    if (!node.textContent.trim() || !parent || parent.closest('script,style,option') || !painted(parent)) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    if ([...range.getClientRects()].some(value => {
      const area = visibleIntersection(value, node);
      return area.width > 0 && area.height > 0;
    })) visibleOuterTextNodes++;
  }
  const frame = document.getElementById(definition.frame), frameDocument = frame?.contentDocument;
  const box = frame ? rect(frame) : null, scrolling = document.scrollingElement;
  const visibleBounds = box ? visibleIntersection(box, frame) : null;
  return { page: definition.page, pathname: location.pathname, kind: document.documentElement.dataset.layoutCheck,
    viewport: { width: innerWidth, height: innerHeight }, documentScroll: { top: scrolling.scrollTop, height: scrolling.clientHeight, contentHeight: scrolling.scrollHeight },
    visibleOuterTextNodes, localizedNodes, controls,
    frame: { id: frame?.id ?? null, count: document.querySelectorAll('iframe').length, bounds: box, visibleBounds,
      syntheticMarker: frameDocument?.documentElement.dataset.localizationSyntheticFrame ?? null,
      bodyChildElements: frameDocument?.body?.childElementCount ?? null, bodyText: frameDocument?.body?.textContent ?? null,
      visible: Boolean(visibleBounds && painted(frame) && visibleBounds.width > 0 && visibleBounds.height > 0) } };
}

export function requireStandaloneViewportEvidence(evidence, visibleTextElements) {
  const definitions = { 'mobile-layout-check.html': { kind: 'mobile', frame: 'game' }, 'galaxy-layout-check.html': { kind: 'galaxy', frame: 'galaxy-check' } };
  const definition = definitions[evidence?.page];
  if (!definition || evidence.pathname !== '/' + evidence.page || evidence.kind !== definition.kind)
    throw Error('Standalone scope does not match the actual public wrapper');
  if (!Number.isSafeInteger(visibleTextElements) || visibleTextElements < 0
    || !Number.isSafeInteger(evidence.visibleOuterTextNodes) || evidence.visibleOuterTextNodes < 0)
    throw Error('Standalone visible-text measurements are missing');
  if (visibleTextElements > 0 || evidence.visibleOuterTextNodes > 0) return { scope: 'actual-wrapper-content', embeddedGameContentVerified: false };
  const frame = evidence.frame, viewport = evidence.viewport, visible = frame?.visibleBounds;
  if (frame?.id !== definition.frame || frame.count !== 1 || frame.syntheticMarker !== 'cryptoid-empty-read-only'
    || frame.bodyChildElements !== 0 || frame.bodyText?.trim() !== '' || frame.visible !== true
    || !viewport || !Number.isFinite(viewport.width) || !Number.isFinite(viewport.height) || viewport.width <= 0 || viewport.height <= 0
    || !frame.bounds || !['left', 'top', 'right', 'bottom', 'width', 'height'].every(key => Number.isFinite(frame.bounds[key]))
    || frame.bounds.width <= 0 || frame.bounds.height <= 0 || frame.bounds.right <= 0 || frame.bounds.bottom <= 0
    || frame.bounds.left >= viewport.width || frame.bounds.top >= viewport.height
    || !visible || !['left', 'top', 'right', 'bottom', 'width', 'height'].every(key => Number.isFinite(visible[key]))
    || visible.width <= 0 || visible.height <= 0 || visible.left < Math.max(0, frame.bounds.left)
    || visible.top < Math.max(0, frame.bounds.top) || visible.right > Math.min(viewport.width, frame.bounds.right)
    || visible.bottom > Math.min(viewport.height, frame.bounds.bottom)
    || visible.width !== visible.right - visible.left || visible.height !== visible.bottom - visible.top)
    throw Error('Textless wrapper viewport is not proven to contain the declared empty synthetic frame');
  return { scope: 'declared-empty-synthetic-frame-only', embeddedGameContentVerified: false,
    frameId: frame.id, marker: frame.syntheticMarker, frameBounds: frame.bounds, visibleFrameBounds: visible, viewport };
}

/** Recompute actual outer-text/control reachability across every observed scroll interval. */
export function requireStandaloneReachability(samples) {
  if (!Array.isArray(samples) || !samples.length) throw Error('Standalone scroll observations are missing');
  const first = samples[0];
  if (!Array.isArray(first.localizedNodes) || !first.localizedNodes.length || !Array.isArray(first.controls) || !first.controls.length)
    throw Error('Standalone source text/control inventory is empty');
  const texts = first.localizedNodes.map(node => {
    const seen = new Set(samples.flatMap(sample => sample.localizedNodes.filter(candidate => candidate.index === node.index
      && candidate.source === node.source && candidate.text === node.text && candidate.kind === node.kind).flatMap(candidate => candidate.visibleRanges)));
    return { index: node.index, source: node.source, kind: node.kind, visibilityScope: node.visibilityScope,
      ranges: node.rangeCount, seenRanges: [...seen].sort((a, b) => a - b),
      reachable: Number.isInteger(node.rangeCount) && node.rangeCount > 0 && Array.from({ length: node.rangeCount }, (_, index) => index).every(index => seen.has(index)) };
  });
  const controls = first.controls.map(control => ({ index: control.index, id: control.id, tag: control.tag,
    reachable: samples.some(sample => sample.controls.some(candidate => candidate.index === control.index && candidate.id === control.id
      && candidate.tag === control.tag && candidate.reachable === true)) }));
  if (texts.some(node => !node.reachable) || controls.some(control => !control.reachable))
    throw Error('Required wrapper text or controls were not reachable across the measured scroll intervals: ' + JSON.stringify({ texts: texts.filter(node => !node.reachable), controls: controls.filter(control => !control.reachable) }));
  return { texts, controls, samples: samples.length, nativeOptionPopupVisualClaimed: false, embeddedGameContentVerified: false };
}
