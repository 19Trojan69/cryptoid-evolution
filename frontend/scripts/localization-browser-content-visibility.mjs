import assert from 'node:assert/strict';

export const contentVisibilityControlName = 'content-visibility-auto-preserves-visible-glyph-coverage';
const targetIds = ['cv-clipped', 'cv-positive', 'cv-contents-child'];
const nativeVisibilityOptions = { contentVisibilityAuto: true, checkOpacity: true, checkVisibilityCSS: true };

/** These counters observe only fixture descendants, and restore both native prototypes afterwards. */
export function installContentVisibilityProbe() {
  const root = document.getElementById('cv-auto-control');
  const ids = ['cv-clipped', 'cv-positive', 'cv-contents-child'];
  const targets = ids.map(id => document.getElementById(id));
  const state = { root, targets, reads: { elementRects: 0, rangeRects: 0,
    elementById: Object.fromEntries(ids.map(id => [id, 0])), rangeById: Object.fromEntries(ids.map(id => [id, 0])) }, events: [],
    elementRect: Element.prototype.getBoundingClientRect, rangeRects: Range.prototype.getClientRects };
  const count = (kind, element) => {
    if (!element || element === root || !root.contains(element)) return;
    state.reads[kind === 'element' ? 'elementRects' : 'rangeRects']++;
    for (const target of targets) if (target === element || target.contains(element))
      state.reads[kind === 'element' ? 'elementById' : 'rangeById'][target.id]++;
  };
  Element.prototype.getBoundingClientRect = function (...args) { count('element', this); return state.elementRect.apply(this, args); };
  Range.prototype.getClientRects = function (...args) {
    count('range', this.startContainer.nodeType === Node.ELEMENT_NODE ? this.startContainer : this.startContainer.parentElement);
    return state.rangeRects.apply(this, args);
  };
  state.wheel = event => state.events.push({ trusted: event.isTrusted, deltaY: event.deltaY });
  window.addEventListener('wheel', state.wheel, { capture: true });
  window.localizationContentVisibilityProbe = state;
}

export function contentVisibilitySnapshot() {
  const probe = window.localizationContentVisibilityProbe, root = probe.root;
  const style = getComputedStyle(root), bounds = root.getBoundingClientRect();
  return { nativeVisible: Object.fromEntries(probe.targets.map(target => [target.id,
    target.checkVisibility({ contentVisibilityAuto: true, checkOpacity: true, checkVisibilityCSS: true })])),
  css: { contentVisibility: style.contentVisibility, contain: style.contain },
  displayContents: getComputedStyle(document.getElementById('cv-contents')).display,
  viewport: { width: innerWidth, height: innerHeight }, scroll: { x: scrollX, y: scrollY },
  bounds: { top: bounds.top, right: bounds.right, bottom: bounds.bottom, left: bounds.left, width: bounds.width, height: bounds.height },
  reads: structuredClone(probe.reads), events: [...probe.events] };
}

export function restoreContentVisibilityProbe() {
  const probe = window.localizationContentVisibilityProbe;
  if (!probe) return;
  Element.prototype.getBoundingClientRect = probe.elementRect;
  Range.prototype.getClientRects = probe.rangeRects;
  window.removeEventListener('wheel', probe.wheel, { capture: true });
  delete window.localizationContentVisibilityProbe;
}

const finite = value => typeof value === 'number' && Number.isFinite(value);
export function requireContentVisibilityEvidence(evidence) {
  assert.equal(evidence?.fixture, 'content-visibility-auto-glyphs-v1');
  for (const [name, visible] of [['before', false], ['after', true]]) {
    const sample = evidence[name];
    assert.equal(sample?.css?.contentVisibility, 'auto', 'The fixture must retain real content-visibility:auto');
    assert.ok(['content', 'strict'].includes(sample.css.contain) || sample.css.contain.split(/\s+/).includes('paint'),
      'The original paint containment must remain active');
    assert.deepEqual(Object.keys(sample.nativeVisible).sort(), [...targetIds].sort());
    for (const id of targetIds) assert.equal(sample.nativeVisible[id], visible, `${name}: native visibility must be observed for ${id}`);
    assert.ok(finite(sample.viewport?.width) && sample.viewport.width > 0 && finite(sample.viewport?.height) && sample.viewport.height > 0);
    assert.ok(finite(sample.scroll?.x) && finite(sample.scroll?.y));
    assert.ok(Number.isSafeInteger(sample.layout?.visibleTextElements) && sample.layout.visibleTextElements > 0);
    assert.ok(Array.isArray(sample.layout.issues));
    for (const total of ['elementRects', 'rangeRects']) assert.ok(Number.isSafeInteger(sample.reads?.[total]) && sample.reads[total] >= 0);
    for (const kind of ['elementById', 'rangeById']) {
      assert.deepEqual(Object.keys(sample.reads[kind]).sort(), [...targetIds].sort());
      for (const id of targetIds) assert.ok(Number.isSafeInteger(sample.reads[kind][id])
        && (visible ? sample.reads[kind][id] > 0 : sample.reads[kind][id] === 0), `${name}: ${kind} must prove measured coverage for ${id}`);
      assert.ok(sample.reads[kind === 'elementById' ? 'elementRects' : 'rangeRects']
        >= targetIds.reduce((sum, id) => sum + sample.reads[kind][id], 0), 'Geometry totals must contain all named fixture reads');
    }
  }
  assert.equal(evidence.before.reads.elementRects, 0, 'Skipped descendants must not be forced into layout');
  assert.equal(evidence.before.reads.rangeRects, 0, 'Skipped glyph ranges must not be forced into layout');
  assert.deepEqual(evidence.before.layout.issues, []);
  assert.ok(evidence.before.bounds.top >= evidence.before.viewport.height, 'Initial auto subtree must be outside the viewport');
  assert.deepEqual(evidence.after.viewport, evidence.before.viewport, 'The control must retain the same viewport');
  const box = evidence.after.bounds;
  assert.ok(['top', 'right', 'bottom', 'left', 'width', 'height'].every(key => finite(box?.[key]))
    && box.width > 0 && box.height > 0 && box.left >= -1 && box.top >= -1
    && Math.abs(box.right - box.left - box.width) <= 1 && Math.abs(box.bottom - box.top - box.height) <= 1
    && box.right <= evidence.after.viewport.width + 1 && box.bottom <= evidence.after.viewport.height + 1,
  'All revealed fixtures must be inside the tested viewport');
  assert.equal(evidence.scroll?.method, 'native-wheel');
  assert.ok(finite(evidence.scroll.deltaY) && evidence.scroll.deltaY > 0);
  assert.ok(evidence.after.scroll.y > evidence.before.scroll.y && evidence.after.scroll.x === evidence.before.scroll.x,
    'Actual scroll readback must move toward the offscreen fixture');
  assert.ok(Array.isArray(evidence.scroll.events) && evidence.scroll.events.length > 0
    && evidence.scroll.events.every(event => event.trusted === true && finite(event.deltaY) && event.deltaY > 0),
  'The actual native wheel must produce trusted input');
  assert.equal(evidence.after.displayContents, 'contents', 'The painted display:contents descendant must be retained');
  const issues = evidence.after.layout.issues;
  for (const [id, ancestor] of [['cv-clipped', 'cv-clipped-box'], ['cv-contents-child', 'cv-contents-box']]) {
    assert.ok(issues.some(issue => issue.type === 'text-clipped-by-ancestor' && issue.elementId === id
      && issue.ancestorId === ancestor && issue.axis === 'y' && finite(issue.textStart) && finite(issue.textEnd)
      && finite(issue.clipStart) && finite(issue.clipEnd) && (issue.textStart < issue.clipStart - 3 || issue.textEnd > issue.clipEnd + 3)),
    `Revealed clipped glyphs must be detected for ${id}`);
  }
  assert.ok(issues.every(issue => issue.type === 'text-clipped-by-ancestor'
    && ['cv-clipped', 'cv-contents-child'].includes(issue.elementId)), 'The revealed unclipped positive control must remain clean');
}

/** A real browser control using the same layout() measurement as every product surface. */
export async function verifyContentVisibilityControl({ page, measure }) {
  await page.setContent('<!doctype html><html lang="en"><head><style>'
    + 'body{margin:0;font:16px/20px sans-serif}p{margin:0}#cv-auto-control{margin-top:400vh;width:300px;height:220px;'
    + 'padding:10px;content-visibility:auto;contain-intrinsic-size:220px;contain:layout paint style;overflow:hidden}'
    + '#cv-auto-control>div{margin-bottom:20px}.cv-clip{height:20px;overflow:hidden}'
    + '#cv-contents{display:contents}#cv-tail{height:100vh}'
    + '</style></head><body><p>Visible measurement baseline</p><div id="cv-auto-control">'
    + '<div id="cv-clipped-box" class="cv-clip"><p id="cv-clipped">Clipped first line<br>Clipped second line</p></div>'
    + '<div><p id="cv-positive">Unclipped first line<br>Unclipped second line</p></div>'
    + '<div id="cv-contents-box" class="cv-clip"><p id="cv-contents-child"><span id="cv-contents">Contents first line<br>Contents clipped line</span></p></div>'
    + '</div><div id="cv-tail"></div></body></html>');
  await page.waitForFunction(options => {
    const target = document.getElementById('cv-positive');
    if (typeof target.checkVisibility !== 'function') throw Error('Native content-visibility verification is unavailable');
    return !target.checkVisibility(options);
  }, nativeVisibilityOptions);
  await page.evaluate(installContentVisibilityProbe);
  const evidence = { fixture: 'content-visibility-auto-glyphs-v1' };
  let failure;
  try {
    const beforeLayout = await measure();
    evidence.before = { ...await page.evaluate(contentVisibilitySnapshot), layout: beforeLayout };
    assert.equal(evidence.before.reads.elementRects, 0, 'Measurement forced a skipped descendant rectangle');
    assert.equal(evidence.before.reads.rangeRects, 0, 'Measurement forced a skipped descendant glyph range');
    const deltaY = await page.evaluate(() => document.getElementById('cv-auto-control').offsetTop - scrollY);
    await page.mouse.move(10, 10);
    await page.mouse.wheel(0, deltaY);
    await page.waitForFunction(({ options, expectedY }) => Math.abs(scrollY - expectedY) <= 1
      && document.getElementById('cv-positive').checkVisibility(options),
    { options: nativeVisibilityOptions, expectedY: evidence.before.scroll.y + deltaY });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const afterLayout = await measure();
    evidence.after = { ...await page.evaluate(contentVisibilitySnapshot), layout: afterLayout };
    evidence.scroll = { method: 'native-wheel', deltaY, events: evidence.after.events };
    requireContentVisibilityEvidence(evidence);
  } catch (error) { failure = error; }
  try { await page.evaluate(restoreContentVisibilityProbe); }
  catch (error) { if (!failure) failure = error; }
  if (failure) { failure.contentVisibilityEvidence = evidence; throw failure; }
  return { name: contentVisibilityControlName, passed: true, evidence };
}
