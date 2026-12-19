import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepareBrowserAptSources, rewriteBrowserAptSource, requireRunnerAptDirectory } from './prepare-browser-apt.mjs';

const feed = 'https://packages.microsoft.com/ubuntu/24.04/prod';
const ubuntu = 'deb http://archive.ubuntu.com/ubuntu noble main restricted\n';
const source = uri => `Types: deb\nURIs: ${uri}\nSuites: noble\nComponents: main\n`;
const helper = fileURLToPath(new URL('./prepare-browser-apt.mjs', import.meta.url));
const temporary = run => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptoid-browser-apt-'));
  try { return run(directory); } finally { fs.rmSync(directory, { recursive: true, force: true }); }
};

test('legacy source preparation preserves Ubuntu and comments byte for byte', () => {
  const comment = '# Keep Ubuntu and this note about ' + feed + '\n';
  const microsoft = `deb [arch=amd64 signed-by=/usr/share/keyrings/microsoft-prod.gpg] ${feed} noble main # optional feed\n`;
  const result = rewriteBrowserAptSource('microsoft-prod.list', comment + ubuntu + microsoft);
  assert.equal(result.disabledEntries, 1);
  assert.equal(result.content, comment + ubuntu + '# Disabled unused Microsoft feed for Cryptoid browser CI: ' + microsoft);
  assert.deepEqual(rewriteBrowserAptSource('microsoft-prod.list', result.content), { content: result.content, disabledEntries: 0 });
});

test('legacy deb-src, optional trailing slash, CRLF, and a missing final newline are preserved', () => {
  const input = `# existing\r\ndeb-src ${feed}/ noble main`;
  const result = rewriteBrowserAptSource('source.list', input);
  assert.equal(result.content, '# existing\r\n# Disabled unused Microsoft feed for Cryptoid browser CI: deb-src ' + feed + '/ noble main');
  assert.equal(result.disabledEntries, 1);
});

for (const uri of ['http://packages.microsoft.com/ubuntu/24.04/prod', 'https://packages.microsoft.com/repos/code',
  'https://packages.microsoft.com/ubuntu/22.04/prod', feed + '/extra', feed + '?x=1', feed + '#fragment',
  'https://packages.microsoft.com.evil.test/ubuntu/24.04/prod', 'https://other.test/ubuntu/24.04/prod',
  'https://user@packages.microsoft.com/ubuntu/24.04/prod', 'https://packages.microsoft.com:444/ubuntu/24.04/prod']) {
  test(`only the exact unused host/path is disabled: ${uri}`, () => {
    for (const [name, text] of [['unchanged.list', `deb ${uri} noble main\n`], ['unchanged.sources', source(uri)]])
      assert.deepEqual(rewriteBrowserAptSource(name, text), { content: text, disabledEntries: 0 });
  });
}

test('Deb822 disables only its standalone Microsoft stanza and retains Ubuntu paragraphs and comments', () => {
  const before = '# Ubuntu retained\n' + source('http://archive.ubuntu.com/ubuntu');
  const middle = '# Microsoft optional\n' + source(feed);
  const after = '# Security retained\n' + source('http://security.ubuntu.com/ubuntu');
  const input = before + '\n' + middle + '\n' + after;
  const result = rewriteBrowserAptSource('runner.sources', input);
  assert.equal(result.content, before + '\n' + middle + 'Enabled: no\n\n' + after);
  assert.equal(result.disabledEntries, 1);
  assert.deepEqual(rewriteBrowserAptSource('runner.sources', result.content), { content: result.content, disabledEntries: 0 });
});

test('Deb822 existing Enabled yes is changed in place without rewriting comments or keys', () => {
  const input = source(feed) + '# Existing comment\neNaBlEd:   yes\n';
  const result = rewriteBrowserAptSource('runner.sources', input);
  assert.equal(result.content, source(feed) + '# Existing comment\neNaBlEd:   no\n');
  assert.equal(result.disabledEntries, 1);
  const disabled = source(feed) + 'Enabled: no\n';
  assert.deepEqual(rewriteBrowserAptSource('runner.sources', disabled), { content: disabled, disabledEntries: 0 });
});

test('Deb822 accepts a single URI continuation and preserves CRLF and no final newline', () => {
  const input = `Types: deb\r\nURIs:\r\n ${feed}\r\nSuites: noble\r\nComponents: main`;
  const result = rewriteBrowserAptSource('runner.sources', input);
  assert.equal(result.content, input + '\r\nEnabled: no');
  assert.equal(result.disabledEntries, 1);
});

for (const content of [source(`${feed} http://archive.ubuntu.com/ubuntu`),
  source(feed).replace(`URIs: ${feed}`, `URIs: ${feed}\n http://archive.ubuntu.com/ubuntu`),
  source(feed) + 'URIs: http://archive.ubuntu.com/ubuntu\n', source(feed) + 'Enabled: yes\nEnabled: no\n',
  source(feed) + 'Enabled: maybe\n', source(feed) + 'Enabled:\n yes\n',
  source(feed) + 'malformed stanza line\n']) {
  test('ambiguous Deb822 Microsoft stanzas fail closed', () => {
    assert.throws(() => rewriteBrowserAptSource('ambiguous.sources', content), /Ambiguous|Malformed/);
  });
}

test('a legacy line containing multiple active URIs fails closed', () => {
  assert.throws(() => rewriteBrowserAptSource('ambiguous.list', `deb ${feed} noble main http://archive.ubuntu.com/ubuntu\n`), /mixed URIs/);
});

test('all files are planned before any write, and ambiguous mixed sources preserve every file', () => temporary(directory => {
  const first = path.join(directory, '001-microsoft.list'), last = path.join(directory, '999-mixed.sources');
  const good = `deb ${feed} noble main\n`, bad = source(`${feed} http://archive.ubuntu.com/ubuntu`);
  fs.writeFileSync(first, good); fs.writeFileSync(last, bad);
  assert.throws(() => prepareBrowserAptSources(directory), /Ambiguous/);
  assert.equal(fs.readFileSync(first, 'utf8'), good);
  assert.equal(fs.readFileSync(last, 'utf8'), bad);
}));

test('actual temporary file preparation is idempotent, retains permissions, and ignores backup files', () => temporary(directory => {
  const target = path.join(directory, 'microsoft-prod.list'), retained = path.join(directory, 'ubuntu.sources');
  fs.writeFileSync(target, `deb ${feed} noble main\n`, { mode: 0o640 });
  fs.writeFileSync(retained, source('http://archive.ubuntu.com/ubuntu'));
  fs.writeFileSync(path.join(directory, 'backup.list.save'), `deb ${feed} noble main\n`);
  const before = fs.readFileSync(retained);
  assert.deepEqual(prepareBrowserAptSources(directory), { sourcesDirectory: directory, inspected: 2,
    changed: ['microsoft-prod.list'], disabledEntries: 1 });
  assert.equal(fs.statSync(target).mode & 0o777, 0o640);
  assert.deepEqual(fs.readFileSync(retained), before);
  assert.deepEqual(prepareBrowserAptSources(directory).changed, []);
  assert.equal(fs.readFileSync(path.join(directory, 'backup.list.save'), 'utf8'), `deb ${feed} noble main\n`);
}));

test('symlink sources are rejected without modifying their target', () => temporary(directory => {
  const original = path.join(directory, 'original'); fs.writeFileSync(original, ubuntu);
  fs.symlinkSync(original, path.join(directory, 'linked.list'));
  assert.throws(() => prepareBrowserAptSources(directory), /regular file/);
  assert.equal(fs.readFileSync(original, 'utf8'), ubuntu);
}));

test('directory aliases use the canonical temporary directory and preserve unrelated sources', () => temporary(directory => {
  const canonical = path.join(directory, 'sources'), alias = path.join(directory, 'alias');
  fs.mkdirSync(canonical); fs.symlinkSync(canonical, alias);
  fs.writeFileSync(path.join(canonical, 'microsoft.list'), `deb ${feed} noble main\n`);
  const retained = source('http://archive.ubuntu.com/ubuntu');
  fs.writeFileSync(path.join(canonical, 'ubuntu.sources'), retained);
  const result = prepareBrowserAptSources(alias);
  assert.equal(result.sourcesDirectory, fs.realpathSync(canonical));
  assert.deepEqual(result.changed, ['microsoft.list']);
  assert.equal(fs.readFileSync(path.join(canonical, 'ubuntu.sources'), 'utf8'), retained);
  assert.deepEqual(prepareBrowserAptSources(alias).changed, []);
}));

test('CLI requires an explicit absolute directory and operates only on the supplied temporary fixture', () => temporary(directory => {
  const missing = spawnSync(process.execPath, [helper], { encoding: 'utf8' });
  assert.equal(missing.status, 1); assert.match(missing.stderr, /Usage:/);
  const relative = spawnSync(process.execPath, [helper, '--sources-directory', '.'], { encoding: 'utf8' });
  assert.equal(relative.status, 1);
  fs.writeFileSync(path.join(directory, 'optional.list'), `deb ${feed} noble main\n`);
  const result = spawnSync(process.execPath, [helper, '--sources-directory', directory], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).changed, ['optional.list']);
}));

test('system directory authorization is checked without accessing system files', () => {
  for (const environment of [{}, { GITHUB_ACTIONS: 'true' },
    { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted' },
    { GITHUB_ACTIONS: 'false', RUNNER_ENVIRONMENT: 'github-hosted' }])
    assert.throws(() => requireRunnerAptDirectory('/etc/apt/sources.list.d', environment), /restricted/);
  const hosted = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' };
  assert.doesNotThrow(() => requireRunnerAptDirectory('/etc/apt/sources.list.d', hosted));
  assert.throws(() => requireRunnerAptDirectory('/etc/apt/other', hosted), /restricted/);
  assert.throws(() => requireRunnerAptDirectory('/etc', hosted), /restricted/);
  assert.doesNotThrow(() => requireRunnerAptDirectory('/tmp/fixture', {}));
});

test('all six browser workflows test and prepare ephemeral runner sources before the real dependency install', () => {
  for (const name of ['cryptoid-localization', 'slate-block01-playback', 'slate-block02-playback', 'slate-block03-playback', 'slate-block04-playback', 'slate-block05-playback']) {
    const workflow = fs.readFileSync(new URL(`../../.github/workflows/${name}.yml`, import.meta.url), 'utf8');
    const checks = workflow.indexOf('node --test scripts/prepare-browser-apt.test.mjs');
    const preparation = workflow.indexOf('sudo --preserve-env=GITHUB_ACTIONS,RUNNER_ENVIRONMENT "$(command -v node)" scripts/prepare-browser-apt.mjs --sources-directory /etc/apt/sources.list.d');
    const install = workflow.indexOf('npx playwright install --with-deps');
    assert.ok(checks >= 0 && checks < preparation && preparation < install, name);
    if (name !== 'cryptoid-localization') assert.match(workflow, /'frontend\/scripts\/prepare-browser-apt\*'/);
    assert.doesNotMatch(workflow, /(?:apt-get|playwright install|prepare-browser-apt\.mjs)[^\n]*\|\|\s*true/);
  }
});
