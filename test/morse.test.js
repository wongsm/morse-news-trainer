import test from 'node:test';
import assert from 'node:assert/strict';
import { MORSE, CHARSETS, timing, buildSchedule } from '../public/morse.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

test('every character in every set has a Morse code', () => {
  for (const set of Object.values(CHARSETS)) for (const c of set) assert.ok(MORSE[c], c);
});

test('standard timing: 20 WPM dot is 60 ms', () => {
  const t = timing(20);
  close(t.dot, 0.06);
  close(t.dash, 0.18);
  close(t.charGap, 0.18);
  close(t.wordGap, 0.42);
});

test('PARIS plus a word gap takes exactly one minute / WPM', () => {
  for (const wpm of [5, 13, 20, 40]) {
    const t = timing(wpm);
    const d = buildSchedule('PARIS', t).duration + t.wordGap;
    close(d, 60 / wpm);
  }
});

test('Farnsworth: characters keep their speed, PARIS + gap matches overall WPM', () => {
  const t = timing(20, 10);
  close(t.dot, 0.06);
  assert.ok(t.charGap > 0.18 && t.wordGap > 0.42);
  close(buildSchedule('PARIS', t).duration + t.wordGap, 60 / 10);
});

test('overall WPM above character WPM is capped', () => {
  assert.deepEqual(timing(15, 25), timing(15, 15));
});

test('schedule: spaces make word gaps', () => {
  const t = timing(20);
  const s = buildSchedule('E E', t);
  assert.equal(s.tones.length, 2);
  close(s.tones[1].start - s.tones[0].end, t.wordGap);
  const s2 = buildSchedule('EE', t);
  close(s2.tones[1].start - s2.tones[0].end, t.charGap);
});
