import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { supportedLocaleCodes } from '../src/locales/config.ts';
import { runBrowserLifecycle } from './localization-browser-lifecycle.mjs';

const never = () => new Promise(() => {});
class FakeContext extends EventEmitter {
  constructor() { super(); this.openPages = []; }
  pages() { return this.openPages; }
  newPage() {
    const page = new EventEmitter();
    page.url = () => 'http://127.0.0.1/synthetic-only';
    this.openPages.push(page); this.emit('page', page); return page;
  }
}
class FakeBrowser extends EventEmitter {
  constructor() { super(); this.closed = false; }
  async close() { this.closed = true; this.emit('disconnected'); }
}

test('all nineteen locale scopes own distinct browsers until their auxiliary work and cleanup complete', async () => {
  const browsers = [], completed = [], failures = [];
  for (const locale of supportedLocaleCodes) {
    const result = await runBrowserLifecycle({
      launch: async () => { const browser = new FakeBrowser(); browsers.push(browser); return browser; },
      onFailure: error => failures.push(error),
      run: async scope => {
        assert.ok(browsers.slice(0, -1).every(browser => browser.closed));
        for (let index = 0; index < 3; index++) {
          const context = new FakeContext(); scope.watchContext(context); context.newPage();
          assert.equal(scope.browser.closed, false);
        }
        completed.push(locale);
      },
      cleanup: async scope => { assert.equal(scope.browser.closed, false); },
    });
    assert.equal(result.passed, true);
    assert.equal(browsers.at(-1).closed, true);
  }
  assert.equal(supportedLocaleCodes.length, 19);
  assert.deepEqual(completed, [...supportedLocaleCodes]);
  assert.equal(new Set(browsers).size, 19);
  assert.deepEqual(failures, []);
});

test('an auxiliary page crash is saved before cleanup and cannot become PASS when the body returns', async () => {
  const failures = [], browser = new FakeBrowser();
  const result = await runBrowserLifecycle({
    launch: async () => browser,
    onFailure: (error, evidence) => failures.push(evidence),
    run: async scope => {
      scope.setPhase('legal-terms/native-input');
      const context = new FakeContext(); scope.watchContext(context);
      context.newPage().emit('crash');
      assert.equal(failures[0].kind, 'page-crash');
      assert.equal(failures[0].phase, 'legal-terms/native-input');
    },
    cleanup: async () => { assert.equal(failures.length, 1); },
  });
  assert.equal(result.passed, false);
  assert.equal(result.failures.length, 1, 'Expected browser shutdown must not create a second disconnect failure');
});

test('unexpected browser disconnect is a failure without retrying the case', async () => {
  let launches = 0, runs = 0;
  const result = await runBrowserLifecycle({
    launch: async () => { launches++; return new FakeBrowser(); }, onFailure() {},
    run: async scope => { runs++; scope.browser.emit('disconnected'); },
  });
  assert.equal(result.passed, false);
  assert.equal(result.failures[0].kind, 'browser-disconnected');
  assert.equal(launches, 1); assert.equal(runs, 1);
});

test('startup rejection is persisted even before a context or page exists', async () => {
  const failures = [];
  const result = await runBrowserLifecycle({
    launch: async () => { throw Error('synthetic launch failure'); },
    run: async () => assert.fail('No case body after a failed launch'),
    onFailure: (error, evidence) => failures.push(evidence),
  });
  assert.equal(result.passed, false);
  assert.equal(failures[0].phase, 'browser-launch');
});

test('each failure retains its own caller stack after an earlier error was already saved', async () => {
  const failures = [], body = new Error('original scan failure'), cleanup = new Error('later cleanup failure');
  const result = await runBrowserLifecycle({
    launch: async () => new FakeBrowser(),
    onFailure: (error, evidence) => failures.push(evidence),
    run: async scope => { scope.setPhase('galaxy/scroll-186/47/set-scroll@24158'); throw body; },
    cleanup: async () => { throw cleanup; },
  });
  assert.equal(result.passed, false);
  assert.equal(failures.length, 2);
  assert.equal(failures[0].phase, 'galaxy/scroll-186/47/set-scroll@24158');
  assert.equal(failures[0].stack, body.stack);
  assert.equal(failures[1].kind, 'context-close-error');
  assert.equal(failures[1].stack, cleanup.stack);
});

test('hanging failure diagnostics have their own host bound and preserve the original error', async () => {
  const failures = [];
  let cleaned = false;
  const result = await runBrowserLifecycle({
    launch: async () => new FakeBrowser(), timeoutMs: 1000, diagnosticTimeoutMs: 25,
    onFailure: (error, evidence) => failures.push(evidence),
    run: async scope => { scope.setPhase('home/language-picker'); throw Error('original failure'); },
    diagnose: async () => { assert.match(failures[0].error, /original failure/); await never(); },
    cleanup: async () => { cleaned = true; },
  });
  assert.equal(result.passed, false); assert.equal(cleaned, true);
  assert.equal(result.failures[0].phase, 'home/language-picker');
  assert.ok(result.failures.some(failure => failure.kind === 'diagnostic-error'));
});

// Run the real lifecycle watchdog in separate Node processes: an in-process
// Promise.race alone could pass while leaving the verification process alive.
const lifecycleUrl = new URL('./localization-browser-lifecycle.mjs', import.meta.url).href;
for (const [mode, expectedPhase, expectedKind] of [
  ['launch', 'browser-launch', 'scope-timeout'],
  ['evaluate', 'card-boss/export-png', 'scope-timeout'],
  ['evaluate-and-close', 'card-boss/export-png', 'scope-timeout'],
  ['context-close', 'context-close', 'context-close-timeout'],
  ['browser-close', 'browser-close', 'browser-close-error'],
]) test(`a never-settling ${mode} saves failed evidence and exits nonzero within the host bound`, () => {
  const directory = mkdtempSync(join(tmpdir(), 'cryptoid-browser-lifecycle-'));
  const reportFile = join(directory, 'result.json');
  const script = `
    import { EventEmitter } from 'node:events';
    import { writeFileSync, readFileSync } from 'node:fs';
    import { runBrowserLifecycle } from ${JSON.stringify(lifecycleUrl)};
    const mode = ${JSON.stringify(mode)}, file = ${JSON.stringify(reportFile)}, never = () => new Promise(() => {});
    const report = { passed: false, failures: [], closeStarted: false };
    const browser = new EventEmitter();
    browser.close = async () => {
      report.closeStarted = true;
      if (mode.startsWith('evaluate')) {
        const snapshot = JSON.parse(readFileSync(file, 'utf8'));
        if (snapshot.passed !== false || snapshot.failures[0].phase !== 'card-boss/export-png') throw Error('Failure was not saved before browser close');
      }
      if (['evaluate-and-close', 'browser-close'].includes(mode)) await never();
      browser.emit('disconnected');
    };
    await runBrowserLifecycle({ timeoutMs: 80, closeTimeoutMs: 25,
      launch: async () => mode === 'launch' ? never() : browser,
      onFailure: (error, evidence) => {
        report.failures.push(evidence);
        writeFileSync(file, JSON.stringify(report));
      },
      run: async scope => {
        scope.setPhase('card-boss/export-png');
        const page = { evaluate: never };
        if (mode.startsWith('evaluate')) await page.evaluate();
      },
      cleanup: async () => { if (mode === 'context-close') await never(); },
    });
    console.log('UNEXPECTED_RETURN');
  `;
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', script], { encoding: 'utf8', timeout: 3000 });
    assert.equal(result.error, undefined, 'The child must exit itself, not be killed by the test timeout');
    assert.equal(result.signal, null); assert.equal(result.status, 1, result.stderr);
    assert.doesNotMatch(result.stdout, /UNEXPECTED_RETURN/);
    const report = JSON.parse(readFileSync(reportFile, 'utf8'));
    assert.equal(report.passed, false);
    assert.equal(report.failures[0].phase, expectedPhase);
    assert.equal(report.failures[0].kind, expectedKind);
    assert.ok(report.failures.every(failure => typeof failure.error === 'string'));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

for (const mode of ['complete', 'stalled', 'rejected']) test('fatal timeout preserves verdict while flushing ' + mode + ' evidence within close budget', () => {
  const script = `
    import { EventEmitter } from 'node:events';
    import { writeSync } from 'node:fs';
    import { runBrowserLifecycle } from ${JSON.stringify(new URL('./localization-browser-lifecycle.mjs', import.meta.url).href)};
    const browser = new EventEmitter(), events = [], mode = ${JSON.stringify(mode)};
    const never = () => new Promise(() => {});
    browser.close = async () => {
      events.push('close');
      writeSync(1, JSON.stringify(events));
      browser.emit('disconnected');
    };
    await runBrowserLifecycle({
      launch: async () => browser, timeoutMs: 65, closeTimeoutMs: 400,
      onFailure: (_, evidence) => events.push(evidence.kind + '/' + evidence.phase),
      flushFailure: async () => {
        events.push('flush');
        if (mode === 'stalled') await never();
        if (mode === 'rejected') throw Error('diagnostic stream unavailable');
        await new Promise(resolve => setTimeout(resolve, 20));
        events.push('saved');
      },
      run: async scope => { scope.setPhase('layout'); await never(); },
    });
    writeSync(1, 'UNEXPECTED_RETURN');
  `;
  const child = spawnSync(process.execPath, ['--input-type=module', '--eval', script], { encoding: 'utf8', timeout: 3000 });
  assert.equal(child.error, undefined);
  assert.equal(child.signal, null);
  assert.equal(child.status, 1, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), ['scope-timeout/layout', 'flush',
    mode === 'complete' ? 'saved' : 'diagnostic-error/layout', 'close']);
});

test('passing scopes never invoke failure evidence collection', async () => {
  let flushes = 0;
  const result = await runBrowserLifecycle({ launch: async () => new FakeBrowser(),
    run: async () => {}, onFailure: assert.fail, flushFailure: () => { flushes++; } });
  assert.equal(result.passed, true);
  assert.equal(flushes, 0);
});
