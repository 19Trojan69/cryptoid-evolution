import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { latestByProfile, selectReports } from './testnet-browser-reports.mjs';

const env = { GITHUB_RUN_ID: '88', GITHUB_RUN_ATTEMPT: '10', GITHUB_SHA: 'a'.repeat(40), CRYPTOID_BROWSER_NETWORK: 'testnet' };
const dims = { portrait: [390, 844], landscape: [844, 390], desktop: [1365, 900] };
const name = (engine, profile, attempt) => 'localization-browser-profile-result-' + engine + '-' + profile + '-run-88-attempt-' + attempt;
const first = ['chromium', 'webkit'].flatMap(engine => Object.keys(dims).map(profile => name(engine, profile, 1)));
const last = name('chromium', 'portrait', 10);
const names = [last, ...first, name('chromium', 'portrait', 9)];
const choose = a => latestByProfile(a, '88', '10');

test('partial Testnet reruns use attempt numbers, independently of ID, order or aggregate-only reruns', () => {
  for (const entries of [names, names.toReversed()]) {
    assert.equal(choose(entries).get('chromium-portrait').name, last);
    assert.equal(choose(entries).get('webkit-portrait').attempt, 1);
  }
  assert.equal(choose(first).size, 6);
});
test('reject missing, foreign, ambiguous, future and legacy inputs', () => {
  for (const files of [first.slice(1), names.concat(last), names.concat(last.replace('88', '99')),
    names.concat(last + '0'), names.concat('unscoped')]) assert.throws(() => choose(files));
});
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'testnet-matrix-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, 'all'), out = join(dir, 'selected');
  const put = (n, changes = {}) => {
    const [, engine, profile] = n.match(/result-(\w+)-(\w+)-run/);
    const [width, height] = dims[profile];
    const json = JSON.stringify({ engine, profileFilter: profile, profiles: [{viewport: {width, height}}],
      sourceCommit: env.GITHUB_SHA, network: 'testnet', mode: 'profile-matrix', passed: n !== last, ...changes });
    mkdirSync(join(src, n), {recursive: true});
    writeFileSync(join(src, n, 'results.json'), json);
    writeFileSync(join(src, n, 'results.sha256'), createHash('sha256').update(json).digest('hex') + '  results.json\n');
  };
  names.forEach(n => put(n));
  return { src, out, put };
}
test('a later failed retry stays failed and original files are untouched', t => {
  const { src, out } = fixture(t);
  assert.equal(selectReports(src, out, env).length, 6);
  const bytes = readFileSync(join(out, last.split('-run-')[0], 'results.json'));
  assert.deepEqual(bytes, readFileSync(join(src, last, 'results.json')));
  assert.equal(JSON.parse(bytes).passed, false);
});
test('never accept foreign commits, scopes, viewports, engines or corrupted checksums', t => {
  for (const change of [{sourceCommit: 'c'.repeat(40)}, {network: 'mainnet'}, {mode: 'smoke'}, {profiles: [{viewport:{width:1,height:1}}]},
    {engine:'webkit'}, {profileFilter:'desktop'}, null]) {
    const { src, out, put } = fixture(t);
    if (change) put(last, change);
    else writeFileSync(join(src, last, 'results.sha256'), '0'.repeat(64) + '  results.json\n');
    assert.throws(() => selectReports(src, out, env));
  }
});
