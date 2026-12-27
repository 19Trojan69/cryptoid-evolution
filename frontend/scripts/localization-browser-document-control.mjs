import assert from 'node:assert/strict';
import { captureLayoutDocument, observeNativeLayoutFrame, measureLayoutDom, measureBrowserLayout,
  layoutFailureEvidence } from './localization-browser-layout.mjs';

export const documentIdentityControlName = 'retained-native-document-rejects-navigation-disposal-context-and-identity-change';
const identityMethod = 'retained-document-reference/current-page-context';
const fixtureUrl = marker => `data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><body data-document-control="${marker}"><p>Document identity control</p></body></html>`)}`;
const snapshot = () => ({ marker: document.body.dataset.documentControl, timeOrigin: performance.timeOrigin });
const finite = value => typeof value === 'number' && Number.isFinite(value);

export function requireDocumentIdentityControlEvidence(evidence) {
  assert.equal(evidence?.fixture, 'retained-native-document-v1');
  const positive = evidence.positive;
  assert.equal(positive?.documentIdentity?.sameDocumentBefore, true);
  assert.equal(positive?.documentIdentity?.sameDocumentAfter, true);
  const settlement = positive?.settlement;
  assert.equal(settlement?.callbackBudget, 32);
  assert.equal(settlement?.documentIdentity?.method, identityMethod);
  for (const key of ['acquired', 'disposeRequested', 'disposed']) assert.equal(settlement.documentIdentity[key], true);
  for (const key of ['fonts', 'transitions']) assert.deepEqual(settlement.documentIdentity[key], { before: true, after: true });
  assert.equal(settlement.frames?.length, 2);
  for (const frame of settlement.frames) {
    assert.ok(finite(frame.timestamp));
    for (const state of [frame.before, frame]) {
      assert.equal(state?.sameDocument, true); assert.ok(finite(state?.timeOrigin));
      assert.equal(state.visibilityState, 'visible'); assert.equal(state.hidden, false);
      assert.equal(typeof state.hasFocus, 'boolean');
    }
  }
  assert.ok(settlement.frames[1].timestamp > settlement.frames[0].timestamp);
  assert.equal(evidence.controls?.length, 4);
  assert.deepEqual(evidence.controls.map(control => control.kind), ['navigation', 'disposed', 'wrong-context', 'identity']);
  for (const control of evidence.controls) {
    assert.equal(control.rejected, true); assert.equal(control.acquisitions, 1);
    assert.equal(control.measurementCalls, 0); assert.equal(typeof control.error, 'string'); assert.ok(control.error.length > 0);
    const failure = control.failure;
    assert.equal(failure?.bounded, true); assert.equal(failure.truncated, false);
    assert.equal(failure.layoutCompletedAt, undefined); assert.equal(typeof failure.layoutFailedAt, 'string');
    assert.equal(failure.documentIdentity?.method, identityMethod);
    for (const key of ['acquired', 'disposeRequested', 'disposed']) assert.equal(failure.documentIdentity[key], true);
    const navigated = control.kind === 'navigation';
    assert.equal(control.frameEvaluations, navigated ? 2 : 0);
    assert.equal(failure.nativeFrames?.length, navigated ? 1 : 0);
    assert.equal(failure.nativeFrameAttempts?.length, navigated ? 2 : 0);
    assert.equal(failure.layoutPhases?.at(-1)?.phase, navigated ? 'settle-animation-frame-2' : 'settle-fonts');
    if (navigated) {
      assert.equal(control.navigation?.before?.marker, 'navigation-before');
      assert.equal(control.navigation?.after?.marker, 'navigation-after');
      assert.ok(finite(control.navigation.before.timeOrigin) && finite(control.navigation.after.timeOrigin));
      assert.equal(failure.nativeFrames[0].before.sameDocument, true);
      assert.equal(failure.nativeFrames[0].sameDocument, true);
      assert.equal(failure.nativeFrameAttempts[1].disposition, 'pending');
    }
    if (control.kind === 'identity') {
      assert.equal(control.identity?.sameDocument, false); assert.equal(control.identity?.heldNodeType, 9);
      assert.ok(finite(control.identity?.timeOrigin));
      assert.match(control.error, /fonts require the retained document/);
      assert.equal(failure.documentIdentity.fonts.before, false);
      assert.equal(failure.documentIdentity.fonts.after, false);
    }
    if (control.kind === 'disposed') assert.equal(control.disposedBeforeUse, true);
  }
}

/** Native controls run in an isolated regular-harness page, never on an app document. */
export async function verifyNativeDocumentIdentityControl({ page, onPhase = () => {} }) {
  await page.goto(fixtureUrl('positive'));
  const measured = await measureBrowserLayout(page, { onPhase: phase => onPhase(`positive/${phase}`) });
  const evidence = { fixture: 'retained-native-document-v1', positive: {
    documentIdentity: measured.documentIdentity, settlement: measured.nativeFrameSettlement,
  }, controls: [] };
  for (const kind of ['navigation', 'disposed', 'wrong-context', 'identity']) {
    await page.goto(fixtureUrl(`${kind}-before`));
    const control = { kind, acquisitions: 0, frameEvaluations: 0, measurementCalls: 0, rejected: false };
    let otherPage, failure;
    try {
      if (kind === 'wrong-context') {
        otherPage = await page.context().newPage();
        await otherPage.goto(fixtureUrl('foreign-context'));
      }
      const controlledPage = {
        bringToFront: () => page.bringToFront(),
        async evaluateHandle(fn) {
          assert.equal(fn, captureLayoutDocument); control.acquisitions++;
          const held = await (otherPage || page).evaluateHandle(kind === 'identity'
            ? () => ({ document: document.implementation.createHTMLDocument('Detached identity control') }) : fn);
          try {
            if (kind === 'identity') control.identity = await page.evaluate(value => ({
              sameDocument: document === value.document, heldNodeType: value.document.nodeType, timeOrigin: performance.timeOrigin,
            }), held);
            if (kind === 'disposed') { await held.dispose(); control.disposedBeforeUse = true; }
            return held;
          } catch (error) { await held.dispose().catch(() => {}); throw error; }
        },
        async evaluate(fn, held) {
          if (fn === measureLayoutDom) control.measurementCalls++;
          if (fn === observeNativeLayoutFrame && ++control.frameEvaluations === 2 && kind === 'navigation') {
            control.navigation = { before: await page.evaluate(snapshot) };
            await page.goto(fixtureUrl('navigation-after'));
            control.navigation.after = await page.evaluate(snapshot);
          }
          return page.evaluate(fn, held);
        },
      };
      await measureBrowserLayout(controlledPage, { onPhase: phase => onPhase(`${kind}/${phase}`) });
    } catch (error) { failure = error; }
    finally { if (otherPage) await otherPage.close(); }
    assert.ok(failure, `${kind}: actual layout gate must reject before measurement`);
    control.rejected = true; control.error = String(failure).slice(0, 2048);
    control.failure = layoutFailureEvidence(failure);
    evidence.controls.push(control);
  }
  requireDocumentIdentityControlEvidence(evidence);
  return { name: documentIdentityControlName, passed: true, evidence };
}
