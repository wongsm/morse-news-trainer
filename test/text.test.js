import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, cleanWords, pickWords } from '../public/text.js';

test('normalize strips accents and straightens quotes', () => {
  assert.equal(normalize('Café “déjà” – it’s'), 'CAFE "DEJA" - IT\'S');
});

test('cleanWords respects the character set', () => {
  const s = 'U.S. sends 3,400 troops — officials say!';
  assert.deepEqual(cleanWords(s, 'letters'), ['US', 'SENDS', 'TROOPS', 'OFFICIALS', 'SAY']);
  assert.deepEqual(cleanWords(s, 'alnum'), ['US', 'SENDS', '3400', 'TROOPS', 'OFFICIALS', 'SAY']);
  assert.deepEqual(cleanWords(s, 'all'), ['U.S.', 'SENDS', '3,400', 'TROOPS', '-', 'OFFICIALS', 'SAY!']);
});

test('pickWords returns exactly n words, continuing into the next article', () => {
  const arts = [
    { title: 'A', text: 'one two three', source: 'X', link: '' },
    { title: 'B', text: 'four five six seven', source: 'X', link: '' },
  ];
  const r = pickWords(arts, 5, 'letters', () => 0);
  assert.equal(r.text, 'ONE TWO THREE FOUR FIVE');
  assert.equal(r.sources.length, 2);
});

test('pickWords returns fewer words only when all articles run out', () => {
  const r = pickWords([{ title: 'A', text: 'hi there', source: 'X' }], 10, 'letters', () => 0.5);
  assert.equal(r.words.length, 2);
});
