/** Runs synchronously in the browser; all measurements remain in CSS pixels. */
export function measureLayoutDom(held) {
  const sameDocumentBefore = document === held?.document;
  if (!sameDocumentBefore) throw Error('Layout measurement requires the retained document');
  const exclusions = { decorativeBinary: new Set(), screenReaderOnly: new Set() };
  const clippedAccessibleLabel = element => {
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node), box = node.getBoundingClientRect();
      // A one-pixel accessibility label with a zero-area clip has no painted
      // glyphs. A class name or aria-hidden alone is never sufficient.
      if (['absolute', 'fixed'].includes(style.position) && box.width <= 1 && box.height <= 1
        && ['hidden', 'clip'].includes(style.overflow) && /^inset\(50%(?:\s+50%){0,3}\)$/.test(style.clipPath)) {
        exclusions.screenReaderOnly.add(node); return true;
      }
    }
    return false;
  };
  const decorativeBinary = element => {
    if (/^[01]{16,}$/.test(element.textContent.trim()) && element.closest('[aria-hidden="true"]')) {
      exclusions.decorativeBinary.add(element); return true;
    }
    return false;
  };
  const visibilityPreflight = { tested: 0, rejected: 0, geometryCandidates: 0 };
  const displayed = element => {
    // Query native paint eligibility before a geometry API can force layout of
    // content-visibility:auto descendants that the browser currently skips.
    // Re-evaluate on every measurement so scrolling content into view includes it.
    if (element.checkVisibility) {
      visibilityPreflight.tested++;
      if (!element.checkVisibility({ contentVisibilityAuto: true, checkOpacity: true, checkVisibilityCSS: true })) {
        visibilityPreflight.rejected++; return false;
      }
    }
    visibilityPreflight.geometryCandidates++;
    const box = element.getBoundingClientRect(), style = getComputedStyle(element);
    if (box.width <= 0 || box.height <= 0 || box.bottom <= 0 || box.top >= innerHeight
      || box.right <= 0 || box.left >= innerWidth || style.visibility === 'hidden' || style.display === 'none'
      || clippedAccessibleLabel(element) || decorativeBinary(element)) return false;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const bounds = parent.getBoundingClientRect(), clipping = getComputedStyle(parent);
      if (/(hidden|clip|auto|scroll)/.test(clipping.overflowY) && (box.bottom <= bounds.top || box.top >= bounds.bottom)) return false;
      if (/(hidden|clip|auto|scroll)/.test(clipping.overflowX) && (box.right <= bounds.left || box.left >= bounds.right)) return false;
    }
    return true;
  };
  const dialogs = [...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')].filter(displayed);
  const root = dialogs.at(-1) || document.body;
  const issues = [], scrollBoxMeasurements = [];
  // A child may report visible overflow while a fixed-height ancestor cuts off its glyphs.
  // Native scroll ranges count only when they can reveal both ends of the clipped text.
  const ancestorClips = (element, text) => {
    const found = [], emitted = new Set();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.textContent.trim() || getComputedStyle(node.parentElement).visibility === 'hidden'
        || clippedAccessibleLabel(node.parentElement) || decorativeBinary(node.parentElement)) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height) continue;
        const movement = { x: { min: 0, max: 0 }, y: { min: 0, max: 0 } };
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
          const style = getComputedStyle(parent), box = parent.getBoundingClientRect();
          for (const [axis, overflow, start, end, scroll, maximum] of [
            ['x', style.overflowX, box.left + parent.clientLeft, box.left + parent.clientLeft + parent.clientWidth,
              parent.scrollLeft, parent.scrollWidth - parent.clientWidth],
            ['y', style.overflowY, box.top + parent.clientTop, box.top + parent.clientTop + parent.clientHeight,
              parent.scrollTop, parent.scrollHeight - parent.clientHeight],
          ]) {
            if (/(auto|scroll)/.test(overflow) && maximum > 3) {
              movement[axis].min -= scroll; movement[axis].max += maximum - scroll;
            }
            if (!['hidden', 'clip'].includes(overflow) || (axis === 'x' ? parent.clientWidth : parent.clientHeight) <= 0) continue;
            const first = axis === 'x' ? rect.left : rect.top, last = axis === 'x' ? rect.right : rect.bottom;
            if (first >= start - 3 && last <= end + 3) continue;
            if (first - movement[axis].min >= start - 3 && last - movement[axis].max <= end + 3) continue;
            const key = axis + ':' + parent.tagName + ':' + parent.id + ':' + parent.className;
            if (emitted.has(key)) continue;
            emitted.add(key);
            found.push({ type: 'text-clipped-by-ancestor', axis, tag: element.tagName, elementId: element.id,
              text, ancestor: parent.tagName, ancestorId: parent.id, ancestorClass: String(parent.className),
              textStart: first, textEnd: last, clipStart: start, clipEnd: end });
          }
        }
      }
    }
    return found;
  };
  let visibleTextElements = 0;
  for (const element of root.querySelectorAll('button,h1,h2,h3,h4,h5,h6,p,li,dt,dd,figcaption,label,summary,strong,small,b,span,a')) {
    if (!displayed(element) || !element.textContent.trim()) continue;
    visibleTextElements++;
    const style = getComputedStyle(element), box = element.getBoundingClientRect();
    const text = element.textContent.trim().slice(0, 160);
    issues.push(...ancestorClips(element, text));
    // Empty pseudo-element effects can enlarge scrollHeight even while all
    // text glyphs are inside their clip. Record box overflow, but decide DOM
    // text clipping only from the actual Range/ancestor geometry above.
    if (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 3
      && ['hidden', 'clip'].includes(style.overflowX)
      || element.clientHeight > 0 && element.scrollHeight > element.clientHeight + 3
      && ['hidden', 'clip'].includes(style.overflowY)) {
      scrollBoxMeasurements.push({ tag: element.tagName, elementId: element.id, text,
        width: element.clientWidth, height: element.clientHeight, scrollWidth: element.scrollWidth, scrollHeight: element.scrollHeight,
        beforeContent: getComputedStyle(element, '::before').content, afterContent: getComputedStyle(element, '::after').content });
    }
    let horizontalScroller = false;
    for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement)
      if (/(auto|scroll)/.test(getComputedStyle(parent).overflowX) && parent.scrollWidth > parent.clientWidth + 3) horizontalScroller = true;
    if (!horizontalScroller && (box.left < -3 || box.right > innerWidth + 3))
      issues.push({ type: 'text-outside-viewport', tag: element.tagName, text, left: box.left, right: box.right });
  }
  if (document.documentElement.scrollWidth > innerWidth + 3)
    issues.push({ type: 'document-horizontal-overflow', width: innerWidth, documentWidth: document.documentElement.scrollWidth });
  const measured = { width: innerWidth, documentWidth: document.documentElement.scrollWidth, issues, scrollBoxMeasurements, visibleTextElements,
    visibilityPreflight,
    language: document.documentElement.lang, fontFamily: getComputedStyle(root).fontFamily,
    nonPaintedOrDecorativeNodes: { screenReaderOnly: exclusions.screenReaderOnly.size, decorativeBinary: exclusions.decorativeBinary.size },
    replacementCharacter: root.textContent.includes('\uFFFD') };
  const sameDocumentAfter = document === held.document;
  if (!sameDocumentAfter) throw Error('Layout measurement changed the retained document');
  return { documentIdentity: { sameDocumentBefore, sameDocumentAfter }, ...measured };
}

/** Read actual document state without changing focus, styles, or scroll. */
export function readLayoutVisibility() {
  return { visibilityState: document.visibilityState, hidden: document.hidden, hasFocus: document.hasFocus() };
}

/** A plain wrapper retains the actual Document without cross-context DOM-node adoption. */
export function captureLayoutDocument() { return { document }; }

export async function settleLayoutFonts(held) {
  const before = document === held?.document;
  if (!before) return { before, after: document === held?.document };
  await document.fonts.ready;
  const after = document === held.document;
  return { before, after };
}

export function finishFiniteLayoutTransitions(held) {
  const before = document === held?.document;
  if (!before) return { before, after: document === held?.document };
  for (const animation of document.getAnimations()) {
    if (animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime)) {
      try { animation.finish(); } catch { /* Keep the original non-finishable lifecycle. */ }
    }
  }
  const after = document === held.document;
  return { before, after };
}

/** One real callback per current-page evaluation; never replace a missing frame with a timer. */
export function observeNativeLayoutFrame(held) {
  const observe = () => ({ visibilityState: document.visibilityState, hidden: document.hidden,
    hasFocus: document.hasFocus(), sameDocument: document === held?.document, timeOrigin: performance.timeOrigin });
  const before = observe();
  if (before.sameDocument !== true) throw Error('Layout animation frame requires the retained document');
  if (!Number.isFinite(before.timeOrigin)) throw Error('Layout document time origin must be finite');
  if (before.visibilityState !== 'visible' || before.hidden !== false)
    throw Error('Layout animation frame requires a visible document');
  return new Promise((resolve, reject) => {
    requestAnimationFrame(timestamp => {
      try { resolve({ before, timestamp, ...observe() }); }
      catch (error) { reject(error); }
    });
  });
}

const requireVisibleLayoutState = state => {
  if (state?.visibilityState !== 'visible' || state?.hidden !== false || typeof state?.hasFocus !== 'boolean')
    throw Error('Layout measurement requires observed document visibility and focus state');
};
const requireSameLayoutDocument = state => {
  if (state?.sameDocument !== true) throw Error('Layout animation frames must belong to the same retained document');
  if (!Number.isFinite(state.timeOrigin)) throw Error('Layout document time origin must be finite');
};
const requireLayoutDocumentStep = (state, phase) => {
  if (state?.before !== true) throw Error(`Layout ${phase} require the retained document`);
  if (state?.after !== true) throw Error(`Layout ${phase} changed the retained document`);
};

export const nativeLayoutCallbackBudget = 32;

async function settleRetainedLayoutFrames(page, held, evidence, step) {
  while (evidence.nativeFrames.length < 2 && evidence.nativeFrameAttempts.length < nativeLayoutCallbackBudget) {
    const attempt = { index: evidence.nativeFrameAttempts.length + 1, disposition: 'pending',
      activationNeeded: null, activationRequested: false, activationPerformed: false };
    evidence.nativeFrameAttempts.push(attempt);
    await step(`settle-foreground-${attempt.index}`, async () => {
      const initial = await page.evaluate(readLayoutVisibility);
      attempt.initialForeground = initial;
      attempt.activationNeeded = initial?.visibilityState !== 'visible'
        || initial?.hidden !== false || initial?.hasFocus !== true;
      let observed = initial;
      if (attempt.activationNeeded) {
        attempt.activationRequested = true;
        await page.bringToFront();
        attempt.activationPerformed = true;
        observed = await page.evaluate(readLayoutVisibility);
      }
      attempt.foreground = observed;
      requireVisibleLayoutState(observed);
    });
    await step(`settle-animation-frame-${attempt.index}`, async () => {
      // Use the CURRENT page context with the one original plain wrapper handle.
      // Stale/disposed/wrong-context handles fail; never recapture a new document.
      const frame = await page.evaluate(observeNativeLayoutFrame, held);
      attempt.frame = frame;
      requireVisibleLayoutState(frame?.before);
      requireVisibleLayoutState(frame);
      requireSameLayoutDocument(frame?.before);
      requireSameLayoutDocument(frame);
      if (!Number.isFinite(frame.timestamp)) throw Error('Layout frame timestamp must be finite');
      const first = evidence.nativeFrames[0];
      // Raw origins remain evidence. WebKit recomputes a wall-clock approximation
      // per getter, so numeric equality cannot establish actual Document identity.
      attempt.timeOriginObservation = { changedDuringCallback: frame.timeOrigin !== frame.before.timeOrigin,
        changedSinceFirstQualified: !!first && frame.timeOrigin !== first.timeOrigin };
      if (first && frame.timestamp < first.timestamp)
        throw Error('Layout animation frame timestamps must not decrease');
      if (first && frame.timestamp === first.timestamp) {
        attempt.disposition = 'same-timestamp';
        evidence.sameTimestampCallbacks.push({ index: attempt.index, foreground: attempt.foreground, frame });
        return;
      }
      attempt.disposition = 'qualified';
      evidence.foreground.push(attempt.foreground);
      evidence.nativeFrames.push(frame);
    });
  }
  if (evidence.nativeFrames.length !== 2)
    throw Error('Layout native callback budget exhausted before two increasing frame timestamps');
  return { foreground: evidence.foreground, frames: evidence.nativeFrames,
    sameTimestampCallbacks: evidence.sameTimestampCallbacks, attempts: evidence.nativeFrameAttempts,
    callbackBudget: nativeLayoutCallbackBudget, documentIdentity: evidence.documentIdentity };
}

async function inSettledLayoutDocument(page, { evidence, step }, measure) {
  evidence.foreground = [];
  evidence.nativeFrames = [];
  evidence.sameTimestampCallbacks = [];
  evidence.nativeFrameAttempts = [];
  const identity = evidence.documentIdentity = { method: 'retained-document-reference/current-page-context',
    acquired: false, disposeRequested: false, disposed: false };
  let held, failed = false;
  try {
    held = await step('settle-document', () => page.evaluateHandle(captureLayoutDocument));
    identity.acquired = true;
    await step('settle-fonts', async () => {
      identity.fonts = await page.evaluate(settleLayoutFonts, held);
      requireLayoutDocumentStep(identity.fonts, 'fonts');
    });
    await step('settle-finite-transitions', async () => {
      identity.transitions = await page.evaluate(finishFiniteLayoutTransitions, held);
      requireLayoutDocumentStep(identity.transitions, 'transitions');
    });
    const settlement = await settleRetainedLayoutFrames(page, held, evidence, step);
    return measure ? await measure(held, settlement) : settlement;
  } catch (error) { failed = true; throw error; }
  finally {
    if (held) {
      identity.disposeRequested = true;
      try { await held.dispose(); identity.disposed = true; }
      catch (error) {
        try { identity.disposeError = String(error).slice(0, 256); } catch { identity.disposeError = 'Document handle disposal failed'; }
        if (!failed) throw error;
      }
    }
  }
}

/** One retained actual Document covers fonts, finite transitions and every real callback. */
export async function settleNativeLayoutFrames(page, { evidence = {}, step = (_phase, run) => run() } = {}) {
  return inSettledLayoutDocument(page, { evidence, step });
}

const layoutFailureSnapshots = new WeakMap();
export const layoutFailureEvidenceByteLimit = 65536;

/** Host-only metadata; never use a diagnostic snapshot to qualify a frame. */
export function layoutFailureEvidence(error) {
  try { return layoutFailureSnapshots.get(error); } catch { return undefined; }
}

function retainLayoutFailureEvidence(error, evidence) {
  if (!error || !['object', 'function'].includes(typeof error) || layoutFailureSnapshots.has(error)) return;
  try {
    let truncated = false;
    const own = (object, key) => object && ['object', 'function'].includes(typeof object)
      ? Object.getOwnPropertyDescriptor(object, key)?.value : undefined;
    const scalars = (source, keys, stringLimit = 256) => {
      const result = {};
      for (const key of keys) {
        const value = own(source, key);
        if (typeof value === 'string') {
          if (value.length > stringLimit) truncated = true;
          result[key] = value.slice(0, stringLimit);
        } else if (typeof value === 'number') {
          result[key] = Number.isFinite(value) ? value : { type: 'non-finite-number', value: String(value) };
        } else if (value === null || typeof value === 'boolean') result[key] = value;
      }
      return result;
    };
    const visibility = source => scalars(source, ['visibilityState', 'hidden', 'hasFocus'], 64);
    const documentState = source => scalars(source, ['timeOrigin', 'sameDocument', 'visibilityState', 'hidden', 'hasFocus'], 64);
    const frame = source => ({ ...scalars(source, ['timestamp', 'timeOrigin', 'sameDocument', 'visibilityState', 'hidden', 'hasFocus'], 64),
      ...(own(source, 'before') === undefined ? {} : { before: documentState(own(source, 'before')) }) });
    const array = (key, limit, copy) => {
      const source = own(evidence, key);
      if (!Array.isArray(source)) return undefined;
      const length = own(source, 'length');
      if (!Number.isSafeInteger(length) || length < 0) return undefined;
      if (length > limit) truncated = true;
      return Array.from({ length: Math.min(length, limit) }, (_, index) => copy(own(source, String(index))));
    };
    const snapshot = { schemaVersion: 1, bounded: true,
      ...scalars(evidence, ['layoutStartedAt', 'layoutCompletedAt', 'layoutFailedAt', 'layoutElapsedMs'], 64),
      documentIdentity: { ...scalars(own(evidence, 'documentIdentity'), ['method', 'acquired', 'disposeRequested', 'disposed', 'disposeError']),
        fonts: scalars(own(own(evidence, 'documentIdentity'), 'fonts'), ['before', 'after']),
        transitions: scalars(own(own(evidence, 'documentIdentity'), 'transitions'), ['before', 'after']) },
      layoutPhases: array('layoutPhases', 2 * nativeLayoutCallbackBudget + 4, source => scalars(source,
        ['phase', 'startedAt', 'completedAt', 'failedAt', 'elapsedMs', 'error'])),
      foreground: array('foreground', 2, visibility), nativeFrames: array('nativeFrames', 2, frame),
      sameTimestampCallbacks: array('sameTimestampCallbacks', nativeLayoutCallbackBudget, source => ({
        ...scalars(source, ['index']), foreground: visibility(own(source, 'foreground')), frame: frame(own(source, 'frame')) })),
      nativeFrameAttempts: array('nativeFrameAttempts', nativeLayoutCallbackBudget, source => ({
        ...scalars(source, ['index', 'disposition', 'activationNeeded', 'activationRequested', 'activationPerformed'], 64),
        ...(own(source, 'initialForeground') === undefined ? {} : { initialForeground: visibility(own(source, 'initialForeground')) }),
        ...(own(source, 'foreground') === undefined ? {} : { foreground: visibility(own(source, 'foreground')) }),
        ...(own(source, 'frame') === undefined ? {} : { frame: frame(own(source, 'frame')) }),
        ...(own(source, 'timeOriginObservation') === undefined ? {} : { timeOriginObservation: scalars(own(source, 'timeOriginObservation'), ['changedDuringCallback', 'changedSinceFirstQualified']) }) })) };
    snapshot.truncated = truncated;
    if (new TextEncoder().encode(JSON.stringify(snapshot)).byteLength > layoutFailureEvidenceByteLimit) return;
    const freeze = value => {
      if (value && typeof value === 'object') {
        Object.values(value).forEach(freeze);
        Object.freeze(value);
      }
      return value;
    };
    freeze(snapshot);
    layoutFailureSnapshots.set(error, snapshot);
    try {
      if (!Object.getOwnPropertyDescriptor(error, 'layoutEvidence'))
        Object.defineProperty(error, 'layoutEvidence', { value: snapshot, configurable: true });
    } catch { /* Frozen or proxy errors retain the WeakMap-backed snapshot. */ }
  } catch { /* Diagnostic capture must never replace the original thrown value. */ }
}

/** Separate existing settlement steps so a blocked call has an exact host phase. */
export async function measureBrowserLayout(page, { evidence = {}, onPhase = () => {} } = {}) {
  const started = Date.now();
  evidence.layoutStartedAt = new Date(started).toISOString();
  evidence.layoutPhases = [];
  const step = async (phase, run) => {
    const start = Date.now();
    const record = { phase, startedAt: new Date(start).toISOString() };
    evidence.layoutPhases.push(record);
    onPhase(phase, evidence);
    try {
      const value = await run();
      record.completedAt = new Date().toISOString();
      record.elapsedMs = Date.now() - start;
      return value;
    } catch (error) {
      record.failedAt = new Date().toISOString();
      record.elapsedMs = Date.now() - start;
      try { record.error = String(error); } catch { record.error = 'Original error could not be formatted'; }
      throw error;
    }
  };
  try {
    const measured = await inSettledLayoutDocument(page, { evidence, step }, async (held, settlement) => {
      const result = await step('measurement', () => page.evaluate(measureLayoutDom, held));
      if (result?.documentIdentity?.sameDocumentBefore !== true || result?.documentIdentity?.sameDocumentAfter !== true)
        throw Error('Layout measurement requires the same retained document');
      result.nativeFrameSettlement = settlement;
      return result;
    });
    evidence.layoutCompletedAt = new Date().toISOString();
    evidence.layoutElapsedMs = Date.now() - started;
    onPhase('complete', evidence);
    return measured;
  } catch (error) {
    evidence.layoutFailedAt = new Date().toISOString();
    evidence.layoutElapsedMs = Date.now() - started;
    retainLayoutFailureEvidence(error, evidence);
    throw error;
  }
}
