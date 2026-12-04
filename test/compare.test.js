import test from 'node:test';
import assert from 'node:assert/strict';
import { score, alignChars } from '../public/compare.js';

test('perfect copy', () => {
  const r = score('HELLO WORLD', 'hello  world ');
  assert.equal(r.charAcc, 1);
  assert.equal(r.wordAcc, 1);
  assert.equal(r.trouble.length, 0);
});

test('one missed letter does not shift everything after it', () => {
  const ops = alignChars('HELLO WORLD', 'HELO WORLD');
  assert.equal(ops.filter((o) => o.type === 'miss').length, 1);
  assert.equal(ops.filter((o) => o.type !== 'match').length, 1);
  const r = score('HELLO WORLD', 'HELO WORLD');
  assert.equal(r.correct, 9);
  assert.equal(r.total, 10);
  assert.equal(r.wordsRight, 1);
});

test('substitutions are reported as confusions', () => {
  const r = score('HE HE', 'SE SE');
  assert.equal(r.trouble[0].ch, 'H');
  assert.deepEqual(r.trouble[0].wrong, [{ got: 'S', count: 2 }]);
  assert.equal(r.wordAcc, 0);
});

test('empty input scores zero', () => {
  const r = score('ABC', '');
  assert.equal(r.charAcc, 0);
  assert.equal(r.trouble.reduce((n, t) => n + t.missed, 0), 3);
});
