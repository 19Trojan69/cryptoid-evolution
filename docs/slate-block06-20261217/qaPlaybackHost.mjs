// QA-only browser lifetime isolation. No media, playback or product mutations.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const stamp = () => ({ hostMs: performance.now(), wallAt: new Date().toISOString() });
const failure = error => String(error?.stack || error?.message || error).slice(0, 8192);

export async function runPlaybackCases({ engine, scenes, launch, createEntry, runCase, chromiumConcurrency = 3 }) {
  assert.ok(engine === 'chromium' || engine === 'webkit');
  assert.ok(Array.isArray(scenes) && scenes.length > 0 && new Set(scenes).size === scenes.length);
  assert.equal(chromiumConcurrency, 3, 'Preserve the three Chromium workers');
  const receipt = { engine, mode: engine === 'webkit' ? 'fresh-browser-per-case-once' : 'shared-browser-three-workers',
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
  if (engine === 'webkit') {
    for (const scene of scenes) {
      const entry = assign(scene);
      const lifecycle = entry.browserLifecycle = { mode: receipt.mode, scene, assignmentCount: 1 };
      let browser;
      try {
        browser = await open(lifecycle);
        lifecycle.browserVersion = browser.version();
        entry.browserVersion = lifecycle.browserVersion;
        await runCase(scene, browser, entry);
      } catch (error) { mark(entry, browser ? 'case' : 'browser-launch', error); }
      finally {
        if (browser) {
          try { await close(browser, lifecycle); }
          catch (error) { mark(entry, 'browser-close', error); }
        }
      }
    }
  } else {
    const lifecycle = receipt.sharedBrowserLifecycle = { mode: receipt.mode };
    let browser;
    try {
      browser = await open(lifecycle);
      lifecycle.browserVersion = browser.version();
      let next = 0;
      await Promise.all(Array.from({ length: chromiumConcurrency }, async () => {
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
    && receipt.launchAttempts === (engine === 'webkit' ? scenes.length : 1)
    && receipt.launchFulfilled === receipt.launchAttempts
    && receipt.closeAttempts === receipt.launchFulfilled && receipt.closeFulfilled === receipt.closeAttempts;
  return receipt;
}
