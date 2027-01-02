import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { recordGameDiagnostic, GAME_DIAGNOSTICS_KEY } from './gameDiagnostics.ts';
import { readPauseHistory } from './pauseRecords.ts';
import { restorePauseDisplay } from '../../scripts/pauseReviewedChanges.mjs';

const game = readFileSync(new URL('./GamePage.tsx', import.meta.url), 'utf8');
const sha = source => createHash('sha256').update(source).digest('hex');
const original = 'e7a1d5df46e5a87fcf4ebf4b78569cd3c53463eb849c917a9e95efa03ccca8b2';

test('Testnet-only presentation preserves the published pause, timing and save paths', () => {
  assert.equal(sha(restorePauseDisplay(game)), original);
  assert.throws(() => restorePauseDisplay(game.replace('setTechnicalPause(reason)', 'setTechnicalPause(false)')));
  assert.notEqual(sha(restorePauseDisplay(game.replace('interruptionRef.current(\'unhandled-rejection\'', 'ignore(\'unhandled-rejection\''))), original);
  assert.match(game, /shipSaveNetwork === 'testnet' && <PauseCode reason=\{technicalPause\}/);
  assert.match(game, /shipSaveNetwork === 'testnet' && <PauseCode reason="render-error"/);
  assert.match(game, /shipSaveNetwork === 'testnet' && <PauseHistory \/>/);
});
test('existing guest records are usable, most recent first, without identifying or raw text fields', () => {
  let value = '[]';
  const storage = {
    getItem: key => { assert.equal(key, GAME_DIAGNOSTICS_KEY); return value; },
    setItem: (key, next) => { assert.equal(key, GAME_DIAGNOSTICS_KEY); value = next; },
  };
  const entry = { errorName: 'TypeError', sector: 6, status: 'paused', phase: 'SECTOR_INTRO',
    encounter: 'normal', browser: 'private', width: 430, height: 760 };
  const reasons = ['frame-error','input-error','javascript-error','loop-stall','render-error','unhandled-rejection'];
  for (const reason of reasons) recordGameDiagnostic({ ...entry, reason }, storage);
  for (const reason of ['performance', 'unexpected-restart', 'other']) recordGameDiagnostic({ ...entry, reason }, storage);
  recordGameDiagnostic({ ...entry, reason:'input-error', status:'playing' }, storage);
  recordGameDiagnostic({ ...entry, reason:'frame-error', sector:10, encounter:'bonus', errorName:'private' }, storage);
  const old = value;
  const [last, ...rows] = readPauseHistory(storage);
  assert.equal(last.bonus, true);
  assert.equal(last.error, '');
  assert.equal(rows[0].error, 'TypeError');
  assert.equal(rows[0].sector, 6);
  assert.ok(rows[0].at instanceof Date);
  assert.deepEqual(rows.map(row => row.reason), [...reasons].reverse());
  assert.doesNotMatch(JSON.stringify([last, ...rows]), /private|browser|width|height|phase/);
  assert.equal(value, old);
});
test('optional history tolerates blocked storage, malformed rows and excessive history', () => {
  assert.deepEqual(readPauseHistory({getItem(){throw Error('disabled')}}), []);
  for (const raw of ['bad', '{}', 'null', '[null,{},1]']) assert.deepEqual(readPauseHistory({getItem:()=>raw}), []);
  const row = {reason:'javascript-error',status:'paused',sector:6,at:'2026-01-01T10:00:00Z'};
  const read = records => readPauseHistory({getItem:()=>JSON.stringify(records)});
  assert.deepEqual(read([{...row,sector:-1},{...row,sector:501},{...row,at:'invalid'},{...row,sector:'6'}]), []);
  assert.equal(read(Array(40).fill(row)).length, 20);
});
