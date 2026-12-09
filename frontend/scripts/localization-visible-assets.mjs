/**
 * Visible copy outside JSX. Only display-bearing CSS declarations, HTML/SVG
 * nodes and accessibility attributes are selected; paths, element IDs, scripts
 * and arbitrary data attributes are never treated as prose.
 *
 * PostCSS is resolved from Vite's declared dependency, not an optional parser.
 * The small markup tokenizer preserves source offsets and quoted attributes;
 * script/style bodies are parsed in their own language, never as HTML copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const requireVite = createRequire(import.meta.resolve('vite/package.json'));
const postcss = requireVite('postcss');

export const visibleAttributeNames = new Set(['title', 'alt', 'placeholder', 'aria-label', 'aria-description', 'aria-placeholder', 'aria-valuetext']);
export const visibleAssetIdentityExceptions = [
  { source: 'Cryptoid Evolution', reason: 'Official game brand; exact spelling only.' },
  { source: 'CRYPTOID EVOLUTION', reason: 'Official game wordmark; exact spelling only.' },
  { source: 'Trojan Wolf Games', reason: 'Official studio brand; exact spelling only.' },
  { source: 'Pi Network', reason: 'Official network brand; exact spelling only.' },
  { source: 's', reason: 'International SI symbol for seconds; exact unit only, never a sentence.' },
  { source: '{value0} · {value1}s', file: 'pages/GamePage.tsx', sink: 'jsx', reason: 'Already-localized equipment name and numeric duration followed by the international SI second symbol.' },
  { source: '{value0} {value1} s', file: 'pages/MissionPowerDock.tsx', sink: 'jsx', reason: 'Already-localized power name and numeric duration followed by the international SI second symbol.' },
  { source: 'B-{value0}', file: 'pages/Collection.tsx', sink: 'jsx', reason: 'Existing boss-card identifier, not a descriptive label.' },
  { source: 'P-{value0}/{value1}', file: 'pages/Collection.tsx', sink: 'jsx', reason: 'Existing player-ship card identifier, not a descriptive label.' },
  { source: '{value0} {value1} NFT', file: 'pages/ShipSelectionPanel.tsx', sink: 'jsx', reason: 'Localized unlock text plus existing NFT count and technical NFT abbreviation.' },
  { source: '{value0} · {value1} · {value2} π', file: 'pages/WeaponPurchase.tsx', sink: 'jsx', reason: 'Three separately localized or numeric values separated by punctuation and the Pi currency symbol.' },
  { source: 'CRYPTOID EVOLUTION · {value0}', file: 'pages/collectionExport.ts', sink: 'canvas', reason: 'Export masthead contains only the official game brand and the existing card serial; no descriptive copy.' },
];
export const isVisibleAssetIdentity = (source, file, sink) => visibleAssetIdentityExceptions.find(entry => entry.source === source
  && (!entry.file || entry.file === file) && (!entry.sink || entry.sink === sink))
  ?? (/^(?:https?:\/\/|mailto:)[^\s<>]+$/u.test(source) || /^[\w.+-]+@[\w.-]+\.[A-Za-z]+$/u.test(source)
    ? { source, reason: 'Complete literal web/email address; the label around an address remains translatable.' } : undefined);
const normal = value => value.replace(/\s+/gu, ' ').trim();
export const hasVisibleLetters = value => /\p{L}/u.test(value.replace(/\{[A-Za-z_][\w]*\}/gu, ''));
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', times: '×', middot: '·', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
export const decodeMarkupEntities = value => value.replace(/&(#x[\da-f]+|#\d+|[a-z][\da-z]+);/giu, (match, name) => {
  if (!name.startsWith('#')) return entities[name.toLowerCase()] ?? match;
  const point = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : '\ufffd';
});
const cssString = value => value.replace(/\\([\da-f]{1,6})(?:\r\n|[\n\r\t\f ])?|\\(?:\r\n|[\n\r\f])|\\(.)/giu,
  (_, hex, escaped) => hex ? String.fromCodePoint(Math.min(parseInt(hex, 16) || 0xfffd, 0x10ffff)) : escaped ?? '');

/** CSS strings are only display copy when reached by a content declaration. */
export function collectCssVisibleCopy(text, file, { offset = 0, original = text, requiredVariables = [] } = {}) {
  const entries = [], errors = [], attributes = new Set(), variables = new Set();
  const line = position => original.slice(0, offset + position).split('\n').length;
  let ast;
  try { ast = postcss.parse(text, { from: file }); }
  catch (cause) { return { entries, errors: [{ type: 'visible-css-parse', file, message: cause.reason ?? cause.message }], attributes: [], variables: [] }; }
  const properties = new Map();
  ast.walkDecls(declaration => {
    if (declaration.prop.startsWith('--')) {
      const values = properties.get(declaration.prop) ?? []; values.push(declaration); properties.set(declaration.prop, values);
    }
  });
  const inspect = (value, declaration, seen = new Set()) => {
    // Function nesting is tracked so a URL's quoted filename cannot become UI copy.
    const functions = [];
    for (let i = 0; i < value.length;) {
      if (value.startsWith('/*', i)) { const end = value.indexOf('*/', i + 2); i = end < 0 ? value.length : end + 2; continue; }
      const rest = value.slice(i), fn = /^([\w-]+)\s*\(/u.exec(rest);
      if (fn) {
        functions.push(fn[1].toLowerCase()); i += fn[0].length;
        if (fn[1].toLowerCase() === 'attr') { const attr = /^[\w:-]+/u.exec(value.slice(i).trimStart()); if (attr) attributes.add(attr[0]); }
        if (fn[1].toLowerCase() === 'var') {
          const variable = /^--[\w-]+/u.exec(value.slice(i).trimStart())?.[0];
          if (variable) {
            variables.add(variable);
            if (seen.has(variable)) errors.push({ type: 'visible-css-variable-cycle', file, source: variable, line: line(declaration.source.start.offset) });
            else for (const definition of properties.get(variable) ?? []) inspect(definition.value, definition, new Set(seen).add(variable));
          }
        }
        continue;
      }
      if (value[i] === ')') { functions.pop(); i++; continue; }
      if (value[i] === '"' || value[i] === "'") {
        const quote = value[i++], start = i;
        while (i < value.length) { if (value[i] === '\\') { i += 2; continue; } if (value[i] === quote) break; i++; }
        const source = cssString(value.slice(start, i)); i++;
        if (!functions.includes('url') && hasVisibleLetters(source)) entries.push({ source, file, line: line(declaration.source.start.offset), sink: 'css-content', localized: false });
      } else i++;
    }
  };
  ast.walkDecls(/^content$/i, declaration => inspect(declaration.value, declaration));
  for (const variable of requiredVariables) for (const declaration of properties.get(variable) ?? []) inspect(declaration.value, declaration, new Set([variable]));
  return { entries, errors, attributes: [...attributes], variables: [...variables] };
}

const voidTags = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
/** Offset-preserving HTML/SVG tokenizer, including raw script/style text. */
export function tokenizeVisibleMarkup(text) {
  const root = { tag: '#root', attrs: {}, children: [], start: 0 }, stack = [root];
  const attrPattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/gu;
  let i = 0;
  while (i < text.length) {
    const parent = stack.at(-1);
    if (text.startsWith('<!--', i)) { const end = text.indexOf('-->', i + 4); i = end < 0 ? text.length : end + 3; continue; }
    if (text.startsWith('<![CDATA[', i)) { const end = text.indexOf(']]>', i + 9), stop = end < 0 ? text.length : end; parent.children.push({ tag: '#text', text: text.slice(i + 9, stop), start: i + 9 }); i = stop + 3; continue; }
    if (text[i] !== '<' || !/^<\/?[A-Za-z!]/u.test(text.slice(i))) {
      const next = text.indexOf('<', i + 1), end = next < 0 ? text.length : next;
      parent.children.push({ tag: '#text', text: decodeMarkupEntities(text.slice(i, end)), start: i }); i = end; continue;
    }
    let end = i + 1, quote;
    while (end < text.length) { const ch = text[end]; if (quote) { if (ch === quote) quote = undefined; } else if (ch === '"' || ch === "'") quote = ch; else if (ch === '>') break; end++; }
    const token = text.slice(i, end + 1), name = /^<\/?([A-Za-z][\w:-]*)/u.exec(token)?.[1]?.toLowerCase();
    if (!name) { i = end + 1; continue; }
    if (token.startsWith('</')) {
      const index = stack.findLastIndex(node => node.tag === name); if (index > 0) stack.length = index;
      i = end + 1; continue;
    }
    if (['option','li','p'].includes(name) && stack.at(-1).tag === name) stack.pop();
    const attrs = {}, attrsText = token.slice(/^<[A-Za-z][\w:-]*/u.exec(token)[0].length, -1).replace(/\/$/u, '');
    for (const match of attrsText.matchAll(attrPattern)) attrs[match[1].toLowerCase()] = decodeMarkupEntities(match[2] ?? match[3] ?? match[4] ?? '');
    const node = { tag: name, attrs, children: [], start: i, contentStart: end + 1 }; stack.at(-1).children.push(node); i = end + 1;
    if (name === 'script' || name === 'style') {
      const closing = new RegExp(`</${name}\\s*>`, 'ig'); closing.lastIndex = i; const match = closing.exec(text), stop = match?.index ?? text.length;
      node.raw = text.slice(i, stop); i = match ? closing.lastIndex : text.length;
    } else if (!voidTags.has(name) && !/\/\s*>$/u.test(token)) stack.push(node);
  }
  return root;
}

export function collectMarkupVisibleCopy(text, file, { inspect, locales = [], contentAttributes = [] } = {}) {
  const entries = [], errors = [], scripts = [], attributes = new Set(), variables = new Set(), staticGroups = new Map(), styleBlocks = [];
  const line = position => text.slice(0, position).split('\n').length;
  const add = (source, node, sink, localized, extra = {}) => {
    source = normal(source);
    if (hasVisibleLetters(source)) entries.push({ source, file, line: line(node.start), sink, localized, ...extra });
  };
  const textContent = node => node.tag === '#text' ? node.text : (node.children ?? []).map(textContent).join('');
  const parameterValues = node => {
    const raw = node.attrs['data-i18n-params'];
    if (raw === undefined) return {};
    try { const value = JSON.parse(raw); if (!value || Array.isArray(value) || typeof value !== 'object' || Object.values(value).some(item => !['string','number'].includes(typeof item))) throw Error('Expected string/number object'); return value; }
    catch { errors.push({ type: 'visible-html-parameters', file, line: line(node.start), message: 'data-i18n-params must be a JSON object of string/number parameters.' }); return {}; }
  };
  const checkFallback = (source, fallback, node, params) => {
    const required = [...source.matchAll(/\{([A-Za-z_]\w*)\}/gu)].map(match => match[1]);
    if (JSON.stringify([...new Set(required)].sort()) !== JSON.stringify(Object.keys(params).sort())) errors.push({ type: 'visible-html-placeholder-contract', file, line: line(node.start), source, required: [...new Set(required)], provided: Object.keys(params) });
    const expected = source.replace(/\{([A-Za-z_]\w*)\}/gu, (match, key) => Object.hasOwn(params, key) ? String(params[key]) : match);
    if (normal(fallback) !== normal(expected)) errors.push({ type: 'visible-html-fallback-mismatch', file, line: line(node.start), source, expected, actual: normal(fallback) });
  };
  const visit = (node, translatedAncestor = false) => {
    if (node.tag === '#text') { if (!translatedAncestor) add(node.text, node, 'html-text', false); return; }
    const attrs = node.attrs ?? {}, source = attrs['data-i18n'], staticSource = attrs['data-i18n-static'], params = parameterValues(node);
    if (node.tag === 'style') {
      styleBlocks.push({ text: node.raw ?? '', file, offset: node.contentStart, original: text });
      const css = collectCssVisibleCopy(node.raw ?? '', file, { offset: node.contentStart, original: text }); entries.push(...css.entries); errors.push(...css.errors); css.attributes.forEach(value => attributes.add(value)); css.variables.forEach(value => variables.add(value)); return;
    }
    if (node.tag === 'script') {
      if (!attrs.src && (!attrs.type || /^(?:module|(?:text|application)\/(?:java|ecma)script)$/iu.test(attrs.type))) scripts.push({ file, text: node.raw ?? '', lineOffset: line(node.contentStart) - 1 });
      return;
    }
    if (source !== undefined) { add(source, node, 'html-data-i18n', true); checkFallback(source, textContent(node), node, params); }
    if (staticSource !== undefined) {
      const locale = attrs.lang === 'zh-Hans' ? 'zh' : attrs.lang;
      add(staticSource, node, 'html-static-locale', true);
      const group = staticGroups.get(staticSource) ?? []; group.push({ locale, value: normal(textContent(node)), line: line(node.start) }); staticGroups.set(staticSource, group);
    }
    for (const attribute of new Set([...visibleAttributeNames, ...contentAttributes])) {
      const key = `data-i18n-${attribute}`, value = attrs[attribute];
      if (Object.hasOwn(attrs, key)) { add(attrs[key], node, `html-${attribute}`, true); checkFallback(attrs[key], value ?? '', node, params); }
      else if (value !== undefined) add(value, node, `html-${attribute}`, false);
    }
    const contentAttribute = node.tag === 'meta' && /^(description|og:(?:description|title)|twitter:(?:description|title))$/iu.test(attrs.name ?? attrs.property ?? '') ? 'content'
      : node.tag === 'input' && /^(submit|reset|button)$/iu.test(attrs.type ?? '') ? 'value' : node.tag === 'optgroup' ? 'label' : undefined;
    if (contentAttribute) {
      const key = `data-i18n-${contentAttribute}`;
      if (Object.hasOwn(attrs, key)) { add(attrs[key], node, `html-${contentAttribute}`, true); checkFallback(attrs[key], attrs[contentAttribute] ?? '', node, params); }
      else if (attrs[contentAttribute] !== undefined) add(attrs[contentAttribute], node, `html-${contentAttribute}`, false);
    }
    if (attrs.style) { styleBlocks.push({ text: `x{${attrs.style}}`, file, lineOverride: line(node.start) }); const css = collectCssVisibleCopy(`x{${attrs.style}}`, file); entries.push(...css.entries.map(entry => ({ ...entry, line: line(node.start) }))); errors.push(...css.errors); }
    for (const child of node.children ?? []) visit(child, translatedAncestor || source !== undefined || staticSource !== undefined);
  };
  visit(tokenizeVisibleMarkup(text));
  for (const [source, rows] of staticGroups) {
    if (JSON.stringify(rows.map(row => row.locale).sort()) !== JSON.stringify([...locales].sort())) errors.push({ type: 'visible-html-static-language-contract', file, source, expected: locales, actual: rows.map(row => row.locale) });
    for (const row of rows) {
      const result = inspect?.(row.locale, source);
      if (!result?.valid || normal(result.value ?? '') !== row.value) errors.push({ type: 'visible-html-static-translation', file, source, locale: row.locale, line: row.line });
    }
  }
  return { entries, errors, scripts, attributes: [...attributes], variables: [...variables], staticGroups: [...staticGroups.keys()], styleBlocks };
}

/** Scan all shipped markup/styles/SVG and public JS; exclude only non-shipped test source. */
export function collectVisibleAssets({ sourceRoot, additionalDirectories = [], inspect, locales = [] }) {
  const frontend = path.dirname(sourceRoot), entries = [], errors = [], scripts = [], files = [], seen = new Set(), attributes = new Set(), variables = new Set(), styleBlocks = [], markupFiles = [];
  const scanFile = (file, publicScript = false) => {
    if (seen.has(file) || /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file)) return; seen.add(file);
    if (!/\.(?:css|html?|svg)$/iu.test(file) && !(publicScript && /\.[cm]?jsx?$/iu.test(file))) return;
    const text = fs.readFileSync(file, 'utf8'), relative = path.relative(sourceRoot, file).split(path.sep).join('/');
    files.push({ file: relative, sha256: createHash('sha256').update(text).digest('hex'), bytes: Buffer.byteLength(text) });
    if (/\.[cm]?jsx?$/iu.test(file)) { scripts.push({ file: relative, text, lineOffset: 0 }); return; }
    const result = /\.css$/iu.test(file) ? collectCssVisibleCopy(text, relative) : collectMarkupVisibleCopy(text, relative, { inspect, locales });
    if (/\.css$/iu.test(file)) styleBlocks.push({ text, file: relative }); else { styleBlocks.push(...result.styleBlocks ?? []); markupFiles.push({ text, file: relative }); }
    entries.push(...result.entries); errors.push(...result.errors); scripts.push(...result.scripts ?? []); result.attributes.forEach(value => attributes.add(value)); result.variables.forEach(value => variables.add(value));
  };
  const walk = (directory, publicScript = false) => {
    if (!fs.existsSync(directory)) return;
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, item.name);
      if (item.isDirectory()) walk(file, publicScript); else scanFile(file, publicScript);
    }
  };
  walk(sourceRoot); walk(path.join(frontend, 'public'), true); for (const directory of additionalDirectories) walk(directory);
  if (fs.existsSync(frontend)) for (const item of fs.readdirSync(frontend, { withFileTypes: true })) if (item.isFile() && /\.(?:html?|css|svg)$/iu.test(item.name)) scanFile(path.join(frontend, item.name));
  // CSS custom properties can be declared in an imported stylesheet or inline
  // style. Resolve only names actually reached from content, across file bounds.
  let previousSize = -1;
  while (variables.size !== previousSize) {
    previousSize = variables.size;
    for (const block of styleBlocks) {
      const css = collectCssVisibleCopy(block.text, block.file, { ...block, requiredVariables: [...variables] });
      entries.push(...css.entries.map(entry => block.lineOverride ? { ...entry, line: block.lineOverride } : entry));
      errors.push(...css.errors); css.attributes.forEach(value => attributes.add(value)); css.variables.forEach(value => variables.add(value));
    }
  }
  for (const markup of markupFiles) {
    const result = collectMarkupVisibleCopy(markup.text, markup.file, { inspect, locales, contentAttributes: [...attributes] });
    entries.push(...result.entries); errors.push(...result.errors);
  }
  const unique = values => [...new Map(values.map(value => [JSON.stringify(value), value])).values()];
  return { entries: unique(entries), errors: unique(errors), scripts, files, attributes: [...attributes], variables: [...variables], identityExceptions: visibleAssetIdentityExceptions };
}
