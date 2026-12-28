import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Run the real tab handler. React does not rerun the leaderboard effect when
// the selected rule stays the same, so even the loading state must stay put.
const source = readFileSync(new URL('./Shop.tsx', import.meta.url), 'utf8');
const file = ts.createSourceFile('Shop.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function findTab(node) {
  if (ts.isJsxOpeningElement(node) && node.tagName.getText(file) === 'button'
    && node.attributes.properties.some(prop => ts.isJsxAttribute(prop)
      && prop.name.getText(file) === 'aria-pressed' && prop.initializer?.getText(file).includes('leaderRules'))) return node;
  return ts.forEachChild(node, findTab);
}
const click = findTab(file)?.attributes.properties.find(prop =>
  ts.isJsxAttribute(prop) && prop.name.getText(file) === 'onClick')?.initializer?.expression;
assert.ok(click, 'Leaderboard category button must have a click handler');
const select = new Function('leaderRules', 'rule', 'setLeadersStatus', 'setLeaderRules',
  `return (${click.getText(file)})();`);

for (const active of ['career', 2, 1]) {
  test(`reselecting ${active} preserves the list, pending request or retry action`, () => {
    const changes = [];
    select(active, active, status => changes.push(status), rule => changes.push(rule));
    assert.deepEqual(changes, []);
  });
  test(`switching from ${active} loads the requested category`, () => {
    for (const next of ['career', 2, 1].filter(rule => rule !== active)) {
      let status, category;
      select(active, next, value => { status = value; }, value => { category = value; });
      assert.equal(status, 'loading');
      assert.equal(category, next);
    }
  });
}
