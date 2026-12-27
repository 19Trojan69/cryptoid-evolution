import { createChromiumStallDiagnostic } from './localization-browser-stall-diagnostic.mjs';

/** Host-only observer ownership around the complete original locale operation.
 * This never qualifies native frames, replaces a renderer response or changes a
 * layout/input/lifecycle deadline. A pending phase remains a host checkpoint;
 * only an actual failure or locale completion ends this scope's native trace.
 */
export async function runWithLocaleTraceDiagnostic({ scopeName, engine, entry, browser,
  directory, traceRequested, collectorProfile, operation, activate, failed = () => false, save = () => {},
  createDiagnostic = createChromiumStallDiagnostic }) {
  if (scopeName !== 'locale' || engine !== 'chromium') return operation();
  const coverage = { clock: 'host-ISO-diagnostic-only', nativeTraceStartedAt: null,
    nativeStartSettledAt: null, firstLayoutAt: null, lastLayoutAt: null,
    lastLayoutFinishedAt: null, lastPhaseAt: null, lastPhase: null,
    layoutCallsStarted: 0, layoutCallsCompleted: 0, layoutCallsFailed: 0,
    localeChecksCompletedAt: null, finishRequestedAt: null, finishedAt: null };
  const evidence = entry.localeTraceDiagnostic = { scope: 'whole-locale', traceCoverage: coverage };
  const diagnostic = createDiagnostic({ browser, directory, evidence, traceRequested, collectorProfile, captureOnPending: false });
  evidence.kind = 'chromium-whole-locale-diagnostic-v1';
  activate(diagnostic);
  let operationFailed = false;
  try {
    await diagnostic.start();
    coverage.nativeTraceStartedAt = evidence.trace.startedAt ?? null;
    coverage.nativeStartSettledAt = new Date().toISOString();
    await operation();
    coverage.localeChecksCompletedAt = new Date().toISOString();
  } catch (error) {
    operationFailed = true;
    diagnostic.noteFailure(error);
    throw error;
  } finally {
    coverage.finishRequestedAt = new Date().toISOString();
    const finish = async () => {
      try { await diagnostic.finish(); }
      finally { coverage.finishedAt = new Date().toISOString(); save(); }
    };
    // Preserve immediate delivery of the original failure to the independently
    // owned 180 s lifecycle. Its existing process teardown remains authoritative.
    if (operationFailed || failed()) void finish().catch(error => {
      coverage.finishError = String(error).slice(0, 256);
      try { save(); } catch { /* Never replace the already-reported locale failure. */ }
    });
    else await finish();
    activate(undefined);
  }
}
