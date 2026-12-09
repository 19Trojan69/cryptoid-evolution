import test from 'node:test';
import assert from 'node:assert/strict';
import { extractDeclaredOriginalFontUrls as extract, requireDeclaredOriginalFontUrl as requireDeclared } from './localization-browser-font-sources.mjs';

const font = 'https://fonts.gstatic.com/s/oxanium/v21/regular.woff2';
const subset = 'https://fonts.gstatic.com/l/font?kit=abc_123-xyz&skey=opaque&v=v21';
const face = src => '@font-face { font-family: "Example"; font-style: normal; src: ' + src + '; unicode-range: U+0000-00FF; }';

test('extracts exact /s/ and explicitly declared /l/font URLs in source order', () => {
  const css = '/* original 200 CSS bytes */\n' + face('url(' + font + ') format("woff2")') + face('url("' + subset + '") format("woff2")');
  assert.deepEqual(extract(css), [font, subset]);
});
test('deduplicates only identical declarations and preserves distinct query values', () => {
  assert.deepEqual(extract(face('url("' + subset + '"), url("' + font + '")') + face('url("' + subset + '"), url("' + subset + '&x=1")')), [subset, font, subset + '&x=1']);
});
test('supports quoted/unquoted URL values and src fallback lists', () => {
  assert.deepEqual(extract(face('local("Font"), url("' + font + '") format("woff2") tech(variations), url(' + subset + ')')), [font, subset]);
});
test('CSS comments, unrelated string URL text and declaration values do not grant access', () => {
  const css = '/* @font-face { src: url(https://evil.test/a); } */\n'
    + 'body { content: "@font-face { src: url(https://evil.test/b); }"; background: url(https://fonts.gstatic.com/s/not-font.woff2); }\n'
    + face('url("' + font + '")');
  assert.deepEqual(extract(css), [font]);
});
test('only top-level src url functions grant access, never URL-looking local/format strings', () => {
  assert.deepEqual(extract(face('local("url(https://evil.test/a)"), url("' + font + '") format("url(https://evil.test/b)")')), [font]);
});
test('honors CSS escaped identifiers and escaped URL string characters', () => {
  assert.deepEqual(extract('@font-\\66 ace { s\\72 c: u\\72 l("\\68 ttps://fonts.gstatic.com/s/font.woff2"); }'), ['https://fonts.gstatic.com/s/font.woff2']);
});
test('accepts case-insensitive rule/property/function identifiers', () => {
  assert.deepEqual(extract('@FONT-FACE { SRC: URL("' + font + '"); }'), [font]);
});
test('accepts font-face within standard conditional/group rules', () => {
  assert.deepEqual(extract('@supports (font-tech: variations) { @media screen { ' + face('url("' + font + '")') + ' } }'), [font]);
});
test('ignores unrelated descriptor strings, local names and braces/semicolons in strings', () => {
  assert.deepEqual(extract('@font-face { font-family: "x; } {"; src: local("x; )"), url("' + font + '"); }'), [font]);
});
test('accepts comments between descriptors and src list entries without rewriting URLs', () => {
  assert.deepEqual(extract('@font-face /* comment */ { /*x*/ src /*y*/ : /*z*/ url("' + font + '") /*a*/ format("woff2") /*b*/; }'), [font]);
});
test('exact request membership works for Set, array and Map-key iterators', () => {
  const urls = extract(face('url("' + subset + '")'));
  for (const allowed of [urls, new Set(urls), new Map(urls.map(x => [x, true])).keys()]) assert.equal(requireDeclared(subset, allowed), subset);
});

for (const [name, value] of [
  ['HTTP', 'http://fonts.gstatic.com/s/font.woff2'],
  ['foreign host', 'https://evil.test/font.woff2'],
  ['host suffix spoof', 'https://fonts.gstatic.com.evil.test/font.woff2'],
  ['protocol-relative URL', '//fonts.gstatic.com/s/font.woff2'],
  ['relative URL', '/s/font.woff2'],
  ['data URL', 'data:font/woff2;base64,AAAA'],
  ['JavaScript URL', 'javascript:alert(1)'],
  ['credentials', 'https://user:pass@fonts.gstatic.com/s/font.woff2'],
  ['empty credentials', 'https://@fonts.gstatic.com/s/font.woff2'],
  ['explicit default port', 'https://fonts.gstatic.com:443/s/font.woff2'],
  ['other port', 'https://fonts.gstatic.com:8443/s/font.woff2'],
  ['fragment', font + '#fragment'],
  ['empty fragment', font + '#'],
  ['unescaped space', 'https://fonts.gstatic.com/s/font name.woff2'],
  ['normalized dot path', 'https://fonts.gstatic.com/s/../font.woff2'],
  ['encoded dot traversal', 'https://fonts.gstatic.com/s/%2e%2e/font.woff2'],
]) test('rejects a declared ' + name + ' rather than granting host access', () => assert.throws(() => extract(face('url("' + value + '")')), /Invalid original font CSS/));

test('an undeclared /s/ font on the same approved host is rejected', () => assert.throws(() => requireDeclared('https://fonts.gstatic.com/s/undeclared.woff2', [font]), /not declared/));
test('an undeclared /l/ path or altered query is rejected', () => {
  assert.throws(() => requireDeclared(subset, [font]), /not declared/);
  assert.throws(() => requireDeclared(subset + '&changed=1', [subset]), /not declared/);
});
test('a matching path does not permit a foreign host, port or fragment at request time', () => {
  for (const value of [font.replace('fonts.gstatic.com', 'evil.test'), font.replace('fonts.gstatic.com', 'fonts.gstatic.com:443'), font + '#x']) {
    assert.throws(() => requireDeclared(value, [font]), /Invalid original font CSS/);
  }
});
test('a background URL, import URL or arbitrary src declaration cannot declare a font path', () => {
  for (const css of [
    'body { background: url("' + font + '"); }',
    '@import url("' + font + '");',
    'body { src: url("' + font + '"); }',
    '@unknown { ' + face('url("' + font + '")') + ' }',
  ]) assert.throws(() => extract(css), /no explicit/);
});
test('bad or missing source inputs cannot silently yield an unrestricted declaration set', () => {
  for (const css of [undefined, null, 5, {}, '', '   ', '/* no faces */', face('local("Arial")')]) assert.throws(() => extract(css), /Invalid original font CSS/);
  for (const allowed of [undefined, null, font, {}]) assert.throws(() => requireDeclared(font, allowed), /declaration set/);
  assert.throws(() => requireDeclared(font, []), /not declared/);
});
test('a foreign URL in any src fallback rejects the entire stylesheet', () => assert.throws(() => extract(face('url("' + font + '"), url("https://evil.test/a.woff2")')), /Invalid original font CSS/));
test('escaped foreign hosts and schemes remain rejected after CSS escape decoding', () => {
  assert.throws(() => extract(face('url("\\68 ttp://fonts.gstatic.com/s/font.woff2")')), /Invalid original font CSS/);
  assert.throws(() => extract(face('url("https://fonts.gstatic.com\\2e evil.test/s/font.woff2")')), /Invalid original font CSS/);
});
test('malformed syntax is rejected instead of scanned with a broad URL regex', () => {
  for (const css of [
    '@font-face { src: url("' + font + '");',
    '@font-face { src url("' + font + '"); }',
    '@font-face { src: url("' + font + '"; }',
    '@font-face { src: url("' + font + '") url("' + subset + '"); }',
    '@font-face { src: url("' + font + '"),; }',
    '@font-face { src: url("' + font + '") !important; }',
    '@font-face extra { src: url("' + font + '"); }',
    '@font-face;',
    '@font-face { src: url(); }',
    '@font-face { src: url ("' + font + '"); }',
    '@font-face { src: url("' + font + '") format("woff2") format("woff2"); }',
    '@font-face { src: url("' + font + '") /* unterminated; }',
    '@font-face { src: url("https://fonts.gstatic.com/s/a\nb.woff2"); }',
  ]) assert.throws(() => extract(css), /Invalid original font CSS/, css);
});
