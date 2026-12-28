// Browser evaluate/close calls have no Playwright timeout. Keep their deadline
// in Node, including launch, diagnostics and teardown, outside the renderer.
export class BrowserHostTimeout extends Error {
  constructor(label, timeoutMs) {
    super(`${label} exceeded its ${timeoutMs} ms host deadline`);
    this.name = 'BrowserHostTimeout';
  }
}

export async function withBrowserHostDeadline(task, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(task), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new BrowserHostTimeout(label, timeoutMs)), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}

/** One complete locale (or negative-control group), with its own browser. */
export async function runBrowserLifecycle({ launch, run, cleanup, diagnose, onFailure, onPhase, flushFailure,
  timeoutMs = 180000, closeTimeoutMs = 10000, diagnosticTimeoutMs = 5000 }) {
  let browser, phase = 'browser-launch', closing = false, closeTask, termination, finished = false;
  const started = Date.now(), failures = [], watched = new WeakSet();
  const setPhase = value => { if (!finished) { phase = value; onPhase?.(value); } };
  const fail = (error, kind = 'case-error') => {
    const evidence = { kind, phase, error: String(error), stack: typeof error?.stack === 'string' ? error.stack : null,
      elapsedMs: Date.now() - started };
    failures.push(evidence);
    // This callback must persist the failure before any request to a failed page.
    onFailure(error, evidence);
  };
  const closeBrowser = (afterFailure = false) => {
    if (!closeTask) {
      closing = true;
      // The verdict has already been saved. A native trace needs the browser
      // process until its stream closes. Share the existing teardown deadline,
      // reserving at least one fifth for browser.close even if the stream hangs.
      closeTask = withBrowserHostDeadline(async () => {
        if (afterFailure && flushFailure && browser) {
          try {
            await withBrowserHostDeadline(flushFailure, Math.min(8000, Math.floor(closeTimeoutMs * .8)), 'Failure evidence');
          } catch (error) { fail(error, 'diagnostic-error'); }
        }
        setPhase('browser-close');
        await browser?.close();
      }, closeTimeoutMs, 'Browser close');
    }
    return closeTask;
  };
  const terminate = (error, kind) => {
    if (termination) return termination;
    fail(error, kind);
    termination = (async () => {
      try { await closeBrowser(true); }
      catch (closeError) { fail(closeError, 'browser-close-error'); }
      finally {
        // Never resume another locale with an abandoned evaluate/cleanup task.
        // Playwright's process exit hook kills its owned browser process groups.
        process.exit(1);
      }
    })();
    return termination;
  };
  const watchdog = setTimeout(() => {
    void terminate(new BrowserHostTimeout(`Browser scope at ${phase}`, timeoutMs), 'scope-timeout');
  }, timeoutMs);
  const scope = {
    get browser() { return browser; },
    get phase() { return phase; },
    get failed() { return failures.length > 0; },
    setPhase,
    fail,
    watchContext(context) {
      const watchPage = page => {
        if (watched.has(page)) return;
        watched.add(page);
        page.on('crash', () => {
          if (!finished) fail(new Error(`Browser page crashed: ${page.url()}`), 'page-crash');
        });
      };
      context.on('page', watchPage);
      context.pages().forEach(watchPage);
    },
    async diagnose(task, fallback = null) {
      try { return await withBrowserHostDeadline(task, diagnosticTimeoutMs, `Failure diagnostics at ${phase}`); }
      catch (error) { fail(error, 'diagnostic-error'); return fallback; }
    },
  };
  try {
    setPhase('browser-launch');
    browser = await launch();
    browser.on('disconnected', () => {
      if (!closing && !finished) fail(new Error('Browser disconnected before scope teardown'), 'browser-disconnected');
    });
    await run(scope);
  } catch (error) {
    fail(error);
    if (diagnose && !termination) await scope.diagnose(() => diagnose(error, scope));
  } finally {
    if (termination) await termination;
    else {
      if (cleanup) {
        setPhase('context-close');
        try { await withBrowserHostDeadline(() => cleanup(scope), closeTimeoutMs, 'Browser context cleanup'); }
        catch (error) {
          if (error instanceof BrowserHostTimeout) await terminate(error, 'context-close-timeout');
          else fail(error, 'context-close-error');
        }
      }
      try { await closeBrowser(); }
      catch (error) {
        fail(error, 'browser-close-error');
        process.exit(1);
      }
      clearTimeout(watchdog); finished = true;
    }
  }
  return { passed: failures.length === 0, elapsedMs: Date.now() - started, failures };
}
