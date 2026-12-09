import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLives } from './quantities.ts';
import { supportedLocaleCodes } from './config.ts';

test('life counts follow the selected language including Slavic and Romanian plural categories', () => {
  const cases = [
    ['en', 1, '1 life'], ['en', 0, '0 lives'], ['en', 2, '2 lives'],
    ['de', 1, '1 Leben'], ['de', 2, '2 Leben'],
    ['pl', 1, '1 życie'], ['pl', 2, '2 życia'], ['pl', 5, '5 żyć'], ['pl', 12, '12 żyć'], ['pl', 22, '22 życia'],
    ['ru', 1, '1 жизнь'], ['ru', 2, '2 жизни'], ['ru', 5, '5 жизней'], ['ru', 11, '11 жизней'], ['ru', 21, '21 жизнь'],
    ['uk', 2, '2 життя'], ['uk', 5, '5 життів'],
    ['cs', 2, '2 životy'], ['cs', 5, '5 životů'], ['sk', 2, '2 životy'], ['sk', 5, '5 životov'],
    ['ro', 0, '0 vieți'], ['ro', 1, '1 viață'], ['ro', 2, '2 vieți'], ['ro', 19, '19 vieți'], ['ro', 20, '20 de vieți'], ['ro', 101, '101 vieți'],
    ['th', 2, '2 ชีวิต'], ['zh', 2, '2 条生命'], ['vi', 2, '2 mạng'],
  ];
  for (const [locale, count, expected] of cases) assert.equal(formatLives(locale, count), expected);
});

test('every supported locale formats larger quantities with its own number conventions', () => {
  assert.equal(supportedLocaleCodes.length, 19);
  for (const locale of supportedLocaleCodes) {
    const expectedNumber = new Intl.NumberFormat(locale).format(12345);
    assert.ok(formatLives(locale, 12345).startsWith(expectedNumber + ' '), locale);
    assert.ok(!formatLives(locale, 12345).includes('undefined'), locale);
  }
});
