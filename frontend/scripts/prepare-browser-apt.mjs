import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Playwright's Ubuntu dependencies do not use this optional runner-image feed.
// Match only the failing feed; Ubuntu repositories and other Microsoft feeds stay.
const unusedFeed = /^https:\/\/packages\.microsoft\.com\/ubuntu\/24\.04\/prod\/?$/;
const marker = '# Disabled unused Microsoft feed for Cryptoid browser CI: ';
const lineBody = line => line.replace(/\r?\n$/, '');
const linesOf = text => text.match(/[^\n]*(?:\n|$)/g).filter(Boolean);

function rewriteLegacy(text) {
  let disabledEntries = 0;
  const content = linesOf(text).map(line => {
    const body = lineBody(line);
    if (/^\s*#/.test(body)) return line;
    const source = body.replace(/[ \t]+#.*$/, '');
    const match = source.match(/^[ \t]*deb(?:-src)?[ \t]+(?:\[[^\]\r\n]*\][ \t]+)?(\S+)(?:[ \t]+(.*))?$/);
    if (!match || !unusedFeed.test(match[1])) return line;
    if (/\b[a-z][a-z\d+.-]*:\/\//i.test(match[2] ?? ''))
      throw Error('Ambiguous mixed URIs in Microsoft legacy APT source');
    disabledEntries++;
    return marker + line;
  }).join('');
  return { content, disabledEntries };
}

function rewriteStanza(lines) {
  const fields = new Map();
  let current, malformed = false;
  for (const [index, line] of lines.entries()) {
    const body = lineBody(line);
    if (/^[ \t]*#/.test(body)) continue;
    const field = body.match(/^([A-Za-z][A-Za-z\d-]*):[ \t]*(.*)$/);
    if (field) {
      current = { index, value: field[2], continued: false };
      const key = field[1].toLowerCase();
      fields.set(key, [...(fields.get(key) ?? []), current]);
    } else if (/^[ \t]+\S/.test(body) && current) { current.value += ' ' + body.trim(); current.continued = true; }
    else { current = undefined; malformed = true; }
  }
  const uriFields = fields.get('uris') ?? [];
  const uris = uriFields.flatMap(field => field.value.trim().split(/\s+/));
  if (!uris.some(uri => unusedFeed.test(uri))) return { content: lines.join(''), disabledEntries: 0 };
  if (malformed) throw Error('Malformed Microsoft Deb822 APT stanza');
  if (uriFields.length !== 1 || uris.length !== 1)
    throw Error('Ambiguous mixed or repeated URIs in Microsoft Deb822 APT source');
  const enabled = fields.get('enabled') ?? [];
  if (enabled.length > 1 || enabled.some(field => field.continued || !/^(?:yes|no)$/i.test(field.value.trim())))
    throw Error('Ambiguous Enabled field in Microsoft Deb822 APT source');
  if (enabled[0]?.value.trim().toLowerCase() === 'no')
    return { content: lines.join(''), disabledEntries: 0 };
  const rewritten = [...lines];
  if (enabled.length) {
    const index = enabled[0].index;
    rewritten[index] = rewritten[index].replace(/^([A-Za-z][A-Za-z\d-]*:[ \t]*)[^\r\n]*/, '$1no');
  } else {
    const newline = lines.find(line => line.endsWith('\n'))?.endsWith('\r\n') ? '\r\n' : '\n';
    const finalNewline = rewritten.at(-1)?.endsWith('\n');
    if (!finalNewline) rewritten[rewritten.length - 1] += newline;
    rewritten.push('Enabled: no' + (finalNewline ? newline : ''));
  }
  return { content: rewritten.join(''), disabledEntries: 1 };
}

function rewriteDeb822(text) {
  let stanza = [], content = '', disabledEntries = 0;
  const flush = () => {
    if (!stanza.length) return;
    const result = rewriteStanza(stanza);
    content += result.content; disabledEntries += result.disabledEntries; stanza = [];
  };
  for (const line of linesOf(text)) {
    if (/^[ \t]*$/.test(lineBody(line))) { flush(); content += line; }
    else stanza.push(line);
  }
  flush();
  return { content, disabledEntries };
}

export function rewriteBrowserAptSource(filename, text) {
  if (filename.endsWith('.list')) return rewriteLegacy(text);
  if (filename.endsWith('.sources')) return rewriteDeb822(text);
  return { content: text, disabledEntries: 0 };
}

/** System-source writes are restricted to the explicitly selected ephemeral CI runner. */
export function requireRunnerAptDirectory(directory, environment = process.env) {
  if (directory === '/etc' || directory.startsWith('/etc/')) {
    if (directory !== '/etc/apt/sources.list.d' || environment.GITHUB_ACTIONS !== 'true'
      || environment.RUNNER_ENVIRONMENT !== 'github-hosted')
      throw Error('System APT source preparation is restricted to the GitHub-hosted CI source directory');
  }
}

/** Plan every file before writing any, so an ambiguous stanza cannot partially apply. */
export function prepareBrowserAptSources(sourcesDirectory) {
  const directory = fs.realpathSync(path.resolve(sourcesDirectory));
  requireRunnerAptDirectory(directory);
  const planned = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!/\.(?:list|sources)$/.test(entry.name)) continue;
    if (!entry.isFile()) throw Error('APT source must be a regular file: ' + entry.name);
    const filename = path.join(directory, entry.name), bytes = fs.readFileSync(filename);
    const text = bytes.toString('utf8');
    if (!Buffer.from(text).equals(bytes)) throw Error('APT source is not valid UTF-8: ' + entry.name);
    const result = rewriteBrowserAptSource(entry.name, text);
    planned.push({ filename, name: entry.name, original: text, ...result });
  }
  for (const item of planned) if (item.content !== item.original) fs.writeFileSync(item.filename, item.content);
  return { sourcesDirectory: directory, inspected: planned.length,
    changed: planned.filter(item => item.content !== item.original).map(item => item.name),
    disabledEntries: planned.reduce((sum, item) => sum + item.disabledEntries, 0) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 4 || process.argv[2] !== '--sources-directory' || !path.isAbsolute(process.argv[3]))
      throw Error('Usage: node prepare-browser-apt.mjs --sources-directory /absolute/runner/sources.list.d');
    console.log(JSON.stringify(prepareBrowserAptSources(process.argv[3])));
  } catch (error) { console.error(String(error)); process.exitCode = 1; }
}
