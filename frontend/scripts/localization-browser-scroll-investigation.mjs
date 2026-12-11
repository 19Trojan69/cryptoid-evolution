import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// This executable is an investigation wrapper, never a release-matrix gate.
// Each CI job owns its checkout. The original harness and its 180 s per-scope
// watchdog run unchanged apart from the one explicitly selected experiment.
const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repository = path.resolve(frontend, '..');
export const investigationModes = Object.freeze(['baseline', 'trace-off', 'split-scroll']);
export const investigationProfiles = Object.freeze(['portrait', 'landscape']);
const childTimeoutMs = 360000;
const targets = Object.freeze({
  harness: 'frontend/scripts/localization-browser.mjs',
  scroll: 'frontend/scripts/localization-browser-scroll.mjs',
});
const traceBranch = "if (view === 'galaxy' && engine === 'chromium') {";
const originalScroll = '    const actual = requireScrollReadback(await page.evaluate(readMarkedScroll, { id: area.id, top }), { id: area.id, top });';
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
  assert.ok(typeof originals.harness === 'string' && typeof originals.scroll === 'string', 'Two original UTF-8 sources are required');
  // Validate every mode against both known anchors, including the control.
  replaceOnce(originals.harness, traceBranch, traceBranch, 'Chromium diagnostic branch');
  replaceOnce(originals.scroll, originalScroll, originalScroll, 'Direct scroll/readback');
  if (mode === 'trace-off') return { harness: replaceOnce(originals.harness, traceBranch,
    "if (view === 'galaxy' && engine === 'chromium' && false /* investigation: trace-off */) {", 'Chromium diagnostic branch'),
  scroll: originals.scroll };
  if (mode === 'split-scroll') return { harness: originals.harness,
    scroll: replaceOnce(originals.scroll, originalScroll, splitScroll, 'Direct scroll/readback') };
  return { ...originals };
}

function git(...args) {
  return execFileSync('git', args, { cwd: repository, maxBuffer: 8 * 1024 * 1024 });
}

async function runChild(environment) {
  const started = Date.now();
  const result = { startedAt: new Date(started).toISOString(), elapsedMs: null, exitCode: null,
    signal: null, spawnError: null, timedOut: false, interruptedBy: null, terminationErrors: [] };
  let child, watchdog, forceKill;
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
    watchdog = setTimeout(() => { result.timedOut = true; terminate(); }, childTimeoutMs);
    await new Promise(resolve => {
      child.once('error', error => { result.spawnError = String(error); });
      child.once('close', (code, signal) => { result.exitCode = code; result.signal = signal; resolve(); });
    });
  } finally {
    clearTimeout(watchdog); clearTimeout(forceKill);
    // The child owns the Vite server and all browsers. Do not leave descendants
    // running if the harness exits before it can execute its own teardown.
    killGroup('SIGKILL');
    process.off('SIGINT', onInt); process.off('SIGTERM', onTerm);
    result.elapsedMs = Date.now() - started;
  }
  return result;
}

function selfTest() {
  const originals = Object.fromEntries(Object.entries(targets).map(([key, relative]) => [key, fs.readFileSync(path.join(repository, relative), 'utf8')]));
  for (const mode of investigationModes) {
    const changed = investigationSources(originals, mode);
    assert.equal(changed.harness === originals.harness, mode !== 'trace-off');
    assert.equal(changed.scroll === originals.scroll, mode !== 'split-scroll');
    if (mode === 'trace-off') assert.equal(changed.harness.replace(
      "if (view === 'galaxy' && engine === 'chromium' && false /* investigation: trace-off */) {", traceBranch), originals.harness);
    if (mode === 'split-scroll') {
      assert.equal(changed.scroll.replace(splitScroll, originalScroll), originals.scroll);
      assert.ok(changed.scroll.includes('step(\'set-scroll-readback\', index, top)'));
      // Parse the entire generated module without executing its imports.
      execFileSync(process.execPath, ['--check', '--input-type=module'], { input: changed.scroll });
    }
  }
  assert.throws(() => investigationSources(originals, 'skip-checks'), /Unknown/);
  assert.throws(() => investigationSources({ ...originals, scroll: '' }, 'baseline'), /exactly one/);
  assert.throws(() => investigationSources({ ...originals, harness: originals.harness + traceBranch }, 'trace-off'), /exactly one/);
  console.log('Scroll investigation transformations and exact reversibility pass; no browser or release matrix was run.');
}

export async function main() {
  const mode = process.env.CRYPTOID_SCROLL_INVESTIGATION_MODE;
  const profile = process.env.CRYPTOID_BROWSER_PROFILE;
  assert.ok(investigationModes.includes(mode), 'Set CRYPTOID_SCROLL_INVESTIGATION_MODE to baseline, trace-off or split-scroll');
  assert.ok(investigationProfiles.includes(profile), 'The investigation requires portrait or landscape');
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
  const require = createRequire(import.meta.url);
  const playwright = require('playwright');
  const playwrightVersion = JSON.parse(fs.readFileSync(require.resolve('playwright/package.json'), 'utf8')).version;
  let browserVersion = null, browserVersionError = null;
  try { browserVersion = execFileSync(playwright.chromium.executablePath(), ['--version'], { timeout: 10000, encoding: 'utf8' }).trim(); }
  catch (error) { browserVersionError = String(error); }
  const evidence = { schemaVersion: 1, investigationOnly: true, releaseMatrixEvidence: false,
    fixtureOnly: true, productionPayments: false, productionDatabaseWrites: false,
    mode, profile, locale: 'sk', network: 'mainnet', engine: 'chromium', sourceCommit: git('rev-parse', 'HEAD').toString().trim(),
    githubSha: process.env.GITHUB_SHA || null, githubRunId: process.env.GITHUB_RUN_ID || null,
    startedAt: new Date().toISOString(), nodeVersion: process.version, playwrightVersion, browserVersion, browserVersionError,
    childTimeoutMs, originalScopeTimeoutMs: 180000,
    lifecycleSha256: sha256(lifecycle), sources: {}, child: null, restoration: {}, errors: [], passed: false };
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
    evidence.child = await runChild({ ...process.env,
      CRYPTOID_BROWSER_ENGINE: 'chromium', CRYPTOID_BROWSER_NETWORK: 'mainnet', CRYPTOID_BROWSER_PROFILE: profile,
      CRYPTOID_BROWSER_SMOKE: '1', CRYPTOID_BROWSER_SMOKE_LOCALE: 'sk', CRYPTOID_BROWSER_OUTPUT: childOutput,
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
    if (evidence.errors.length) evidence.passed = false;
    evidence.completedAt = new Date().toISOString(); save();
  }
  // Retain a real harness failure as a failed CI job. No retry/continue-on-error
  // or diagnostic verdict can convert it into release evidence.
  process.exitCode = evidence.passed ? 0 : evidence.child?.exitCode || 1;
  console.log(JSON.stringify({ investigationOnly: true, mode, profile, child: evidence.child,
    restoration: evidence.restoration, errors: evidence.errors, passed: evidence.passed }));
  return evidence;
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) selfTest();
  else await main();
}
