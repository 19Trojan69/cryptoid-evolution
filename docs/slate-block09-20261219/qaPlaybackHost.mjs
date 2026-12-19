// QA-only fixed shared-browser lifetimes and host source-duration guards. No product mutations.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const stamp = () => ({ hostMs: performance.now(), wallAt: new Date().toISOString() });
const failure = error => String(error?.stack || error?.message || error).slice(0, 8192);

export async function runPlaybackCases({ engine, scenes, launch, createEntry, runCase, chromiumConcurrency = 3, webkitMode }) {
  assert.ok(engine === 'chromium' || engine === 'webkit');
  assert.ok(Array.isArray(scenes) && scenes.length > 0 && new Set(scenes).size === scenes.length);
  assert.equal(chromiumConcurrency, 3, 'Preserve the three Chromium workers');
  if (engine === 'webkit') assert.equal(webkitMode, 'shared-browser-sequential-webkit',
    'WebKit requires one fixed externally reviewed mode, never adaptive fallback');
  const receipt = { engine, mode: engine === 'webkit' ? webkitMode : 'shared-browser-three-workers',
    assignedScenes: [], launchAttempts: 0, launchFulfilled: 0, closeAttempts: 0, closeFulfilled: 0,
    failures: [], passed: false };
  const mark = (entry, phase, error) => {
    const item = { phase, error: failure(error), ...stamp() };
    receipt.failures.push({ scene: entry?.scene ?? null, ...item });
    if (entry) {
      entry.passed = false;
      entry.failure ??= `${phase}: ${item.error}`;
      (entry.hostFailures ??= []).push(item);
    }
  };
  const assign = scene => {
    assert.ok(!receipt.assignedScenes.includes(scene), 'A required scene may be assigned only once');
    receipt.assignedScenes.push(scene);
    return createEntry(scene);
  };
  const open = async lifecycle => {
    receipt.launchAttempts++;
    lifecycle.launchOrdinal = receipt.launchAttempts;
    lifecycle.launch = { attempted: 1, requested: stamp(), status: 'pending' };
    try {
      const browser = await launch();
      receipt.launchFulfilled++;
      lifecycle.launch.status = 'fulfilled'; lifecycle.launch.fulfilled = stamp();
      return browser;
    } catch (error) {
      lifecycle.launch.status = 'rejected'; lifecycle.launch.error = failure(error);
      lifecycle.launch.rejected = stamp(); throw error;
    }
  };
  const close = async (browser, lifecycle) => {
    receipt.closeAttempts++;
    lifecycle.close = { attempted: 1, requested: stamp(), status: 'pending' };
    try {
      await browser.close();
      lifecycle.connectedAfterClose = browser.isConnected();
      assert.equal(lifecycle.connectedAfterClose, false, 'A closed native browser must be disconnected');
      receipt.closeFulfilled++;
      lifecycle.close.status = 'fulfilled'; lifecycle.close.fulfilled = stamp();
    } catch (error) {
      lifecycle.close.status = 'rejected'; lifecycle.close.error = failure(error);
      lifecycle.close.rejected = stamp(); throw error;
    }
  };
  {
    const lifecycle = receipt.sharedBrowserLifecycle = { mode: receipt.mode };
    let browser;
    try {
      browser = await open(lifecycle);
      lifecycle.browserVersion = browser.version();
      let next = 0;
      await Promise.all(Array.from({ length: engine === 'webkit' ? 1 : chromiumConcurrency }, async () => {
        while (next < scenes.length) {
          const scene = scenes[next++], entry = assign(scene);
          entry.browserVersion = lifecycle.browserVersion;
          entry.browserLifecycle = { mode: receipt.mode, scene, assignmentCount: 1, sharedBrowser: true };
          try { await runCase(scene, browser, entry); }
          catch (error) { mark(entry, 'case', error); }
        }
      }));
    } catch (error) { mark(null, 'shared-browser-launch', error); }
    finally {
      if (browser) {
        try { await close(browser, lifecycle); }
        catch (error) { mark(null, 'shared-browser-close', error); }
      }
    }
  }
  receipt.passed = receipt.failures.length === 0 && receipt.assignedScenes.length === scenes.length
    && receipt.launchAttempts === 1
    && receipt.launchFulfilled === receipt.launchAttempts
    && receipt.closeAttempts === receipt.launchFulfilled && receipt.closeFulfilled === receipt.closeAttempts;
  return receipt;
}

// Host-only full-source identity/sample guard. Never reads or changes live media.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
export const SOURCE_SAMPLE_RATE = 48000;
export const MAX_NATIVE_DURATION_DIFFERENCE_SAMPLES = 4608;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export async function bindFullSourceDurations(root, scenes, campaign) {
  const relative = 'docs/slate-block09-20261219/qa-source-durations.json';
  const bytes = await fs.readFile(path.join(root, relative)), evidence = JSON.parse(bytes);
  assert.equal(evidence.schemaVersion, 1); assert.equal(evidence.sampleRate, SOURCE_SAMPLE_RATE);
  assert.equal(evidence.channels, 2); assert.equal(evidence.clips.length, 131);
  assert.equal(new Set(evidence.clips.map(item => item.scene)).size, 131);
  const bindings = {};
  for (const scene of scenes) {
    const item = evidence.clips.find(row => row.scene === scene);
    assert.ok(item, `Missing independently decoded full source: ${scene}`);
    assert.ok(Number.isSafeInteger(item.independentlyDecodedOutputSamples) && item.independentlyDecodedOutputSamples > 0);
    assert.equal(item.independentlyDecodedOutputSamples, item.manifestOutputSamples);
    assert.equal(item.independentlyDecodedOutputSamples, item.authoredDurationSamples);
    assert.equal('frontend/public/story/' + campaign[scene].audio, item.path);
    assert.equal(Math.round(campaign[scene].timing.duration * SOURCE_SAMPLE_RATE), item.independentlyDecodedOutputSamples,
      `Authored duration differs from independently decoded full source: ${scene}`);
    assert.equal(sha(await fs.readFile(path.join(root, item.path))), item.sha256,
      `Actual full recording differs from decoded source evidence: ${scene}`);
    bindings[scene] = item;
  }
  return { evidencePath: relative, evidenceSha256: sha(bytes), sampleRate: SOURCE_SAMPLE_RATE,
    toleranceSamples: MAX_NATIVE_DURATION_DIFFERENCE_SAMPLES, bindings };
}
export function assertNativeFullSourceDuration(nativeDuration, authoredDuration, binding) {
  assert.ok(Number.isFinite(nativeDuration) && nativeDuration > 0, 'Producer duration must be finite and positive');
  assert.ok(Number.isFinite(authoredDuration) && authoredDuration > 0, 'Authored source duration must be finite and positive');
  assert.ok(Number.isSafeInteger(binding.independentlyDecodedOutputSamples) && binding.independentlyDecodedOutputSamples > 0);
  const nativeDurationSamples = Math.round(nativeDuration * SOURCE_SAMPLE_RATE);
  const authoredDurationSamples = Math.round(authoredDuration * SOURCE_SAMPLE_RATE);
  const sourceSamples = binding.independentlyDecodedOutputSamples;
  assert.equal(authoredDurationSamples, sourceSamples, 'Authored timing must bind the complete decoded source');
  const differenceSamples = nativeDurationSamples - sourceSamples;
  assert.ok(Math.abs(differenceSamples) <= MAX_NATIVE_DURATION_DIFFERENCE_SAMPLES,
    `Native producer duration differs from full decoded source by${differenceSamples}samples; maximum4608`);
  return { sourceSamples, authoredDurationSamples, nativeDurationSamples, differenceSamples,
    differenceFromDecodedSamples: differenceSamples, differenceFromAuthoredSamples: nativeDurationSamples - authoredDurationSamples,
    sampleRate: SOURCE_SAMPLE_RATE, maximumDifferenceSamples: MAX_NATIVE_DURATION_DIFFERENCE_SAMPLES, passed: true };
}
