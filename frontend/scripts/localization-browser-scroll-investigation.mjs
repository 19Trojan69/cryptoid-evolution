import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// This executable is an investigation wrapper, never a release-matrix gate.
// Each CI job owns its checkout. The original harness and its 180 s per-scope
// watchdog run unchanged apart from the one explicitly selected experiment.
const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repository = path.resolve(frontend, '..');
export const investigationModes = Object.freeze(['baseline', 'trace-off', 'trace-no-stack', 'split-scroll', 'native-wheel']);
export const investigationProfiles = Object.freeze(['portrait', 'landscape']);
export const investigationSequences = Object.freeze(['sk-only', 'all19']);
const targets = Object.freeze({
  harness: 'frontend/scripts/localization-browser.mjs',
  scroll: 'frontend/scripts/localization-browser-scroll.mjs',
  diagnostic: 'frontend/scripts/localization-browser-stall-diagnostic.mjs',
});
const traceBranch = "if (view === 'galaxy' && engine === 'chromium') {";
const traceStackCategory = "  'devtools.timeline', 'disabled-by-default-devtools.timeline.stack',";
const originalScroll = '    const actual = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id, top }), { id: area.id, top });';
const scanSignature = 'export async function scanMarkedScrollArea({ page, area, evidence, onStep, inspect, captureBottom, observe, moveScroll }) {';
const originalReset = '  evidence.reset = await move(0, true);';
const nativeFeature = "      const moveScroll = engine === 'chromium' && view === 'galaxy' && area.className === 'galaxy-scroll' ? scrollMarkedGalaxyWithWheel : undefined;";
const legacyFeature = '      const moveScroll = undefined; // investigation: historical synchronous DOM setter';
const splitScroll = `    step('set-scroll-write', index, top);
    await page.evaluate(({ id, top }) => {
      if (typeof id !== 'string' || !/^scroll-\\d+$/.test(id)) throw Error('Invalid marked scroll target');
      if (!Number.isFinite(top) || top < 0) throw Error('Invalid scroll offset for ' + id);
      const node = document.querySelector('[data-localization-scroll="' + id + '"]');
      if (!node || !node.isConnected) throw Error('Marked scroll target ' + id + ' is missing or disconnected');
      node.scrollTop = top;
      if (!node.isConnected) throw Error('Marked scroll target ' + id + ' disconnected during scrolling');
    }, { id: area.id, top });
    step('set-scroll-readback', index, top);
    const actual = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id }), { id: area.id, top });`;

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
function replaceOnce(source, expected, replacement, label) {
  const pieces = source.split(expected);
  assert.equal(pieces.length, 2, `${label}: exactly one reviewed source anchor is required`);
  return pieces[0] + replacement + pieces[1];
}

export function investigationSources(originals, mode) {
  assert.ok(investigationModes.includes(mode), 'Unknown scroll investigation mode');
  assert.ok(Object.keys(targets).every(key => typeof originals[key] === 'string'), 'Three original UTF-8 sources are required');
  replaceOnce(originals.harness, traceBranch, traceBranch, 'Chromium diagnostic branch');
  replaceOnce(originals.harness, nativeFeature, nativeFeature, 'Corrected Galaxy native method');
  replaceOnce(originals.scroll, originalScroll, originalScroll, 'Direct scroll/readback fallback');
  replaceOnce(originals.scroll, scanSignature, scanSignature, 'Scroll scan function');
  replaceOnce(originals.scroll, originalReset, originalReset, 'Scroll reset');
  replaceOnce(originals.diagnostic, traceStackCategory, traceStackCategory, 'Trace stack category');
  // The corrected source itself is the native-input experiment. Every other
  // diagnostic mode explicitly restores the historical DOM-setter path first.
  if (mode === 'native-wheel') return { ...originals };
  const legacy = { ...originals, harness: replaceOnce(originals.harness, nativeFeature, legacyFeature, 'Corrected Galaxy native method') };
  if (mode === 'trace-off') return { ...legacy, harness: replaceOnce(legacy.harness, traceBranch,
    "if (view === 'galaxy' && engine === 'chromium' && false /* investigation: trace-off */) {", 'Chromium diagnostic branch') };
  if (mode === 'trace-no-stack') return { ...legacy, diagnostic: replaceOnce(originals.diagnostic,
    traceStackCategory, "  'devtools.timeline',", 'Trace stack category') };
  if (mode === 'split-scroll') return { ...legacy,
    scroll: replaceOnce(originals.scroll, originalScroll, splitScroll, 'Direct scroll/readback fallback') };
  return legacy;
}

function git(...args) {
  return execFileSync('git', args, { cwd: repository, maxBuffer: 8 * 1024 * 1024 });
}

// Inspect only process identity/ancestry. Never persist command lines or env.
export function ownedRenderers(parentPid) {
  const discovery = { childPid: parentPid, supported: fs.existsSync('/proc'), entriesVisited: 0,
    statRows: 0, ownedProcesses: 0, commandLinesRead: 0, commNamesRead: 0,
    rendererRoleMatches: 0, chromiumNameMatches: 0, entryLimitReached: false,
    readErrorCodes: {}, candidates: [] };
  if (!Number.isInteger(parentPid) || parentPid <= 1 || !discovery.supported) return discovery;
  const noteError = error => {
    const code = typeof error?.code === 'string' ? error.code : 'UNKNOWN';
    if (Object.hasOwn(discovery.readErrorCodes, code) || Object.keys(discovery.readErrorCodes).length < 16)
      discovery.readErrorCodes[code] = (discovery.readErrorCodes[code] ?? 0) + 1;
  };
  const rows = new Map();
  for (const name of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    if (++discovery.entriesVisited > 4096) { discovery.entryLimitReached = true; break; }
    try {
      const raw = fs.readFileSync(`/proc/${name}/stat`, 'utf8');
      const fields = raw.slice(raw.lastIndexOf(')') + 2).split(' ');
      rows.set(Number(name), { pid: Number(name), parent: Number(fields[1]), state: fields[0] });
    } catch (error) { noteError(error); }
  }
  discovery.statRows = rows.size;
  const descendant = initial => {
    const seen = new Set(); let row = initial;
    while (row && !seen.has(row.pid)) {
      if (row.parent === parentPid) return true;
      seen.add(row.pid); row = rows.get(row.parent);
    }
    return false;
  };
  for (const row of rows.values()) {
    if (!descendant(row)) continue;
    discovery.ownedProcesses++;
    let raw = '', comm = '';
    try { raw = fs.readFileSync(`/proc/${row.pid}/cmdline`, 'utf8'); discovery.commandLinesRead++; }
    catch (error) { noteError(error); }
    try { comm = fs.readFileSync(`/proc/${row.pid}/comm`, 'utf8').trim(); discovery.commNamesRead++; }
    catch (error) { noteError(error); }
    const argv = raw.split('\0');
    const joined = raw.replaceAll('\0', ' ');
    const renderer = argv.includes('--type=renderer') || /(?:^|\s)--type(?:=|\s+)renderer(?:\s|$)/.test(joined);
    const chromium = /chrome|chromium|headless/i.test(comm + ' ' + path.basename(argv[0] || ''));
    if (renderer) discovery.rendererRoleMatches++;
    if (chromium) discovery.chromiumNameMatches++;
    if (renderer && chromium) discovery.candidates.push({ ...row, comm: comm.slice(0, 64), rendererRole: true });
  }
  return discovery;
}

async function captureNativeStacks({ childPid, directory, diagnosticFile, progress, evidence, checkpoint }) {
  evidence.attempted = true;
  evidence.childPid = childPid;
  evidence.startedAt = new Date().toISOString();
  evidence.progress = { locale: progress.locale, profile: progress.profile,
    phase: progress.phase, updatedAt: progress.updatedAt, scrollScan: progress.scrollScan ?? null };
  evidence.mayPerturbRenderer = true;
  fs.mkdirSync(directory, { recursive: true });
  const save = () => {
    try { fs.writeFileSync(path.join(directory, 'observation.json'), JSON.stringify(evidence, null, 2) + '\n'); }
    catch (error) { evidence.errors.push(String(error)); }
    try { checkpoint(); }
    catch (error) { evidence.errors.push(String(error)); }
  };
  try {
    const discovery = ownedRenderers(childPid);
    evidence.discovery = discovery;
    let candidates = discovery.candidates;
    evidence.candidates = candidates;
    let preferredPid = null;
    try {
      if (diagnosticFile && fs.statSync(diagnosticFile).size <= 2 * 1024 * 1024) {
        const diagnostic = JSON.parse(fs.readFileSync(diagnosticFile, 'utf8'));
        const recorded = diagnostic.trace?.summary?.nativeScroll?.openAtTraceEnd;
        const match = Array.isArray(recorded) && recorded.findLast(item => item.processName === 'Renderer'
          && typeof item.nodeName === 'string' && item.nodeName.includes('galaxy-scroll') && Number.isInteger(item.pid));
        if (match) preferredPid = match.pid;
      }
    } catch (error) { evidence.tracePidReadErrorCode = error.code ?? 'UNKNOWN'; }
    evidence.recordedNativeTracePid = preferredPid;
    if (candidates.some(item => item.pid === preferredPid)) candidates = candidates.filter(item => item.pid === preferredPid);
    if (!candidates.length || candidates.length > 2) {
      evidence.skipped = 'One or two owned Chromium renderers, or an observed native trace PID, are required';
      return;
    }
    evidence.captures = [];
    for (const candidate of candidates) {
      const revalidation = ownedRenderers(childPid);
      const current = revalidation.candidates.find(row => row.pid === candidate.pid);
      if (!current) { evidence.errors.push(`Owned renderer ${candidate.pid} exited before stack capture`); continue; }
      const record = { pid: current.pid, parent: current.parent, comm: current.comm,
        revalidatedAt: new Date().toISOString(), startedAt: new Date().toISOString(),
        exitCode: null, signal: null, error: null, output: `renderer-${current.pid}.txt` };
      evidence.captures.push(record); save();
      await new Promise(resolve => {
        execFile('sudo', ['-n', 'timeout', '--signal=KILL', '8s', 'gdb', '-nx', '-batch',
          '-iex', 'set auto-load off', '-ex', 'set pagination off', '-ex', 'set print frame-arguments none',
          '-ex', 'thread apply all bt 12', '-p', String(current.pid)],
        { timeout: 10000, killSignal: 'SIGKILL', maxBuffer: 2 * 1024 * 1024 }, (error, stdout, stderr) => {
          record.exitCode = error ? Number.isInteger(error.code) ? error.code : null : 0;
          record.signal = error?.signal ?? null;
          record.error = error ? String(error) : null;
          record.completedAt = new Date().toISOString();
          try { fs.writeFileSync(path.join(directory, record.output), stdout + '\n' + stderr); }
          catch (writeError) { evidence.errors.push(String(writeError)); }
          resolve();
        });
      });
    }
  } catch (error) { evidence.errors.push(String(error)); }
  finally { evidence.completedAt = new Date().toISOString(); save(); }
}

async function runChild(environment, { timeoutMs, nativeStack, directory, checkpoint }) {
  const started = Date.now();
  const result = { startedAt: new Date(started).toISOString(), elapsedMs: null, exitCode: null,
    signal: null, spawnError: null, timedOut: false, interruptedBy: null, terminationErrors: [] };
  let child, watchdog, forceKill, stackObserver, stackTask;
  const killGroup = signal => {
    if (!child || !Number.isInteger(child.pid) || child.pid <= 1) return;
    try { process.kill(-child.pid, signal); }
    catch (error) { if (error.code !== 'ESRCH') result.terminationErrors.push(String(error)); }
  };
  const terminate = () => {
    killGroup('SIGTERM');
    if (!forceKill) forceKill = setTimeout(() => killGroup('SIGKILL'), 3000);
  };
  const interrupt = signal => { result.interruptedBy ??= signal; terminate(); };
  const onInt = () => interrupt('SIGINT'), onTerm = () => interrupt('SIGTERM');
  process.on('SIGINT', onInt); process.on('SIGTERM', onTerm);
  try {
    child = spawn(process.execPath, ['--experimental-strip-types', path.join(frontend, 'scripts/localization-browser.mjs')], {
      cwd: frontend, env: environment, stdio: 'inherit', detached: true,
    });
    watchdog = setTimeout(() => { result.timedOut = true; terminate(); }, timeoutMs);
    if (nativeStack.enabled) stackObserver = setInterval(() => {
      if (stackTask) return;
      try {
        const progress = JSON.parse(fs.readFileSync(path.join(environment.CRYPTOID_BROWSER_OUTPUT, 'progress.json'), 'utf8'));
        const age = Date.now() - Date.parse(progress.updatedAt);
        if (!/\/set-scroll(?:-write|-readback)?@/.test(progress.phase || '') || !Number.isFinite(age) || age < 5000) return;
        const diagnosticFile = investigationProfiles.includes(progress.profile) && /^[a-z]{2}$/.test(progress.locale || '')
          ? path.join(environment.CRYPTOID_BROWSER_OUTPUT, progress.profile, progress.locale, 'galaxy-stall-diagnostic/diagnostic.json') : null;
        stackTask = captureNativeStacks({ childPid: child.pid, directory, progress,
          diagnosticFile, evidence: nativeStack, checkpoint });
      } catch (error) {
        // A not-yet-written progress file is normal during startup. Observation
        // failures cannot alter the underlying browser verdict.
        if (error.code !== 'ENOENT' && nativeStack.errors.length < 12) nativeStack.errors.push(String(error));
      }
    }, 1000);
    await new Promise(resolve => {
      child.once('error', error => { result.spawnError = String(error); });
      child.once('close', (code, signal) => { result.exitCode = code; result.signal = signal; resolve(); });
    });
  } finally {
    clearTimeout(watchdog); clearTimeout(forceKill); clearInterval(stackObserver);
    // The child owns the Vite server and all browsers. Do not leave descendants
    // running if the harness exits before it can execute its own teardown.
    killGroup('SIGKILL');
    if (stackTask) await stackTask.catch(error => nativeStack.errors.push(String(error)));
    process.off('SIGINT', onInt); process.off('SIGTERM', onTerm);
    result.elapsedMs = Date.now() - started;
  }
  return result;
}

async function verifyNativeWheelModel() {
  const scan = await import('./localization-browser-scroll.mjs');
  const { scrollMarkedGalaxyWithWheel } = await import('./localization-browser-native-scroll.mjs');
  const fixture = ({ height, contentHeight, width, clampAt = Infinity, obscured = false }) => {
    let offset = 0;
    const wheels = [], inspections = [];
    const node = { id: '', tagName: 'DIV', className: 'galaxy-scroll', isConnected: true,
      clientHeight: height, scrollHeight: contentHeight, clientWidth: width, scrollWidth: width,
      clientLeft: 0, clientTop: 0, getAttribute: () => 'scroll-13', closest: () => null,
      get scrollTop() { return offset; },
      set scrollTop(_value) { assert.fail('Galaxy native-wheel investigation must never invoke the DOM setter'); },
      getBoundingClientRect: () => ({ left: 0, top: 0, right: width, bottom: height, width, height }),
      contains: hit => hit === node };
    const document = { scrollingElement: {}, querySelector: () => node, elementFromPoint: () => obscured ? null : node };
    const evaluate = (fn, arg) => vm.runInNewContext('(' + fn.toString() + ')', {
      document, innerWidth: width, innerHeight: height,
    })(arg);
    const page = {
      evaluate: async (fn, arg) => evaluate(fn, arg),
      locator: () => ({ scrollIntoViewIfNeeded: async () => {} }),
      mouse: { move: async () => {}, wheel: async (_x, delta) => {
        wheels.push(delta); offset = Math.min(contentHeight - height, clampAt, Math.max(0, offset + delta));
      } },
      waitForFunction: async (fn, arg, options) => {
        assert.equal(options.timeout, 5000);
        assert.ok(evaluate(fn, arg), 'Native wheel target not reached');
      },
    };
    const area = { id: 'scroll-13', className: 'galaxy-scroll', height };
    const evidence = { view: 'galaxy', ...area };
    return { page, area, evidence, wheels, inspections, offset: () => offset };
  };
  for (const dimensions of [{ height: 713, contentHeight: 49493, width: 390 }, { height: 300, contentHeight: 49397, width: 844 }]) {
    const f = fixture(dimensions);
    const expected = scan.scrollScanPositions(dimensions.height, dimensions.contentHeight - dimensions.height);
    let captured = false;
    await scan.scanMarkedScrollArea({ page: f.page, area: f.area, evidence: f.evidence, moveScroll: scrollMarkedGalaxyWithWheel, onStep: () => {},
      inspect: async (index, top) => { assert.equal(f.offset(), top); f.inspections.push({ index, top }); },
      captureBottom: async () => { assert.equal(f.offset(), expected.at(-1)); captured = true; },
    });
    assert.deepEqual(f.inspections.map(item => item.top), expected);
    assert.equal(f.evidence.samples.length, expected.length);
    assert.equal(f.evidence.nativeWheel.samples.length, expected.length + 1);
    assert.ok(f.evidence.nativeWheel.samples.every(item => item.inputDispatched && item.readbackChecked));
    assert.equal(f.evidence.nativeWheel.touchGestureVerified, false);
    assert.equal(f.wheels.length, expected.length + 1);
    assert.equal(f.evidence.nativeWheel.samples.at(-1).reset, true);
    assert.equal(f.offset(), 0); assert.equal(captured, true);
    scan.requireCompletedScrollScan(f.evidence);
  }
  for (const options of [{ clampAt: 100 }, { obscured: true }]) {
    const f = fixture({ height: 300, contentHeight: 1000, width: 844, ...options });
    await assert.rejects(scan.scanMarkedScrollArea({ page: f.page, area: f.area, evidence: f.evidence, moveScroll: scrollMarkedGalaxyWithWheel,
      onStep: () => {}, inspect: async () => {}, captureBottom: async () => assert.fail('Failed native input cannot claim a bottom capture'),
    }), /Native wheel target not reached|Native wheel target is obscured/);
    assert.equal(f.evidence.completed, false);
    assert.equal(f.evidence.bottomCaptured, false);
    assert.equal(f.wheels.length, options.obscured ? 0 : 2, 'No fallback or retry is allowed');
  }
}

async function selfTest() {
  const originals = Object.fromEntries(Object.entries(targets).map(([key, relative]) => [key, fs.readFileSync(path.join(repository, relative), 'utf8')]));
  for (const mode of investigationModes) {
    const changed = investigationSources(originals, mode);
    assert.equal(changed.harness === originals.harness, mode === 'native-wheel');
    assert.equal(changed.scroll === originals.scroll, mode !== 'split-scroll');
    assert.equal(changed.diagnostic === originals.diagnostic, mode !== 'trace-no-stack');
    const restored = { ...changed };
    if (mode === 'trace-off') restored.harness = restored.harness.replace(
      "if (view === 'galaxy' && engine === 'chromium' && false /* investigation: trace-off */) {", traceBranch);
    if (mode !== 'native-wheel') restored.harness = restored.harness.replace(legacyFeature, nativeFeature);
    if (mode === 'trace-no-stack') restored.diagnostic = restored.diagnostic.replace("  'devtools.timeline',", traceStackCategory);
    if (mode === 'split-scroll') {
      restored.scroll = restored.scroll.replace(splitScroll, originalScroll);
      assert.ok(changed.scroll.includes('step(\'set-scroll-readback\', index, top)'));
    }
    assert.deepEqual(restored, originals, mode + ': every changed byte must be exactly reversible');
    for (const source of Object.values(changed)) execFileSync(process.execPath, ['--check', '--input-type=module'], { input: source });
  }
  await verifyNativeWheelModel();
  assert.throws(() => investigationSources(originals, 'skip-checks'), /Unknown/);
  assert.throws(() => investigationSources({ ...originals, scroll: '' }, 'baseline'), /exactly one/);
  assert.throws(() => investigationSources({ ...originals, harness: originals.harness + traceBranch }, 'trace-off'), /exactly one/);
  assert.throws(() => investigationSources({ ...originals, harness: originals.harness + nativeFeature }, 'baseline'), /exactly one/);
  console.log('Diagnostic transformations, exact reversal and original native-scroll model coverage pass; no browser or release matrix was run.');
}

export async function main() {
  const mode = process.env.CRYPTOID_SCROLL_INVESTIGATION_MODE;
  const profile = process.env.CRYPTOID_BROWSER_PROFILE;
  const sequence = process.env.CRYPTOID_SCROLL_INVESTIGATION_SEQUENCE || 'sk-only';
  assert.ok(investigationModes.includes(mode), 'Set CRYPTOID_SCROLL_INVESTIGATION_MODE to baseline, trace-off, trace-no-stack, split-scroll or native-wheel');
  assert.ok(investigationProfiles.includes(profile), 'The investigation requires portrait or landscape');
  assert.ok(investigationSequences.includes(sequence), 'The investigation sequence must be sk-only or all19');
  assert.ok([undefined, '0', '1'].includes(process.env.CRYPTOID_SCROLL_NATIVE_STACK), 'Native-stack observation must be 0 or 1');
  const childTimeoutMs = sequence === 'all19' ? 2700000 : 360000;
  const output = path.resolve(process.env.CRYPTOID_SCROLL_INVESTIGATION_OUTPUT
    || path.join(repository, 'localization-results/scroll-investigation', profile, mode));
  const childOutput = path.join(output, 'browser');
  fs.mkdirSync(childOutput, { recursive: true });
  const originals = Object.fromEntries(Object.entries(targets).map(([key, relative]) => [key, fs.readFileSync(path.join(repository, relative))]));
  const sources = Object.fromEntries(Object.entries(originals).map(([key, bytes]) => {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    assert.ok(Buffer.from(source).equals(bytes), `${key}: exact UTF-8 byte roundtrip is required`);
    assert.ok(git('show', `HEAD:${targets[key]}`).equals(bytes), `${key}: checkout differs from HEAD before investigation`);
    return [key, source];
  }));
  const experiment = investigationSources(sources, mode);
  const lifecycle = fs.readFileSync(path.join(frontend, 'scripts/localization-browser-lifecycle.mjs'));
  assert.ok(lifecycle.toString('utf8').includes('timeoutMs = 180000,'), 'Original 180 s host watchdog is required');
  const nativeModulePath = 'frontend/scripts/localization-browser-native-scroll.mjs';
  const nativeModule = fs.readFileSync(path.join(repository, nativeModulePath));
  assert.ok(git('show', `HEAD:${nativeModulePath}`).equals(nativeModule), 'Native scroll module differs from HEAD before investigation');
  const require = createRequire(import.meta.url);
  const playwright = require('playwright');
  const playwrightVersion = JSON.parse(fs.readFileSync(require.resolve('playwright/package.json'), 'utf8')).version;
  let browserVersion = null, browserVersionError = null;
  try { browserVersion = execFileSync(playwright.chromium.executablePath(), ['--version'], { timeout: 10000, encoding: 'utf8' }).trim(); }
  catch (error) { browserVersionError = String(error); }
  const evidence = { schemaVersion: 1, investigationOnly: true, releaseMatrixEvidence: false,
    fixtureOnly: true, productionPayments: false, productionDatabaseWrites: false,
    mode, profile, sequence, locale: sequence === 'sk-only' ? 'sk' : null,
    galaxyScrollMethod: mode === 'native-wheel' ? 'Playwright native mouse wheel with exact original position readback' : 'Original DOM scrollTop',
    touchGestureVerified: false,
    expectedCases: sequence === 'sk-only' ? 1 : 19,
    network: 'mainnet', engine: 'chromium', sourceCommit: git('rev-parse', 'HEAD').toString().trim(),
    githubSha: process.env.GITHUB_SHA || null, githubRunId: process.env.GITHUB_RUN_ID || null,
    startedAt: new Date().toISOString(), nodeVersion: process.version, playwrightVersion, browserVersion, browserVersionError,
    childTimeoutMs, originalScopeTimeoutMs: 180000,
    lifecycleSha256: sha256(lifecycle), nativeScrollModule: { path: nativeModulePath, sha256: sha256(nativeModule), changed: false },
    sources: {}, child: null, restoration: {}, errors: [], passed: false,
    nativeStack: { enabled: process.env.CRYPTOID_SCROLL_NATIVE_STACK === '1', diagnosticOnly: true,
      changesVerdict: false, thresholdMs: 5000, maxCaptureMs: 10000, maxCaptures: 2, maxBatchMs: 20000, noCoreDump: true,
      commandLinesSaved: false, environmentSaved: false, frameArgumentsSaved: false,
      attempted: false, mayPerturbRenderer: false, errors: [] } };
  const save = () => fs.writeFileSync(path.join(output, 'experiment.json'), JSON.stringify(evidence, null, 2) + '\n');
  for (const [key, relative] of Object.entries(targets)) {
    const originalDirectory = path.join(output, 'originals'), experimentDirectory = path.join(output, 'experiment-sources');
    fs.mkdirSync(originalDirectory, { recursive: true }); fs.mkdirSync(experimentDirectory, { recursive: true });
    fs.writeFileSync(path.join(originalDirectory, path.basename(relative)), originals[key]);
    fs.writeFileSync(path.join(experimentDirectory, path.basename(relative)), experiment[key]);
    evidence.sources[key] = { path: relative, originalSha256: sha256(originals[key]),
      experimentSha256: sha256(Buffer.from(experiment[key])), changed: experiment[key] !== sources[key] };
  }
  save();
  try {
    for (const [key, relative] of Object.entries(targets)) if (experiment[key] !== sources[key]) fs.writeFileSync(path.join(repository, relative), experiment[key]);
    const childEnvironment = { ...process.env,
      CRYPTOID_BROWSER_ENGINE: 'chromium', CRYPTOID_BROWSER_NETWORK: 'mainnet', CRYPTOID_BROWSER_PROFILE: profile,
      CRYPTOID_BROWSER_OUTPUT: childOutput,
    };
    if (sequence === 'sk-only') {
      childEnvironment.CRYPTOID_BROWSER_SMOKE = '1'; childEnvironment.CRYPTOID_BROWSER_SMOKE_LOCALE = 'sk';
    } else {
      delete childEnvironment.CRYPTOID_BROWSER_SMOKE; delete childEnvironment.CRYPTOID_BROWSER_SMOKE_LOCALE;
    }
    evidence.child = await runChild(childEnvironment, { timeoutMs: childTimeoutMs,
      nativeStack: evidence.nativeStack, directory: path.join(output, 'native-stack'), checkpoint: save,
    });
    evidence.passed = evidence.child.exitCode === 0 && !evidence.child.signal && !evidence.child.spawnError
      && !evidence.child.timedOut && !evidence.child.interruptedBy;
  } catch (error) { evidence.errors.push(String(error)); }
  finally {
    for (const [key, relative] of Object.entries(targets)) {
      try {
        const filename = path.join(repository, relative), current = fs.readFileSync(filename);
        const expected = Buffer.from(experiment[key]);
        if (!current.equals(expected)) evidence.errors.push(`${relative}: unexpected source mutation during investigation`);
        fs.writeFileSync(filename, originals[key]);
        const restored = fs.readFileSync(filename);
        evidence.restoration[key] = { restored: restored.equals(originals[key]), sha256: sha256(restored) };
        assert.ok(evidence.restoration[key].restored, `${relative}: restoration failed`);
      } catch (error) { evidence.errors.push(String(error)); }
    }
    if (!fs.readFileSync(path.join(frontend, 'scripts/localization-browser-lifecycle.mjs')).equals(lifecycle))
      evidence.errors.push('The lifecycle source changed during investigation');
    if (!fs.readFileSync(path.join(repository, nativeModulePath)).equals(nativeModule))
      evidence.errors.push('The unmodified native scroll module changed during investigation');
    if (evidence.errors.length) evidence.passed = false;
    evidence.completedAt = new Date().toISOString(); save();
  }
  // Retain a real harness failure as a failed CI job. No retry/continue-on-error
  // or diagnostic verdict can convert it into release evidence.
  process.exitCode = evidence.passed ? 0 : evidence.child?.exitCode || 1;
  console.log(JSON.stringify({ investigationOnly: true, mode, profile, sequence, child: evidence.child,
    restoration: evidence.restoration, errors: evidence.errors, passed: evidence.passed }));
  return evidence;
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) await selfTest();
  else await main();
}
