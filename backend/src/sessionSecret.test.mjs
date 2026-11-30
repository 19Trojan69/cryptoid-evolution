import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { resolveSessionSecret } = require('../build/sessionSecret.js');
const placeholder = 'This is my session secret';
const privateFixture = 'synthetic-private-session-key-for-unit-tests-only';

for (const [label, value] of [['missing', undefined], ['empty', ''], ['blank', ' \t\n '], ['known default', placeholder], ['padded default', ` ${placeholder} `]]) {
  test(`production session configuration rejects ${label}`, () => {
    assert.throws(
      () => resolveSessionSecret({ NODE_ENV: 'production', SESSION_SECRET: value }),
      error => error.message === 'A private SESSION_SECRET is required for production sessions',
    );
  });
}

test('Vercel sessions reject the default even without NODE_ENV production', () => {
  assert.throws(() => resolveSessionSecret({ VERCEL: '1', NODE_ENV: 'test', SESSION_SECRET: placeholder }));
  assert.throws(() => resolveSessionSecret({ VERCEL: '1' }));
});

test('configured private session keys are retained exactly across requests', () => {
  const environment = { VERCEL: '1', NODE_ENV: 'production', SESSION_SECRET: privateFixture };
  assert.equal(resolveSessionSecret(environment), privateFixture);
  assert.equal(resolveSessionSecret(environment), privateFixture);
});

test('local development keeps its explicit key and unhosted fallback', () => {
  assert.equal(resolveSessionSecret({ NODE_ENV: 'test' }), placeholder);
  assert.equal(resolveSessionSecret({ NODE_ENV: 'development', SESSION_SECRET: privateFixture }), privateFixture);
});
