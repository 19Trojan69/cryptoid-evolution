import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const dimensions = { portrait: [390, 844], landscape: [844, 390], desktop: [1365, 900] };
const prefix = 'localization-browser-profile-result-';
const format = /^localization-browser-profile-result-(chromium|webkit)-(portrait|landscape|desktop)-run-([1-9]\d*)-attempt-([1-9]\d*)$/;
const digest = data => createHash('sha256').update(data).digest('hex');

// A partial rerun produces only the failed profiles. Select per profile, before
// checking the outcome. Never fall back to a passing file after a later failure.
export function latestByProfile(names, run, attempt) {
  assert.match(run, /^[1-9]\d*$/);
  assert.match(attempt, /^[1-9]\d*$/);
  const selected = new Map(), seen = new Set();
  for (const name of names) {
    const match = format.exec(name);
    assert.ok(match, 'Unscoped profile artifact');
    const [, engine, profile, id, index] = match;
    assert.equal(id, run, 'Foreign workflow run');
    assert.ok(Number.isSafeInteger(+index) && +index <= +attempt, 'Unexpected attempt number');
    assert.ok(!seen.has(name), 'Duplicate attempt');
    seen.add(name);
    const key = engine + '-' + profile;
    if (!selected.has(key) || selected.get(key).attempt < +index)
      selected.set(key, { name, engine, profile, attempt: +index });
  }
  assert.equal(selected.size, 6, 'Six distinct profiles required');
  return selected;
}

export function selectReports(source, output, env) {
  const { GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt, GITHUB_SHA: commit } = env;
  assert.equal(env.CRYPTOID_BROWSER_NETWORK, 'testnet');
  assert.match(commit, /^[a-f0-9]{40}$/);
  const selected = latestByProfile(readdirSync(source), run, attempt);
  const manifest = [];
  for (const [key, { name, engine, profile, attempt: index }] of selected) {
    const bytes = readFileSync(join(source, name, 'results.json'));
    const sha256 = digest(bytes);
    assert.equal(readFileSync(join(source, name, 'results.sha256'), 'utf8').trim(), sha256 + '  results.json');
    const report = JSON.parse(bytes);
    assert.equal(report.sourceCommit, commit);
    assert.equal(report.network, 'testnet');
    assert.equal(report.mode, 'profile-matrix');
    assert.equal(report.engine, engine);
    assert.equal(report.profileFilter, profile);
    const { width, height } = report.profiles[0].viewport;
    assert.deepEqual([width, height], dimensions[profile]);
    const dir = join(output, prefix + key);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'results.json'), bytes, { flag: 'wx' });
    manifest.push({ run, attempt: index, commit, engine, profile, width, height, startedAt: report.startedAt, sha256 });
  }
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = selectReports(process.argv[2], process.argv[3], process.env);
  console.log(JSON.stringify(manifest));
  writeFileSync(process.argv[4], JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
}
