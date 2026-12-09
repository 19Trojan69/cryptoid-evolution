// This parser grants no host-wide permission. Only concrete URL values from
// @font-face src descriptors in the delivered stylesheet may be requested.
// The caller binds the original CSS bytes, response status and SHA-256.
const whitespace = char => /[\t\n\f\r ]/.test(char ?? '');
const nameChar = char => Boolean(char) && (/[-_a-zA-Z0-9]/.test(char) || char.codePointAt(0) >= 0x80);
const groupRules = new Set(['media', 'supports', 'layer', 'container', 'scope', 'starting-style']);

function fail(message) { throw new Error('Invalid original font CSS: ' + message); }

function escape(css, start) {
  let index = start + 1;
  if (index >= css.length) fail('unterminated escape');
  if (css[index] === '\r' && css[index + 1] === '\n') return { value: '', end: index + 2 };
  if (/[\n\r\f]/.test(css[index])) return { value: '', end: index + 1 };
  let hex = '';
  while (index < css.length && hex.length < 6 && /[0-9a-f]/i.test(css[index])) hex += css[index++];
  if (!hex) return { value: css[index], end: index + 1 };
  if (whitespace(css[index])) {
    if (css[index] === '\r' && css[index + 1] === '\n') index++;
    index++;
  }
  const code = Number.parseInt(hex, 16);
  if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) fail('invalid escaped code point');
  return { value: String.fromCodePoint(code), end: index };
}

function string(css, start) {
  const quote = css[start]; let value = '', index = start + 1;
  while (index < css.length) {
    if (css[index] === quote) return { value, end: index + 1 };
    if (/[\n\r\f]/.test(css[index])) fail('unescaped newline in string');
    if (css[index] === '\\') {
      const next = escape(css, index); value += next.value; index = next.end;
    } else value += css[index++];
  }
  fail('unterminated string');
}

function skip(css, start) {
  let index = start;
  while (index < css.length) {
    if (whitespace(css[index])) index++;
    else if (css.startsWith('/*', index)) {
      const end = css.indexOf('*/', index + 2);
      if (end < 0) fail('unterminated comment');
      index = end + 2;
    } else break;
  }
  return index;
}

function identifier(css, start) {
  let value = '', index = start;
  while (index < css.length && (nameChar(css[index]) || css[index] === '\\')) {
    if (css[index] === '\\') {
      const next = escape(css, index);
      if (!next.value) fail('newline is not an identifier escape');
      value += next.value; index = next.end;
    } else value += css[index++];
  }
  if (!value) fail('expected identifier');
  return { value: value.toLowerCase(), end: index };
}

// Find syntax boundaries while preserving strings, escapes and nested functions.
function boundary(css, start, stops) {
  let index = start; const stack = [];
  while (index < css.length) {
    const char = css[index];
    if (char === '"' || char === "'") { index = string(css, index).end; continue; }
    if (char === '\\') { index = escape(css, index).end; continue; }
    if (css.startsWith('/*', index)) { index = skip(css, index); continue; }
    if (!stack.length && stops.includes(char)) return index;
    if (char === '(' || char === '[' || char === '{') stack.push(char);
    else if (char === ')' || char === ']' || char === '}') {
      const expected = { ')': '(', ']': '[', '}': '{' }[char];
      if (stack.pop() !== expected) fail('unbalanced delimiters');
    }
    index++;
  }
  if (stack.length) fail('unclosed delimiter');
  return index;
}

function approvedUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\/fonts\.gstatic\.com\//.test(value)) {
    fail('font URL must explicitly use https://fonts.gstatic.com without credentials or a port');
  }
  if (/[\u0000-\u0020\u007f\\#]/.test(value)) fail('font URL contains whitespace, a fragment or invalid characters');
  let parsed;
  try { parsed = new URL(value); } catch { fail('malformed font URL'); }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'fonts.gstatic.com'
      || parsed.port || parsed.username || parsed.password || parsed.hash || parsed.href !== value) {
    fail('font URL is not an exact canonical approved URL');
  }
  return value;
}

function urlArgument(raw) {
  let index = skip(raw, 0), value = '';
  if (raw[index] === '"' || raw[index] === "'") {
    const quoted = string(raw, index); value = quoted.value; index = skip(raw, quoted.end);
    if (index !== raw.length) fail('unexpected content after quoted URL');
  } else {
    while (index < raw.length && !whitespace(raw[index])) {
      const char = raw[index];
      if (char === '\\') {
        const next = escape(raw, index);
        if (!next.value) fail('invalid newline in unquoted URL');
        value += next.value; index = next.end;
      } else {
        if (/['"()\u0000-\u001f\u007f]/.test(char)) fail('invalid unquoted URL');
        value += char; index++;
      }
    }
    if (skip(raw, index) !== raw.length) fail('unexpected content after unquoted URL');
  }
  return approvedUrl(value);
}

function sourceUrls(value) {
  const urls = []; let index = skip(value, 0), needSource = true;
  let suffixes = new Set();
  while (index < value.length) {
    const token = identifier(value, index);
    const open = token.end;
    // CSS function tokens require the parenthesis immediately after the name.
    if (value[open] !== '(') fail('src must contain explicit source functions');
    const close = boundary(value, open + 1, ')');
    if (value[close] !== ')') fail('unclosed source function');
    if (needSource) {
      if (token.value === 'url') urls.push(urlArgument(value.slice(open + 1, close)));
      else if (token.value !== 'local') fail('src source must be url() or local()');
      needSource = false;
    } else {
      if (!['format', 'tech'].includes(token.value) || suffixes.has(token.value)) fail('invalid source suffix');
      suffixes.add(token.value);
    }
    index = skip(value, close + 1);
    if (value[index] === ',') {
      index = skip(value, index + 1); needSource = true; suffixes = new Set();
    }
  }
  if (needSource) fail('empty or incomplete src descriptor');
  return urls;
}

function faceUrls(body) {
  const urls = []; let index = skip(body, 0);
  while (index < body.length) {
    if (body[index] === ';') { index = skip(body, index + 1); continue; }
    const property = identifier(body, index); index = skip(body, property.end);
    if (body[index] !== ':') fail('font descriptor is missing its colon');
    const start = index + 1, end = boundary(body, start, ';');
    if (property.value === 'src') urls.push(...sourceUrls(body.slice(start, end)));
    index = skip(body, end + (body[end] === ';' ? 1 : 0));
  }
  return urls;
}

function stylesheetUrls(css) {
  const urls = []; let index = skip(css, 0);
  while (index < css.length) {
    if (css[index] === ';') { index = skip(css, index + 1); continue; }
    let atRule = null, preludeStart = index;
    if (css[index] === '@') {
      const rule = identifier(css, index + 1); atRule = rule.value; preludeStart = rule.end;
    }
    const end = boundary(css, preludeStart, ';{');
    if (end === css.length) {
      if (skip(css, preludeStart) !== css.length) fail('incomplete stylesheet rule');
      break;
    }
    if (css[end] === ';') {
      if (atRule === 'font-face') fail('font-face requires a descriptor block');
      index = skip(css, end + 1); continue;
    }
    const close = boundary(css, end + 1, '}');
    if (css[close] !== '}') fail('unclosed rule');
    const body = css.slice(end + 1, close);
    if (atRule === 'font-face') {
      if (skip(css.slice(preludeStart, end), 0) !== end - preludeStart) fail('unexpected font-face prelude');
      urls.push(...faceUrls(body));
    } else if (groupRules.has(atRule)) urls.push(...stylesheetUrls(body));
    // Ordinary selector declarations and unknown at-rules grant no font URLs.
    index = skip(css, close + 1);
  }
  return urls;
}

export function extractDeclaredOriginalFontUrls(cssText) {
  if (typeof cssText !== 'string' || !cssText.trim()) fail('a nonempty original stylesheet is required');
  const urls = [...new Set(stylesheetUrls(cssText))];
  if (!urls.length) fail('no explicit approved font-face src URL was declared');
  return urls;
}

export function requireDeclaredOriginalFontUrl(requestUrl, declaredUrls) {
  const exact = approvedUrl(requestUrl);
  if (!declaredUrls || typeof declaredUrls === 'string' || typeof declaredUrls[Symbol.iterator] !== 'function') {
    fail('the exact stylesheet declaration set is required');
  }
  const allowed = new Set([...declaredUrls].map(approvedUrl));
  if (!allowed.has(exact)) fail('requested font URL was not declared by the original stylesheet');
  return exact;
}
