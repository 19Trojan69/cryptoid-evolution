import test from 'node:test';
import assert from 'node:assert/strict';
import { requireGalaxyClippingEvidence, verifyGalaxyClippingControl } from './localization-browser-galaxy-controls.mjs';

// Validator fixtures describe required observations. They do not run or claim
// a browser: verifyGalaxyClippingControl must supply these from actual nodes.
function evidenceFixture() {
  const rect = (top, left, width, height) => ({ top, left, right: left + width, bottom: top + height, width, height });
  const surface = top => ({ fixtureView: 'galaxy', runtimeView: 'galaxy', language: 'sk', sectors: 10,
    nativeVisibilitySupported: true,
    sectorOrder: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
    levelButtons: 500, progressStatus: 'ready', stylesheetSources: ['/src/pages/galaxyMap.css'],
    viewport: { width: 390, height: 844 },
    scroll: { className: 'galaxy-scroll', top, height: 713, contentHeight: 49493, bounds: rect(131, 0, 390, 713) } });
  const controls = [['middle', 4, 24500], ['final', 0, 44060]].map(([position, index, top]) => {
    const id = `galaxy-region-${index}`, text = `Actual localized heading ${index + 1}`;
    const sample = negative => ({ ...surface(top), heading: { id, tag: 'H2', text, styleAttribute: negative ? 'height:1px;overflow:hidden' : null,
      bounds: rect(160, 20, 300, negative ? 1 : 25), nativeVisible: true, glyphBounds: [rect(162, 20, 200, 21)],
      css: { height: negative ? '1px' : '25px', overflowY: negative ? 'hidden' : 'visible', fontFamily: 'Orbitron', fontSize: '18px' } },
    sector: { region: index + 1, domIndex: 9 - index, visible: 'true', contentVisibility: 'auto', contain: 'layout style paint',
      intrinsicSize: 'auto 4894px', height: '4894px' },
    layout: { visibleTextElements: 3, replacementCharacter: false, issues: negative ? [{ type: 'text-clipped-by-ancestor',
      elementId: id, ancestorId: id, axis: 'y', text, textStart: 162, textEnd: 183, clipStart: 160, clipEnd: 161 }] : [] } });
    return { position, targetId: id, before: sample(false), negative: sample(true), restored: sample(false) };
  });
  return { kind: 'actual-galaxy-clipping-v1', initial: surface(0), controls, reset: surface(0) };
}

test('validator accepts complete actual-node middle/final observations without inferring a browser run', () => {
  const evidence = evidenceFixture();
  assert.equal(requireGalaxyClippingEvidence(evidence), evidence);
  for (const control of evidence.controls) for (const phase of ['before', 'negative', 'restored']) control[phase].sector.contain = 'content';
  assert.equal(requireGalaxyClippingEvidence(evidence), evidence);
});

test('a name or boolean success cannot replace full product and geometry observations', () => {
  for (const evidence of [undefined, { kind: 'actual-galaxy-clipping-v1', passed: true },
    { ...evidenceFixture(), controls: [] }, { ...evidenceFixture(), controls: [evidenceFixture().controls[0]] }])
    assert.throws(() => requireGalaxyClippingEvidence(evidence));
});

test('engines without checkVisibility retain observed glyph, position and clipping proofs', () => {
  const evidence = evidenceFixture();
  for (const sample of [evidence.initial, evidence.reset, ...evidence.controls.flatMap(control =>
    [control.before, control.negative, control.restored])]) {
    sample.nativeVisibilitySupported = false;
    if (sample.heading) sample.heading.nativeVisible = null;
  }
  assert.equal(requireGalaxyClippingEvidence(evidence), evidence);
  evidence.controls[1].negative.layout.issues = [];
  assert.throws(() => requireGalaxyClippingEvidence(evidence), /actual clipped heading/);
});

test('missing, inconsistent or falsely negative native visibility capability cannot pass', () => {
  for (const mutate of [
    e => { delete e.initial.nativeVisibilitySupported; },
    e => { e.reset.nativeVisibilitySupported = false; },
    e => { e.controls[0].before.nativeVisibilitySupported = false; e.controls[0].before.heading.nativeVisible = null; },
    e => { e.controls[0].before.heading.nativeVisible = false; },
    e => { e.controls[0].before.heading.nativeVisible = null; },
  ]) {
    const evidence = evidenceFixture(); mutate(evidence);
    assert.throws(() => requireGalaxyClippingEvidence(evidence));
  }
});

test('negative controls must detect the actual changed heading and observed clipped glyph geometry', () => {
  for (const mutate of [
    sample => { sample.layout.issues = []; },
    sample => { sample.layout.issues[0].elementId = 'synthetic-other-target'; },
    sample => { sample.layout.issues[0].ancestorId = 'synthetic-other-clip'; },
    sample => { sample.layout.issues[0].textEnd = 161; },
    sample => { sample.layout.issues[0].clipEnd = 120; },
    sample => { sample.layout.issues[0].text = 'different untranslated heading'; },
    sample => { sample.heading.css.height = '25px'; },
    sample => { sample.heading.css.overflowY = 'visible'; },
  ]) {
    const evidence = evidenceFixture(); mutate(evidence.controls[0].negative);
    assert.throws(() => requireGalaxyClippingEvidence(evidence));
  }
});

test('early or offscreen map positions cannot pass as middle/final controls', () => {
  for (const [position, top] of [[0, 0], [1, 25000]]) {
    const evidence = evidenceFixture();
    for (const phase of ['before', 'negative', 'restored']) evidence.controls[position][phase].scroll.top = top;
    assert.throws(() => requireGalaxyClippingEvidence(evidence), /(?:middle|final)\/before.*top=.*range=.*fraction=/);
  }
  const evidence = evidenceFixture(); evidence.controls[1].before.heading.bounds.top = 900;
  assert.throws(() => requireGalaxyClippingEvidence(evidence));
});

test('a failing host retains the original error and externally checkpointed partial evidence without claiming browser proof', async () => {
  const evidence = {}, failure = Error('host measurement failed'), checkpoints = [];
  const revealState = { scrollTop: 24500, documentVisibility: 'visible', target: { id: 'galaxy-region-4', connected: true,
    region: 5, intersectionVisible: 'true', nativeVisibilitySupported: true, nativeVisible: true } };
  const page = {
    locator: () => ({ waitFor: async () => {}, scrollIntoViewIfNeeded: async () => {} }),
    waitForFunction: async () => {},
    evaluate: async fn => fn.name === 'readGalaxyControlSurface' ? structuredClone(evidenceFixture().initial)
      : fn.name === 'readGalaxyRevealState' ? structuredClone(revealState) : undefined,
  };
  await assert.rejects(verifyGalaxyClippingControl({ page, evidence,
    measure: async () => { throw failure; },
    onPhase: phase => checkpoints.push({ phase, evidence: structuredClone(evidence) }),
  }), error => error === failure && error.galaxyClippingEvidence === evidence);
  const measurement = checkpoints.find(record => record.phase === 'galaxy-clipping/middle/positive/measurement');
  assert.deepEqual(measurement.evidence.controls[0].before, {});
  const reveal = checkpoints.find(record => record.phase === 'galaxy-clipping/middle/visibility-wait');
  assert.deepEqual(reveal.evidence.controls[0].afterNativeScroll, revealState);
  assert.equal(evidence.controls[0].targetId, 'galaxy-region-4');
  assert.ok(evidence.reset); assert.equal(evidence.passed, undefined);
  assert.throws(() => requireGalaxyClippingEvidence(evidence));
});

test('controls require unchanged complete Galaxy, original containment, fonts and restored presentation', () => {
  for (const mutate of [
    e => { e.initial.levelButtons = 50; },
    e => { e.initial.sectorOrder.reverse(); },
    e => { e.controls[0].before.sectors = 1; },
    e => { e.controls[1].before.sector.domIndex = 0; },
    e => { e.controls[0].before.stylesheetSources = ['/synthetic/simplified.css']; },
    e => { e.controls[0].before.sector.contentVisibility = 'visible'; },
    e => { e.controls[0].before.sector.contain = 'none'; },
    e => { e.controls[0].before.sector.height = '100px'; },
    e => { e.controls[0].negative.heading.css.fontFamily = 'sans-serif'; },
    e => { e.controls[0].restored.heading.styleAttribute = 'height:1px'; },
    e => { e.controls[0].restored.layout.issues = e.controls[0].negative.layout.issues; },
    e => { e.reset.scroll.top = 500; },
  ]) {
    const evidence = evidenceFixture(); mutate(evidence);
    assert.throws(() => requireGalaxyClippingEvidence(evidence));
  }
});
