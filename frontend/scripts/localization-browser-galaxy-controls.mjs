import assert from 'node:assert/strict';

export const galaxyClippingControlName = 'actual-galaxy-middle-and-final-heading-clipping';
// Production renders sectors in reverse campaign order: the spatial tail is
// region 1, not campaign region 10. Keep the late-scroll depth requirement.
const positions = [{ name: 'middle', index: 4 }, { name: 'final', index: 0 }];
const finite = value => typeof value === 'number' && Number.isFinite(value);

/** Observe the reveal condition without forcing target/sector rectangles. */
function readGalaxyRevealState(index) {
  const node = document.getElementById(`galaxy-region-${index}`), sector = node?.closest('.galaxy-sector');
  const supported = typeof node?.checkVisibility === 'function';
  return { scrollTop: document.querySelector('.galaxy-scroll')?.scrollTop ?? null,
    documentVisibility: document.visibilityState,
    target: { id: node?.id ?? null, connected: node?.isConnected ?? false,
      region: sector ? Number(sector.getAttribute('data-region')) : null,
      intersectionVisible: sector?.getAttribute('data-visible') ?? null,
      nativeVisibilitySupported: supported,
      nativeVisible: supported ? node.checkVisibility({ contentVisibilityAuto: true, checkOpacity: true, checkVisibilityCSS: true }) : null } };
}

/** Read actual product nodes; no replacement DOM, media, stylesheet or API. */
function readGalaxyControlSurface(index) {
  const scroller = document.querySelector('.galaxy-scroll');
  if (!scroller) throw Error('Actual Galaxy scroll container is missing');
  const rectangle = node => {
    const bounds = node.getBoundingClientRect();
    return Object.fromEntries(['top', 'right', 'bottom', 'left', 'width', 'height'].map(key => [key, bounds[key]]));
  };
  const surface = {
    fixtureView: document.querySelector('[data-qa-view]')?.getAttribute('data-qa-view'),
    runtimeView: window.localizationQA?.view,
    language: document.documentElement.lang,
    nativeVisibilitySupported: typeof Element.prototype.checkVisibility === 'function',
    sectors: document.querySelectorAll('.galaxy-sector').length,
    sectorOrder: [...document.querySelectorAll('.galaxy-sector')].map(node => Number(node.getAttribute('data-region'))),
    levelButtons: document.querySelectorAll('.galaxy-level').length,
    progressStatus: document.querySelector('.galaxy-page')?.getAttribute('data-progress-status'),
    stylesheetSources: [...document.styleSheets].map(sheet => sheet.href
      || sheet.ownerNode?.getAttribute('data-vite-dev-id') || '').filter(Boolean),
    viewport: { width: innerWidth, height: innerHeight },
    scroll: { className: scroller.className, top: scroller.scrollTop,
      height: scroller.clientHeight, contentHeight: scroller.scrollHeight, bounds: rectangle(scroller) },
  };
  if (index === undefined) return surface;
  if (![4, 0].includes(index)) throw Error('Only the actual middle and final Galaxy controls are supported');
  const heading = document.getElementById(`galaxy-region-${index}`), sector = heading?.closest('.galaxy-sector');
  if (!heading?.isConnected || !sector) throw Error('Actual Galaxy heading is missing or disconnected');
  const css = getComputedStyle(heading), sectorCss = getComputedStyle(sector);
  const range = document.createRange(); range.selectNodeContents(heading);
  return { ...surface, heading: { id: heading.id, tag: heading.tagName, text: heading.textContent.trim(),
    styleAttribute: heading.getAttribute('style'), bounds: rectangle(heading),
    nativeVisible: heading.checkVisibility?.({ contentVisibilityAuto: true, checkOpacity: true, checkVisibilityCSS: true }) ?? null,
    glyphBounds: [...range.getClientRects()].map(bounds => Object.fromEntries(
      ['top', 'right', 'bottom', 'left', 'width', 'height'].map(key => [key, bounds[key]]))),
    css: { height: css.height, overflowY: css.overflowY, fontFamily: css.fontFamily, fontSize: css.fontSize } },
  sector: { region: Number(sector.getAttribute('data-region')),
    domIndex: [...document.querySelectorAll('.galaxy-sector')].indexOf(sector), visible: sector.getAttribute('data-visible'),
    contentVisibility: sectorCss.contentVisibility, contain: sectorCss.contain,
    intrinsicSize: sectorCss.containIntrinsicSize, height: sectorCss.height } };
}

function requireSurface(sample) {
  assert.equal(sample?.fixtureView, 'galaxy'); assert.equal(sample.runtimeView, 'galaxy');
  assert.equal(sample.sectors, 10); assert.equal(sample.levelButtons, 500);
  assert.deepEqual(sample.sectorOrder, [10, 9, 8, 7, 6, 5, 4, 3, 2, 1], 'Original spatial sector order must be observed');
  assert.equal(sample.progressStatus, 'ready');
  assert.ok(typeof sample.language === 'string' && sample.language.length > 0);
  assert.equal(typeof sample.nativeVisibilitySupported, 'boolean', 'Native visibility capability must be observed');
  assert.ok(Array.isArray(sample.stylesheetSources)
    && sample.stylesheetSources.some(source => /(?:^|\/)galaxyMap\.css(?:[?#]|$)/.test(source)),
  'The original Galaxy stylesheet must be loaded');
  assert.equal(sample.scroll?.className, 'galaxy-scroll');
  assert.ok(finite(sample.scroll.top) && sample.scroll.top >= 0 && finite(sample.scroll.height)
    && sample.scroll.height > 0 && finite(sample.scroll.contentHeight) && sample.scroll.contentHeight > 45000);
  assert.ok(sample.scroll.top <= sample.scroll.contentHeight - sample.scroll.height + 1);
  for (const name of ['width', 'height']) assert.ok(finite(sample.viewport?.[name]) && sample.viewport[name] > 0);
}

/** Validate observed geometry and injected failure, never an isolated pass flag. */
export function requireGalaxyClippingEvidence(evidence) {
  assert.equal(evidence?.kind, 'actual-galaxy-clipping-v1');
  requireSurface(evidence.initial); requireSurface(evidence.reset);
  assert.equal(evidence.reset.nativeVisibilitySupported, evidence.initial.nativeVisibilitySupported);
  assert.equal(evidence.reset.language, evidence.initial.language);
  assert.deepEqual(evidence.reset.stylesheetSources, evidence.initial.stylesheetSources);
  assert.deepEqual(evidence.reset.viewport, evidence.initial.viewport);
  assert.ok(Math.abs(evidence.reset.scroll.top - evidence.initial.scroll.top) <= 1, 'Original scroll position must be restored');
  assert.ok(Array.isArray(evidence.controls) && evidence.controls.length === positions.length);
  for (const [index, expected] of positions.entries()) {
    const control = evidence.controls[index], id = `galaxy-region-${expected.index}`;
    assert.equal(control?.position, expected.name); assert.equal(control.targetId, id);
    for (const phase of ['before', 'negative', 'restored']) {
      const sample = control[phase]; requireSurface(sample);
      assert.equal(sample.language, evidence.initial.language);
      assert.equal(sample.nativeVisibilitySupported, evidence.initial.nativeVisibilitySupported);
      assert.deepEqual(sample.viewport, evidence.initial.viewport);
      assert.deepEqual(sample.stylesheetSources, evidence.initial.stylesheetSources);
      assert.equal(sample.heading?.id, id); assert.equal(sample.heading.tag, 'H2');
      assert.ok(typeof sample.heading.text === 'string' && sample.heading.text.length > 0);
      assert.equal(sample.heading.text, control.before.heading.text);
      assert.equal(sample.heading.nativeVisible, sample.nativeVisibilitySupported ? true : null,
        'Native visibility is required when supported; unavailable APIs need explicit capability evidence');
      assert.equal(sample.sector?.region, expected.index + 1); assert.equal(sample.sector.visible, 'true');
      assert.equal(sample.sector.domIndex, sample.sectorOrder.indexOf(sample.sector.region));
      if (expected.name === 'final') assert.equal(sample.sector.domIndex, sample.sectors - 1,
        'The late-scroll control must inspect the last rendered sector');
      assert.equal(sample.sector.contentVisibility, 'auto'); assert.equal(sample.sector.height, '4894px');
      // Browsers may serialize the same layout/style/paint containment as content.
      assert.ok(sample.sector.contain === 'content'
        || ['layout', 'paint', 'style'].every(token => sample.sector.contain.split(/\s+/).includes(token)));
      assert.match(sample.sector.intrinsicSize, /4894px/);
      assert.equal(sample.heading.css.fontFamily, control.before.heading.css.fontFamily);
      assert.equal(sample.heading.css.fontSize, control.before.heading.css.fontSize);
      const scroll = sample.scroll, fraction = scroll.top / (scroll.contentHeight - scroll.height);
      assert.ok(expected.name === 'middle' ? fraction >= .35 && fraction <= .6 : fraction >= .85,
        `Galaxy ${expected.name}/${phase} must actually reach its map position: top=${scroll.top}, `
        + `range=${scroll.contentHeight - scroll.height}, height=${scroll.height}, contentHeight=${scroll.contentHeight}, fraction=${fraction}`);
      const box = sample.heading.bounds, clip = scroll.bounds;
      for (const rect of [box, clip]) for (const key of ['top', 'right', 'bottom', 'left', 'width', 'height'])
        assert.ok(finite(rect?.[key]));
      for (const rect of [box, clip]) assert.ok(Math.abs(rect.right - rect.left - rect.width) <= 1
        && Math.abs(rect.bottom - rect.top - rect.height) <= 1, 'Observed rectangle dimensions must agree');
      assert.ok(box.width > 0 && box.height > 0 && box.top >= clip.top - 1
        && box.bottom <= clip.bottom + 1 && box.left >= -1 && box.right <= sample.viewport.width + 1
        && clip.top >= -1 && clip.bottom <= sample.viewport.height + 1,
      'The actual heading must be in the observed scroll viewport');
      assert.ok(Array.isArray(sample.heading.glyphBounds) && sample.heading.glyphBounds.some(rect =>
        finite(rect.height) && rect.height > 3 && finite(rect.width) && rect.width > 0));
      assert.ok(Number.isSafeInteger(sample.layout?.visibleTextElements) && sample.layout.visibleTextElements > 0);
      assert.equal(sample.layout.replacementCharacter, false); assert.ok(Array.isArray(sample.layout.issues));
      if (phase !== 'negative') assert.deepEqual(sample.layout.issues, []);
    }
    const { before, negative, restored } = control;
    assert.equal(before.heading.styleAttribute, restored.heading.styleAttribute, 'Exact inline style must be restored');
    assert.deepEqual(before.heading.css, restored.heading.css, 'Original heading presentation must be restored');
    assert.equal(negative.heading.css.height, '1px'); assert.equal(negative.heading.css.overflowY, 'hidden');
    assert.ok(negative.layout.issues.some(issue => issue.type === 'text-clipped-by-ancestor' && issue.elementId === id
      && issue.ancestorId === id && issue.axis === 'y' && issue.text === before.heading.text.slice(0, 160)
      && [issue.textStart, issue.textEnd, issue.clipStart, issue.clipEnd].every(finite)
      && Math.abs(issue.clipStart - negative.heading.bounds.top) <= 1
      && Math.abs(issue.clipEnd - negative.heading.bounds.bottom) <= 1
      && negative.heading.glyphBounds.some(rect => Math.abs(rect.top - issue.textStart) <= 1
        && Math.abs(rect.bottom - issue.textEnd) <= 1)
      && (issue.textStart < issue.clipStart - 3 || issue.textEnd > issue.clipEnd + 3)),
    'The ordinary layout measurement must detect actual clipped heading glyphs');
  }
  return evidence;
}

/** Existing booted product fixture; measure is the unchanged product layout check. */
export async function verifyGalaxyClippingControl({ page, measure, onPhase = () => {}, evidence = {} }) {
  Object.assign(evidence, { kind: 'actual-galaxy-clipping-v1', controls: [] });
  const phase = value => { evidence.phase = value; onPhase(value); };
  phase('galaxy-clipping/ready');
  await page.locator('.galaxy-page[data-progress-status="ready"]').waitFor();
  phase('galaxy-clipping/initial-readback');
  evidence.initial = await page.evaluate(readGalaxyControlSurface);
  phase('galaxy-clipping/initial-complete');
  requireSurface(evidence.initial);
  let failure;
  try {
    for (const target of positions) {
      const id = `galaxy-region-${target.index}`, heading = page.locator(`#${id}`);
      const control = { position: target.name, targetId: id }; evidence.controls.push(control);
      // A skipped content-visibility subtree has no painted heading geometry.
      // Reveal its original fixed sector shell before targeting the descendant.
      phase(`galaxy-clipping/${target.name}/native-sector-scroll`);
      await page.locator(`.galaxy-sector[data-region="${target.index + 1}"]`).scrollIntoViewIfNeeded();
      phase(`galaxy-clipping/${target.name}/native-sector-paint`);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      control.afterNativeSectorScroll = await page.evaluate(readGalaxyRevealState, target.index);
      phase(`galaxy-clipping/${target.name}/native-scroll`);
      await heading.scrollIntoViewIfNeeded();
      phase(`galaxy-clipping/${target.name}/native-scroll-readback`);
      control.afterNativeScroll = await page.evaluate(readGalaxyRevealState, target.index);
      phase(`galaxy-clipping/${target.name}/visibility-wait`);
      await page.waitForFunction(index => {
        const node = document.getElementById(`galaxy-region-${index}`);
        return node?.closest('.galaxy-sector')?.getAttribute('data-visible') === 'true'
          && (typeof node.checkVisibility !== 'function'
            || node.checkVisibility({ contentVisibilityAuto: true, checkOpacity: true, checkVisibilityCSS: true }));
      }, target.index);
      control.afterVisibilityWait = await page.evaluate(readGalaxyRevealState, target.index);
      phase(`galaxy-clipping/${target.name}/visibility-confirmed`);
      const snapshot = async (field, label = field) => {
        const sample = {}; control[field] = sample;
        phase(`galaxy-clipping/${target.name}/${label}/measurement`);
        sample.layout = await measure();
        phase(`galaxy-clipping/${target.name}/${label}/readback`);
        Object.assign(sample, await page.evaluate(readGalaxyControlSurface, target.index));
        phase(`galaxy-clipping/${target.name}/${label}/complete`);
        return sample;
      };
      await snapshot('before', 'positive');
      const originalStyle = control.before.heading.styleAttribute;
      let mutationFailure;
      try {
        await heading.evaluate(node => { node.style.height = '1px'; node.style.overflow = 'hidden'; });
        await snapshot('negative');
      } catch (error) { mutationFailure = error; }
      finally {
        try {
          await heading.evaluate((node, style) => {
            if (style === null) node.removeAttribute('style'); else node.setAttribute('style', style);
          }, originalStyle);
          await snapshot('restored');
        } catch (error) { mutationFailure ??= error; }
      }
      if (mutationFailure) throw mutationFailure;
    }
  } catch (error) { failure = error; }
  finally {
    phase('galaxy-clipping/reset');
    try {
      await page.evaluate(top => { document.querySelector('.galaxy-scroll').scrollTop = top; }, evidence.initial.scroll.top);
      evidence.reset = await page.evaluate(readGalaxyControlSurface);
      phase('galaxy-clipping/reset-complete');
    } catch (error) { failure ??= error; }
  }
  if (!failure) try { requireGalaxyClippingEvidence(evidence); } catch (error) { failure = error; }
  if (failure) { failure.galaxyClippingEvidence = evidence; throw failure; }
  phase('galaxy-clipping/complete');
  return { name: galaxyClippingControlName, passed: true, evidence };
}
